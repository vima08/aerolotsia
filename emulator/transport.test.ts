import { get, goOffline, goOnline, ref, set } from 'firebase/database'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { createRng } from '../src/engine/rng.ts'
import { chooseAction } from '../src/engine/testing/bot.ts'
import { createDealer, type TableSnapshot } from '../src/host/dealer.ts'
import { createFirebaseTransport } from '../src/net/firebaseTransport.ts'
import { readPrivateSnapshot, readPublicView } from '../src/net/schema.ts'
import type { Seats, Versioned } from '../src/net/transport.ts'
import { ROOM, useEmulator } from './env.ts'

const emulator = useEmulator()

function openTable(session = 's1') {
  const room = createFirebaseTransport(emulator.as('host'), 'host').hostRoom(ROOM)
  const errors: unknown[] = []
  const seen: { table?: TableSnapshot } = {}
  const dealer = createDealer({
    room,
    session,
    newSeed: () => [1, 2, 3, 4],
    botPause: 0,
    onChange: (table) => (seen.table = table),
    onError: (error) => errors.push(error),
  })
  onTestFinished(() => dealer.close())
  return { room, dealer, errors, seen }
}

async function sitDown(uid: string, color: number) {
  const db = emulator.as(uid)
  const room = createFirebaseTransport(db, uid).playerRoom(ROOM)
  const nodes: { public: Versioned | null; private: Versioned | null } = { public: null, private: null }
  onTestFinished(room.watchPublic((node) => (nodes.public = node)))
  onTestFinished(room.watchPrivate((node) => (nodes.private = node)))
  await room.takeSeat({ name: uid, color })
  return {
    uid,
    db,
    room,
    view: () => ({
      rev: nodes.private?.rev ?? 0,
      synced: nodes.public?.rev === nodes.private?.rev,
      game: readPublicView(nodes.public?.json ?? null),
      own: readPrivateSnapshot(nodes.private?.json ?? null),
    }),
  }
}

async function startGame() {
  const transport = createFirebaseTransport(emulator.as('host'), 'host')
  expect(await transport.createRoom(ROOM, 's1')).toBe(true)
  const table = openTable()
  const phones = [await sitDown('ann', 0), await sitDown('bob', 1)]
  await vi.waitFor(() => expect(Object.keys(table.seen.table?.seats ?? {})).toHaveLength(2))
  await table.dealer.startGame('small')
  await vi.waitFor(() => expect(phones.every((phone) => phone.view().own)).toBe(true))
  return { table, phones }
}

