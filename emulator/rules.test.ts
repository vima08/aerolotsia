import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { get, ref, remove, serverTimestamp, set, update, type Database } from 'firebase/database'
import { beforeEach, describe, expect, it } from 'vitest'
import { ROOM, useEmulator } from './env.ts'

const emulator = useEmulator()
const at = (db: Database, path = '') => ref(db, `rooms/${ROOM}/${path}`)

const meta = (hostUid = 'host', hostSession = 's1') => ({ hostUid, hostSession, hostOnline: true, schemaVersion: 1 })
const seat = (name = 'Аня') => ({ name, color: 0, online: true, joinedAt: 1 })
const node = (rev = 1) => ({ rev, json: '{}' })
const secret = (rev = 1, session = 's1') => ({ ...node(rev), session })

const read = (uid: string, path: string) => get(at(emulator.as(uid), path))
const write = (uid: string, path: string, value: unknown) => set(at(emulator.as(uid), path), value)

/** A running game of ann and bob; eve is signed in, but has no seat. */
beforeEach(() =>
  emulator.admin(async (db) => {
    await set(at(db), {
      meta: meta(),
      seats: { ann: seat(), bob: { ...seat('Боря'), color: 1 } },
      public: node(),
      private: { ann: node(), bob: node() },
      secret: secret(),
      intents: { ann: { i1: '{}' } },
    })
  }),
)

describe('reading', () => {
  it.each(['meta', 'seats', 'public'])('%s is open to everyone signed in', async (path) => {
    await assertSucceeds(read('eve', path))
    await assertFails(get(at(emulator.stranger(), path)))
  })

  it('a hand is visible to its player and the dealer only', async () => {
    await assertSucceeds(read('ann', 'private/ann'))
    await assertSucceeds(read('host', 'private/ann'))
    await assertFails(read('bob', 'private/ann'))
    await assertFails(read('eve', 'private/ann'))
    await assertFails(read('ann', 'private'))
  })

  it('the secret is visible to the dealer only', async () => {
    await assertSucceeds(read('host', 'secret'))
    await assertFails(read('ann', 'secret'))
    await assertFails(read('ann', 'secret/json'))
  })

  it('intents are visible to their player and the dealer only', async () => {
    await assertSucceeds(read('host', 'intents'))
    await assertSucceeds(read('ann', 'intents/ann'))
    await assertFails(read('bob', 'intents/ann'))
    await assertFails(read('ann', 'intents'))
  })

  it('rooms cannot be listed or read as a whole', async () => {
    for (const uid of ['host', 'ann']) {
      await assertFails(get(ref(emulator.as(uid), 'rooms')))
      await assertFails(get(ref(emulator.as(uid), '/')))
      await assertFails(read(uid, ''))
    }
  })
})

describe('the dealer', () => {
  it('cannot be replaced by another player', async () => {
    await assertFails(write('ann', 'meta', meta('ann')))
    await assertFails(write('ann', 'meta/hostUid', 'ann'))
    await assertFails(write('ann', 'meta/hostSession', 'mine'))
    await assertFails(write('ann', 'meta', null))
    await assertFails(write('host', 'meta/hostUid', 'ann'))
  })

  it('opens a room only in their own name and with a proper code', async () => {
    const db = emulator.as('ann')
    await assertSucceeds(set(ref(db, 'rooms/654321/meta'), meta('ann')))
    await assertFails(set(ref(db, 'rooms/111111/meta'), meta('bob')))
    await assertFails(set(ref(db, 'rooms/short/meta'), meta('ann')))
    await assertFails(set(ref(emulator.stranger(), 'rooms/222222/meta'), meta('ann')))
  })

  it('can hand the table over to another own session', async () => {
    await assertSucceeds(write('host', 'meta', meta('host', 's2')))
  })

  it('publishes one step as a whole', async () => {
    await assertSucceeds(
      update(at(emulator.as('host')), {
        secret: secret(2),
        public: node(2),
        'private/ann': node(2),
        'private/bob': null,
        'intents/ann/i1': null,
      }),
    )
  })

  it('loses the whole step after another session has taken over', async () => {
    await write('host', 'meta', meta('host', 's2'))
    await assertFails(update(at(emulator.as('host')), { secret: secret(2, 's1'), public: node(2) }))
    await emulator.admin(async (db) => {
      const stored: unknown = (await get(at(db, 'public/rev'))).val()
      expect(stored).toBe(1)
    })
  })

  it('cannot go back to an older revision', async () => {
    await assertSucceeds(write('host', 'secret', secret(5)))
    await assertSucceeds(write('host', 'secret', secret(5)))
    await assertFails(write('host', 'secret', secret(4)))
  })
})

