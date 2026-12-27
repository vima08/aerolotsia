import { describe, expect, it } from 'vitest'
import { prototypeContent } from '../content/prototype.ts'
import { createEngine, type Axis, type Card, type GameState, type Route } from './index.ts'
import { act, edit, engine, eventTypes, pass, playerOf, refusal, SEED, startedGame, withHand, withWind } from './testing/kit.ts'

const cost = (state: GameState, routeId: string, id = 'ann') => engine.privateView(state, id).options.routes[routeId]?.cost
const claim = (routeId: string, payment: Card[]) => ({ type: 'claimRoute', routeId, payment }) as const
const tea = (count: number) => Array<Card>(count).fill('tea')
const gas = (count: number) => Array<Card>(count).fill('gas')

describe('wind and price', () => {
  // kromka-fonar: EW, length 3; pristan-gnezdo: NS, length 3; fonar-sad: NE-SW, length 4; kromka-sad: NW-SE, length 3.
  it.each<[Axis, number, number, number, number]>([
    ['EW', 2, 4, 4, 3],
    ['NS', 4, 2, 4, 3],
    ['NE-SW', 3, 3, 3, 4],
    ['NW-SE', 3, 3, 5, 2],
  ])('%s wind', (wind, ew, ns, neSw, nwSe) => {
    const state = withWind(startedGame(), wind)
    expect(cost(state, 'kromka-fonar')).toBe(ew)
    expect(cost(state, 'pristan-gnezdo')).toBe(ns)
    expect(cost(state, 'fonar-sad')).toBe(neSw)
    expect(cost(state, 'kromka-sad')).toBe(nwSe)
  })

  it('never drops below 1', () => {
    const short: Route = { id: 'short', a: 'kromka', b: 'rog', length: 1, cargo: 'tea', axis: 'EW' }
    const custom = createEngine({ ...prototypeContent, routes: [...prototypeContent.routes, short] })
    const state = edit(custom.createGame({ playerIds: ['ann', 'bob'], seed: SEED }), (draft) => {
      draft.windDeck[0] = 'EW'
    })
    expect(custom.privateView(state, 'ann').options.routes.short?.cost).toBe(1)
  })
})

describe('claiming a route', () => {
  const calm = (hand: Card[]) => withHand(withWind(startedGame(), 'NE-SW'), 'ann', hand)

  it('discards the payment and marks the owner', () => {
    const state = calm(['tea', 'salt', 'tea', 'tea'])
    const { state: next, events } = act(state, 'ann', claim('kromka-fonar', tea(3)))
    expect(next.routes['kromka-fonar']).toEqual(['ann'])
    expect(playerOf(next, 'ann').hand).toEqual(['salt'])
    expect(next.discard).toEqual(tea(3))
    expect(next.turn?.actionsLeft).toBe(1)
    expect(events[0]).toEqual({
      type: 'routeClaimed', visibility: 'public', playerId: 'ann', routeId: 'kromka-fonar', payment: tea(3), secondBoard: false,
    })
  })

  it('accepts gas for any card, even when it is not needed', () => {
    const state = calm(['tea', 'tea', 'tea', 'gas', 'gas', 'gas'])
    act(state, 'ann', claim('kromka-fonar', ['tea', 'gas', 'gas']))
    act(state, 'ann', claim('kromka-fonar', gas(3)))
    act(state, 'ann', claim('fonar-pristan', ['tea', 'gas', 'gas']))
    act(state, 'ann', claim('fonar-pristan', gas(3)))
  })

  it('takes different kinds for a mixed route', () => {
    const state = calm(['tea', 'tea', 'salt', 'glass'])
    act(state, 'ann', claim('fonar-pristan', ['tea', 'salt', 'glass']))
    expect(refusal(state, 'ann', claim('fonar-pristan', ['tea', 'tea', 'salt']))).toBe('invalid-payment')
  })

  it('refuses a wrong payment', () => {
    const state = calm(['tea', 'tea', 'tea', 'tea', 'salt'])
    expect(refusal(state, 'ann', claim('kromka-fonar', tea(2)))).toBe('invalid-payment')
    expect(refusal(state, 'ann', claim('kromka-fonar', tea(4)))).toBe('invalid-payment')
    expect(refusal(state, 'ann', claim('kromka-fonar', ['tea', 'tea', 'salt']))).toBe('invalid-payment')
    expect(refusal(state, 'ann', claim('kromka-fonar', ['tea', 'tea', 'gas']))).toBe('card-not-in-hand')
  })

  it('refuses unknown routes and unaffordable ones', () => {
    const state = calm(['tea', 'tea', 'salt'])
    expect(refusal(state, 'ann', claim('nowhere', []))).toBe('unknown-route')
    expect(refusal(state, 'ann', claim('constructor', []))).toBe('unknown-route')
    expect(refusal(state, 'ann', claim('kromka-fonar', tea(3)))).toBe('not-enough-cargo')
  })

  it('suggests a payment that saves gas', () => {
    const { routes } = engine.privateView(calm(['gas', 'tea', 'gas', 'tea', 'tea', 'salt']), 'ann').options
    expect(routes['kromka-fonar']).toEqual({ cost: 3, secondBoard: false, payment: tea(3), blocked: null })
    expect(routes['fonar-pristan']?.payment?.toSorted()).toEqual(['gas', 'salt', 'tea'])
    expect(routes['rog-pristan']).toMatchObject({ payment: null, blocked: 'not-enough-cargo' })
  })
})

