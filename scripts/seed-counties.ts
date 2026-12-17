/**
 * Production-safe seed: loads the 67 Florida county checklists.
 * Additive only; never deletes or overwrites data.
 *
 * Run with: npm run db:seed:counties
 */

import { prisma } from '../lib/prisma'
import { seedFloridaCounties } from '../lib/seed-counties'

async function main() {
  const r = await seedFloridaCounties(prisma, 'system')
  console.log(
    `Florida counties: ${r.totalCounties} counties, ${r.totalRequirements} requirements added, ${r.skippedCount} already present`
  )
  if (r.errors.length > 0) {
    console.error('Errors:\n' + r.errors.join('\n'))
    process.exitCode = 1
  }
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
