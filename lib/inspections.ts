/**
 * Inspections — seeded from the jurisdiction's required list when a permit is
 * issued, then logged one by one (design handoff 01_permit_detail, decision 3).
 *
 * Lapse rule: a permit lapses `Jurisdiction.permitLifeDays` (default 180) after
 * issue, or after the last PASS inspection. The clock restarts at every pass.
 */

import type { Prisma, PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/prisma'

type Db = PrismaClient | Prisma.TransactionClient

export const DEFAULT_PERMIT_LIFE_DAYS = 180
export const INSPECTION_LIST_STALE_DAYS = 60

const DAY_MS = 24 * 60 * 60 * 1000

/** Pure lapse calculation, exported for tests. */
export function computeLapsesAt(
  issuedAt: Date | null,
  passedAt: Array<Date | null>,
  permitLifeDays: number = DEFAULT_PERMIT_LIFE_DAYS
): Date | null {
  const anchors = [issuedAt, ...passedAt].filter((d): d is Date => d instanceof Date)
  if (anchors.length === 0) return null
  const latest = Math.max(...anchors.map((d) => d.getTime()))
  return new Date(latest + permitLifeDays * DAY_MS)
}

/** The inspection "Log inspection" targets: next scheduled, else first unscheduled, else a failed/partial reinspection. */
export function nextInspection<T extends { result: string; sortOrder: number }>(
  inspections: T[]
): T | null {
  const sorted = [...inspections].sort((a, b) => a.sortOrder - b.sortOrder)
  return (
    sorted.find((i) => i.result === 'SCHEDULED') ??
    sorted.find((i) => i.result === 'NOT_SCHEDULED') ??
    sorted.find((i) => i.result === 'FAIL' || i.result === 'PARTIAL') ??
    null
  )
}

export function isInspectionListStale(
  verifiedAt: Date | null,
  now: Date = new Date(),
  staleDays: number = INSPECTION_LIST_STALE_DAYS
): boolean {
  if (!verifiedAt) return true
  return now.getTime() - verifiedAt.getTime() > staleDays * DAY_MS
}

/**
 * Copy the jurisdiction's inspection types onto the package. No-op when the
 * package already has inspections, so re-issuing never duplicates rows and
 * later list edits never change seeded permits.
 */
export async function seedInspections(packageId: string, db: Db = prisma): Promise<number> {
  const existing = await db.inspection.count({ where: { packageId } })
  if (existing > 0) return 0

  const pkg = await db.permitPackage.findUnique({
    where: { id: packageId },
    select: { jurisdictionId: true },
  })
  if (!pkg?.jurisdictionId) return 0

  const types = await db.jurisdictionInspectionType.findMany({
    where: { jurisdictionId: pkg.jurisdictionId },
    orderBy: { sortOrder: 'asc' },
  })
  if (types.length === 0) return 0

  await db.inspection.createMany({
    data: types.map((t, index) => ({
      packageId,
      type: t.name,
      sortOrder: index,
    })),
  })
  return types.length
}

/**
 * Stamp issuedAt (first issue only), seed inspections and set lapsesAt.
 * Called when a package's status moves to Issued or Inspections.
 */
export async function onPermitIssued(packageId: string, db: Db = prisma): Promise<number> {
  const pkg = await db.permitPackage.findUnique({
    where: { id: packageId },
    select: {
      issuedAt: true,
      jurisdiction: { select: { permitLifeDays: true } },
    },
  })
  if (!pkg) return 0

  const issuedAt = pkg.issuedAt ?? new Date()
  const seeded = await seedInspections(packageId, db)
  const passes = await db.inspection.findMany({
    where: { packageId, result: 'PASS' },
    select: { loggedAt: true },
  })

  await db.permitPackage.update({
    where: { id: packageId },
    data: {
      issuedAt,
      lapsesAt: computeLapsesAt(
        issuedAt,
        passes.map((p) => p.loggedAt),
        pkg.jurisdiction?.permitLifeDays ?? DEFAULT_PERMIT_LIFE_DAYS
      ),
    },
  })
  return seeded
}
