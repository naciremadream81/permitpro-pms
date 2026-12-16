/**
 * Permit Submission API — POST
 *
 * "Submit to county": advances a package that has passed internal review
 * (internalStage = ReadyToSubmit) to Submitted / WaitingOnCounty.
 * Coordinator and admin only.
 *
 * The permit-detail "Submit to county" button posts here. Status dropdown
 * edits still go through POST /api/permits/[id]/status and do not set
 * WaitingOnCounty.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSession, ForbiddenError } from '@/lib/auth-helpers'
import { enforce, normalizeRole } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { handleApiError } from '@/lib/api-security'
import { evaluateReadiness } from '@/lib/readiness-engine'

export async function POST(
  _request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    enforce(normalizeRole(session.user?.role), 'submit_review', 'package')

    const permit = await prisma.permitPackage.findUnique({
      where: { id: params.id },
    })
    if (!permit) {
      return NextResponse.json({ error: 'Permit not found' }, { status: 404 })
    }

    // Only packages that passed internal review (Ready to Submit) can be submitted.
    if (permit.internalStage !== 'ReadyToSubmit') {
      return NextResponse.json(
        { error: 'Package is not ready to submit — it must pass review first' },
        { status: 422 }
      )
    }

    // Re-check live readiness. Documents can be unlinked, unverified, or replaced
    // after approve; trusting the stale ReadyToSubmit flag would mark incomplete
    // packages Submitted / WaitingOnCounty.
    const readiness = await evaluateReadiness(params.id)
    if (!readiness.isReady) {
      return NextResponse.json(
        {
          error: 'Package is no longer ready to submit',
          blockers: readiness.blockers,
          warnings: readiness.warnings,
          checklistPct: readiness.checklistPct,
        },
        { status: 422 }
      )
    }

    const updated = await prisma.$transaction(async (tx) => {
      const pkg = await tx.permitPackage.update({
        where: { id: params.id },
        data: {
          status: 'Submitted',
          internalStage: 'WaitingOnCounty',
          submittedAt: permit.submittedAt ?? new Date(),
          lastActivityAt: new Date(),
        },
      })

      await tx.activityLog.create({
        data: {
          permitPackageId: params.id,
          userId: session.user.id,
          activityType: 'StatusChange',
          description: `Status changed from ${permit.status} to Submitted (submitted to county)`,
          oldValue: permit.status,
          newValue: 'Submitted',
          metadata: JSON.stringify({ internalStage: 'WaitingOnCounty' }),
        },
      })

      return pkg
    })

    return NextResponse.json({ data: updated })
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 })
    }
    return handleApiError(error, 'Failed to submit package', {
      notFoundMessage: 'Permit not found',
    })
  }
}
