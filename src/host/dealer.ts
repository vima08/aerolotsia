import { chooseBotAction, simplestAction } from '../bots/bot.ts'
import { botLevel, isBot } from '../bots/seats.ts'
import { MAPS } from '../content/maps.ts'
import type { Action, GameEvent, MapId, PublicView, Seed } from '../engine/index.ts'
import { createRng } from '../engine/rng.ts'
import { readIntent, readSecretRecord, type PrivateSnapshot, type Refusal, type Reply, type SecretRecord } from '../net/schema.ts'
import { COMPANY_COUNT, type Claims, type HostRoom, type PendingIntent, type Publication, type Seats, type Unsubscribe, type Versioned } from '../net/transport.ts'
import { engines } from './engines.ts'

/** What the table screen gets. Secrets never leave the dealer. */
export interface TableSnapshot {
  rev: number
  seats: Seats
  game: PublicView | null
  /** Public events of the latest step, empty after a reload. */
  events: GameEvent[]
  /** Devices asking for the seat of a player who has lost their sign-in. */
  claims: Claims
}

/** A bot thinks in short slices, so that the table keeps drawing and answering. */
const THINKING_SLICE = 12
/** On a slow TV the strong bot decides by what it has worked out in this time. */
const THINKING_LIMIT = 2000

export interface DealerOptions {
  room: HostRoom
  session: string
  newSeed: () => Seed
  onChange: (snapshot: TableSnapshot) => void
  onError: (error: unknown) => void
  /** Milliseconds before every move of a bot, so that people can follow. */
  botPause?: number
}

export interface Dealer {
  /** Deals a new game to everyone seated. Does nothing while a game is running. */
  startGame(map: MapId): Promise<void>
  /** Gives the player and their hand to the device that has claimed the seat. */
  returnSeat(claimant: string): Promise<void>
  /** Resolves when every step known by now has been published. */
  settled(): Promise<void>
  close(): void
}

export function seatOrder(seats: Seats): string[] {
  return Object.entries(seats)
    .sort(([a, first], [b, second]) => first.joinedAt - second.joinedAt || (a < b ? -1 : 1))
    .map(([uid]) => uid)
}

