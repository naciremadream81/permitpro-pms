/**
 * GET  /api/admin/permit-types   — list all permit type definitions (admin only)
 * POST /api/admin/permit-types   — create a new custom permit type (admin only)
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth-helpers'
import { handleApiError } from '@/lib/api-security'
import { prisma } from '@/lib/prisma'
import { ensureDefaultPermitTypes } from '@/lib/permit-types'
import { permitTypeCreateSchema } from '@/lib/validations'

export async function GET() {
  try {
    // Admin only: listing also backfills missing built-in types, which writes.
    const session = await requireAdmin()
    const types = await ensureDefaultPermitTypes(prisma, session.user.id)
    return NextResponse.json({ data: types })
  } catch (error) {
    return handleApiError(error, 'Failed to fetch permit types')
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireAdmin()
    const { code, label, description } = permitTypeCreateSchema.parse(await request.json())

    const existing = await prisma.permitTypeDefinition.findUnique({ where: { code } })
    if (existing)
      return NextResponse.json({ error: 'A permit type with this code already exists' }, { status: 409 })

    const maxOrder = await prisma.permitTypeDefinition.aggregate({ _max: { order: true } })

    const created = await prisma.permitTypeDefinition.create({
      data: {
        code,
        label,
        description: description || null,
        isBuiltIn: false,
        isActive: true,
        order: (maxOrder._max.order ?? 0) + 1,
        createdBy: session.user.id,
      },
    })

    return NextResponse.json({ data: created }, { status: 201 })
  } catch (error) {
    return handleApiError(error, 'Failed to create permit type')
  }
}
