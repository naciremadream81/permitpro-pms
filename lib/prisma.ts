/**
 * Prisma Client Singleton
 * 
 * This module provides a singleton instance of the Prisma Client to prevent
 * multiple instances in development (which can cause connection issues).
 * 
 * In production, this ensures efficient database connection pooling.
 */

import { Prisma, PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { databaseUrl, splitDatabaseUrl } from './database-url'

const { connectionString, schema } = splitDatabaseUrl(databaseUrl())

/** Postgres schema holding the app's tables (from DATABASE_URL `?schema=`). */
export const dbSchema = schema

/** A schema-qualified table name for raw SQL, e.g. sql`DELETE FROM ${table('Customer')}`. */
export function table(name: string): Prisma.Sql {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Invalid table name: ${name}`)
  return Prisma.raw(`"${schema}"."${name}"`)
}

// Global variable to store the Prisma Client instance
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Create a single Prisma Client instance, reusing it if it already exists
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg({ connectionString }, { schema }),
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  })

// In development, store the instance globally to prevent multiple instances
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
