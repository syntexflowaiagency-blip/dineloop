import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 150_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3105',
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- -p 3105',
    url: 'http://127.0.0.1:3105/api/state',
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: '1',
      // Keep the browser suite on the demo adapter even when `.env.local`
      // points the app at the live Supabase project.
      DATA_ADAPTER: 'local',
      TF_DEMO_AUTH: 'off',
    },
  },
});
