import { prototypeContent } from '../../content/prototype.ts'
import { createEngine, type Action, type Axis, type Card, type Engine, type GameEvent, type GameState, type HeldContract, type PlayerId, type Reason, type Seed } from '../index.ts'

export const engine = createEngine(prototypeContent)
export const SEED: Seed = [11, 22, 33, 44]
const PLAYERS = ['ann', 'bob', 'cid']

export function newGame(players = 2, seed: Seed = SEED): GameState {
  return engine.createGame({ playerIds: PLAYERS.slice(0, players), seed })
}

export interface Step {
  state: GameState
  events: GameEvent[]
}

/** Applies an action that must be legal. */
export function act(state: GameState, playerId: PlayerId, action: Action, on: Engine = engine): Step {
  const result = on.applyAction(state, playerId, action)
  if (!result.ok) throw new Error(`${action.type} refused: ${result.reason}`)
  return result
}

/** Applies an action that must be refused, and checks that the state is untouched. */
export function refusal(state: GameState, playerId: PlayerId, action: Action, on: Engine = engine): Reason {
  const before = JSON.stringify(state)
  const result = on.applyAction(state, playerId, action)
  if (result.ok) throw new Error(`${action.type} was accepted`)
  if (JSON.stringify(state) !== before) throw new Error('A refused action changed the state')
  return result.reason
}

export function playerOf(state: GameState, id: PlayerId) {
  const player = state.players[id]
  if (!player) throw new Error(`No player ${id}`)
  return player
}

export function edit(state: GameState, change: (draft: GameState) => void): GameState {
  const draft = structuredClone(state)
  change(draft)
  return draft
}

/** A game after setup: everyone kept all contracts, ann moves first, the wind is neutral for most tests. */
export function startedGame(players = 2, seed: Seed = SEED): GameState {
  let state = newGame(players, seed)
  for (const id of state.playerOrder) {
    const keep = playerOf(state, id).offer?.contracts ?? []
    state = act(state, id, { type: 'chooseContracts', keep }).state
  }
  return edit(state, (draft) => {
    draft.startIndex = 0
  })
}

/** Swaps the hand for the given cards through the deck, so no card appears or vanishes. */
export function withHand(state: GameState, id: PlayerId, cards: Card[]): GameState {
  return edit(state, (draft) => {
    const player = playerOf(draft, id)
    draft.deck.push(...player.hand)
    for (const card of cards) {
      const index = draft.deck.indexOf(card)
      if (index < 0) throw new Error(`No ${card} left in the deck`)
      draft.deck.splice(index, 1)
    }
    player.hand = [...cards]
  })
}

export function withWind(state: GameState, axis: Axis): GameState {
  return edit(state, (draft) => {
    draft.windDeck[draft.round - 1] = axis
    draft.windShift = 0
  })
}

export function withContracts(state: GameState, id: PlayerId, contracts: HeldContract[]): GameState {
  return edit(state, (draft) => {
    const ids = new Set(contracts.map((held) => held.id))
    const player = playerOf(draft, id)
    draft.contractDeck.push(...player.contracts.map((held) => held.id))
    for (const other of Object.values(draft.players)) {
      other.contracts = other.contracts.filter((held) => !ids.has(held.id))
    }
    draft.contractDeck = draft.contractDeck.filter((held) => !ids.has(held))
    player.contracts = contracts
  })
}

export function open(id: string, season = 1, drawn = false): HeldContract {
  return { id, season, drawn, completion: null }
}

/** Ends the turn, dropping the first cards when the hand is over the limit. */
export function pass(state: GameState, id: PlayerId): Step {
  const { hand } = playerOf(state, id)
  return act(state, id, { type: 'endTurn', discard: hand.slice(0, Math.max(0, hand.length - 10)) })
}

export function currentPlayer(state: GameState): PlayerId {
  const turn = engine.publicView(state).turn
  if (!turn) throw new Error('Nobody is moving')
  return turn.playerId
}

/** Passes until the given round starts, or until the game ends. */
export function passUntilRound(state: GameState, round: number): GameState {
  let current = state
  while (current.phase === 'playing' && current.round < round) current = pass(current, currentPlayer(current)).state
  return current
}

export function allCards(state: GameState): Card[] {
  return [
    ...state.deck,
    ...state.discard,
    ...state.docks.flat(),
    ...Object.values(state.players).flatMap(({ hand }) => hand),
  ]
}

export function allContracts(state: GameState): string[] {
  return [
    ...state.contractDeck,
    ...Object.values(state.players).flatMap(({ contracts, offer }) => [
      ...contracts.map(({ id }) => id),
      ...(offer?.contracts ?? []),
    ]),
  ]
}

export function eventTypes(events: GameEvent[], visibility = 'public'): string[] {
  return events.filter((event) => event.visibility === visibility).map(({ type }) => type)
}
