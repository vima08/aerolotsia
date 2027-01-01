import { currentPlayerId } from '../engine/checks.ts'
import { applyAction } from '../engine/game.ts'
import type { Action, Content, GameState, PlayerId, PrivateView, PublicView, RngState } from '../engine/index.ts'
import { randomInt } from '../engine/rng.ts'
import { privateView } from '../engine/views.ts'
import { currentWind } from '../engine/wind.ts'
import { imagineGame, playRival } from './imagine.ts'
import { planAction, type PlanMemory } from './planner.ts'

/** How many possible games every move is tried in. */
const GAMES = 24
/** Contracts decide the whole game, so they get more. */
const GAMES_FOR_CONTRACTS = 48
/** The worse half of the moves is dropped after every so many games. */
const GAMES_PER_STAGE = 8
/** How many standard errors better than the plan a move has to be. Less caution means chasing luck. */
const CAUTION = 2

/** Yields after every imagined move. Passing `true` back asks to decide at once. */
export type Thought = Generator<undefined, Action, boolean | undefined>

interface Option {
  action: Action
  /** Points at the end of every imagined game. */
  points: number[]
}

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const byPoints = (a: Option, b: Option) => mean(b.points) - mean(a.points)

/** The planned move comes first. */
function optionsFor(content: Content, table: PublicView, { offer, options }: PrivateView, planned: Action): Option[] {
  const moves: Action[] = []
  if (offer) {
    for (let mask = 1; mask < 1 << offer.contracts.length; mask++) {
      const keep = offer.contracts.filter((_id, bit) => mask & (1 << bit))
      if (keep.length >= offer.minKept) moves.push({ type: 'chooseContracts', keep })
    }
  } else if (table.turn?.actionsLeft) {
    options.docks.forEach((blocked, dock) => {
      if (!blocked) moves.push({ type: 'loadDock', dock })
    })
    if (!options.loadBlind) moves.push({ type: 'loadBlind' })
    if (!options.drawContracts) moves.push({ type: 'drawContracts' })
    for (const { id } of content.routes) {
      const option = options.routes[id]
      if (option && !option.blocked && option.payment) moves.push({ type: 'claimRoute', routeId: id, payment: option.payment })
    }
  }
  const same = JSON.stringify(planned)
  return [planned, ...moves.filter((move) => JSON.stringify(move) !== same)].map((action) => ({ action, points: [] }))
}

/** What the planner reads of the public view, without copying the imagined state. */
function glance(content: Content, state: GameState, mover: PlayerId | null): PublicView {
  return {
    map: state.map,
    phase: state.phase,
    round: state.round,
    rounds: content.balance.rounds,
    season: 0,
    wind: currentWind(state),
    forecast: null,
    turn: state.turn && mover !== null ? { ...state.turn, playerId: mover } : null,
    players: state.playerOrder.map((id) => ({ id, handCount: 0, contractCount: 0, choosingContracts: false, routePoints: 0 })),
    docks: state.docks,
    deckCount: state.deck.length,
    discard: state.discard,
    contractDeckCount: state.contractDeck.length,
    routes: state.routes,
    result: null,
  }
}

function apply(content: Content, state: GameState, playerId: PlayerId, action: Action): GameState {
  const result = applyAction(content, state, playerId, action)
  if (!result.ok) throw new Error(`An imagined move is refused: ${JSON.stringify(action)}, ${result.reason}`)
  return result.state
}

/** Plays an imagined game to the end, following the plan. Returns the points, or `null` when hurried. */
function* playOut(content: Content, start: GameState, me: PlayerId, salt: number): Generator<undefined, number | null, boolean | undefined> {
  const memory: PlanMemory = new Map()
  let state = start
  while (state.phase !== 'finished') {
    const mover = currentPlayerId(content, state)
    if (mover !== null && mover !== me) {
      state = apply(content, state, mover, { type: 'endTurn', discard: playRival(content, state, mover, salt) })
    } else {
      state = apply(content, state, me, planAction(content, glance(content, state, mover), privateView(content, state, me), memory))
    }
    if (yield) return null
  }
  return state.result?.players.find(({ playerId }) => playerId === me)?.total ?? 0
}

/** Better than the plan by more than luck explains. Both were played in the same games. */
function isClearlyBetter(option: Option, planned: Option): boolean {
  const gains = option.points.map((points, game) => points - (planned.points[game] ?? points))
  const games = gains.length
  if (games < GAMES_PER_STAGE) return false
  const gain = mean(gains)
  const variance = gains.reduce((sum, value) => sum + (value - gain) ** 2, 0) / (games - 1)
  return gain > CAUTION * Math.sqrt(variance / games)
}

/**
 * The strong bot. Imagines games that could be going on, plays every move of its own to the end in each of them
 * and leaves the plan of the medium bot only for a move that is clearly better.
 */
export function* searchAction(content: Content, table: PublicView, own: PrivateView, rng: RngState): Thought {
  const plan = planAction(content, table, own)
  let options = optionsFor(content, table, own, plan)
  const planned = options[0]
  if (!planned || options.length === 1) return plan

  const games = own.offer ? GAMES_FOR_CONTRACTS : GAMES
  search: for (let game = 1; game <= games; game++) {
    const imagined = imagineGame(content, table, own, rng)
    const salt = randomInt(rng, 2 ** 32)
    const points: number[] = []
    for (const { action } of options) {
      const total = yield* playOut(content, apply(content, imagined, own.playerId, action), own.playerId, salt)
      if (total === null) break search
      points.push(total)
    }
    options.forEach((option, index) => option.points.push(points[index] ?? 0))
    if (game % GAMES_PER_STAGE === 0 && game < games && options.length > 2) {
      const kept = options.sort(byPoints).slice(0, Math.ceil(options.length / 2))
      options = kept.includes(planned) ? kept : [...kept, planned]
    }
  }
  const best = planned.points.length > 0 ? options.sort(byPoints)[0] : undefined
  return best && isClearlyBetter(best, planned) ? best.action : plan
}
