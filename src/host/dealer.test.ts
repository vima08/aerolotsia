import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { chooseBotAction } from '../bots/bot.ts'
import type { Action } from '../engine/index.ts'
import { readPrivateSnapshot, readPublicView, readSecretRecord, type PrivateSnapshot } from '../net/schema.ts'
import { createBrowser } from '../net/testing/browser.ts'
import type { Versioned } from '../net/transport.ts'
import { createDealer, type Dealer, type TableSnapshot } from './dealer.ts'

vi.mock('../bots/bot.ts', { spy: true })

const CODE = '123456'

async function openTable(browser = createBrowser(), session = 's1') {
  const { transport } = browser.tab('table')
  await transport.createRoom(CODE, session)
  const room = transport.hostRoom(CODE)
  const errors: unknown[] = []
  let snapshot: TableSnapshot | undefined
  const deal = (as = session): Dealer =>
    createDealer({
      room,
      session: as,
      newSeed: () => [1, 2, 3, 4],
      botPause: 0,
      onChange: (next) => (snapshot = next),
      onError: (error) => errors.push(error),
    })
  const dealer = deal()
  await dealer.settled()
  return {
    browser,
    room,
    dealer,
    deal,
    errors,
    get table() {
      if (!snapshot) throw new Error('No snapshot yet')
      return snapshot
    },
  }
}

type Table = Awaited<ReturnType<typeof openTable>>

let intents = 0

/** A phone that shares the browser with the table. */
async function sitDown({ browser }: Table, uid: string, color = 0) {
  const room = browser.tab(uid).transport.playerRoom(CODE)
  let node: Versioned | null = null
  let table: Versioned | null = null
  room.watchPrivate((value) => (node = value))
  room.watchPublic((value) => (table = value))
  await room.takeSeat({ name: uid, color })
  // `joinedAt` has millisecond precision, and the order of seats matters here.
  await new Promise((resolve) => setTimeout(resolve, 2))

  const snapshot = (): PrivateSnapshot => {
    const value = readPrivateSnapshot(node?.json ?? null)
    if (!value) throw new Error(`${uid} has no private view`)
    return value
  }
  const send = async (action: Action, expectedRev = node?.rev ?? 0, intentId = `intent-${intents++}`) => {
    await room.sendIntent({ intentId, expectedRev, action })
    return vi.waitFor(() => {
      const { reply } = snapshot()
      if (reply?.intentId !== intentId) throw new Error('No reply yet')
      return reply.refusal
    })
  }
  return {
    uid,
    room,
    send,
    snapshot,
    get rev() {
      return node?.rev ?? 0
    },
    get node() {
      return node
    },
    get publicView() {
      return readPublicView(table?.json ?? null)
    },
  }
}

async function startedTable() {
  const table = await openTable()
  const ann = await sitDown(table, 'ann', 0)
  const bob = await sitDown(table, 'bob', 1)
  await vi.waitFor(() => expect(Object.keys(table.table.seats)).toHaveLength(2))
  await table.dealer.startGame('small')
  await vi.waitFor(() => expect([ann.rev, bob.rev]).toEqual([1, 1]))
  return { table, ann, bob }
}

async function playingTable() {
  const setup = await startedTable()
  for (const phone of [setup.ann, setup.bob]) {
    const keep = phone.snapshot().view.offer?.contracts ?? []
    expect(await phone.send({ type: 'chooseContracts', keep })).toBeNull()
  }
  await vi.waitFor(() => expect([setup.ann.rev, setup.bob.rev]).toEqual([3, 3]))
  const mover = setup.table.table.game?.turn?.playerId === 'ann' ? setup.ann : setup.bob
  const other = mover === setup.ann ? setup.bob : setup.ann
  return { ...setup, mover, other }
}

