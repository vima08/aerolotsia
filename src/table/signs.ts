import type { Island } from '../engine/index.ts'

/** The ends of a route from left to right, so that the first side is always above it. */
export interface Line {
  id: string
  from: Island
  to: Island
}

interface Point {
  x: number
  y: number
}

/** 0 for a horizontal route, 1 for a vertical one. */
export const steepness = ({ from, to }: Line) => Math.abs(to.y - from.y) / Math.hypot(to.x - from.x, to.y - from.y)

/** Beside the middle of the route. An airship is wide, so on a steep route the sign moves further aside. */
export function signPoint(line: Line, side: number, offset: number, taken: boolean): Point {
  const [dx, dy] = [line.to.x - line.from.x, line.to.y - line.from.y]
  const length = Math.hypot(dx, dy)
  const away = side * (offset + (taken ? 10 + 26 * steepness(line) : 0))
  return { x: (line.from.x + line.to.x) / 2 + (dy / length) * away, y: (line.from.y + line.to.y) / 2 - (dx / length) * away }
}

/**
 * Picks a side for every cargo sign: above the route, or below when it could touch another sign there.
 * Looks at free and taken routes alike, so a sign never changes its side during a game.
 */
export function signSides(lines: readonly Line[], offset: number, radius: number): ReadonlyMap<string, number> {
  const sides = new Map<string, number>()
  const places: Point[] = []
  for (const line of lines) {
    const spots = (side: number) => [false, true].map((taken) => signPoint(line, side, offset, taken))
    const room = (side: number) =>
      Math.min(Infinity, ...spots(side).flatMap((spot) => places.map((place) => Math.hypot(spot.x - place.x, spot.y - place.y))))
    const side = room(1) >= radius * 2 + 6 || room(1) >= room(-1) ? 1 : -1
    sides.set(line.id, side)
    places.push(...spots(side))
  }
  return sides
}
