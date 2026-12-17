import { expect, type Page } from '@playwright/test'

/** Seeded by prisma/seed.ts — never present in production. */
export const ADMIN = { email: 'admin@permitco.com', password: 'admin123' }
export const USER = { email: 'user@permitco.com', password: 'user123' }

export async function login(page: Page, creds: { email: string; password: string }) {
  await page.goto('/login')
  // Wait for hydration: clicking before React attaches the submit handler (or
  // while the dev server is still compiling the auth route) yields MissingCSRF.
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Email address').fill(creds.email)
  await page.getByLabel('Password').fill(creds.password)
  await page.getByRole('button', { name: /sign in to permitpro/i }).click()
  await expect(page).toHaveURL(/\/dashboard/)
}

/** Unique suffix so parallel and repeated runs never collide on names. */
export function uniqueTag() {
  return `E2E ${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}
