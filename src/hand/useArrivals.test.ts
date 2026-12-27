import { expect, it } from 'vitest'
import { findArrivals } from './useArrivals.ts'

it('notices new cargo and freshly completed contracts only', () => {
  const contract = (id: string, completion: 'normal' | 'bonus' | null) => ({ id, completion }) as never
  expect(
    findArrivals(
      { hand: ['tea', 'salt', 'salt'], contracts: [contract('a', null), contract('b', 'bonus')] },
      { hand: ['tea', 'tea', 'salt', 'gas'], contracts: [contract('a', 'bonus'), contract('b', 'bonus'), contract('c', 'bonus')] },
    ),
  ).toEqual({ cargo: ['tea', 'gas'], completed: ['a'] })
})
