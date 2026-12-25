import { NextRequest, NextResponse } from 'next/server'
import { GoogleAuth } from 'google-auth-library'
import { getSession } from '@/lib/auth-helpers'
import { isAdminRole } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { storage } from '@/lib/storage'
import { requirementAppliesToPermitType } from '@/lib/checklist-engine'
import { MAX_REVIEW_SIZE, REVIEW_MODEL, reviewMimeType, reviewPayload, reviewRequest, reviewResult } from '@/lib/permit-analysis'

const project = process.env.PERMIT_REVIEW_PROJECT
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status })

// Check object presence without downloading any file or invoking the model.
export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session?.user?.id) return error('Please sign in.', 401)
  const permitId = request.nextUrl.searchParams.get('permitId')
  if (!permitId) return error('Select a permit.', 400)
  const docs = await prisma.permitDocument.findMany({
    where: { permitPackageId: permitId, checklistItems: { some: { packageId: permitId } } },
    select: { id: true, storagePath: true },
  })
  const available: Record<string, boolean | null> = {}
  for (let i = 0; i < docs.length; i += 5) {
    await Promise.all(docs.slice(i, i + 5).map(async doc => {
      available[doc.id] = await storage.exists(doc.storagePath).catch(() => null)
    }))
  }
  return NextResponse.json({ available, enabled: !!project && isAdminRole(session.user.role) },
    { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session?.user?.id || !isAdminRole(session.user.role)) return error('Administrator access required.', 403)
  if (!project) return error('Content review is disabled.', 503)
  if (request.headers.get('sec-fetch-site') !== 'same-origin' ||
      !request.headers.get('content-type')?.startsWith('application/json')) return error('Use the permit page.', 403)
  const parsed = reviewRequest.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return error('Select and confirm one attachment.', 400)
  const { permitId, itemId, documentId, requirementName, permitType } = parsed.data
  const item = await prisma.checklistItem.findFirst({
    where: { id: itemId, packageId: permitId, documentId, status: { in: ['VERIFIED', 'UPLOADED'] } },
    include: {
      package: { select: { permitType: true, jurisdictionId: true } },
      requirement: true,
      document: { select: { permitPackageId: true, fileSize: true, fileType: true, storagePath: true, status: true, category: true } },
    },
  })
  const doc = item?.document
  if (!item || !doc || doc.permitPackageId !== permitId || doc.status === 'Rejected' ||
      doc.category !== item.requirement.documentCategory || !item.requirement.isActive ||
      item.package.jurisdictionId !== item.requirement.jurisdictionId ||
      item.package.permitType !== permitType || item.requirement.documentName !== requirementName ||
      !requirementAppliesToPermitType(item.requirement.permitTypes, item.package.permitType)) {
    return error('This attachment has changed or is ineligible. Refresh and select it again.', 409)
  }
  if (doc.fileSize > MAX_REVIEW_SIZE) return error('Select a file up to 10 MB.', 413)
  const file = await storage.get(doc.storagePath).catch(() => null)
  if (!file || file.length !== doc.fileSize) return error('Could not read the complete attachment.', 422)
  const mime = reviewMimeType(file)
  if (!mime || mime !== doc.fileType) return error('Select a valid PDF, PNG or JPEG.', 415)

  await prisma.activityLog.create({ data: {
    permitPackageId: permitId, userId: session.user.id, activityType: 'NoteAdded',
    description: 'Admin requested a Gemini attachment review',
    metadata: JSON.stringify({ documentId, itemId, model: REVIEW_MODEL }),
  } })
  try {
    const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] })
    const client = await auth.getClient()
    const url = `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/${REVIEW_MODEL}:generateContent`
    const { data } = await client.request<{ candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] }>({
      url, method: 'POST', data: reviewPayload(file, mime, requirementName, permitType),
      timeout: 55000, retry: false,
    })
    const text = data.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text).join('')
    const result = reviewResult.parse(JSON.parse(text ?? ''))
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    // Provider errors can contain the entire request. Never log or return them.
    const status = (err as { response?: { status?: number } })?.response?.status
    console.error('Permit content review failed', status ?? 'unavailable')
    return error(status === 403 ? 'Vertex AI access is unavailable for this backend.'
      : 'Gemini could not complete this review. Check the document manually.', 502)
  }
}
