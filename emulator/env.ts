import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import type { Database } from 'firebase/database'
import { afterAll, beforeAll, beforeEach } from 'vitest'

export const ROOM = '123456'
const PROJECT = 'demo-aerolotsia'

/** Real rules on the emulator, with an empty database before each test. */
export function useEmulator() {
  let env: RulesTestEnvironment
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: PROJECT,
      database: { host: '127.0.0.1', port: 9000, rules: readFileSync('database.rules.json', 'utf8') },
    })
  })
  beforeEach(() => env.clearDatabase())
  afterAll(() => env.cleanup())

  const modular = (database: unknown) => database as Database
  return {
    as: (uid: string) => modular(env.authenticatedContext(uid).database()),
    stranger: () => modular(env.unauthenticatedContext().database()),
    async admin(work: (db: Database) => Promise<void>) {
      await env.withSecurityRulesDisabled((context) => work(modular(context.database())))
    },
  }
}
