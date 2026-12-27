import { randomInt, shuffle } from '../rng.ts'
import type { Action, PrivateView, PublicView, RngState } from '../index.ts'

/** Plays random legal moves, knowing only what a real player sees on the two screens. */
export function chooseAction(table: PublicView, own: PrivateView, rng: RngState): Action {
  const chance = (percent: number) => randomInt(rng, 100) < percent
  const { options, offer, hand } = own

  if (offer) {
    const extra = randomInt(rng, offer.contracts.length - offer.minKept + 1)
    return { type: 'chooseContracts', keep: shuffle(rng, [...offer.contracts]).slice(0, offer.minKept + extra) }
  }

  const card = hand[randomInt(rng, Math.max(1, hand.length))]
  if (!options.turnVane && card && chance(12)) {
    return { type: 'turnVane', card, rotation: chance(50) ? 'cw' : 'ccw' }
  }

  if (table.turn?.actionsLeft && !chance(2)) {
    const claims = Object.entries(options.routes).flatMap<Action>(([routeId, { blocked, payment }]) =>
      !blocked && payment ? [{ type: 'claimRoute', routeId, payment }] : [],
    )
    const claim = claims[randomInt(rng, Math.max(1, claims.length))]
    if (claim && chance(75)) return claim
    if (!options.drawContracts && chance(8)) return { type: 'drawContracts' }

    const loads: Action[] = options.docks.flatMap((blocked, dock) => (blocked ? [] : [{ type: 'loadDock', dock }]))
    if (!options.loadBlind) loads.push({ type: 'loadBlind' })
    const load = loads[randomInt(rng, Math.max(1, loads.length))]
    if (load) return load
  }

  return { type: 'endTurn', discard: shuffle(rng, [...hand]).slice(0, options.endTurn.discardCount) }
}
