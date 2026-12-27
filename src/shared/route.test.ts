import { describe, expect, it } from 'vitest'
import { parseRoute } from './route.ts'

describe('parseRoute', () => {
  it.each([
    ['#/table', 'table'],
    ['#/hand', 'hand'],
    ['#/hand/', 'hand'],
    ['#/hand?room=ABCD', 'hand'],
    ['#/hand/ABCD', 'hand'],
    ['', 'home'],
    ['#', 'home'],
    ['#/', 'home'],
    ['#/tablet', 'home'],
    ['#/unknown', 'home'],
  ])('maps %j to %s', (hash, expected) => {
    expect(parseRoute(hash)).toBe(expected)
  })
})
