/**
 * PATCH /api/admin/permit-types/[id]   — update label/description/isActive
 * DELETE /api/admin/permit-types/[id]  — deactivate (soft delete, admin only)
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth-helpers'
import { handleApiError } from '@/lib/api-security'
import { prisma } from '@/lib/prisma'
import { permitTypeUpdateSchema } from '@/lib/validations'

export async function PATCH(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    await requireAdmin()

    const data = permitTypeUpdateSchema.parse(await request.json())

    const updated = await prisma.permitTypeDefinition.update({
      where: { id: params.id },
      data,
    })

    return NextResponse.json({ data: updated })
  } catch (error) {
    return handleApiError(error, 'Failed to update permit type', { notFoundMessage: 'Not found' })
  }
}

export async function DELETE(_request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    await requireAdmin()

    const type = await prisma.permitTypeDefinition.findUnique({ where: { id: params.id } })
    if (!type) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (type.isBuiltIn)
      return NextResponse.json({ error: 'Built-in permit types cannot be deleted' }, { status: 422 })

    // Soft-delete: deactivate rather than destroy
    const updated = await prisma.permitTypeDefinition.update({
      where: { id: params.id },
      data: { isActive: false },
    })

    return NextResponse.json({ data: updated })
  } catch (error) {
    return handleApiError(error, 'Failed to delete permit type')
  }
}
