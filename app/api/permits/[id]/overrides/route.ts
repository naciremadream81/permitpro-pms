/**
 * Readiness Overrides API
 *
 * GET  — active overrides for a package
 * POST — admin clears one readiness blocker with a logged reason (≥ 10 chars)
 *
 * The target must be a blocker the readiness engine reports right now and that
 * is overridable, so an override can't be pre-armed for a future blocker.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth-helpers'
import { prisma } from '@/lib/prisma'
import { handleApiError, requirePermission } from '@/lib/api-security'
import { readinessOverrideSchema } from '@/lib/validations'
import { evaluateReadiness } from '@/lib/readiness-engine'

export async function GET(_request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    requirePermission(session, 'read', 'checklist')

    const overrides = await prisma.readinessOverride.findMany({
      where: { packageId: params.id, revokedAt: null },
      include: { createdBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    })
    return NextResponse.json({ data: overrides })
  } catch (error) {
    return handleApiError(error, 'Failed to fetch overrides')
  }
}

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    requirePermission(session, 'override_readiness', 'checklist')

    const { target, reason } = readinessOverrideSchema.parse(await request.json())

    const permit = await prisma.permitPackage.findUnique({
      where: { id: params.id },
      select: { id: true },
    })
    if (!permit) return NextResponse.json({ error: 'Permit not found' }, { status: 404 })

    const readiness = await evaluateReadiness(params.id)
    const blocker = readiness.blockers.find((b) => b.key === target)
    if (!blocker) {
      return NextResponse.json(
        { error: 'That blocker is not active on this package' },
        { status: 409 }
      )
    }
    if (!blocker.overridable) {
      return NextResponse.json(
        { error: 'This blocker cannot be overridden. Fix the package data instead.' },
        { status: 422 }
      )
    }

    const override = await prisma.$transaction(async (tx) => {
      // One active override per target
      await tx.readinessOverride.updateMany({
        where: { packageId: params.id, target, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      const created = await tx.readinessOverride.create({
        data: {
          packageId: params.id,
          target,
          checklistItemId: blocker.checklistItemId ?? null,
          reason,
          createdById: session.user.id,
        },
        include: { createdBy: { select: { id: true, name: true } } },
      })
      await tx.activityLog.create({
        data: {
          permitPackageId: params.id,
          userId: session.user.id,
          activityType: 'ReadinessOverridden',
          description: `Overrode blocker: ${blocker.message} — “${reason}”`,
          metadata: JSON.stringify({ overrideId: created.id, target, blockerType: blocker.type, reason }),
        },
      })
      await tx.permitPackage.update({
        where: { id: params.id },
        data: { lastActivityAt: new Date() },
      })
      return created
    })

    return NextResponse.json({ data: override }, { status: 201 })
  } catch (error) {
    return handleApiError(error, 'Failed to override blocker')
  }
}
