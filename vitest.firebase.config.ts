import { defineConfig } from 'vitest/config'

// Runs inside `firebase emulators:exec`. Files share one database, so they go one by one.
export default defineConfig({
  test: {
    include: ['emulator/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
  },
})
