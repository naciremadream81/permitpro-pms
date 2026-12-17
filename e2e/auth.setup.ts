import { test as setup } from '@playwright/test'
import { ADMIN, login } from './fixtures'

setup('sign in as admin and save session', async ({ page }) => {
  await login(page, ADMIN)
  await page.context().storageState({ path: 'e2e/.auth/admin.json' })
})
