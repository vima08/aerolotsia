import { describe, expect, it } from 'vitest'
import { hashFor, parseRoute } from './route.ts'

describe('parseRoute', () => {
  it.each([
    ['#/table', 'table', null],
    ['#/hand', 'hand', null],
    ['#/hand/', 'hand', null],
    ['#/hand?room=012345', 'hand', '012345'],
    ['#/table?room=012345', 'table', '012345'],
    ['#/hand?room=12345', 'hand', null],
    ['#/hand?room=../../x', 'hand', null],
    ['', 'home', null],
    ['#', 'home', null],
    ['#/', 'home', null],
    ['#/tablet', 'home', null],
  ])('reads %j', (hash, mode, room) => {
    expect(parseRoute(hash)).toEqual({ mode, room })
  })

  it('reads its own links', () => {
    expect(parseRoute(hashFor('hand', '000042'))).toEqual({ mode: 'hand', room: '000042' })
  })
})
