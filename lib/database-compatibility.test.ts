import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { databaseUrl, migrationUrl, splitDatabaseUrl } from './database-url'
import { FL_COUNTIES, DEFAULT_REQUIREMENTS } from './counties-seed-data'

test('databaseUrl accepts Postgres URLs and rejects others', () => {
  assert.equal(databaseUrl('postgresql://u:p@h:6543/db'), 'postgresql://u:p@h:6543/db')
  assert.equal(databaseUrl('postgres://u@h/db'), 'postgres://u@h/db')
  assert.throws(() => databaseUrl('file:./dev.db'), /PostgreSQL/)
})

test('migrationUrl prefers DIRECT_URL, falls back to DATABASE_URL, never throws when unset', () => {
  assert.equal(
    migrationUrl({ DIRECT_URL: 'postgresql://d/db', DATABASE_URL: 'postgresql://p/db' }),
    'postgresql://d/db'
  )
  assert.equal(migrationUrl({ DATABASE_URL: 'postgresql://p/db' }), 'postgresql://p/db')
  assert.match(migrationUrl({}), /^postgresql:\/\//)
  assert.throws(() => migrationUrl({ DIRECT_URL: 'file:x' }), /DIRECT_URL/)
})

test('splitDatabaseUrl strips ?schema= for the pg driver', () => {
  assert.deepEqual(splitDatabaseUrl('postgresql://u:p%40ss@h:6543/postgres?schema=permitpro&sslmode=require'), {
    connectionString: 'postgresql://u:p%40ss@h:6543/postgres?sslmode=require',
    schema: 'permitpro',
  })
  assert.equal(splitDatabaseUrl('postgresql://u@h/db').schema, 'public')
  assert.throws(() => splitDatabaseUrl('postgresql://u@h/db?schema=a;drop'), /Invalid database schema/)
})

test('migrations are a single Postgres history', () => {
  const lock = fs.readFileSync(path.resolve('prisma/migrations/migration_lock.toml'), 'utf8')
  assert.match(lock, /provider = "postgresql"/)
  const dirs = fs.readdirSync(path.resolve('prisma/migrations'), { withFileTypes: true }).filter((d) => d.isDirectory())
  for (const d of dirs) {
    const sql = fs.readFileSync(path.resolve('prisma/migrations', d.name, 'migration.sql'), 'utf8')
    assert.doesNotMatch(sql, /AUTOINCREMENT|PRAGMA|\bDATETIME\b/, `${d.name} contains SQLite SQL`)
  }
})

test('Florida county checklists: all 67 counties, unique codes, seeded on every path', () => {
  assert.equal(FL_COUNTIES.length, 67)
  assert.equal(new Set(FL_COUNTIES.map((c) => c.code)).size, 67)
  assert.equal(new Set(FL_COUNTIES.map((c) => c.name)).size, 67)
  assert.ok(DEFAULT_REQUIREMENTS.length > 0)
  for (const file of ['prisma/seed.ts', 'scripts/seed-counties.ts', 'app/api/admin/counties/seed/route.ts']) {
    assert.match(fs.readFileSync(path.resolve(file), 'utf8'), /seedFloridaCounties\(/, `${file} must seed counties`)
  }
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'))
  assert.equal(pkg.scripts['db:seed:counties'], 'tsx scripts/seed-counties.ts')
})
