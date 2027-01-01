import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// GitHub Pages serves the project site from /<repo>/.
export default defineConfig({
  base: '/aerolotsia/',
  plugins: [react()],
  // The table runs on TVs, whose browsers stay years behind. This covers syntax and CSS;
  // `lib` in tsconfig.app.json guards the built-in methods.
  build: { target: ['chrome103', 'edge103', 'firefox114', 'safari16.4'] },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
})
