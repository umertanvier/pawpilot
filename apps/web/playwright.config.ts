import { defineConfig, devices } from '@playwright/test';

/**
 * Web end-to-end tests against the production build. Run via e2e/run.sh, which provides a
 * throwaway database and a Supabase Auth/Storage test double (e2e/mock-supabase.mjs).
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
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? '',
      APP_BASE_URL: `http://localhost:${PORT}`,
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
      SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY ?? '',
      RATE_LIMIT_MULTIPLIER: process.env.RATE_LIMIT_MULTIPLIER ?? '1',
      OPENAI_API_KEY: process.env.OPENAI_API_KEY ?? '',
      OPENAI_BASE_URL: process.env.OPENAI_BASE_URL ?? '',
      EXPO_PUSH_URL: process.env.EXPO_PUSH_URL ?? '',
      RESEND_BASE_URL: process.env.RESEND_BASE_URL ?? '',
      RESEND_API_KEY: process.env.RESEND_API_KEY ?? '',
      EMAIL_FROM: process.env.EMAIL_FROM ?? '',
      CRON_SECRET: process.env.CRON_SECRET ?? '',
    },
  },
});
