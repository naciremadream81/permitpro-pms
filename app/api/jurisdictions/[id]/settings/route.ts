/**
 * Jurisdiction Settings API — PATCH (admin only)
 *
 * Default and backup reviewer, kind, source URL, review targets, permit life,
 * and "Mark verified today" for the inspection list. Every save writes a
 * JurisdictionAuditLog row.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth-helpers'
import { prisma } from '@/lib/prisma'
import { handleApiError, requirePermission } from '@/lib/api-security'
import { jurisdictionSettingsSchema } from '@/lib/validations'
import type { Prisma } from '@prisma/client'
import { computeLapsesAt } from '@/lib/inspections'

export async function PATCH(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    requirePermission(session, 'update', 'jurisdiction')

    const data = jurisdictionSettingsSchema.parse(await request.json())

    const existing = await prisma.jurisdiction.findUnique({ where: { id: params.id } })
    if (!existing) return NextResponse.json({ error: 'Jurisdiction not found' }, { status: 404 })

    const nextDefault =
      data.defaultReviewerId !== undefined ? data.defaultReviewerId : existing.defaultReviewerId
    const nextBackup =
      data.backupReviewerId !== undefined ? data.backupReviewerId : existing.backupReviewerId
    if (nextDefault && nextBackup && nextDefault === nextBackup) {
      return NextResponse.json(
        { error: 'Backup reviewer must be different from the default reviewer' },
        { status: 400 }
      )
    }

    const reviewerIds = [data.defaultReviewerId, data.backupReviewerId].filter(
      (v): v is string => typeof v === 'string'
    )
    if (reviewerIds.length > 0) {
      const valid = await prisma.user.count({
        where: { id: { in: reviewerIds }, role: { in: ['reviewer', 'admin'] } },
      })
      if (valid !== new Set(reviewerIds).size) {
        return NextResponse.json(
          { error: 'Reviewers must be users with the reviewer or admin role' },
          { status: 400 }
        )
      }
    }

    const update: Prisma.JurisdictionUncheckedUpdateInput = {
      ...(data.kind !== undefined ? { kind: data.kind } : {}),
      ...(data.checklistSourceUrl !== undefined ? { checklistSourceUrl: data.checklistSourceUrl } : {}),
      ...(data.defaultReviewerId !== undefined ? { defaultReviewerId: data.defaultReviewerId } : {}),
      ...(data.backupReviewerId !== undefined ? { backupReviewerId: data.backupReviewerId } : {}),
      ...(data.mhTargetDays !== undefined ? { mhTargetDays: data.mhTargetDays } : {}),
      ...(data.modularTargetDays !== undefined ? { modularTargetDays: data.modularTargetDays } : {}),
      ...(data.permitLifeDays !== undefined ? { permitLifeDays: data.permitLifeDays } : {}),
      ...(data.markInspectionListVerified ? { inspectionListVerifiedAt: new Date() } : {}),
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.jurisdiction.update({
        where: { id: params.id },
        data: update,
        include: { inspectionTypes: { orderBy: { sortOrder: 'asc' } } },
      })
      // A new permit life recomputes the lapse date on issued permits here.
      if (data.permitLifeDays !== undefined && data.permitLifeDays !== existing.permitLifeDays) {
        const issued = await tx.permitPackage.findMany({
          where: { jurisdictionId: params.id, issuedAt: { not: null } },
          select: { id: true, issuedAt: true, inspections: { where: { result: 'PASS' }, select: { loggedAt: true } } },
        })
        for (const pkg of issued) {
          await tx.permitPackage.update({
            where: { id: pkg.id },
            data: {
              lapsesAt: computeLapsesAt(
                pkg.issuedAt,
                pkg.inspections.map((i) => i.loggedAt),
                data.permitLifeDays
              ),
            },
          })
        }
      }
      await tx.jurisdictionAuditLog.create({
        data: {
          jurisdictionId: params.id,
          userId: session.user.id,
          action: 'settings',
          changes: JSON.stringify(data),
        },
      })
      return row
    })

    return NextResponse.json({ data: updated })
  } catch (error) {
    return handleApiError(error, 'Failed to update jurisdiction settings', {
      notFoundMessage: 'Jurisdiction not found',
    })
  }
}
