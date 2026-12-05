import { defineConfig, devices }
  from '@playwright/test'

export default defineConfig({
  testDir:    './tests',
  timeout:    30_000,
  retries:    process.env.CI ? 2 : 0,
  // Retry failed tests twice in CI only
  workers:    process.env.CI ? 2 : 1,
  reporter: [
    ['html', { outputFolder: 'playwright-report' }],
    ['list'],
    // GitHub Actions annotation reporter:
    ...(process.env.CI
      ? [['github'] as any]
      : []),
  ],

  use: {
    baseURL:       process.env.TEST_BASE_URL
                   ?? 'http://localhost:3000',
    screenshot:    'only-on-failure',
    video:         'retain-on-failure',
    trace:         'retain-on-failure',
    // Save screenshots/video only when
    // tests fail — saves storage
  },

  projects: [
    {
      name: 'chromium',
      use:  { ...devices['Desktop Chrome'] },
    },
  ],

  // Start dev server automatically
  // when running locally:
  webServer: process.env.CI ? undefined : {
    command: 'npm run dev:web',
    url:     'http://localhost:3000',
    reuseExistingServer: true,
  },
})