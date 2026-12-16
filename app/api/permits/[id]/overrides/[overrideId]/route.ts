/**
 * Readiness Override API — DELETE revokes an active override (admin only).
 * The row is kept with revokedAt set so the audit trail survives.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth-helpers'
import { prisma } from '@/lib/prisma'
import { handleApiError, requirePermission } from '@/lib/api-security'

export async function DELETE(
  _request: NextRequest,
  props: { params: Promise<{ id: string; overrideId: string }> }
) {
  const params = await props.params
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    requirePermission(session, 'override_readiness', 'checklist')

    const existing = await prisma.readinessOverride.findFirst({
      where: { id: params.overrideId, packageId: params.id, revokedAt: null },
    })
    if (!existing) return NextResponse.json({ error: 'Override not found' }, { status: 404 })

    const revoked = await prisma.$transaction(async (tx) => {
      const updated = await tx.readinessOverride.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      })
      await tx.activityLog.create({
        data: {
          permitPackageId: params.id,
          userId: session.user.id,
          activityType: 'ReadinessOverrideRevoked',
          description: `Override revoked (${existing.target})`,
          metadata: JSON.stringify({ overrideId: existing.id, target: existing.target }),
        },
      })
      return updated
    })

    return NextResponse.json({ data: revoked })
  } catch (error) {
    return handleApiError(error, 'Failed to revoke override')
  }
}
