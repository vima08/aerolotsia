import { describe, expect, it } from 'vitest'
import { createRng, randomInt, shuffle } from './rng.ts'

describe('random generator', () => {
  it('repeats itself for the same seed', () => {
    const draw = (seed: [number, number, number, number]) => {
      const rng = createRng(seed)
      return Array.from({ length: 20 }, () => randomInt(rng, 1000))
    }
    expect(draw([1, 2, 3, 4])).toEqual(draw([1, 2, 3, 4]))
    expect(draw([1, 2, 3, 4])).not.toEqual(draw([4, 2, 3, 1]))
    expect(new Set(draw([0, 0, 0, 0])).size).toBeGreaterThan(10)
  })

  it('is roughly uniform', () => {
    const rng = createRng([9, 9, 9, 9])
    const counts = [0, 0, 0, 0, 0, 0, 0]
    for (let i = 0; i < 70_000; i++) {
      const value = randomInt(rng, 7)
      counts[value] = (counts[value] ?? 0) + 1
    }
    for (const count of counts) expect(Math.abs(count - 10_000)).toBeLessThan(500)
  })

  it('shuffles without losing items', () => {
    const items = Array.from({ length: 82 }, (_, i) => i)
    const shuffled = shuffle(createRng([1, 2, 3, 4]), [...items])
    expect(shuffled).not.toEqual(items)
    expect([...shuffled].sort((a, b) => a - b)).toEqual(items)
  })
})