describe('starting a game', () => {
  it('seats players in the order they joined', async () => {
    const { table, ann } = await startedTable()
    expect(table.table.game?.players.map(({ id }) => id)).toEqual(['ann', 'bob'])
    expect(ann.publicView).toEqual(table.table.game)
    expect(ann.snapshot().view.offer?.contracts).toHaveLength(3)
  })

  it('reports an error instead of starting with one player', async () => {
    const table = await openTable()
    await sitDown(table, 'ann')
    await vi.waitFor(() => expect(Object.keys(table.table.seats)).toHaveLength(1))
    await table.dealer.startGame('small')
    expect(table.errors).toHaveLength(1)
    expect(table.table.game).toBeNull()
  })

  it('does not replace a running game', async () => {
    const { table } = await startedTable()
    await table.dealer.startGame('small')
    expect(table.table.rev).toBe(1)
  })

  it('plays the full map with five players, and the small one never', async () => {
    const table = await openTable()
    const phones: Awaited<ReturnType<typeof sitDown>>[] = []
    for (const [color, uid] of ['ann', 'bob', 'cid', 'dan', 'eve'].entries()) phones.push(await sitDown(table, uid, color))
    await vi.waitFor(() => expect(Object.keys(table.table.seats)).toHaveLength(5))
    await table.dealer.startGame('small')
    expect(table.errors).toHaveLength(1)

    await table.dealer.startGame('full')
    expect(table.table.game).toMatchObject({ map: 'full', rounds: 9 })
    await vi.waitFor(() => expect(phones.map(({ publicView }) => publicView?.map)).toEqual(Array(5).fill('full')))
    expect(Object.keys(phones[4]?.snapshot().view.options.routes ?? {})).toHaveLength(35)
  })

  it('gives two players with the same company different ones', async () => {
    const table = await openTable()
    await sitDown(table, 'ann', 2)
    await sitDown(table, 'bob', 2)
    await sitDown(table, 'cid', 2)
    await vi.waitFor(() => {
      const { ann, bob, cid } = table.table.seats
      expect([ann?.color, bob?.color, cid?.color]).toEqual([2, 0, 1])
    })
  })
})

describe('intents', () => {
  it('lets both players choose starting contracts from the same revision', async () => {
    const { table, ann, bob } = await startedTable()
    const choices = [ann, bob].map((phone) =>
      phone.send({ type: 'chooseContracts', keep: phone.snapshot().view.offer?.contracts ?? [] }, 1),
    )
    expect(await Promise.all(choices)).toEqual([null, null])
    expect(table.table.game?.phase).toBe('playing')
  })

  it('moves the game forward for everyone at once', async () => {
    const { table, mover, other } = await playingTable()
    expect(await mover.send({ type: 'loadBlind' })).toBeNull()
    await vi.waitFor(() => expect([mover.rev, other.rev]).toEqual([4, 4]))
    expect(mover.snapshot().view.hand).toHaveLength(7)
    expect(table.table.events.map(({ type }) => type)).toEqual(['blindLoaded'])
  })

  it('refuses a broken rule without a new revision and explains why', async () => {
    const { table, other } = await playingTable()
    expect(await other.send({ type: 'loadBlind' })).toBe('not-your-turn')
    expect([table.table.rev, other.rev]).toEqual([3, 3])
  })

  it('refuses stale and future intents', async () => {
    const { mover } = await playingTable()
    expect(await mover.send({ type: 'loadBlind' }, 3)).toBeNull()
    await vi.waitFor(() => expect(mover.rev).toBe(4))
    expect(await mover.send({ type: 'loadBlind' }, 3)).toBe('stale')
    expect(await mover.send({ type: 'loadBlind' }, 99)).toBe('stale')
    expect(mover.snapshot().view.hand).toHaveLength(7)
  })

  it('applies an intent delivered twice only once and keeps the first answer', async () => {
    const { table, mover, other } = await playingTable()
    expect(await mover.send({ type: 'loadBlind' }, 3, 'once')).toBeNull()
    // Firebase sends a write again when the connection drops before the confirmation.
    await mover.room.sendIntent({ intentId: 'once', expectedRev: 3, action: { type: 'loadBlind' } })
    // The table handles intents in order, so an answer to this one means that the repeated one is done.
    expect(await other.send({ type: 'loadBlind' })).toBe('not-your-turn')
    let left = -1
    table.room.watchIntents((pending) => (left = pending.length))
    expect(left).toBe(0)
    const stored = readSecretRecord((await table.room.readSecret())?.json ?? null)
    expect(stored?.replies[mover.uid]).toEqual({ intentId: 'once', refusal: null })
    expect([table.table.rev, mover.snapshot().view.hand.length]).toEqual([4, 7])
  })

  it('refuses garbage and removes every handled intent', async () => {
    const { table, mover } = await playingTable()
    expect(await mover.send({ type: 'cheat' } as never)).toBe('bad-intent')
    let left = -1
    table.room.watchIntents((pending) => (left = pending.length))
    expect(left).toBe(0)
  })

  it('ignores someone who is not in the game', async () => {
    const { table } = await playingTable()
    const eve = await sitDown(table, 'eve', 3)
    await eve.room.sendIntent({ intentId: 'x', expectedRev: 3, action: { type: 'loadBlind' } })
    let left = -1
    table.room.watchIntents((pending) => (left = pending.length))
    await vi.waitFor(() => expect(left).toBe(0))
    expect(table.table.rev).toBe(3)
    expect(eve.node).toBeNull()
  })
})