describe('a player', () => {
  it('cannot write what only the dealer publishes', async () => {
    for (const path of ['public', 'private/ann', 'private/bob']) await assertFails(write('ann', path, node(2)))
    await assertFails(write('ann', 'secret', secret(2)))
  })

  it('controls their own seat only', async () => {
    await assertSucceeds(write('ann', 'seats/ann', { ...seat('Анна'), joinedAt: serverTimestamp() }))
    await assertSucceeds(write('ann', 'seats/ann/online', false))
    await assertFails(write('ann', 'seats/bob', seat()))
    await assertFails(remove(at(emulator.as('ann'), 'seats/bob')))
    await assertSucceeds(remove(at(emulator.as('ann'), 'seats/ann')))
    await assertSucceeds(write('host', 'seats/bob/color', 3))
    await assertSucceeds(remove(at(emulator.as('host'), 'seats/bob')))
  })

  it('cannot leave a broken seat', async () => {
    await assertFails(write('eve', 'seats/eve/online', false))
    await assertFails(write('ann', 'seats/ann', { ...seat(), name: '' }))
    await assertFails(write('ann', 'seats/ann', { ...seat(), name: 'x'.repeat(17) }))
    await assertFails(write('ann', 'seats/ann', { ...seat(), color: 5 }))
    await assertFails(write('ann', 'seats/ann', { ...seat(), color: 1.5 }))
    await assertFails(write('ann', 'seats/ann', { ...seat(), extra: true }))
    await assertFails(set(ref(emulator.as('ann'), 'rooms/999999/seats/ann'), seat()))
  })

  it('creates intents in their own name and cannot change or remove them', async () => {
    await assertSucceeds(write('ann', 'intents/ann/i2', '{}'))
    await assertFails(write('ann', 'intents/bob/i2', '{}'))
    await assertFails(write('ann', 'intents/ann/i1', '{"x":1}'))
    await assertFails(remove(at(emulator.as('ann'), 'intents/ann/i1')))
    await assertFails(write('ann', 'intents/ann/i3', { json: '{}' }))
    await assertFails(write('ann', 'intents/ann/i3', 'x'.repeat(4001)))
    await assertFails(write('eve', 'intents/eve/i1', '{}'))
  })

  it('cannot have intents forged by the dealer', async () => {
    await assertFails(write('host', 'intents/ann/i2', '{}'))
    await assertSucceeds(remove(at(emulator.as('host'), 'intents/ann/i1')))
  })
})

describe('asking for a lost seat', () => {
  it('is possible for anyone signed in, in their own name and for a real seat', async () => {
    await assertSucceeds(write('eve', 'claims/eve', 'ann'))
    await assertSucceeds(write('eve', 'claims/eve', null))
    await assertFails(write('eve', 'claims/bob', 'ann'))
    await assertFails(write('eve', 'claims/eve', 'nobody'))
    await assertFails(write('eve', 'claims/eve', 'ann/name'))
    await assertFails(set(at(emulator.stranger(), 'claims/eve'), 'ann'))
  })

  it('is visible to the asking device and the dealer, and only the dealer moves the seat', async () => {
    await write('eve', 'claims/eve', 'ann')
    await assertSucceeds(read('eve', 'claims/eve'))
    await assertSucceeds(read('host', 'claims'))
    await assertFails(read('ann', 'claims/eve'))
    await assertFails(read('eve', 'private/ann'))
    await assertFails(write('host', 'claims/eve', 'bob'))

    const move = {
      secret: secret(2),
      public: node(2),
      'private/ann': null,
      'private/eve': node(2),
      'seats/ann': null,
      'seats/eve': seat(),
      'claims/eve': null,
    }
    await assertFails(update(at(emulator.as('eve')), move))
    await assertSucceeds(update(at(emulator.as('host')), move))
    await assertSucceeds(read('eve', 'private/eve'))
    await assertFails(read('ann', 'private/eve'))
  })
})
