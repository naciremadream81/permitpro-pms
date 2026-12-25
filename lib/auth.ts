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
 * Claim one of the MAX_FAILED_LOGINS attempt slots for an account before its
 * password is checked. Returns false when the account does not exist, is
 * locked, or every slot is taken.
 *
 * The claim is a single conditional UPDATE. Postgres re-checks the WHERE
 * clause under the row lock, so however many requests arrive at once, at
 * most MAX_FAILED_LOGINS of them get a slot. A slot is released only by a
 * successful sign-in; a failed attempt keeps it.
 */
export async function reserveLoginAttempt(email: string): Promise<boolean> {
  const now = new Date()
  // An expired lock gives the account a fresh set of attempts.
  await prisma.user.updateMany({
    where: { email, lockedUntil: { lte: now } },
    data: { failedLogins: 0, lockedUntil: null },
  })
  const { count } = await prisma.user.updateMany({
    where: { email, lockedUntil: null, failedLogins: { lt: MAX_FAILED_LOGINS } },
    data: { failedLogins: { increment: 1 } },
  })
  return count === 1
}

/**
 * Authenticate a user with email and password.
 *
 * Each attempt must first claim a slot (reserveLoginAttempt), so an account
 * gets at most MAX_FAILED_LOGINS password checks, even from simultaneous
 * requests. Once they are used up the account locks for LOCKOUT_MS. State
 * lives in the database, so the limit holds across every server instance.
 * A successful sign-in resets the counter.
 *
 * @param email - User email
 * @param password - Plain text password
 * @returns User object if authenticated, null otherwise
 */
export async function authenticateUser(email: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { email },
  })

  if (!user) {
    // Same bcrypt cost as a wrong password, so timing does not reveal
    // which emails are registered.
    await verifyPassword(password, await dummyHash())
    return null
  }

  if (!(await reserveLoginAttempt(email))) {
    return null
  }

  const isValid = !!user.passwordHash && (await verifyPassword(password, user.passwordHash))
  if (!isValid) {
    await lockIfLimitReached(user.id)
    return null
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLogins: 0, lockedUntil: null },
  })

  // Return user without password hash or lockout bookkeeping
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash: _passwordHash, failedLogins: _failedLogins, lockedUntil: _lockedUntil, ...userWithoutPassword } = user
  return userWithoutPassword
}

/** Lock the account once every attempt slot has been spent on a failure. */
async function lockIfLimitReached(userId: string): Promise<void> {
  await prisma.user.updateMany({
    where: { id: userId, lockedUntil: null, failedLogins: { gte: MAX_FAILED_LOGINS } },
    data: { lockedUntil: new Date(Date.now() + LOCKOUT_MS) },
  })
}