describe('bots', () => {
  const EASY = 'bot-easy-0'
  const MEDIUM = 'bot-medium-1'

  async function startWithBots() {
    const table = await openTable()
    await table.room.addSeat(EASY, { name: 'Бот Штурман', color: 1 })
    await table.room.addSeat(MEDIUM, { name: 'Бот Боцман', color: 2 })
    const ann = await sitDown(table, 'ann', 0)
    await vi.waitFor(() => expect(Object.keys(table.table.seats)).toHaveLength(3))
    await table.dealer.startGame('small')
    return { table, ann }
  }

  /** ann only loads blind and passes; the table may be reloaded before each of her moves. */
  async function playToTheEnd({ table, ann }: Awaited<ReturnType<typeof startWithBots>>, reload = () => {}) {
    await vi.waitFor(() => expect(ann.node).not.toBeNull())
    for (let move = 0; ; move++) {
      expect(move).toBeLessThan(40)
      reload()
      await vi.waitFor(() => {
        const { game, rev } = table.table
        expect(ann.rev).toBe(rev)
        expect(game?.phase === 'finished' || game?.turn?.playerId === 'ann' || ann.snapshot().view.offer !== null).toBe(true)
      })
      if (table.table.game?.phase === 'finished') break
      const { offer, options, hand } = ann.snapshot().view
      const action: Action = offer
        ? { type: 'chooseContracts', keep: offer.contracts }
        : options.loadBlind === null
          ? { type: 'loadBlind' }
          : { type: 'endTurn', discard: hand.slice(0, options.endTurn.discardCount) }
      // A bot choosing its contracts at the same moment does not make the choice of ann stale.
      expect(await ann.send(action)).toBeNull()
    }
  }

  it('play their turns to the end of the game without any phone', async () => {
    const party = await startWithBots()
    await playToTheEnd(party)
    const { table } = party
    expect(table.errors).toEqual([])
    const result = table.table.game?.result
    expect(result?.players).toHaveLength(3)
    expect(result?.players.find(({ playerId }) => playerId === MEDIUM)?.routePoints).toBeGreaterThan(0)
  })

  it('go on after the table reloads at any moment', async () => {
    const party = await startWithBots()
    const { table } = party
    let dealer = table.dealer
    await playToTheEnd(party, () => {
      dealer.close()
      dealer = table.deal()
    })
    expect(table.errors).toEqual([])
    expect(table.table.game?.result?.players).toHaveLength(3)
  })

  it('have their cards written nowhere but in the secret', async () => {
    const { table } = await startWithBots()
    const node = table.browser.tab(MEDIUM).transport.playerRoom(CODE)
    let seen: Versioned | null = null
    node.watchPrivate((value) => (seen = value))
    expect(seen).toBeNull()
  })

  it('never give their seat to a phone', async () => {
    const { table } = await startWithBots()
    const room = table.browser.tab('new').transport.playerRoom(CODE)
    let claim: string | null = null
    room.watchClaim((value) => (claim = value))
    await room.claimSeat(MEDIUM)
    await vi.waitFor(() => expect(claim).toBeNull())
    expect(table.table.claims).toEqual({})
  })

  it('are hurried after a while, and the table answers people in the meantime', async () => {
    let hurried = false
    vi.mocked(chooseBotAction).mockImplementation(function* (_content, _level, _table, { offer }) {
      while (!hurried) hurried = (yield) ?? false
      return { type: 'chooseContracts', keep: offer?.contracts ?? [] }
    })
    onTestFinished(() => void vi.mocked(chooseBotAction).mockReset())
    const { table, ann } = await startWithBots()
    await vi.waitFor(() => expect(chooseBotAction).toHaveBeenCalled())
    await vi.waitFor(() => expect(ann.node).not.toBeNull())
    // The bot is still thinking. Its thought is dropped with the old revision, and it starts again.
    expect(await ann.send({ type: 'chooseContracts', keep: ann.snapshot().view.offer?.contracts ?? [] })).toBeNull()
    expect(hurried).toBe(false)
    await vi.waitFor(() => expect(table.table.game?.phase).toBe('playing'), { timeout: 4000 })
    expect(hurried).toBe(true)
    expect(table.errors).toEqual([])
    table.dealer.close()
  })

  it('play something simple when they fail to think', async () => {
    const complain = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(chooseBotAction).mockImplementation(() => {
      throw new Error('Broken bot')
    })
    onTestFinished(() => {
      complain.mockRestore()
      vi.mocked(chooseBotAction).mockReset()
    })
    const party = await startWithBots()
    await playToTheEnd(party)
    expect(complain).toHaveBeenCalled()
    expect(party.table.errors).toEqual([])
    expect(party.table.table.game?.result?.players).toHaveLength(3)
  })
})

