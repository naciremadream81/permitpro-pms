/**
 * Review routing — who gets a package when a coordinator sends it to review.
 *
 * Settled decision (design handoff 01_permit_detail): the jurisdiction's
 * default reviewer, then its backup when the default is marked out, then an
 * admin picks one on the permit (no automatic assignment).
 */

import { prisma } from '@/lib/prisma'

export interface RoutedReviewer {
  id: string
  name: string
  source: 'default' | 'backup'
}

type ReviewerCandidate = { id: string; name: string; role: string; isOut: boolean } | null

const REVIEW_ROLES = new Set(['reviewer', 'admin'])

/** Pure selection rule, exported for tests. */
export function pickReviewer(
  defaultReviewer: ReviewerCandidate,
  backupReviewer: ReviewerCandidate
): RoutedReviewer | null {
  if (defaultReviewer && !defaultReviewer.isOut && REVIEW_ROLES.has(defaultReviewer.role)) {
    return { id: defaultReviewer.id, name: defaultReviewer.name, source: 'default' }
  }
  if (backupReviewer && !backupReviewer.isOut && REVIEW_ROLES.has(backupReviewer.role)) {
    return { id: backupReviewer.id, name: backupReviewer.name, source: 'backup' }
  }
  return null
}

export async function resolveReviewerForJurisdiction(
  jurisdictionId: string | null
): Promise<RoutedReviewer | null> {
  if (!jurisdictionId) return null
  const jurisdiction = await prisma.jurisdiction.findUnique({
    where: { id: jurisdictionId },
    select: {
      defaultReviewer: { select: { id: true, name: true, role: true, isOut: true } },
      backupReviewer: { select: { id: true, name: true, role: true, isOut: true } },
    },
  })
  if (!jurisdiction) return null
  return pickReviewer(jurisdiction.defaultReviewer, jurisdiction.backupReviewer)
}
