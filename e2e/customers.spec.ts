import { expect, test } from '@playwright/test'
import { uniqueTag } from './fixtures'

test('create a customer and find it in the list', async ({ page }) => {
  const name = `${uniqueTag()} Holdings`

  await page.goto('/customers/new')
  await page.getByLabel(/customer name/i).fill(name)
  await page.getByLabel(/contact/i).fill('Pat Tester')
  await page.getByLabel(/email/i).fill('pat.tester@example.com')
  await page.getByRole('button', { name: /create|save/i }).click()

  await expect(page).toHaveURL(/\/customers$/)

  // Case-insensitive search must find it (Postgres `contains` needs mode: 'insensitive').
  await page.goto(`/customers?search=${encodeURIComponent(name.toLowerCase())}`)
  const link = page.getByRole('link', { name })
  await expect(link).toBeVisible()

  await link.click()
  await expect(page).toHaveURL(/\/customers\/[^/]+$/)
  await expect(page.getByText(name).first()).toBeVisible()
})
