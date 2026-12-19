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

  // Documents uploads must be linked before they count. No provider calls in CI.
  await page.getByRole('tab', { name: /Documents/ }).click()
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Upload document' })
  await dialog.getByLabel('File', { exact: true }).setInputFiles({
    name: 'Electrical Plans Diagram.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n% Synthetic attachment for CI\n%%EOF'),
  })
  const upload = dialog.getByRole('button', { name: 'Upload', exact: true })
  await expect(upload).toBeDisabled()
  await dialog.getByRole('button', { name: /Use suggested match/ }).click()
  await upload.click()
  await expect(page.getByRole('row').filter({ hasText: 'Electrical Plans Diagram.pdf' }))
    .toContainText('Electrical Plans / Diagram')
  await page.getByRole('tab', { name: /AI check/ }).click()
  await expect(page.getByText(/1 of \d+ required attachments found in storage/)).toBeVisible()
  await expect(page.getByText('Awaiting review', { exact: true })).toBeVisible()
  await expect(page.getByText('Missing', { exact: true }).first()).toBeVisible()

  // The new package is listed on the permits index.
  await page.goto(`/permits?search=${encodeURIComponent(tag)}`)
  await expect(page.getByText(projectName).first()).toBeVisible()
})
