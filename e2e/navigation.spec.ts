import { expect, test } from '@playwright/test'

const PAGES: Array<[path: string, heading: string]> = [
  ['/dashboard', 'Operations Board'],
  ['/permits', 'Permits'],
  ['/customers', 'Customers'],
  ['/contractors', 'Contractors'],
  ['/review-queue', 'Review Queue'],
  ['/reports', 'Reports'],
  ['/admin/counties', 'Counties'],
]

for (const [path, heading] of PAGES) {
  test(`${path} renders for a signed-in admin`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))

    const res = await page.goto(path)
    expect(res?.status(), `HTTP status for ${path}`).toBeLessThan(400)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    expect(errors, `uncaught page errors on ${path}`).toEqual([])
  })
}
