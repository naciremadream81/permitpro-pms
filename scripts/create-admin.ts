/**
 * Create the first admin user in an empty (production) database.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='...' \
 *   DATABASE_URL='postgresql://...' npm run db:create-admin
 *
 * Refuses to touch an existing account. Requires a 12+ character password.
 */

import { prisma } from '../lib/prisma'
import { hashPassword } from '../lib/auth'

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim()
  const name = process.env.ADMIN_NAME?.trim()
  const password = process.env.ADMIN_PASSWORD ?? ''

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Set ADMIN_EMAIL to a valid email')
  if (!name) throw new Error('Set ADMIN_NAME')
  if (password.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters')

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (existing) throw new Error(`A user with email ${email} already exists; not changing it`)

  const user = await prisma.user.create({
    data: { email, name, role: 'admin', passwordHash: await hashPassword(password) },
    select: { id: true, email: true },
  })
  console.log(`Created admin ${user.email} (${user.id})`)
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
