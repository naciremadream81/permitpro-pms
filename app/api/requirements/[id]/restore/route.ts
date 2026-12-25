/**
 * POST /api/requirements/[id]/restore
 * Body: { changeLogId: string }
 *
 * Restores a requirement to the state captured in a specific change log snapshot.
 * Admin-only for full restore; coordinators/reviewers get read-only history.
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth-helpers'
import { handleApiError } from '@/lib/api-security'
import { prisma } from '@/lib/prisma'
import { requirementRestoreSchema, requirementSnapshotSchema } from '@/lib/validations'

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const session = await requireAdmin()
    const { changeLogId } = requirementRestoreSchema.parse(await request.json())

    // Load the snapshot
    const log = await prisma.requirementChangeLog.findUnique({
      where: { id: changeLogId },
    })
    if (!log || log.requirementId !== params.id)
      return NextResponse.json({ error: 'Change log entry not found' }, { status: 404 })

    // Only the editable fields are taken from the snapshot, and each is
    // type-checked, so id/createdAt/jurisdictionId can never be restored.
    let snapshot
    try {
      snapshot = requirementSnapshotSchema.parse(JSON.parse(log.snapshot))
    } catch {
      return NextResponse.json({ error: 'Invalid snapshot data' }, { status: 422 })
    }

    // Get current state before overwriting (for the new log entry)
    const current = await prisma.requirement.findUnique({
      where: { id: params.id },
    })
    if (!current) return NextResponse.json({ error: 'Requirement not found' }, { status: 404 })

    // Restore — only restore editable fields, never id/createdAt/jurisdictionId
    const restored = await prisma.requirement.update({
      where: { id: params.id },
      data: snapshot,
    })

    // Log the restore action
    await prisma.requirementChangeLog.create({
      data: {
        requirementId: params.id,
        changedBy:     session.user.id,
        action:        'RESTORED',
        fieldName:     null,
        oldValue:      JSON.stringify(current),
        newValue:      JSON.stringify(restored),
        snapshot:      JSON.stringify(restored),
      },
    })

    return NextResponse.json({ data: restored })
  } catch (error) {
    return handleApiError(error, 'Restore failed')
  }
}