describe('second board', () => {
  const annOwns = (players = 2) => {
    const state = withHand(withWind(startedGame(players), 'NE-SW'), 'ann', tea(3))
    return pass(act(state, 'ann', claim('kromka-fonar', tea(3))).state, 'ann').state
  }

  it('costs 1 more and gives the first owner a card', () => {
    const state = withHand(annOwns(), 'bob', tea(4))
    expect(cost(state, 'kromka-fonar', 'bob')).toBe(4)
    expect(refusal(state, 'bob', claim('kromka-fonar', tea(3)))).toBe('invalid-payment')

    const { state: next, events } = act(state, 'bob', claim('kromka-fonar', tea(4)))
    expect(next.routes['kromka-fonar']).toEqual(['ann', 'bob'])
    const received = playerOf(next, 'ann').hand
    expect(received).toHaveLength(1)
    expect(eventTypes(events)).toEqual(['routeClaimed', 'ownerCompensated'])
    expect(events).toContainEqual({ type: 'cargoReceived', visibility: 'ann', cards: received })
  })

  it('can push the first owner over the limit until the end of their own turn', () => {
    let state = withHand(annOwns(), 'bob', tea(4))
    state = withHand(state, 'ann', Array<Card>(10).fill('salt'))
    state = act(state, 'bob', claim('kromka-fonar', tea(4))).state
    expect(playerOf(state, 'ann').hand).toHaveLength(11)
    state = pass(state, 'bob').state
    expect(refusal(state, 'ann', { type: 'endTurn', discard: [] })).toBe('invalid-discard')
    expect(playerOf(act(state, 'ann', { type: 'endTurn', discard: ['salt'] }).state, 'ann').hand).toHaveLength(10)
  })

  it('is closed to the same company and to a third one', () => {
    const again = withHand(annOwns(3), 'bob', tea(4))
    const full = pass(act(again, 'bob', claim('kromka-fonar', tea(4))).state, 'bob').state
    expect(refusal(full, 'cid', claim('kromka-fonar', []))).toBe('route-full')
    const back = pass(full, 'cid').state
    expect(refusal(back, 'ann', claim('kromka-fonar', []))).toBe('route-already-yours')
    expect(engine.privateView(back, 'ann').options.routes['kromka-fonar']).toMatchObject({ cost: null, payment: null })
  })

  it('needs a route of length 3 or more', () => {
    const short: Route = { id: 'short', a: 'kromka', b: 'rog', length: 2, cargo: 'tea', axis: 'EW' }
    const custom = createEngine({ ...prototypeContent, routes: [...prototypeContent.routes, short] })
    const state = edit(withHand(startedGame(), 'ann', tea(4)), (draft) => {
      draft.routes.short = ['bob']
    })
    expect(refusal(state, 'ann', claim('short', tea(3)), custom)).toBe('second-board-not-allowed')
  })
})
