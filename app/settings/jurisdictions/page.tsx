/**
 * Jurisdiction settings (admin only) — default/backup reviewer and the
 * required inspection list per jurisdiction.
 * Design: docs/design-handoff/01_permit_detail/Jurisdiction Settings Mock.dc.html
 */

import { redirect } from 'next/navigation'
import { AppLayout } from '@/components/layout/app-layout'
import { getSession } from '@/lib/auth-helpers'
import { prisma } from '@/lib/prisma'
import { listJurisdictionSettings, listReviewerOptions } from '@/lib/jurisdiction-settings'
import { JurisdictionSettingsClient } from './jurisdiction-settings-client'

export default async function JurisdictionSettingsPage() {
  const session = await getSession()
  if (!session) redirect('/login')
  if (session.user?.role !== 'admin') redirect('/dashboard')

  const [jurisdictions, reviewers, activeCounts] = await Promise.all([
    listJurisdictionSettings(),
    listReviewerOptions(),
    prisma.permitPackage.groupBy({
      by: ['jurisdictionId'],
      where: { status: { notIn: ['FinaledClosed', 'Canceled'] }, jurisdictionId: { not: null } },
      _count: { _all: true },
    }),
  ])
  const activeByJurisdiction = Object.fromEntries(
    activeCounts.map((row) => [row.jurisdictionId as string, row._count._all])
  )

  return (
    <AppLayout>
      <JurisdictionSettingsClient
        jurisdictions={jurisdictions}
        reviewers={reviewers}
        activeByJurisdiction={activeByJurisdiction}
        now={new Date().toISOString()}
      />
    </AppLayout>
  )
}
