/**
 * POST /api/admin/counties/seed
 *
 * Bulk-seeds all 67 Florida counties with default permit checklists.
 * Additive and idempotent; see lib/seed-counties.ts.
 */

import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth-helpers'
import { prisma } from '@/lib/prisma'
import { seedFloridaCounties } from '@/lib/seed-counties'

export async function POST() {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.user?.role !== 'admin')
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const result = await seedFloridaCounties(prisma, session.user.id as string)

    return NextResponse.json({
      success: true,
      batchId: result.batchId,
      totalCounties: result.totalCounties,
      totalRequirements: result.totalRequirements,
      skippedCount: result.skippedCount,
      errors: result.errors.length > 0 ? result.errors : undefined,
    })
  } catch (error) {
    console.error('POST /api/admin/counties/seed:', error)
    return NextResponse.json({ error: 'Seed operation failed' }, { status: 500 })
  }
}
