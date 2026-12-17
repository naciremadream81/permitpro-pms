/**
 * Permit Inspections API
 *
 * GET  — inspections on the package, in order
 * POST — seed inspections from the jurisdiction's list (no-op if already
 *        seeded). Issuing a permit seeds automatically; this covers permits
 *        issued before a jurisdiction list existed.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth-helpers'
import { prisma } from '@/lib/prisma'
import { handleApiError, requirePermission } from '@/lib/api-security'
import { onPermitIssued } from '@/lib/inspections'

export async function GET(_request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    requirePermission(session, 'read', 'package')

    const inspections = await prisma.inspection.findMany({
      where: { packageId: params.id },
      orderBy: { sortOrder: 'asc' },
    })
    return NextResponse.json({ data: inspections })
  } catch (error) {
    return handleApiError(error, 'Failed to fetch inspections')
  }
}

export async function POST(_request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    requirePermission(session, 'log_inspection', 'package')

    const permit = await prisma.permitPackage.findUnique({
      where: { id: params.id },
      select: { status: true, jurisdictionId: true },
    })
    if (!permit) return NextResponse.json({ error: 'Permit not found' }, { status: 404 })
    if (!['Issued', 'Inspections'].includes(permit.status)) {
      return NextResponse.json(
        { error: 'Inspections are seeded once the permit is issued' },
        { status: 422 }
      )
    }

    const seeded = await prisma.$transaction(async (tx) => {
      const count = await onPermitIssued(params.id, tx)
      if (count > 0) {
        await tx.activityLog.create({
          data: {
            permitPackageId: params.id,
            userId: session.user.id,
            activityType: 'InspectionsSeeded',
            description: `${count} required inspection(s) added from the jurisdiction list`,
          },
        })
      }
      return count
    })

    if (seeded === 0) {
      const existing = await prisma.inspection.count({ where: { packageId: params.id } })
      if (existing === 0) {
        return NextResponse.json(
          {
            error:
              'This jurisdiction has no required inspection list yet. An admin can add one in Settings → Jurisdictions.',
          },
          { status: 422 }
        )
      }
    }

    const inspections = await prisma.inspection.findMany({
      where: { packageId: params.id },
      orderBy: { sortOrder: 'asc' },
    })
    return NextResponse.json({ data: inspections, seeded }, { status: seeded > 0 ? 201 : 200 })
  } catch (error) {
    return handleApiError(error, 'Failed to seed inspections')
  }
}
