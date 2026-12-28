import { expect, it, vi } from 'vitest'
import type { Action, MapId, Seed } from '../engine/index.ts'
import { chooseAction } from '../engine/testing/bot.ts'
import { createRng, randomInt } from '../engine/rng.ts'
import { readPrivateSnapshot, readPublicView } from '../net/schema.ts'
import { createBrowser } from '../net/testing/browser.ts'
import type { Versioned } from '../net/transport.ts'
import { createDealer, type Dealer } from './dealer.ts'
import { engines } from './engines.ts'

const CODE = '123456'
const SESSION = 's1'

/** Bots play a whole game while the table and the phones keep reloading at random moments. */
async function playWithReloads(seed: Seed, uids: string[], map: MapId) {
  const engine = engines[map]
  const rng = createRng(seed)
  const chance = (percent: number) => randomInt(rng, 100) < percent
  const browser = createBrowser()
  const { transport } = browser.tab('table')
  await transport.createRoom(CODE, SESSION)
  const errors: unknown[] = []
  const openTable = (): Dealer =>
    createDealer({
      room: transport.hostRoom(CODE),
      session: SESSION,
      newSeed: () => seed,
      onChange: () => undefined,
      onError: (error) => errors.push(error),
    })
  const openPhone = (uid: string) => {
    const room = browser.tab(uid).transport.playerRoom(CODE)
    const seen: { own: Versioned | null; table: Versioned | null } = { own: null, table: null }
    const stop = [room.watchPrivate((node) => (seen.own = node)), room.watchPublic((node) => (seen.table = node))]
    return { room, seen, close: () => stop.forEach((unsubscribe) => unsubscribe()) }
  }

  let dealer = openTable()
  let reloads = 0
  const reloadTable = () => {
    dealer.close()
    dealer = openTable()
    reloads++
  }
  const phones = new Map(uids.map((uid) => [uid, openPhone(uid)]))
  const phoneOf = (uid: string) => phones.get(uid) ?? expect.fail(`No phone of ${uid}`)
  const reloadPhone = (uid: string) => {
    const old = phoneOf(uid)
    old.close()
    const phone = openPhone(uid)
    phones.set(uid, phone)
    reloads++
    return { before: old.seen.own, after: phone.seen.own }
  }

  for (const [color, uid] of uids.entries()) {
    await phoneOf(uid).room.takeSeat({ name: uid, color })
    await new Promise((resolve) => setTimeout(resolve, 2))
  }
  await vi.waitFor(async () => {
    await dealer.startGame(map)
    expect(phoneOf(uids[0] ?? '').seen.own).not.toBeNull()
  })
  errors.length = 0 // The first attempts may come before every seat is known.

  const accepted: { uid: string; action: Action }[] = []
  for (let step = 0; ; step++) {
    const rev = accepted.length + 1
    await vi.waitFor(() => {
      for (const { seen } of phones.values()) expect([seen.own?.rev, seen.table?.rev]).toEqual([rev, rev])
    }, { interval: 1 })
    const table = readPublicView(phoneOf(uids[0] ?? '').seen.table?.json ?? null) ?? expect.fail('No public view')
    if (table.phase === 'finished') break

    const idle = uids[randomInt(rng, uids.length)] ?? ''
    if (chance(20)) {
      const { before, after } = reloadPhone(idle)
      expect(after).toEqual(before)
    }

    const uid = table.turn?.playerId ?? uids[step % uids.length] ?? ''
    const own = readPrivateSnapshot(phoneOf(uid).seen.own?.json ?? null) ?? expect.fail('No private view')
    const action = chooseAction(table, own.view, rng)
    if (chance(20)) reloadTable()
    const intentId = `intent-${step}`
    const sent = phoneOf(uid).room.sendIntent({ intentId, expectedRev: rev, action })
    // Reload in the same tick, one microtask later, or after the step has already been published.
    if (chance(30)) reloadTable()
    if (chance(30)) await Promise.resolve().then(reloadTable)
    if (chance(20)) reloadPhone(uid)
    await sent
    if (chance(30)) reloadTable()
    await vi.waitFor(() => {
      expect(readPrivateSnapshot(phoneOf(uid).seen.own?.json ?? null)?.reply).toEqual({ intentId, refusal: null })
    }, { interval: 1 })
    accepted.push({ uid, action })
  }
  await dealer.settled()
  dealer.close()

  // The same moves without any reload must lead to exactly the same game.
  let state = engine.createGame({ playerIds: uids, seed })
  for (const { uid, action } of accepted) {
    const result = engine.applyAction(state, uid, action)
    if (!result.ok) throw new Error(result.reason)
    state = result.state
  }
  for (const [uid, { seen }] of phones) {
    expect(readPublicView(seen.table?.json ?? null)).toEqual(engine.publicView(state))
    expect(readPrivateSnapshot(seen.own?.json ?? null)?.view).toEqual(engine.privateView(state, uid))
  }
  expect(errors).toEqual([])
  return { moves: accepted.length, reloads }
}

it.each([
  [1, 2, 'small'],
  [2, 3, 'small'],
  [3, 2, 'small'],
  [4, 3, 'small'],
  [5, 2, 'full'],
  [6, 5, 'full'],
] as const)('no move is lost or repeated by reloads, game %i: %i players, %s map', { timeout: 30_000 }, async (game, players, map) => {
  const uids = ['ann', 'bob', 'cid', 'dan', 'eve'].slice(0, players)
  const { moves, reloads } = await playWithReloads([game, 7, 7, 7], uids, map)
  expect(moves).toBeGreaterThan(30)
  expect(reloads).toBeGreaterThan(30)
})
