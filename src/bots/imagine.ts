import { buildCargoDeck, drawCards } from '../engine/cards.ts'
import { excessCards, seasonOf } from '../engine/checks.ts'
import type { Axis, Content, GameState, PlayerState, PrivateView, PublicView, RngState } from '../engine/index.ts'
import { createRng, randomInt, shuffle } from '../engine/rng.ts'

const AXES: readonly Axis[] = ['EW', 'NE-SW', 'NS', 'NW-SE']

/** How often in a hundred turns an imagined rival goes for a route. */
const RIVAL_CLAIMS = 65

function takeAway<T>(from: readonly T[], items: readonly T[]): T[] {
  const rest = [...from]
  for (const item of items) {
    const index = rest.indexOf(item)
    if (index >= 0) rest.splice(index, 1)
  }
  return rest
}

/**
 * A game that could be the real one, as far as this player can tell. Everything hidden is dealt at random.
 * Contracts of the rivals are left out: nobody knows them, and imagined rivals have no plans.
 */
export function imagineGame(content: Content, table: PublicView, own: PrivateView, rng: RngState): GameState {
  const { balance } = content
  const playerOrder = table.players.map(({ id }) => id)
  const unseen = shuffle(rng, takeAway(buildCargoDeck(balance), [...own.hand, ...table.discard, ...table.docks.flat()]))
  const held = [...own.contracts.map(({ id }) => id), ...(own.offer?.contracts ?? [])]

  const players = Object.fromEntries(
    table.players.map(({ id, handCount }): [string, PlayerState] => [
      id,
      id === own.playerId ? { hand: own.hand, contracts: own.contracts, offer: own.offer } : { hand: unseen.splice(0, handCount), contracts: [], offer: null },
    ]),
  )
  const count = playerOrder.length
  const { turn } = table
  const startIndex = turn
    ? (playerOrder.indexOf(turn.playerId) - turn.position - (seasonOf(content, table.round) - 1) + 2 * count * balance.rounds) % count
    : randomInt(rng, count)

  return {
    map: content.id,
    rng: createRng([randomInt(rng, 2 ** 32), 0, 0, 0]),
    phase: table.phase,
    playerOrder,
    startIndex,
    players,
    round: table.round,
    turn: turn && { position: turn.position, actionsLeft: turn.actionsLeft, vaneUsed: turn.vaneUsed },
    deck: unseen,
    discard: table.discard,
    docks: table.docks,
    windDeck: Array.from({ length: balance.rounds }, (_, index) => {
      const known = index === table.round - 1 ? table.wind : index === table.round ? table.forecast : null
      return known ?? AXES[randomInt(rng, AXES.length)] ?? 'EW'
    }),
    windShift: 0,
    routes: table.routes,
    contractDeck: shuffle(rng, takeAway(content.contracts.map(({ id }) => id), held)),
    result: null,
  }
}

/**
 * What a rival does to the table in one turn: a dock is taken, a route is probably lost. Changes the imagined `state`.
 * The same `salt` gives the same rivals, so that moves are compared under equal conditions.
 * Returns the cards the rival then has to throw away. Rivals that think make the bot four times slower and no stronger.
 */
export function playRival(content: Content, state: GameState, rival: string, salt: number) {
  const { balance, routes } = content
  const rng = createRng([salt, state.round, state.turn?.position ?? 0, 0])
  const taken = randomInt(rng, state.docks.length)
  state.discard.push(...(state.docks[taken] ?? []))
  state.docks[taken] = drawCards(state, balance.dockRefillTo, [])
  state.docks.forEach((dock, index) => {
    if (index !== taken && dock.length < balance.dockCapacity) dock.push(...drawCards(state, 1, []))
  })
  const route = routes[randomInt(rng, routes.length)]
  if (route && randomInt(rng, 100) < RIVAL_CLAIMS) {
    const owners = state.routes[route.id] ?? []
    const free = owners.length === 0 || (owners.length === 1 && route.length >= balance.secondBoardMinLength)
    if (free && !owners.includes(rival)) state.routes[route.id] = [...owners, rival]
  }
  return state.players[rival]?.hand.slice(0, excessCards(content, state, rival)) ?? []
}
