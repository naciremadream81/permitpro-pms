/**
 * Atomic parent deletes for Customer / Contractor.
 *
 * PermitPackage FKs use ON DELETE CASCADE, so a TOCTOU between
 * "count packages" and "delete parent" can wipe a package created in the
 * gap. A plain DELETE … AND NOT EXISTS is not enough on Postgres: under
 * READ COMMITTED, a package inserted by a concurrent transaction is not in
 * the DELETE's snapshot, the DELETE waits for that insert's key-share lock,
 * then proceeds, and the cascade removes the new package.
 *
 * So each helper first takes FOR UPDATE on the parent row inside a
 * transaction. That waits for any in-flight package insert (which holds
 * FOR KEY SHARE on the parent) and blocks new ones until we commit. The
 * DELETE … AND NOT EXISTS that follows runs with a fresh snapshot that sees
 * every committed package.
 */

import { prisma } from '@/lib/prisma'

export type ParentDeleteResult = 'deleted' | 'has_packages' | 'not_found'

export async function deleteCustomerIfNoPackages(
  id: string
): Promise<ParentDeleteResult> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Customer" WHERE "id" = ${id} FOR UPDATE
    `
    if (locked.length === 0) return 'not_found'

    const deleted = await tx.$executeRaw`
      DELETE FROM "Customer"
      WHERE "id" = ${id}
      AND NOT EXISTS (
        SELECT 1 FROM "PermitPackage" WHERE "customerId" = ${id}
      )
    `
    return deleted > 0 ? 'deleted' : 'has_packages'
  })
}

export async function deleteContractorIfNoPackages(
  id: string
): Promise<ParentDeleteResult> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Contractor" WHERE "id" = ${id} FOR UPDATE
    `
    if (locked.length === 0) return 'not_found'

    const deleted = await tx.$executeRaw`
      DELETE FROM "Contractor"
      WHERE "id" = ${id}
      AND NOT EXISTS (
        SELECT 1 FROM "PermitPackage" WHERE "contractorId" = ${id}
      )
    `
    return deleted > 0 ? 'deleted' : 'has_packages'
  })
}
