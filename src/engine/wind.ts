import { shuffle } from './rng.ts'
import type { Axis, Balance, GameState, RngState, Rotation } from './types.ts'

/** Neighbours differ by 45°, counter-clockwise. */
const AXES = ['EW', 'NE-SW', 'NS', 'NW-SE'] as const satisfies readonly Axis[]

export const ROTATION_STEP: Readonly<Record<Rotation, number>> = { ccw: 1, cw: -1 }

function rotate(axis: Axis, steps: number): Axis {
  const index = (((AXES.indexOf(axis) + steps) % 4) + 4) % 4
  return AXES[index] ?? axis
}

/** Every axis equally often; the remainder is filled with different random axes. */
export function buildWindDeck(rng: RngState, rounds: number): Axis[] {
  const fullSets = Array.from({ length: Math.floor(rounds / 4) }, () => AXES).flat()
  const extra = shuffle(rng, [...AXES]).slice(0, rounds % 4)
  return shuffle(rng, [...fullSets, ...extra])
}

export function turnAxis(axis: Axis, rotation: Rotation): Axis {
  return rotate(axis, ROTATION_STEP[rotation])
}

export function currentWind(state: GameState): Axis {
  const axis = state.windDeck[state.round - 1]
  if (!axis) throw new Error(`No wind for round ${state.round}`)
  return rotate(axis, state.windShift)
}

export function windModifier(balance: Balance, wind: Axis, route: Axis): number {
  const steps = Math.abs(AXES.indexOf(wind) - AXES.indexOf(route))
  if (steps === 0) return balance.windAlong
  return steps === 2 ? balance.windAcross : 0
}
