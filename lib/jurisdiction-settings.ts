/**
 * Jurisdiction settings loader — default/backup reviewer and the required
 * inspection list per jurisdiction (design handoff 01_permit_detail,
 * "Jurisdiction settings"). Shared by the settings page and its API.
 */

import { prisma } from '@/lib/prisma'
import { isInspectionListStale } from '@/lib/inspections'

export interface ReviewerOption {
  id: string
  name: string
  role: string
  isOut: boolean
  /** Active (ASSIGNED / IN_REVIEW) assignments */
  queueCount: number
}

export interface JurisdictionSettingsRow {
  id: string
  name: string
  countyCode: string
  kind: 'COUNTY' | 'CITY'
  checklistSourceUrl: string | null
  inspectionListVerifiedAt: string | null
  defaultReviewerId: string | null
  backupReviewerId: string | null
  mhTargetDays: number
  modularTargetDays: number
  permitLifeDays: number
  inspectionTypes: Array<{ id: string; name: string; sortOrder: number }>
  flags: { noReviewer: boolean; listStale: boolean; noInspections: boolean }
}

export async function listReviewerOptions(): Promise<ReviewerOption[]> {
  const users = await prisma.user.findMany({
    where: { role: { in: ['reviewer', 'admin'] } },
    select: {
      id: true,
      name: true,
      role: true,
      isOut: true,
      _count: {
        select: { reviewAssignments: { where: { status: { in: ['ASSIGNED', 'IN_REVIEW'] } } } },
      },
    },
    orderBy: [{ role: 'desc' }, { name: 'asc' }],
  })
  return users.map((u) => ({
    id: u.id,
    name: u.name,
    role: u.role,
    isOut: u.isOut,
    queueCount: u._count.reviewAssignments,
  }))
}

export async function listJurisdictionSettings(): Promise<JurisdictionSettingsRow[]> {
  const rows = await prisma.jurisdiction.findMany({
    where: { isActive: true },
    include: { inspectionTypes: { orderBy: { sortOrder: 'asc' } } },
    orderBy: { name: 'asc' },
  })
  const now = new Date()
  return rows.map((j) => ({
    id: j.id,
    name: j.name,
    countyCode: j.countyCode,
    kind: j.kind,
    checklistSourceUrl: j.checklistSourceUrl,
    inspectionListVerifiedAt: j.inspectionListVerifiedAt?.toISOString() ?? null,
    defaultReviewerId: j.defaultReviewerId,
    backupReviewerId: j.backupReviewerId,
    mhTargetDays: j.mhTargetDays,
    modularTargetDays: j.modularTargetDays,
    permitLifeDays: j.permitLifeDays,
    inspectionTypes: j.inspectionTypes.map((t) => ({ id: t.id, name: t.name, sortOrder: t.sortOrder })),
    flags: {
      noReviewer: !j.defaultReviewerId && !j.backupReviewerId,
      listStale: j.inspectionTypes.length > 0 && isInspectionListStale(j.inspectionListVerifiedAt, now),
      noInspections: j.inspectionTypes.length === 0,
    },
  }))
}
