import * as v from 'valibot'
import type { Action, GameResult, GameState, HeldContract, PrivateView, PublicView, Reason } from '../engine/index.ts'
import { COMPANY_COUNT, type Intent, type Meta, type Seat, type Versioned } from './transport.ts'

type Schema<T> = v.GenericSchema<unknown, T>

const id = v.pipe(v.string(), v.minLength(1), v.maxLength(128))
const count = v.pipe(v.number(), v.integer(), v.minValue(0))
const integer = v.pipe(v.number(), v.integer())
const card = v.picklist(['cloth', 'copper', 'tea', 'amber', 'salt', 'glass', 'gas'])
const axis = v.picklist(['EW', 'NE-SW', 'NS', 'NW-SE'])
const cards = v.array(card)
const ids = v.array(id)
const phase = v.picklist(['setup', 'playing', 'finished'])
const completion = v.nullable(v.picklist(['bonus', 'plain']))
/** Games saved before there was a choice have no such field. */
const map = v.optional(v.picklist(['small', 'full']), 'small')
const owners = v.record(v.string(), ids)

// Intents come from phones, so their size is limited too.
const fewCards = v.pipe(cards, v.maxLength(82))
const action: Schema<Action> = v.variant('type', [
  v.object({ type: v.literal('chooseContracts'), keep: v.pipe(ids, v.maxLength(20)) }),
  v.object({ type: v.literal('loadDock'), dock: count }),
  v.object({ type: v.literal('loadBlind') }),
  v.object({ type: v.literal('claimRoute'), routeId: id, payment: fewCards }),
  v.object({ type: v.literal('drawContracts') }),
  v.object({ type: v.literal('turnVane'), card, rotation: v.picklist(['cw', 'ccw']) }),
  v.object({ type: v.literal('endTurn'), discard: fewCards }),
])

const intent: Schema<Intent> = v.object({ intentId: id, expectedRev: count, action })

const heldContract: Schema<HeldContract> = v.object({
  id,
  season: count,
  /** Contracts saved before this field keep the penalty they were taken with. */
  drawn: v.optional(v.boolean(), false),
  completion,
})
const offer = v.nullable(v.object({ contracts: ids, minKept: count }))

const result: Schema<GameResult> = v.object({
  players: v.array(
    v.object({
      playerId: id,
      routePoints: integer,
      contracts: v.array(v.object({ id, completion, points: integer })),
      completedContracts: count,
      networkSize: count,
      networkBonus: integer,
      cardsLeft: count,
      total: integer,
    }),
  ),
  winners: ids,
})

const gameState: Schema<GameState> = v.object({
  map,
  rng: v.tuple([count, count, count, count]),
  phase,
  playerOrder: ids,
  startIndex: count,
  players: v.record(v.string(), v.object({ hand: cards, contracts: v.array(heldContract), offer })),
  round: count,
  turn: v.nullable(v.object({ position: count, actionsLeft: count, vaneUsed: v.boolean() })),
  deck: cards,
  discard: cards,
  docks: v.array(cards),
  windDeck: v.array(axis),
  windShift: integer,
  routes: owners,
  contractDeck: ids,
  result: v.nullable(result),
})

const publicView: Schema<PublicView> = v.object({
  map,
  phase,
  round: count,
  rounds: count,
  season: count,
  wind: axis,
  forecast: v.nullable(axis),
  turn: v.nullable(
    // A table that has not been refreshed yet sends no position.
    v.object({ playerId: id, position: v.optional(count, 0), actionsLeft: count, vaneUsed: v.boolean() }),
  ),
  players: v.array(
    v.object({ id, handCount: count, contractCount: count, choosingContracts: v.boolean(), routePoints: integer }),
  ),
  docks: v.array(cards),
  deckCount: count,
  discard: cards,
  contractDeckCount: count,
  routes: owners,
  result: v.nullable(result),
})

/** Why the dealer refused an intent: a rule, or the delivery itself. */
export type Refusal = Reason | 'stale' | 'bad-intent' | 'no-game'