describe('Firebase transport under the real rules', () => {
  it('does not open a room twice', async () => {
    const transport = createFirebaseTransport(emulator.as('host'), 'host')
    expect(await transport.createRoom(ROOM, 's1')).toBe(true)
    expect(await transport.createRoom(ROOM, 's2')).toBe(false)
  })

  it('lets the table seat a bot and play for it', async () => {
    const transport = createFirebaseTransport(emulator.as('host'), 'host')
    expect(await transport.createRoom(ROOM, 's1')).toBe(true)
    const table = openTable()
    const ann = await sitDown('ann', 0)
    await table.room.addSeat('bot-medium-0', { name: 'Бот Штурман', color: 1 })
    await vi.waitFor(() => expect(Object.keys(table.seen.table?.seats ?? {})).toHaveLength(2))
    await table.dealer.startGame('small')
    await vi.waitFor(() => expect(table.seen.table?.game?.players.find(({ id }) => id === 'bot-medium-0')?.choosingContracts).toBe(false))
    await vi.waitFor(() => expect(ann.view().rev).toBe(2))
    expect(table.errors).toEqual([])
  })

  it('carries a whole game to the score', { timeout: 40_000 }, async () => {
    const { table, phones } = await startGame()
    const rng = createRng([5, 6, 7, 8])
    /** Phones hear about a step before the dealer's own write is acknowledged, so wait for all of them. */
    const everyoneAt = (rev: number) =>
      vi.waitFor(
        () => {
          expect(table.seen.table?.rev).toBe(rev)
          for (const phone of phones) expect(phone.view()).toMatchObject({ rev, synced: true })
        },
        { interval: 5 },
      )

    let rev = 1
    await everyoneAt(rev)
    while (table.seen.table?.game?.phase !== 'finished') {
      expect(rev).toBeLessThan(200)
      const mover = phones.find((phone) => {
        const { game, own } = phone.view()
        return own?.view.offer ?? game?.turn?.playerId === phone.uid
      })
      const { game, own } = mover?.view() ?? {}
      if (!mover || !game || !own) throw new Error('Nobody can move')
      const intentId = `step-${rev}`
      await mover.room.sendIntent({ intentId, expectedRev: rev, action: chooseAction(game, own.view, rng) })
      rev += 1
      await everyoneAt(rev)
      expect(mover.view().own?.reply).toEqual({ intentId, refusal: null })
    }

    expect(table.errors).toEqual([])
    await vi.waitFor(() => {
      for (const phone of phones) expect(phone.view().game).toEqual(table.seen.table?.game)
    })
    expect(table.seen.table?.game?.result?.winners.length).toBeGreaterThan(0)
    await emulator.admin(async (db) => {
      expect((await get(ref(db, `rooms/${ROOM}/intents`))).exists()).toBe(false)
    })
  })

  it('restores the game from the secret and takes the table over', async () => {
    const { table, phones } = await startGame()
    const before = table.seen.table
    await table.room.claim('s2')
    const second = openTable('s2')
    await second.dealer.settled()
    await vi.waitFor(() => expect(second.seen.table).toEqual({ ...before, events: [] }))

    const [ann] = phones
    const keep = ann?.view().own?.view.offer?.contracts ?? []
    await ann?.room.sendIntent({ intentId: 'x', expectedRev: 1, action: { type: 'chooseContracts', keep } })
    await vi.waitFor(() => expect(ann?.view().own?.reply).toEqual({ intentId: 'x', refusal: null }))
    expect(second.seen.table?.rev).toBe(2)
    expect([...table.errors, ...second.errors]).toEqual([])
  })

  it('does not report an intent that is already waiting for the table as lost', async () => {
    const { table, phones } = await startGame()
    const [ann] = phones
    if (!ann) throw new Error('No player')
    table.dealer.close()
    const intent = { intentId: 'x', expectedRev: 1, action: { type: 'chooseContracts' as const, keep: ann.view().own?.view.offer?.contracts ?? [] } }
    await ann.room.sendIntent(intent)
    // The same write again, as Firebase does when the connection drops before the confirmation.
    await ann.room.sendIntent(intent)
    await expect(ann.room.sendIntent({ ...intent, expectedRev: 2 })).rejects.toThrow(/permission.denied/i)
  })

  it('tells a displaced table that it no longer deals', async () => {
    const { table } = await startGame()
    await table.room.claim('s2')
    const secret = { rev: 9, json: '{}' }
    expect(await table.room.publish('s1', { secret, private: {} })).toBe(false)
    expect((await table.room.readSecret())?.rev).toBe(1)
  })

  it('marks a player offline when the connection drops and online when it returns', async () => {
    const { phones } = await startGame()
    const [ann, bob] = phones
    if (!ann || !bob) throw new Error('No players')
    let seats: Seats = {}
    onTestFinished(bob.room.watchSeats((value) => (seats = value)))
    onTestFinished(ann.room.stayOnline())
    await new Promise((resolve) => setTimeout(resolve, 200))

    goOffline(ann.db)
    await vi.waitFor(() => expect(seats.ann?.online).toBe(false))
    goOnline(ann.db)
    await vi.waitFor(() => expect(seats.ann?.online).toBe(true), { timeout: 5000 })
  })

  it('stays online when another tab of the same player closes', async () => {
    const { phones } = await startGame()
    const [ann] = phones
    if (!ann) throw new Error('No player')
    let online: boolean | undefined
    onTestFinished(ann.room.watchSeats((seats) => (online = seats.ann?.online)))
    onTestFinished(ann.room.stayOnline())
    await new Promise((resolve) => setTimeout(resolve, 200))
    await set(ref(emulator.as('ann'), `rooms/${ROOM}/seats/ann/online`), false)
    await vi.waitFor(() => expect(online).toBe(true))
  })
})
