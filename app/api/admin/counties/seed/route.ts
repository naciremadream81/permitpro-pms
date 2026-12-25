/**
 * POST /api/admin/counties/seed
 *
 * Bulk-seeds all 67 Florida counties with default permit checklists.
 * Additive and idempotent; see lib/seed-counties.ts.
 */

import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth-helpers'
import { handleApiError } from '@/lib/api-security'
import { prisma } from '@/lib/prisma'
import { seedFloridaCounties } from '@/lib/seed-counties'

export async function POST() {
  try {
    const session = await requireAdmin()
    const result = await seedFloridaCounties(prisma, session.user.id)

    return NextResponse.json({
      success: true,
      batchId: result.batchId,
      totalCounties: result.totalCounties,
      totalRequirements: result.totalRequirements,
      skippedCount: result.skippedCount,
      errors: result.errors.length > 0 ? result.errors : undefined,
    })
  } catch (error) {
    return handleApiError(error, 'Seed operation failed')
  }
}
