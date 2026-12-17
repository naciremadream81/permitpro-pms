import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests for PermitPro.
 *
 * Needs a migrated and seeded Postgres (`npm run db:seed`) reachable through
 * DATABASE_URL. Locally the dev server is started for you; with CI=1 the suite
 * runs the standalone production server, so run `npm run build` first.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100)
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`
const isCI = !!process.env.CI

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 2 : undefined,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: 'e2e/.auth/admin.json' },
      dependencies: ['setup'],
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        // next.config sets output: 'standalone', so CI runs the standalone
        // server (as the Dockerfile does) with its static assets copied in.
        command: isCI
          ? `cp -r .next/static .next/standalone/.next/ && node .next/standalone/server.js`
          : `npx next dev -p ${PORT}`,
        url: `${baseURL}/login`,
        reuseExistingServer: !isCI,
        timeout: 180_000,
        env: {
          AUTH_SECRET: process.env.AUTH_SECRET ?? 'e2e-only-secret-not-for-production',
          NEXTAUTH_URL: baseURL,
          NEXT_TELEMETRY_DISABLED: '1',
          PORT: String(PORT),
          HOSTNAME: '0.0.0.0',
        },
      },
})
