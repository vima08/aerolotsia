import { describe, expect, it } from 'vitest'
import { act, allCards, allContracts, engine, eventTypes, newGame, playerOf, refusal, SEED } from './testing/kit.ts'

const seeds = Array.from({ length: 40 }, (_, i) => [i, i * 7, 3, 4] as const)

describe('setup', () => {
  it.each([2, 3])('deals to %i players', (count) => {
    const state = newGame(count)
    expect(state.phase).toBe('setup')
    expect(state.playerOrder).toHaveLength(count)
    for (const id of state.playerOrder) {
      expect(playerOf(state, id).hand).toHaveLength(4)
      expect(playerOf(state, id).offer).toMatchObject({ minKept: 2 })
      expect(playerOf(state, id).offer?.contracts).toHaveLength(3)
    }
    expect(state.docks.map((dock) => dock.length)).toEqual([2, 2, 2])
    expect(allCards(state)).toHaveLength(82)
    expect(new Set(allContracts(state)).size).toBe(14)
  })

  it('uses 12 cards of each cargo and 10 gas', () => {
    const counts: Record<string, number> = {}
    for (const card of allCards(newGame())) counts[card] = (counts[card] ?? 0) + 1
    expect(counts).toEqual({ cloth: 12, copper: 12, tea: 12, amber: 12, salt: 12, glass: 12, gas: 10 })
  })

  it('is determined by the seed', () => {
    expect(newGame()).toEqual(newGame())
    expect(newGame(2, [1, 2, 3, 5]).deck).not.toEqual(newGame().deck)
  })

  it('survives JSON', () => {
    const state = newGame()
    expect(JSON.parse(JSON.stringify(state))).toEqual(state)
  })

  it.each([
    ['one player', ['ann']],
    ['four players', ['ann', 'bob', 'cid', 'dan']],
    ['a repeated player', ['ann', 'ann']],
    ['a reserved id', ['ann', 'public']],
  ])('refuses %s', (_, playerIds) => {
    expect(() => engine.createGame({ playerIds, seed: SEED })).toThrow()
  })

  it('puts every axis in the wind deck once and adds two different ones', () => {
    for (const seed of seeds) {
      const { windDeck } = newGame(2, seed)
      const counts = ['EW', 'NE-SW', 'NS', 'NW-SE'].map((axis) => windDeck.filter((card) => card === axis).length)
      expect(counts.sort()).toEqual([1, 1, 2, 2])
    }
  })

  it('lets the seed pick the first player', () => {
    expect(new Set(seeds.map((seed) => newGame(3, seed).startIndex))).toEqual(new Set([0, 1, 2]))
  })
})

describe('starting contracts', () => {
  it('can be chosen in any order, and the game starts after the last choice', () => {
    const state = newGame(2)
    const [first, second] = ['bob', 'ann'].map((id) => playerOf(state, id).offer?.contracts ?? [])
    const one = act(state, 'bob', { type: 'chooseContracts', keep: first?.slice(0, 2) ?? [] })
    expect(one.state.phase).toBe('setup')
    expect(one.state.turn).toBeNull()

    const two = act(one.state, 'ann', { type: 'chooseContracts', keep: second ?? [] })
    expect(two.state.phase).toBe('playing')
    expect(two.state.turn).toEqual({ position: 0, actionsLeft: 2, vaneUsed: false })
    expect(eventTypes(two.events)).toEqual(['contractsChosen', 'roundStarted', 'turnStarted'])
  })

  it('returns the rest under the deck and records the season', () => {
    const state = newGame(2)
    const [a = '', b = '', c = ''] = playerOf(state, 'ann').offer?.contracts ?? []
    const { state: next } = act(state, 'ann', { type: 'chooseContracts', keep: [c, a] })
    expect(next.contractDeck).toEqual([...state.contractDeck, b])
    expect(playerOf(next, 'ann').offer).toBeNull()
    expect(playerOf(next, 'ann').contracts).toEqual(
      expect.arrayContaining([
        { id: a, season: 1, drawn: false, completion: null },
        { id: c, season: 1, drawn: false, completion: null },
      ]),
    )
  })

  it('refuses bad choices', () => {
    const state = newGame(2)
    const mine = playerOf(state, 'ann').offer?.contracts ?? []
    const [a = '', b = ''] = mine
    const foreign = playerOf(state, 'bob').offer?.contracts[0] ?? ''
    const choose = (keep: string[]) => refusal(state, 'ann', { type: 'chooseContracts', keep })
    expect(choose([a])).toBe('too-few-contracts-kept')
    expect(choose([])).toBe('too-few-contracts-kept')
    expect(choose([a, a])).toBe('invalid-contract-choice')
    expect(choose([a, b, foreign])).toBe('invalid-contract-choice')

    const { state: next } = act(state, 'ann', { type: 'chooseContracts', keep: mine })
    expect(refusal(next, 'ann', { type: 'chooseContracts', keep: mine })).toBe('no-contract-choice')
  })

  it('allows nothing else before everyone has chosen', () => {
    const state = newGame(2)
    expect(refusal(state, 'ann', { type: 'loadBlind' })).toBe('setup-not-finished')
    expect(refusal(state, 'ann', { type: 'endTurn', discard: [] })).toBe('setup-not-finished')
  })
})
