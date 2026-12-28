import { expect, it } from 'vitest'
import { MAP_IDS, MAPS } from '../content/maps.ts'
import { LOOKS, linesOf } from './look.ts'
import { signPoint, signSides } from './signs.ts'

it.each(MAP_IDS)('cargo signs of the %s map never cover each other, whichever routes are taken', (map) => {
  const { sign, signOffset } = LOOKS[map]
  const lines = linesOf(MAPS[map])
  expect(lines).toHaveLength(MAPS[map].routes.length)
  const sides = signSides(lines, signOffset, sign)
  const spots = lines.flatMap((line) =>
    [false, true].map((taken) => ({ id: line.id, taken, ...signPoint(line, sides.get(line.id) ?? 1, signOffset, taken) })),
  )
  const touching = spots.flatMap((a) =>
    spots.filter((b) => a.id < b.id && Math.hypot(a.x - b.x, a.y - b.y) < sign * 2).map((b) => `${a.id} ${a.taken} / ${b.id} ${b.taken}`),
  )
  expect(touching).toEqual([])
})
