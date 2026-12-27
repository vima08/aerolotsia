import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://localhost:4174/aerolotsia/'

/** The network game against the emulators: every device is a separate browser context. */
export default defineConfig({
  testDir: './emulator',
  testMatch: '**/*.spec.ts',
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { ...devices['Desktop Chrome'], baseURL, trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run preview -- --outDir dist-emulator --port 4174 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
})
