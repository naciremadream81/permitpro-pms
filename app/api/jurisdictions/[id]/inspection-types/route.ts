/**
 * Jurisdiction Inspection Types API — PUT replaces the ordered list (admin).
 *
 * The list is copied by hand from the county BOCC or city building department
 * page. Saving also marks it verified today. Permits already issued keep the
 * inspections they were seeded with.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth-helpers'
import { prisma } from '@/lib/prisma'
import { handleApiError, requirePermission } from '@/lib/api-security'
import { jurisdictionInspectionTypesSchema } from '@/lib/validations'

export async function PUT(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    requirePermission(session, 'update', 'jurisdiction')

    const { types } = jurisdictionInspectionTypesSchema.parse(await request.json())

    const names = types.map((t) => t.name)
    const lowered = names.map((n) => n.toLowerCase())
    if (new Set(lowered).size !== lowered.length) {
      return NextResponse.json({ error: 'Inspection names must be unique' }, { status: 400 })
    }

    const jurisdiction = await prisma.jurisdiction.findUnique({
      where: { id: params.id },
      select: { id: true },
    })
    if (!jurisdiction) return NextResponse.json({ error: 'Jurisdiction not found' }, { status: 404 })

    const saved = await prisma.$transaction(async (tx) => {
      await tx.jurisdictionInspectionType.deleteMany({ where: { jurisdictionId: params.id } })
      if (names.length > 0) {
        await tx.jurisdictionInspectionType.createMany({
          data: names.map((name, index) => ({ jurisdictionId: params.id, name, sortOrder: index })),
        })
      }
      await tx.jurisdiction.update({
        where: { id: params.id },
        data: { inspectionListVerifiedAt: new Date() },
      })
      await tx.jurisdictionAuditLog.create({
        data: {
          jurisdictionId: params.id,
          userId: session.user.id,
          action: 'inspection_types',
          changes: JSON.stringify({ types: names }),
        },
      })
      return tx.jurisdictionInspectionType.findMany({
        where: { jurisdictionId: params.id },
        orderBy: { sortOrder: 'asc' },
      })
    })

    return NextResponse.json({ data: saved })
  } catch (error) {
    return handleApiError(error, 'Failed to save inspection list')
  }
}
