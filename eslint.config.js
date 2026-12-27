import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const outsideWorld = ['react', 'react-dom', 'react-dom/*', 'firebase', 'firebase/*']
const appLayers = ['**/net/**', '**/host/**', '**/table/**', '**/hand/**', '**/shared/**']

export default defineConfig([
  globalIgnores(['dist', 'dist-emulator', 'playwright-report', 'test-results']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: { globals: globals.browser },
  },
  {
    // Phones must not download the dealer, the table or its art.
    files: ['src/hand/**/*.{ts,tsx}', 'src/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['**/table/**', '**/host/**'] }],
    },
  },
  {
    // The rules engine stays pure and deterministic.
    files: ['src/engine/**/*.ts', 'src/content/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [...outsideWorld, ...appLayers] }],
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'navigator',
        'crypto',
        'fetch',
        'localStorage',
        'sessionStorage',
        'setTimeout',
        'setInterval',
        'performance',
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[object.name='Math'][property.name='random']",
          message: 'Use the seeded generator stored in the game state.',
        },
        {
          selector: "Identifier[name='Date']",
          message: 'The engine must not depend on the clock.',
        },
      ],
    },
  },
])
