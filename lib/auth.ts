/**
 * Authentication Utilities
 * 
 * This module provides authentication helper functions for NextAuth,
 * including password hashing and verification.
 */

import bcrypt from 'bcryptjs'
import { prisma } from './prisma'

/**
 * Hash a password using bcrypt
 * @param password - Plain text password
 * @returns Hashed password
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10)
}

/**
 * Verify a password against a hash
 * @param password - Plain text password
 * @param hash - Hashed password
 * @returns True if password matches
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

/** Consecutive failed sign-ins that trigger a lockout. */
export const MAX_FAILED_LOGINS = 5
/** How long a locked account refuses sign-in. */
export const LOCKOUT_MS = 15 * 60 * 1000

/**
 * Hash compared against when the email has no account, so a missing account
 * costs the same bcrypt time as a wrong password and response timing does not
 * reveal which emails are registered. Computed once, lazily.
 */
let dummyHashPromise: Promise<string> | undefined
function dummyHash(): Promise<string> {
  dummyHashPromise ??= bcrypt.hash('permitpro-timing-equalizer', 10)
  return dummyHashPromise
}

/**
 * Authenticate a user with email and password.
 *
 * Locks the account for LOCKOUT_MS after MAX_FAILED_LOGINS consecutive
 * failures. State lives in the database, so the limit holds across every
 * server instance. A successful sign-in resets the counter.
 *
 * @param email - User email
 * @param password - Plain text password
 * @returns User object if authenticated, null otherwise
 */
export async function authenticateUser(email: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { email },
  })

  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    return null
  }

  const isValid = await verifyPassword(password, user?.passwordHash || (await dummyHash()))
  if (!user || !user.passwordHash || !isValid) {
    if (user) {
      await recordFailedLogin(user.id)
    }
    return null
  }

  if (user.failedLogins > 0 || user.lockedUntil) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null },
    })
  }

  // Return user without password hash or lockout bookkeeping
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash: _passwordHash, failedLogins: _failedLogins, lockedUntil: _lockedUntil, ...userWithoutPassword } = user
  return userWithoutPassword
}

/**
 * Count a failed sign-in and lock the account once the limit is reached.
 * The increment is atomic, so concurrent guesses cannot slip past the limit.
 */
async function recordFailedLogin(userId: string): Promise<void> {
  const { failedLogins } = await prisma.user.update({
    where: { id: userId },
    data: { failedLogins: { increment: 1 } },
    select: { failedLogins: true },
  })
  if (failedLogins >= MAX_FAILED_LOGINS) {
    await prisma.user.update({
      where: { id: userId },
      data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCKOUT_MS) },
    })
  }
}
