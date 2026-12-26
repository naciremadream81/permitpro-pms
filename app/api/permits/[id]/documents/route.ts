/**
 * Permit Documents API Route Handler
 * 
 * Handles GET (list documents) and POST (upload document) requests.
 * Supports multipart/form-data for file uploads.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth-helpers'
import { prisma } from '@/lib/prisma'
import { storage, getMimeType } from '@/lib/storage'
import { documentCategoryEnum } from '@/lib/validations'
import { requirementAppliesToPermitType } from '@/lib/checklist-engine'
import { randomBytes } from 'crypto'
import {
  fileContentMatchesExtension,
  handleApiError,
  readUploadForm,
  requirePermission,
  uploadTooLargeResponse,
  validateUploadedFile,
} from '@/lib/api-security'

// GET /api/permits/[id]/documents - List all documents for a permit
export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    // Check authentication
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    requirePermission(session, 'read', 'document')

    // Verify permit exists
    const permit = await prisma.permitPackage.findUnique({
      where: { id: params.id },
    })

    if (!permit) {
      return NextResponse.json({ error: 'Permit not found' }, { status: 404 })
    }

    const documents = await prisma.permitDocument.findMany({
      where: { permitPackageId: params.id },
      include: {
        uploadedByUser: {
          select: { id: true, name: true, email: true },
        },
        parentDocument: {
          select: { id: true, fileName: true, versionTag: true },
        },
      },
      orderBy: [
        { category: 'asc' },
        { uploadedAt: 'desc' },
      ],
    })

    // Group documents by version group
    const groupedDocuments = documents.reduce((acc, doc) => {
      const key = doc.versionGroupId || doc.id
      if (!acc[key]) {
        acc[key] = []
      }
      acc[key].push(doc)
      return acc
    }, {} as Record<string, typeof documents>)

    return NextResponse.json({
      data: documents,
      grouped: groupedDocuments,
    })
  } catch (error) {
    return handleApiError(error, 'Failed to fetch documents')
  }
}

// POST /api/permits/[id]/documents - Upload a new document
export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    // Check authentication
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    requirePermission(session, 'upload', 'document')

    // Verify permit exists
    const permit = await prisma.permitPackage.findUnique({
      where: { id: params.id },
    })

    if (!permit) {
      return NextResponse.json({ error: 'Permit not found' }, { status: 404 })
    }

    // Parse form data
    const formData = await readUploadForm(request)
    if (!formData) return uploadTooLargeResponse()
    const file = formData.get('file') as File | null
    const category = formData.get('category') as string
    const notes = formData.get('notes') as string | null
    const itemId = formData.get('checklistItemId')
    const inspection = formData.get('purpose') === 'inspection-photo' && category === 'Inspection' &&
      !!file && /\.(png|jpe?g|gif)$/i.test(file.name)
    const isNewVersion = formData.get('isNewVersion') === 'true'
    const parentDocumentId = formData.get('parentDocumentId') as string | null

    if (!(file instanceof File) || !file.size) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    const fileValidation = validateUploadedFile(file)
    if (!fileValidation.ok) {
      return NextResponse.json({ error: fileValidation.error }, { status: 400 })
    }

    // Validate category
    const validatedCategory = documentCategoryEnum.parse(category)

    if (!inspection && (typeof itemId !== 'string' || !itemId)) {
      return NextResponse.json({ error: 'Select a checklist item before uploading.' }, { status: 400 })
    }
    const item = typeof itemId === 'string' ? await prisma.checklistItem.findFirst({
      where: { id: itemId, packageId: params.id },
      include: { requirement: true },
    }) : null
    if (!inspection || itemId) {
      requirePermission(session, 'update', 'checklist')
      if (!item || !item.requirement.isActive ||
          item.requirement.jurisdictionId !== permit.jurisdictionId ||
          !requirementAppliesToPermitType(item.requirement.permitTypes, permit.permitType) ||
          item.requirement.documentCategory !== validatedCategory ||
          ['WAIVED', 'NOT_APPLICABLE'].includes(item.status)) {
        return NextResponse.json({ error: 'Choose an active, matching checklist item for this permit.' }, { status: 400 })
      }
      if ((formData.get('replacesId') || null) !== item.documentId) {
        return NextResponse.json({ error: 'The attachment changed. Refresh before replacing it.' }, { status: 409 })
      }
    }
    const isRequired = item?.requirement.isRequired ?? false

    // Convert file to buffer
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    if (!fileContentMatchesExtension(buffer, file.name)) {
      return NextResponse.json({ error: "The file's contents don't match its type." }, { status: 400 })
    }

    // Resolve version parent before writing to storage so a rejected parent
    // (wrong package / missing id) cannot leave an orphan blob on disk.
    let versionGroupId: string | undefined
    let resolvedParentDocumentId: string | undefined
    if (isNewVersion && parentDocumentId) {
      // Parent must belong to this package — otherwise version groups can
      // cross-link documents across unrelated permits.
      const parentDoc = await prisma.permitDocument.findFirst({
        where: { id: parentDocumentId, permitPackageId: params.id },
      })
      if (!parentDoc) {
        return NextResponse.json(
          { error: 'Parent document must belong to this permit package' },
          { status: 400 }
        )
      }
      versionGroupId = parentDoc.versionGroupId || parentDocumentId
      resolvedParentDocumentId = parentDocumentId
    } else if (isNewVersion) {
      versionGroupId = randomBytes(16).toString('hex')
    }

    // Save file to storage only after request validation succeeds
    const storagePath = await storage.save(buffer, file.name, params.id)

    const document = await prisma.$transaction(async tx => {
      // Determine version tag
      const existingVersions = await tx.permitDocument.count({
        where: {
          permitPackageId: params.id,
          fileName: file.name,
          category: validatedCategory,
        },
      })
      const versionTag = existingVersions > 0 ? `v${existingVersions + 1}` : 'v1'

      // Create document record
      const document = await tx.permitDocument.create({
        data: {
          permitPackageId: params.id,
          fileName: file.name,
          fileType: getMimeType(file.name),
          category: validatedCategory,
          uploadedBy: session.user.id,
          notes: notes || undefined,
          isRequired,
          fileSize: buffer.length,
          storagePath,
          versionTag,
          parentDocumentId: resolvedParentDocumentId,
          versionGroupId,
        },
        include: {
          uploadedByUser: {
            select: { id: true, name: true, email: true },
          },
        },
      })

      if (item) {
        await tx.checklistItem.update({
          where: { id: item.id, packageId: params.id, updatedAt: item.updatedAt, documentId: item.documentId },
          data: { documentId: document.id, status: 'UPLOADED' },
        })
        await tx.readinessOverride.updateMany({
          where: { packageId: params.id, checklistItemId: item.id, revokedAt: null },
          data: { revokedAt: new Date() },
        })
      }

      // Create activity log entry
      await tx.activityLog.create({
        data: {
          permitPackageId: params.id,
          userId: session.user.id,
          activityType: 'DocumentUploaded',
          metadata: JSON.stringify({ documentId: document.id, checklistItemId: item?.id ?? null, replaced: item?.documentId ?? null }),
          description: `Document "${file.name}" uploaded (${validatedCategory})`,
        },
      })

      return document
    }).catch(async error => {
      // A concurrent edit or failed link must not leave a detached upload.
      await storage.delete(storagePath).catch(() => console.error('Upload cleanup failed'))
      throw error
    })

    return NextResponse.json({ data: document }, { status: 201 })
  } catch (error) {
    return handleApiError(error, 'Failed to upload document')
  }
}

