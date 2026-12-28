import { describe, expect, it } from 'vitest'
import type { Axis, Content, Island, Route } from '../engine/types.ts'
import { fullContent } from './full.ts'
import { FIELD, prototypeContent } from './prototype.ts'

const maps: [string, Content, number[]][] = [
  ['prototype', prototypeContent, [8, 14, 14]],
  ['full', fullContent, [18, 35, 36]],
]

describe.each(maps)('%s map', (_name, content, size) => {
  const { islands, routes, contracts, balance } = content
  const byId = new Map(islands.map((island) => [island.id, island]))

  function at(id: string): Island {
    const island = byId.get(id)
    if (!island) throw new Error(`Unknown island ${id}`)
    return island
  }

  /** The nearest of the four axes; the screen Y points down. */
  function axisOf(a: Island, b: Island): Axis {
    const axes = ['EW', 'NE-SW', 'NS', 'NW-SE'] as const
    const degrees = (Math.atan2(a.y - b.y, b.x - a.x) * 180) / Math.PI
    return axes[Math.round((degrees + 360) / 45) % 4] ?? 'EW'
  }

  function shortestPath(from: string, to: string): number {
    const distance = new Map(islands.map(({ id }) => [id, id === from ? 0 : Infinity]))
    const get = (id: string) => distance.get(id) ?? Infinity
    for (let pass = 0; pass < islands.length; pass++) {
      for (const { a, b, length } of routes) {
        distance.set(b, Math.min(get(b), get(a) + length))
        distance.set(a, Math.min(get(a), get(b) + length))
      }
    }
    return get(to)
  }

  function cross(first: Route, second: Route): boolean {
    const side = (p: Island, q: Island, r: Island) =>
      Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))
    const [a, b, c, d] = [at(first.a), at(first.b), at(second.a), at(second.b)]
    return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)
  }

  const pairs = routes.flatMap((first, i) => routes.slice(i + 1).map((second) => [first, second] as const))
  const shareIsland = (p: Route, q: Route) => [q.a, q.b].some((id) => id === p.a || id === p.b)

  it('has the agreed size', () => {
    expect([islands.length, routes.length, contracts.length]).toEqual(size)
  })

  it('has unique ids and known islands', () => {
    for (const list of [islands, routes, contracts]) {
      expect(new Set(list.map(({ id }) => id)).size).toBe(list.length)
    }
    for (const { a, b } of [...routes, ...contracts]) {
      expect(at(a)).not.toBe(at(b))
    }
  })

  it('keeps islands inside the field', () => {
    for (const { x, y } of islands) {
      expect(x > 0 && x < FIELD.width && y > 0 && y < FIELD.height).toBe(true)
    }
  })

  it.each(routes)('$id lies along $axis', ({ a, b, axis }) => {
    expect(axisOf(at(a), at(b))).toBe(axis)
  })

  it('has no crossing routes', () => {
    const crossing = pairs.filter(([p, q]) => !shareIsland(p, q) && cross(p, q))
    expect(crossing).toEqual([])
  })

  it('is connected', () => {
    for (const { id } of islands) expect(shortestPath('kromka', id)).toBeLessThan(Infinity)
  })

  it.each(contracts)('$id is worth its shortest path, $value', ({ a, b, value }) => {
    expect(shortestPath(a, b)).toBe(value)
  })

  it('has points for every route length', () => {
    for (const { length } of routes) expect(balance.routePoints[length]).toBeGreaterThan(0)
  })

  it('has enough contracts for the largest party', () => {
    expect(contracts.length).toBeGreaterThanOrEqual(balance.maxPlayers * balance.startingContracts)
  })

  it('has 82 cargo cards', () => {
    expect(6 * balance.cardsPerCargo + balance.gasCards).toBe(82)
  })

  it('keeps islands apart, and routes away from other islands', () => {
    const close = islands.flatMap(({ id, x, y }) =>
      routes.flatMap((route) => {
        if (route.a === id || route.b === id) return []
        const [a, b] = [at(route.a), at(route.b)]
        const [dx, dy] = [b.x - a.x, b.y - a.y]
        const share = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)))
        return Math.hypot(x - a.x - share * dx, y - a.y - share * dy) < 80 ? [`${route.id} touches ${id}`] : []
      }),
    )
    expect(close).toEqual([])
  })
})
