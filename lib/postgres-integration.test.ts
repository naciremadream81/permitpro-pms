/**
 * Runs against a real, migrated Postgres when PG_INTEGRATION=1 (CI sets it).
 * Skipped otherwise so `npm test` needs no database.
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'

const enabled = process.env.PG_INTEGRATION === '1'

test('Postgres integration', { skip: !enabled && 'set PG_INTEGRATION=1 with a migrated DATABASE_URL' }, async (t) => {
  const { Client } = await import('pg')
  const { prisma, dbSchema } = await import('./prisma')
  const { splitDatabaseUrl } = await import('./database-url')
  const { deleteCustomerIfNoPackages } = await import('./safe-parent-delete')
  const { seedFloridaCounties } = await import('./seed-counties')
  after(() => prisma.$disconnect())

  await t.test('county seed loads 67 counties and is idempotent', async () => {
    const first = await seedFloridaCounties(prisma, 'system')
    assert.deepEqual(first.errors, [])
    const second = await seedFloridaCounties(prisma, 'system')
    assert.equal(second.totalRequirements, 0)
    assert.equal(second.skippedCount, first.totalRequirements + first.skippedCount)
    assert.equal(await prisma.jurisdiction.count({ where: { state: 'FL' } }), 67)
  })

  await t.test('login locks after repeated failures and a correct password resets it', async () => {
    const { authenticateUser, hashPassword, MAX_FAILED_LOGINS } = await import('./auth')
    const email = `lockout${Date.now()}@test.local`
    const user = await prisma.user.create({
      data: { email, name: 'Lockout', role: 'coordinator', passwordHash: await hashPassword('right-password') },
    })

    // One failure, then success: the counter resets.
    assert.equal(await authenticateUser(email, 'wrong'), null)
    const ok = await authenticateUser(email, 'right-password')
    assert.equal(ok?.id, user.id)
    assert.equal(ok && 'passwordHash' in ok, false)
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).failedLogins, 0)

    // Hitting the limit locks the account, even against the right password.
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) assert.equal(await authenticateUser(email, 'wrong'), null)
    const locked = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
    assert.ok(locked.lockedUntil && locked.lockedUntil > new Date())
    assert.equal(await authenticateUser(email, 'right-password'), null)

    // Once the lock expires, the right password works again and clears it.
    await prisma.user.update({ where: { id: user.id }, data: { lockedUntil: new Date(Date.now() - 1000) } })
    assert.equal((await authenticateUser(email, 'right-password'))?.id, user.id)
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).lockedUntil, null)

    // An unknown email fails without error.
    assert.equal(await authenticateUser(`nobody${Date.now()}@test.local`, 'x'), null)
  })

  await t.test('search is case-insensitive', async () => {
    const tag = `CaseTest${Date.now()}`
    await prisma.customer.create({ data: { name: tag } })
    const hits = await prisma.customer.count({ where: { name: { contains: tag.toLowerCase(), mode: 'insensitive' } } })
    assert.equal(hits, 1)
  })

  await t.test('customer delete never cascade-wipes a concurrently inserted package', async () => {
    const tag = `race${Date.now()}`
    const customer = await prisma.customer.create({ data: { name: tag } })
    const other = await prisma.customer.create({ data: { name: `${tag}-other` } })
    const contractor = await prisma.contractor.create({ data: { companyName: tag } })
    // A template package to clone, so this test does not hard-code every column.
    const template = await prisma.permitPackage.create({
      data: {
        projectName: tag, projectAddress: '1 Test St', permitType: 'Building',
        customerId: other.id, contractorId: contractor.id,
      },
    })

    const a = new Client({ connectionString: splitDatabaseUrl(process.env.DATABASE_URL!).connectionString })
    await a.connect()
    try {
      await a.query('BEGIN')
      await a.query(
        `INSERT INTO "${dbSchema}"."PermitPackage" SELECT (jsonb_populate_record(p, jsonb_build_object('id', $1::text, 'customerId', $2::text))).* FROM "${dbSchema}"."PermitPackage" p WHERE id = $3`,
        [`${tag}-pkg`, customer.id, template.id]
      )
      const pending = deleteCustomerIfNoPackages(customer.id)
      await new Promise((r) => setTimeout(r, 300))
      await a.query('COMMIT')
      assert.equal(await pending, 'has_packages')
      assert.ok(await prisma.permitPackage.findUnique({ where: { id: `${tag}-pkg` } }))
    } finally {
      await a.end()
    }
  })
})
