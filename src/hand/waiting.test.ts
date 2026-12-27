import { describe, expect, it } from 'vitest'
import type { PrivateSnapshot } from '../net/schema.ts'
import { isWaiting } from './waiting.ts'

const own = (intentId: string | null, offer: object | null = null) =>
  ({ view: { offer }, reply: intentId && { intentId, refusal: null } }) as unknown as PrivateSnapshot
const sent = { id: 'new', rev: 5 }

describe('waiting for the table', () => {
  it('lasts until the reply comes', () => {
    expect(isWaiting(null, own(null), 5, false)).toBe(false)
    expect(isWaiting(sent, own('old'), 5, false)).toBe(true)
    expect(isWaiting(sent, own('new'), 5, false)).toBe(false)
  })

  it('ends when the game has moved on and the reply was replaced by another one', () => {
    expect(isWaiting(sent, own('old'), 6, false)).toBe(false)
  })

  it('goes on while other players choose their starting contracts', () => {
    expect(isWaiting(sent, own(null, { contracts: [] }), 6, true)).toBe(true)
    expect(isWaiting(sent, own('old'), 6, true)).toBe(false)
  })
})
