/**
 * Postgres connection URLs.
 *
 * DATABASE_URL — used by the app at runtime. On Supabase this is the
 *   transaction pooler (port 6543).
 * DIRECT_URL   — used by Prisma CLI for migrations. On Supabase this is the
 *   session pooler or direct connection (port 5432). Falls back to
 *   DATABASE_URL when unset (local Postgres, Docker).
 */

const LOCAL_DEFAULT = 'postgresql://postgres:postgres@localhost:5432/permitpro'

function check(name: string, url: string): string {
  if (!/^postgres(ql)?:\/\//.test(url)) {
    throw new Error(`${name} must be a PostgreSQL URL (postgresql://...)`)
  }
  return url
}

/** Runtime URL. Required in production; local default in development. */
export function databaseUrl(url = process.env.DATABASE_URL): string {
  if (!url) {
    if (process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build') {
      throw new Error('DATABASE_URL is not set')
    }
    return LOCAL_DEFAULT
  }
  return check('DATABASE_URL', url)
}

/**
 * Migration URL for prisma.config.ts. Never throws when nothing is set, so
 * `prisma generate` (run on every npm install) works without a database.
 */
export function migrationUrl(
  env: { DIRECT_URL?: string; DATABASE_URL?: string } = {
    DIRECT_URL: process.env.DIRECT_URL,
    DATABASE_URL: process.env.DATABASE_URL,
  }
): string {
  const url = env.DIRECT_URL || env.DATABASE_URL
  return url ? check(env.DIRECT_URL ? 'DIRECT_URL' : 'DATABASE_URL', url) : LOCAL_DEFAULT
}
