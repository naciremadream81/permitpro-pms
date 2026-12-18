import { expect, test } from '@playwright/test'
import { uniqueTag } from './fixtures'

test('create a permit package end to end', async ({ page }) => {
  const tag = uniqueTag()
  const projectName = `${tag} Office Renovation`

  await page.goto('/permits/new')
  await page.getByLabel(/customer name/i).fill(`${tag} Development LLC`)

  const contractor = page.getByLabel(/contractor/i)
  // Contractors load client-side; wait for a real option before choosing one.
  await expect(contractor.locator('option')).not.toHaveCount(1)
  await contractor.selectOption({ index: 1 })

  await page.getByLabel(/project name/i).fill(projectName)
  await page.getByLabel(/project address/i).fill('123 Main Street, Tampa, FL 33602')
  await page.getByLabel(/permit type/i).selectOption('Electrical')
  await page.getByLabel(/^county/i).selectOption('Hillsborough')
  await page.getByText('View checklist', { exact: true }).click()
  await expect(page.getByText(/Electrical Plans \/ Diagram/)).toBeVisible()
  await page.getByRole('button', { name: 'Create Permit' }).click()

  await expect(page).toHaveURL(/\/permits\/[^/]+$/, { timeout: 20_000 })
  await expect(page.getByText(projectName).first()).toBeVisible()
  await page.getByRole('tab', { name: /Checklist/ }).click()
  await expect(page.getByText('Electrical Plans / Diagram', { exact: true }).filter({ visible: true })).toBeVisible()

  // The new package is listed on the permits index.
  await page.goto(`/permits?search=${encodeURIComponent(tag)}`)
  await expect(page.getByText(projectName).first()).toBeVisible()
})
