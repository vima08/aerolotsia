import { describe, expect, it } from 'vitest'
import type { Card, GameState, HeldContract } from './index.ts'
import { act, currentPlayer, edit, engine, pass, passUntilRound, playerOf, startedGame } from './testing/kit.ts'

interface Side {
  routes?: string[]
  contracts?: HeldContract[]
  hand?: Card[]
}

/** Plays the last turn of a game in which the players hold exactly this. */
function finish(sides: Record<string, Side>): GameState {
  const last = passUntilRound(startedGame(Object.keys(sides).length), 6)
  let state = edit(last, (draft) => {
    for (const [id, { routes = [], contracts = [], hand = [] }] of Object.entries(sides)) {
      Object.assign(playerOf(draft, id), { contracts, hand })
      for (const route of routes) draft.routes[route] = [...(draft.routes[route] ?? []), id]
    }
  })
  while (state.phase === 'playing') state = pass(state, currentPlayer(state)).state
  return state
}

function resultOf(state: GameState, id: string) {
  const result = state.result?.players.find(({ playerId }) => playerId === id)
  if (!result) throw new Error(`No result for ${id}`)
  return result
}

const done = (id: string, completion: 'plain' | 'bonus' = 'plain'): HeldContract => ({ id, season: 1, drawn: false, completion })
const missed = (id: string, drawn = false): HeldContract => ({ id, season: 1, drawn, completion: null })

describe('scoring', () => {
  it('counts routes by their base length', () => {
    // Lengths 3, 4 and 5.
    const state = finish({ ann: { routes: ['kromka-fonar', 'rog-chaika', 'gnezdo-zvon'] }, bob: {} })
    expect(resultOf(state, 'ann').routePoints).toBe(4 + 6 + 9)
    expect(engine.publicView(state).players[0]?.routePoints).toBe(19)
  })

  it('counts a shared route for both companies', () => {
    const state = finish({ ann: { routes: ['kromka-fonar'] }, bob: { routes: ['kromka-fonar'] } })
    expect([resultOf(state, 'ann').routePoints, resultOf(state, 'bob').routePoints]).toEqual([4, 4])
  })

  it('counts completed, early and missed contracts', () => {
    const state = finish({
      ann: { contracts: [done('kromka-rog'), done('fonar-gnezdo', 'bonus'), missed('rog-sad'), missed('sad-zvon')] },
      bob: {},
    })
    // 6, 6 + 2, half of 7 rounded up, half of 8.
    expect(resultOf(state, 'ann').contracts.map(({ points }) => points)).toEqual([6, 8, -4, -4])
    expect(resultOf(state, 'ann')).toMatchObject({ completedContracts: 2, total: 6 })
  })

  it('takes only a quarter for a missed contract that was drawn during the game', () => {
    const state = finish({ ann: { contracts: [missed('fonar-gnezdo', true), missed('sad-zvon', true), missed('chaika-sad', true)] }, bob: {} })
    // Quarters of 6, 8 and 11, rounded up.
    expect(resultOf(state, 'ann').contracts.map(({ points }) => points)).toEqual([-2, -2, -3])
  })

  it('gives the full value for a completed contract no matter when it was taken', () => {
    const state = finish({ ann: { contracts: [{ ...done('kromka-rog'), drawn: true }, { ...done('fonar-gnezdo', 'bonus'), drawn: true }] }, bob: {} })
    expect(resultOf(state, 'ann').contracts.map(({ points }) => points)).toEqual([6, 8])
  })

  it('gives 5 to the largest connected network, not to the largest number of routes', () => {
    const state = finish({
      ann: { routes: ['kromka-fonar', 'fonar-rog', 'rog-chaika'] },
      bob: { routes: ['kromka-sad', 'sad-pristan', 'chaika-zvon', 'gnezdo-zvon'] },
    })
    expect(resultOf(state, 'ann')).toMatchObject({ networkSize: 4, networkBonus: 5 })
    expect(resultOf(state, 'bob')).toMatchObject({ networkSize: 3, networkBonus: 0 })
  })

  it('gives 5 to everyone who shares the largest network', () => {
    const state = finish({ ann: { routes: ['kromka-fonar'] }, bob: { routes: ['rog-chaika'] }, cid: {} })
    expect(['ann', 'bob', 'cid'].map((id) => resultOf(state, id).networkBonus)).toEqual([5, 5, 0])
  })

  it('counts islands, not routes, in a loop', () => {
    const state = finish({ ann: { routes: ['kromka-fonar', 'fonar-sad', 'kromka-sad'] }, bob: {} })
    expect(resultOf(state, 'ann').networkSize).toBe(3)
  })

  it('gives no network bonus when nobody has a route', () => {
    const state = finish({ ann: {}, bob: {} })
    expect(resultOf(state, 'ann')).toMatchObject({ networkSize: 0, networkBonus: 0, total: 0 })
  })
})

describe('the winner', () => {
  it('has the most points', () => {
    expect(finish({ ann: {}, bob: { routes: ['kromka-fonar'] } }).result?.winners).toEqual(['bob'])
  })

  it('then has more completed contracts', () => {
    // bob: 6 + 6 - 6 = 6 points as well (half of 11, rounded up), with two completed contracts.
    const state = finish({
      ann: { contracts: [done('kromka-pristan')], hand: ['tea', 'tea'] },
      bob: { contracts: [done('kromka-rog'), done('fonar-gnezdo'), missed('chaika-sad')] },
    })
    expect(resultOf(state, 'ann').total).toBe(resultOf(state, 'bob').total)
    expect(state.result?.winners).toEqual(['bob'])
  })

  it('then has more cards', () => {
    expect(finish({ ann: { hand: ['tea'] }, bob: { hand: ['tea', 'gas'] } }).result?.winners).toEqual(['bob'])
  })

  it('otherwise shares the victory', () => {
    expect(finish({ ann: {}, bob: {}, cid: {} }).result?.winners).toEqual(['ann', 'bob', 'cid'])
  })
})

it('scores a contract completed by the very last action', () => {
  let state = passUntilRound(startedGame(), 6)
  state = pass(state, currentPlayer(state)).state
  const id = currentPlayer(state)
  state = edit(state, (draft) => {
    draft.windDeck[5] = 'NE-SW'
    draft.routes['fonar-rog'] = [id]
    Object.assign(playerOf(draft, id), { hand: ['tea', 'tea', 'tea'], contracts: [missed('kromka-rog')] })
  })
  state = act(state, id, { type: 'claimRoute', routeId: 'kromka-fonar', payment: ['tea', 'tea', 'tea'] }).state
  state = pass(state, id).state
  expect(resultOf(state, id)).toMatchObject({ completedContracts: 1, routePoints: 8, networkSize: 3 })
})
