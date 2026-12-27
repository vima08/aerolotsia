import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://localhost:4173/aerolotsia/'
const isCI = Boolean(process.env.CI)

// Runs against the production build, so `npm run build` must come first.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  // Browsers without a window draw the drifting clouds on the processor, so only some tests move.
  use: { baseURL, trace: 'on-first-retry', contextOptions: { reducedMotion: 'reduce' } },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } } },
  ],
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
})
