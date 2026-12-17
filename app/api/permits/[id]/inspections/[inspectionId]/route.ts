/**
 * Inspection API — PATCH logs a result (Pass / Partial / Fail), schedule,
 * inspector, notes and photo attachments. A PASS restarts the lapse clock:
 * lapsesAt = last pass + Jurisdiction.permitLifeDays.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth-helpers'
import { prisma } from '@/lib/prisma'
import { handleApiError, requirePermission } from '@/lib/api-security'
import { inspectionUpdateSchema } from '@/lib/validations'
import { computeLapsesAt, DEFAULT_PERMIT_LIFE_DAYS } from '@/lib/inspections'
import type { Prisma } from '@prisma/client'

const RESULT_LABEL: Record<string, string> = {
  NOT_SCHEDULED: 'Not scheduled',
  SCHEDULED: 'Scheduled',
  PASS: 'Pass',
  PARTIAL: 'Partial',
  FAIL: 'Fail',
}

export async function PATCH(
  request: NextRequest,
  props: { params: Promise<{ id: string; inspectionId: string }> }
) {
  const params = await props.params
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    requirePermission(session, 'log_inspection', 'package')

    const data = inspectionUpdateSchema.parse(await request.json())

    const inspection = await prisma.inspection.findFirst({
      where: { id: params.inspectionId, packageId: params.id },
      include: {
        package: {
          select: { issuedAt: true, jurisdiction: { select: { permitLifeDays: true } } },
        },
      },
    })
    if (!inspection) return NextResponse.json({ error: 'Inspection not found' }, { status: 404 })

    // Photos must be documents on this package
    if (data.photoDocumentIds && data.photoDocumentIds.length > 0) {
      const owned = await prisma.permitDocument.count({
        where: { id: { in: data.photoDocumentIds }, permitPackageId: params.id },
      })
      if (owned !== new Set(data.photoDocumentIds).size) {
        return NextResponse.json(
          { error: 'Photos must be documents on this permit package' },
          { status: 400 }
        )
      }
    }

    // Stamp loggedAt only when the result actually changes, so re-saving a
    // PASS (e.g. to add photos) doesn't push the lapse clock out.
    const isResultLog =
      data.result !== undefined &&
      ['PASS', 'PARTIAL', 'FAIL'].includes(data.result) &&
      data.result !== inspection.result
    const now = new Date()

    const update: Prisma.InspectionUpdateInput = {
      ...(data.result !== undefined ? { result: data.result } : {}),
      ...(data.scheduledAt !== undefined
        ? { scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null }
        : {}),
      ...(data.inspector !== undefined ? { inspector: data.inspector || null } : {}),
      ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
      ...(data.photoDocumentIds !== undefined
        ? {
            photoPaths: JSON.stringify(
              Array.from(new Set([...parseIds(inspection.photoPaths), ...data.photoDocumentIds]))
            ),
          }
        : {}),
      ...(isResultLog ? { loggedBy: session.user.id, loggedAt: now } : {}),
      // A logged result with no schedule date happened today
      ...(isResultLog && !inspection.scheduledAt && data.scheduledAt === undefined
        ? { scheduledAt: now }
        : {}),
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.inspection.update({ where: { id: inspection.id }, data: update })

      const passes = await tx.inspection.findMany({
        where: { packageId: params.id, result: 'PASS' },
        select: { loggedAt: true },
      })
      await tx.permitPackage.update({
        where: { id: params.id },
        data: {
          lastActivityAt: now,
          lapsesAt: computeLapsesAt(
            inspection.package.issuedAt,
            passes.map((p) => p.loggedAt),
            inspection.package.jurisdiction?.permitLifeDays ?? DEFAULT_PERMIT_LIFE_DAYS
          ),
        },
      })

      await tx.activityLog.create({
        data: {
          permitPackageId: params.id,
          userId: session.user.id,
          activityType: 'InspectionLogged',
          description: isResultLog
            ? `Logged ${inspection.type} inspection: ${RESULT_LABEL[data.result!]}`
            : `Updated ${inspection.type} inspection`,
          metadata: JSON.stringify({ inspectionId: inspection.id, result: data.result }),
        },
      })
      return row
    })

    return NextResponse.json({ data: updated })
  } catch (error) {
    return handleApiError(error, 'Failed to update inspection')
  }
}

function parseIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}
