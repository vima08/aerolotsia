import type { Content, MapId } from '../engine/index.ts'
import type { Line } from './signs.ts'

export interface Look {
  island: number
  /** From the middle of an island to the first cell of a route. */
  gap: number
  track: number
  cellGap: number
  ship: { width: number; height: number }
  sign: number
  signOffset: number
  caption: { font: number; letter: number; padding: number; height: number }
  /** The painted islands and their captions need a little more room at the bottom than at the top. */
  top: number
}

export const LOOKS: Readonly<Record<MapId, Look>> = {
  small: {
    island: 176,
    gap: 74,
    track: 28,
    cellGap: 8,
    ship: { width: 132, height: 66 },
    sign: 23,
    signOffset: 42,
    caption: { font: 30, letter: 17, padding: 26, height: 38 },
    top: 36,
  },
  full: {
    island: 134,
    gap: 56,
    track: 25,
    cellGap: 6,
    ship: { width: 108, height: 54 },
    sign: 19,
    signOffset: 35,
    caption: { font: 24, letter: 13.6, padding: 20, height: 31 },
    top: 26,
  },
}

export function linesOf({ islands, routes }: Pick<Content, 'islands' | 'routes'>): Line[] {
  const byId = new Map(islands.map((island) => [island.id, island]))
  return routes.flatMap(({ id, a, b }) => {
    const [first, second] = [byId.get(a), byId.get(b)]
    if (!first || !second) return []
    // From left to right, so that airships fly forward.
    return [first.x <= second.x ? { id, from: first, to: second } : { id, from: second, to: first }]
  })
}