const REFUSALS = {
  'unknown-player': true,
  'unknown-action': true,
  'setup-not-finished': true,
  'game-finished': true,
  'not-your-turn': true,
  'no-actions-left': true,
  'contract-choice-pending': true,
  'no-contract-choice': true,
  'invalid-contract-choice': true,
  'too-few-contracts-kept': true,
  'no-contracts-left': true,
  'last-round': true,
  'unknown-dock': true,
  'dock-empty': true,
  'no-cargo-left': true,
  'unknown-route': true,
  'route-already-yours': true,
  'route-full': true,
  'second-board-not-allowed': true,
  'not-enough-cargo': true,
  'invalid-payment': true,
  'card-not-in-hand': true,
  'vane-already-used': true,
  'invalid-rotation': true,
  'invalid-discard': true,
  stale: true,
  'bad-intent': true,
  'no-game': true,
} as const satisfies Record<Refusal, true>

const refusal = v.nullable(v.picklist(Object.keys(REFUSALS) as Refusal[]))

const privateView: Schema<PrivateView> = v.object({
  playerId: id,
  hand: cards,
  contracts: v.array(heldContract),
  offer,
  options: v.object({
    docks: v.array(refusal as Schema<Reason | null>),
    loadBlind: refusal as Schema<Reason | null>,
    drawContracts: refusal as Schema<Reason | null>,
    turnVane: refusal as Schema<Reason | null>,
    endTurn: v.object({ blocked: refusal as Schema<Reason | null>, discardCount: count }),
    routes: v.record(
      v.string(),
      v.object({
        cost: v.nullable(count),
        secondBoard: v.boolean(),
        payment: v.nullable(cards),
        blocked: refusal as Schema<Reason | null>,
      }),
    ),
  }),
})

/** The dealer's answer to the player's latest intent; `refusal` is `null` when it was accepted. */
export interface Reply {
  intentId: string
  refusal: Refusal | null
}

const reply: Schema<Reply> = v.object({ intentId: id, refusal })

export interface PrivateSnapshot {
  view: PrivateView
  reply: Reply | null
}

const privateSnapshot: Schema<PrivateSnapshot> = v.object({ view: privateView, reply: v.nullable(reply) })

/** The full record behind `secret`, enough to restore the game after a reload. */
export interface SecretRecord {
  /** The revision at which the current game began. */
  startRev: number
  state: GameState
  replies: Record<string, Reply>
}

const secretRecord: Schema<SecretRecord> = v.object({
  startRev: count,
  state: gameState,
  replies: v.record(v.string(), reply),
})

const meta: Schema<Meta> = v.object({
  hostUid: id,
  hostSession: id,
  hostOnline: v.boolean(),
  schemaVersion: count,
})

const seat: Schema<Seat> = v.object({
  name: v.pipe(v.string(), v.minLength(1), v.maxLength(16)),
  color: v.pipe(count, v.maxValue(COMPANY_COUNT - 1)),
  online: v.boolean(),
  joinedAt: v.number(),
})

const versioned: Schema<Versioned> = v.object({ rev: count, json: v.string() })

/** Anything that does not match the schema reads as `null`. */
function matcher<T>(schema: Schema<T>) {
  return (value: unknown): T | null => {
    const parsed = v.safeParse(schema, value)
    return parsed.success ? parsed.output : null
  }
}

function reader<T>(schema: Schema<T>) {
  const match = matcher(schema)
  return (json: string | null): T | null => {
    if (json === null) return null
    try {
      return match(JSON.parse(json))
    } catch {
      return null
    }
  }
}

export const readIntent = reader(intent)
export const readPublicView = reader(publicView)
export const readPrivateSnapshot = reader(privateSnapshot)
export const readSecretRecord = reader(secretRecord)
export const readMeta = reader(meta)
export const readSeat = reader(seat)
export const readVersioned = reader(versioned)

export const asMeta = matcher(meta)
export const asSeat = matcher(seat)
export const asVersioned = matcher(versioned)
