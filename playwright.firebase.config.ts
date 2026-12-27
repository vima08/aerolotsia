import { defineConfig, devices } from '@playwright/test'

/** Safari runs on WebKit; CI plays the same game there with `E2E_BROWSER=webkit`. */
const device = process.env.E2E_BROWSER === 'webkit' ? devices['Desktop Safari'] : devices['Desktop Chrome']

const baseURL = 'http://localhost:4174/aerolotsia/'

/** The network game against the emulators: every device is a separate browser context. */
export default defineConfig({
  testDir: './emulator',
  testMatch: '**/*.spec.ts',
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  // Browsers without a window draw the drifting clouds on the processor, so only some tests move.
  use: { ...device, baseURL, trace: 'retain-on-failure', contextOptions: { reducedMotion: 'reduce' } },
  webServer: {
    command: 'npm run preview -- --outDir dist-emulator --port 4174 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
})
