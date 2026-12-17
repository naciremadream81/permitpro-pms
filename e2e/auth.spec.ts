import { expect, test } from '@playwright/test'
import { USER, login } from './fixtures'

test.describe('authentication', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('protected page redirects to login with callbackUrl', async ({ page }) => {
    await page.goto('/permits')
    await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fpermits/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('wrong password shows an error and stays on login', async ({ page }) => {
    await page.goto('/login')
    await page.waitForLoadState('networkidle')
    await page.getByLabel('Email address').fill(USER.email)
    await page.getByLabel('Password').fill('definitely-wrong')
    await page.getByRole('button', { name: /sign in to permitpro/i }).click()
    await expect(page.getByRole('alert').filter({ hasText: /invalid email or password/i })).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })

  test('valid credentials land on the operations board', async ({ page }) => {
    await login(page, USER)
    await expect(page.getByRole('heading', { level: 1, name: 'Operations Board' })).toBeVisible()
  })

  for (const path of ['/privacy', '/terms', '/cookies', '/refund']) {
    test(`legal page ${path} is public`, async ({ page }) => {
      const res = await page.goto(path)
      expect(res?.status()).toBe(200)
      await expect(page).toHaveURL(new RegExp(`${path}$`))
    })
  }
})
