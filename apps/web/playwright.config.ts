import { defineConfig, devices } from '@playwright/test';

/**
 * Web end-to-end tests. Runs the production build. DATABASE_URL may point at a local test
 * database (see e2e/run.sh). Supabase Auth is intentionally NOT configured here, so signed-in
 * journeys are covered by API integration tests until a Supabase dev project is connected.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: false,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `pnpm exec next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/v1/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { DATABASE_URL: process.env.DATABASE_URL ?? '', APP_BASE_URL: `http://localhost:${PORT}` },
  },
});
