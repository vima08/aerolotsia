import type { Action, Content, PrivateView, PublicView, RngState } from '../engine/index.ts'
import { randomInt, shuffle } from '../engine/rng.ts'
import { planAction } from './planner.ts'
import { searchAction, type Thought } from './search.ts'
import type { BotLevel } from './seats.ts'

/** How many of its decisions in a hundred the easy bot makes without thinking. */
const CARELESS = 25

/** A legal move that looks sensible and follows no plan; `null` when there is nothing to do but end the turn. */
function carelessAction(table: PublicView, { options, offer }: PrivateView, rng: RngState): Action | null {
  if (offer) return { type: 'chooseContracts', keep: shuffle(rng, [...offer.contracts]).slice(0, offer.minKept) }
  if (!table.turn?.actionsLeft) return null
  const moves: Action[] = options.docks.flatMap((blocked, dock) => (blocked ? [] : [{ type: 'loadDock', dock }]))
  if (!options.loadBlind) moves.push({ type: 'loadBlind' })
  for (const [routeId, { blocked, payment }] of Object.entries(options.routes)) {
    if (!blocked && payment) moves.push({ type: 'claimRoute', routeId, payment })
  }
  return moves[randomInt(rng, Math.max(1, moves.length))] ?? null
}

/**
 * The next move of a bot. It gets the two views of its player and nothing else, so it cannot peek.
 * The strong bot thinks for a while and lets the caller do other things in between.
 */
export function* chooseBotAction(content: Content, level: BotLevel, table: PublicView, own: PrivateView, rng: RngState): Thought {
  if (level === 'strong') return yield* searchAction(content, table, own, rng)
  if (level === 'medium') return planAction(content, table, own)
  const careless = randomInt(rng, 100) < CARELESS ? carelessAction(table, own, rng) : null
  // The easy bot never thinks of the vane and is content with its starting contracts.
  const options = { ...own.options, turnVane: own.options.turnVane ?? 'vane-already-used', drawContracts: own.options.drawContracts ?? 'no-contracts-left' } as const
  return careless ?? planAction(content, table, { ...own, options })
}

/** Always legal. Keeps the game going if a bot fails to come up with a move. */
export function simplestAction({ hand, offer, options }: PrivateView): Action {
  if (offer) return { type: 'chooseContracts', keep: offer.contracts }
  return { type: 'endTurn', discard: hand.slice(0, options.endTurn.discardCount) }
}