describe('privacy', () => {
  it("never puts a player's secrets into another node", async () => {
    const { ann, bob } = await startedTable()
    const secrets = ann.snapshot().view.offer?.contracts ?? []
    for (const secret of secrets) {
      expect(bob.node?.json).not.toContain(secret)
      expect(JSON.stringify(bob.publicView)).not.toContain(secret)
    }
  })
})

describe('reloading and taking over', () => {
  it('restores the game and accepts an intent sent while the table was away', async () => {
    const { table, mover } = await playingTable()
    const before = table.table
    table.dealer.close()
    const reply = mover.send({ type: 'loadBlind' })

    const restored = table.deal()
    expect(await reply).toBeNull()
    expect(table.table.rev).toBe(before.rev + 1)
    expect(table.table.game?.turn?.playerId).toBe(mover.uid)
    restored.close()
  })

  it('shows the same table after a reload', async () => {
    const { table } = await playingTable()
    const before = table.table
    table.dealer.close()
    await table.deal().settled()
    expect(table.table).toEqual({ ...before, events: [] })
  })

  it('stops the old dealer when another session takes over', async () => {
    const { table, mover } = await playingTable()
    await table.room.claim('s2')
    const second = table.deal('s2')
    await second.settled()
    expect(await mover.send({ type: 'loadBlind' })).toBeNull()
    expect(mover.snapshot().view.hand).toHaveLength(7)
    expect(table.errors).toEqual([])
  })

  it('reports a damaged record instead of dealing over it', async () => {
    const table = await openTable()
    table.dealer.close()
    await table.room.publish('s1', { secret: { rev: 5, json: '{"state":1}' }, private: {} })
    const dealer = table.deal()
    await dealer.settled()
    await dealer.startGame('small')
    expect(table.errors).toHaveLength(1)
    expect((await table.room.readSecret())?.rev).toBe(5)
  })
})

describe('a lost seat', () => {
  /** A phone that has lost its sign-in and asks for the seat of the given player. */
  async function askFor(table: Table, playerId: string) {
    const room = table.browser.tab('new').transport.playerRoom(CODE)
    const seen: { claim: string | null; snapshot: PrivateSnapshot | null; rev: number } = { claim: null, snapshot: null, rev: 0 }
    room.watchClaim((claim) => (seen.claim = claim))
    room.watchPrivate((node) => {
      seen.snapshot = readPrivateSnapshot(node?.json ?? null)
      seen.rev = node?.rev ?? 0
    })
    await room.claimSeat(playerId)
    return { room, seen }
  }

  it('returns with the same hand, turn and name once the table agrees', async () => {
    const { table, mover } = await playingTable()
    const { hand, contracts } = mover.snapshot().view
    const seat = table.table.seats[mover.uid]
    const { room, seen } = await askFor(table, mover.uid)
    await vi.waitFor(() => expect(table.table.claims).toEqual({ new: mover.uid }))
    expect(seen.snapshot).toBeNull()

    await table.dealer.returnSeat('new')
    await vi.waitFor(() => expect(seen.snapshot?.view).toMatchObject({ playerId: 'new', hand, contracts }))
    expect(seen.claim).toBeNull()
    expect(mover.node).toBeNull()
    expect(table.table.seats).toMatchObject({ new: { name: seat?.name, color: seat?.color } })
    expect(table.table.seats[mover.uid]).toBeUndefined()
    expect(table.table.claims).toEqual({})

    await room.sendIntent({ intentId: 'next', expectedRev: seen.rev, action: { type: 'loadBlind' } })
    await vi.waitFor(() => expect(seen.snapshot?.reply).toEqual({ intentId: 'next', refusal: null }))
  })

  it('stays with its owner when the table declines', async () => {
    const { table, mover } = await playingTable()
    const { seen } = await askFor(table, mover.uid)
    await vi.waitFor(() => expect(table.table.claims).toEqual({ new: mover.uid }))
    await table.room.dropClaim('new')
    await vi.waitFor(() => expect(seen.claim).toBeNull())
    await table.dealer.returnSeat('new')
    expect(table.table.rev).toBe(3)
    expect(seen.snapshot).toBeNull()
  })

  it('cannot be asked for by a player of the same game or for nobody', async () => {
    const { table, mover, other } = await playingTable()
    let claim: string | null = null
    other.room.watchClaim((value) => (claim = value))
    await other.room.claimSeat(mover.uid)
    expect(claim).toBe(mover.uid)
    await vi.waitFor(() => expect(claim).toBeNull())

    const { seen } = await askFor(table, 'nobody')
    await vi.waitFor(() => expect(seen.claim).toBeNull())
    expect(table.table.claims).toEqual({})
  })
})