/** The only place that changes the game. Steps run strictly one after another. */
export function createDealer({ room, session, newSeed, onChange, onError, botPause = 1300 }: DealerOptions): Dealer {
  let rev = 0
  let record: SecretRecord | null = null
  let seats: Seats = {}
  let events: GameEvent[] = []
  let claims: Claims = {}
  let closed = false
  const subscriptions: Unsubscribe[] = []
  const queued = new Set<string>()
  /** Only for the whims of bots: the game has its own generator in the state. */
  const whims = createRng(newSeed())
  let botTimer: ReturnType<typeof setTimeout> | undefined

  const emit = () => {
    if (!closed) onChange({ rev, seats, game: record && engines[record.state.map].publicView(record.state), events, claims })
  }

  let queue = Promise.resolve()
  const enqueue = (job: () => Promise<void>) => {
    queue = queue.then(() => (closed ? undefined : job())).catch(onError)
    return queue
  }

  const pack = (value: unknown, at = rev): Versioned => ({ rev: at, json: JSON.stringify(value) })

  const privateNode = (from: SecretRecord, uid: string, at: number): Versioned => {
    const snapshot: PrivateSnapshot = {
      view: engines[from.state.map].privateView(from.state, uid),
      reply: from.replies[uid] ?? null,
    }
    return pack(snapshot, at)
  }

  /** Publishes the whole step at once and only then makes it current. */
  async function commit(next: SecretRecord, nextEvents: GameEvent[], extra: Omit<Publication, 'private'> = {}) {
    const nextRev = rev + 1
    const leaving = Object.keys(record?.state.players ?? {}).filter((uid) => !(uid in next.state.players))
    const published = await room.publish(session, {
      secret: pack(next, nextRev),
      public: pack(engines[next.state.map].publicView(next.state), nextRev),
      private: Object.fromEntries([
        ...leaving.map((uid) => [uid, null] as const),
        // Bots live here and read nothing.
        ...next.state.playerOrder.filter((uid) => !isBot(uid)).map((uid) => [uid, privateNode(next, uid, nextRev)] as const),
      ]),
      ...extra,
    })
    if (!published) return close()
    rev = nextRev
    record = next
    events = nextEvents.filter(({ visibility }) => visibility === 'public')
    emit()
    wakeBot()
  }

  /** Lets the bot whose move it is think. Every step of the game starts the wait anew. */
  function wakeBot() {
    clearTimeout(botTimer)
    if (!record || closed) return
    const { players, turn } = engines[record.state.map].publicView(record.state)
    const bot = players.find(({ id, choosingContracts }) => choosingContracts && isBot(id))?.id ?? turn?.playerId
    if (bot === undefined || !isBot(bot)) return
    const at = rev
    const { state } = record
    const started = performance.now()
    // The bot thinks during the pause, and the move waits for its end.
    const act = (action: Action | null) => {
      botTimer = setTimeout(() => void enqueue(() => moveBot(bot, at, action)), Math.max(0, started + botPause - performance.now()))
    }
    const think = () => {
      const engine = engines[state.map]
      const thought = chooseBotAction(MAPS[state.map], botLevel(bot) ?? 'medium', engine.publicView(state), engine.privateView(state, bot), whims)
      const goOn = () => {
        const pause = performance.now() + THINKING_SLICE
        for (let now = 0; now < pause; now = performance.now()) {
          const step = thought.next(now > started + THINKING_LIMIT)
          if (step.done) return act(step.value)
        }
        botTimer = setTimeout(guard(goOn), 0)
      }
      goOn()
    }
    // A mistake in a bot must not stop the party: it plays something simple instead.
    const guard = (job: () => void) => () => {
      try {
        job()
      } catch (error) {
        console.error(error)
        act(null)
      }
    }
    botTimer = setTimeout(guard(think), 0)
  }

  async function moveBot(bot: string, at: number, action: Action | null) {
    // The game has moved on while this was waiting in the queue, and the bot has been woken again.
    if (!record || rev !== at) return
    const { state } = record
    const engine = engines[state.map]
    const thought = action && engine.applyAction(state, bot, action)
    const result = thought?.ok ? thought : engine.applyAction(state, bot, simplestAction(engine.privateView(state, bot)))
    if (!result.ok) throw new Error(`The bot has no move: ${result.reason}`)
    await commit({ ...record, state: result.state }, result.events)
  }

  /** Answers the player without a new revision: the game has not changed. */
  async function refuse(pending: PendingIntent, refusal: Refusal) {
    const handled = { uid: pending.uid, intentId: pending.intentId }
    if (!record || !(pending.uid in record.state.players)) {
      await room.publish(session, { private: {}, handled })
      return
    }
    const reply: Reply = { intentId: pending.intentId, refusal }
    const next = { ...record, replies: { ...record.replies, [pending.uid]: reply } }
    const published = await room.publish(session, {
      secret: pack(next),
      private: { [pending.uid]: privateNode(next, pending.uid, rev) },
      handled,
    })
    if (published) record = next
    else close()
  }

  async function handleIntent(pending: PendingIntent) {
    const intent = readIntent(pending.json)
    if (!intent || intent.intentId !== pending.intentId) return refuse(pending, 'bad-intent')
    if (!record) return refuse(pending, 'no-game')
    if (record.replies[pending.uid]?.intentId === pending.intentId) {
      // Firebase sends a write again when the connection drops before the confirmation.
      // The player already has the answer, and "stale" would hide that the move was made.
      await room.publish(session, { private: {}, handled: { uid: pending.uid, intentId: pending.intentId } })
      return
    }

    // Starting contracts are chosen at the same time and do not affect each other,
    // so another player's choice does not make this one stale.
    const oldest = record.state.phase === 'setup' ? record.startRev : rev
    if (intent.expectedRev < oldest || intent.expectedRev > rev) return refuse(pending, 'stale')

    const result = engines[record.state.map].applyAction(record.state, pending.uid, intent.action)
    if (!result.ok) return refuse(pending, result.reason)
    const reply: Reply = { intentId: pending.intentId, refusal: null }
    const next = { ...record, state: result.state, replies: { ...record.replies, [pending.uid]: reply } }
    await commit(next, result.events, { handled: { uid: pending.uid, intentId: pending.intentId } })
  }

  /** Keeps the claims that make sense and turns the others down, so that no phone waits for nothing. */
  function sortClaims(all: Claims) {
    const players = record?.state.players ?? {}
    const valid = ([uid, playerId]: [string, string]) => Object.hasOwn(players, playerId) && !isBot(playerId) && !Object.hasOwn(players, uid)
    claims = Object.fromEntries(Object.entries(all).filter(valid))
    for (const uid of Object.keys(all)) {
      if (!Object.hasOwn(claims, uid)) void room.dropClaim(uid).catch(onError)
    }
  }

  /** Two phones may pick the same company at once; the later one gets a free one. */
  function separateColors() {
    const taken = new Set<number>()
    for (const uid of seatOrder(seats)) {
      const seat = seats[uid]
      if (!seat) continue
      if (!taken.has(seat.color)) {
        taken.add(seat.color)
        continue
      }
      const used = new Set(Object.values(seats).map(({ color }) => color))
      const free = Array.from({ length: COMPANY_COUNT }, (_, color) => color).find((color) => !used.has(color))
      if (free !== undefined) {
        // The change comes back through `watchSeats`, which continues with the next pair.
        void room.setSeatColor(uid, free).catch(onError)
        return
      }
    }
  }

  void enqueue(async () => {
    const stored = await room.readSecret()
    if (stored) {
      record = readSecretRecord(stored.json)
      rev = stored.rev
      if (!record) {
        // Better no table than a new game dealt over one that might be recovered.
        close()
        throw new Error('The stored game does not match the schema')
      }
    }
    if (closed) return
    subscriptions.push(
      room.watchSeats((next) => {
        seats = next
        separateColors()
        emit()
      }),
      room.watchClaims((next) => {
        sortClaims(next)
        emit()
      }),
      room.watchIntents((pending) => {
        for (const intent of pending) {
          const key = `${intent.uid}/${intent.intentId}`
          if (queued.has(key)) continue
          queued.add(key)
          void enqueue(() => handleIntent(intent)).finally(() => queued.delete(key))
        }
      }),
    )
    wakeBot()
  })

  function close() {
    closed = true
    clearTimeout(botTimer)
    for (const unsubscribe of subscriptions.splice(0)) unsubscribe()
  }

  return {
    startGame: (map) =>
      enqueue(async () => {
        if (record && record.state.phase !== 'finished') return
        const state = engines[map].createGame({ playerIds: seatOrder(seats), seed: newSeed() })
        await commit({ startRev: rev + 1, state, replies: {} }, [])
      }),
    returnSeat: (claimant) =>
      enqueue(async () => {
        const playerId = claims[claimant]
        const seat = playerId === undefined ? undefined : seats[playerId]
        if (!record || playerId === undefined || !seat) return
        const { [playerId]: lastReply, ...replies } = record.replies
        const next: SecretRecord = {
          ...record,
          state: engines[record.state.map].renamePlayer(record.state, playerId, claimant),
          replies: lastReply ? { ...replies, [claimant]: lastReply } : replies,
        }
        await commit(next, [], {
          seats: { [playerId]: null, [claimant]: { ...seat, online: true } },
          claimedBy: claimant,
        })
      }),
    settled: () => queue,
    close,
  }
}
