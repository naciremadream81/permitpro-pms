/**
 * Health Check API Route
 *
 * GET /api/health — liveness and readiness for Docker's healthcheck, uptime
 * monitors and post-deploy smoke tests.
 *
 * Deliberately UNAUTHENTICATED (the one exception to "check session first"):
 * a monitor or container runtime has no session. It therefore returns only
 * coarse facts — status, version and whether the database answered — never
 * error messages, paths or counts.
 */

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const VERSION = process.env.APP_VERSION || 'unknown'

export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    await prisma.$queryRaw`SELECT 1`
    return NextResponse.json(
      { data: { status: 'ok', version: VERSION, database: 'ok' } },
      { status: 200, headers },
    )
  } catch (error) {
    console.error('GET /api/health database check failed:', error)
    return NextResponse.json(
      { error: 'Service unavailable', data: { status: 'degraded', version: VERSION, database: 'unreachable' } },
      { status: 503, headers },
    )
  }
}
