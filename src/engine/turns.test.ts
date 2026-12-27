import { describe, expect, it } from 'vitest'
import type { Card } from './index.ts'
import { act, currentPlayer, edit, engine, eventTypes, pass, passUntilRound, playerOf, refusal, startedGame, withHand, withWind } from './testing/kit.ts'

describe('a turn', () => {
  it('has two actions, which may be the same', () => {
    let { state } = act(startedGame(), 'ann', { type: 'loadBlind' })
    state = act(state, 'ann', { type: 'loadBlind' }).state
    for (const action of [{ type: 'loadBlind' }, { type: 'loadDock', dock: 0 }, { type: 'drawContracts' }] as const) {
      expect(refusal(state, 'ann', action)).toBe('no-actions-left')
    }
    expect(refusal(state, 'ann', { type: 'claimRoute', routeId: 'kromka-fonar', payment: [] })).toBe('no-actions-left')
    expect(currentPlayer(state)).toBe('ann')
  })

  it('may end early and passes to the next player', () => {
    const { state, events } = act(startedGame(), 'ann', { type: 'endTurn', discard: [] })
    expect(currentPlayer(state)).toBe('bob')
    expect(state.turn).toEqual({ position: 1, actionsLeft: 2, vaneUsed: false })
    expect(eventTypes(events)).toEqual(['turnStarted'])
  })

  it('belongs to one player', () => {
    const state = startedGame()
    expect(refusal(state, 'bob', { type: 'loadBlind' })).toBe('not-your-turn')
    expect(refusal(state, 'bob', { type: 'endTurn', discard: [] })).toBe('not-your-turn')
    expect(refusal(state, 'eve', { type: 'loadBlind' })).toBe('unknown-player')
    expect(refusal(state, 'toString', { type: 'loadBlind' })).toBe('unknown-player')
  })

  it('refuses an unknown action', () => {
    expect(refusal(startedGame(), 'ann', { type: 'cheat' } as never)).toBe('unknown-action')
  })
})

describe('hand limit', () => {
  const twelve: Card[] = [...Array<Card>(6).fill('tea'), ...Array<Card>(6).fill('salt')]

  it('makes the player discard exactly the extra cards', () => {
    const state = withHand(startedGame(), 'ann', twelve)
    const end = (discard: Card[]) => refusal(state, 'ann', { type: 'endTurn', discard })
    expect(end([])).toBe('invalid-discard')
    expect(end(['tea'])).toBe('invalid-discard')
    expect(end(['tea', 'tea', 'salt'])).toBe('invalid-discard')
    expect(end(['tea', 'glass'])).toBe('card-not-in-hand')
    expect(engine.privateView(state, 'ann').options.endTurn).toEqual({ blocked: null, discardCount: 2 })

    const { state: next, events } = act(state, 'ann', { type: 'endTurn', discard: ['tea', 'salt'] })
    expect(playerOf(next, 'ann').hand).toHaveLength(10)
    expect(next.discard).toEqual(['tea', 'salt'])
    expect(eventTypes(events)).toEqual(['cargoDiscarded', 'turnStarted'])
  })

  it('does not allow discarding within the limit', () => {
    const state = withHand(startedGame(), 'ann', ['tea'])
    expect(refusal(state, 'ann', { type: 'endTurn', discard: ['tea'] })).toBe('invalid-discard')
  })
})

describe('the vane', () => {
  const ready = () => withHand(withWind(startedGame(), 'EW'), 'ann', ['tea', 'salt'])

  it.each([
    ['cw', 'NW-SE'],
    ['ccw', 'NE-SW'],
  ] as const)('turns the wind %s to %s for a card and no action', (rotation, wind) => {
    const { state, events } = act(ready(), 'ann', { type: 'turnVane', card: 'tea', rotation })
    expect(engine.publicView(state).wind).toBe(wind)
    expect(playerOf(state, 'ann').hand).toEqual(['salt'])
    expect(state.discard).toEqual(['tea'])
    expect(state.turn).toEqual({ position: 0, actionsLeft: 2, vaneUsed: true })
    expect(events).toEqual([{ type: 'vaneTurned', visibility: 'public', playerId: 'ann', card: 'tea', rotation, wind }])
  })

  it('works once per turn, also after the last action', () => {
    let state = ready()
    state = act(state, 'ann', { type: 'loadBlind' }).state
    state = act(state, 'ann', { type: 'loadBlind' }).state
    state = act(state, 'ann', { type: 'turnVane', card: 'tea', rotation: 'cw' }).state
    expect(refusal(state, 'ann', { type: 'turnVane', card: 'salt', rotation: 'cw' })).toBe('vane-already-used')
  })

  it('adds up between players and resets with the round', () => {
    let state = withHand(ready(), 'bob', ['glass'])
    const forecast = engine.publicView(state).forecast
    state = pass(act(state, 'ann', { type: 'turnVane', card: 'tea', rotation: 'ccw' }).state, 'ann').state
    expect(engine.publicView(state).wind).toBe('NE-SW')
    state = act(state, 'bob', { type: 'turnVane', card: 'glass', rotation: 'ccw' }).state
    expect(engine.publicView(state).wind).toBe('NS')
    state = pass(state, 'bob').state
    expect(state.round).toBe(2)
    expect(engine.publicView(state).wind).toBe(forecast)
  })

  it('needs a card from the hand and a real direction', () => {
    expect(refusal(ready(), 'ann', { type: 'turnVane', card: 'glass', rotation: 'cw' })).toBe('card-not-in-hand')
    expect(refusal(ready(), 'ann', { type: 'turnVane', card: 'tea', rotation: 'up' as never })).toBe('invalid-rotation')
  })
})

describe('renaming a player', () => {
  const swap = (value: unknown) => JSON.parse(JSON.stringify(value).replaceAll('"bob"', '"new"')) as unknown

  it('changes nothing but the id, in the middle and at the end of a game', () => {
    const middle = edit(startedGame(), (draft) => {
      draft.routes['kromka-fonar'] = ['bob', 'ann']
    })
    for (const state of [middle, passUntilRound(middle, 7)]) {
      const before = structuredClone(state)
      expect(engine.renamePlayer(state, 'bob', 'new')).toEqual(swap(state))
      expect(state).toEqual(before)
    }
  })

  it('refuses unknown and taken ids', () => {
    expect(() => engine.renamePlayer(startedGame(), 'eve', 'new')).toThrow()
    expect(() => engine.renamePlayer(startedGame(), 'bob', 'ann')).toThrow()
  })
})

describe('rounds and seasons', () => {
  it('gives everyone one turn per round and shifts the first player each season', () => {
    let state = edit(startedGame(3), (draft) => {
      draft.startIndex = 2
    })
    const order: string[] = []
    while (state.phase === 'playing') {
      order.push(`${state.round}${currentPlayer(state)}`)
      state = pass(state, currentPlayer(state)).state
    }
    const season = (rounds: number[], ids: string[]) => rounds.flatMap((round) => ids.map((id) => `${round}${id}`))
    expect(order).toEqual([
      ...season([1, 2, 3], ['cid', 'ann', 'bob']),
      ...season([4, 5, 6], ['ann', 'bob', 'cid']),
    ])
  })

  it('announces the season and shows the forecast except in the last round', () => {
    const state = startedGame()
    expect(engine.publicView(state)).toMatchObject({ round: 1, season: 1, forecast: state.windDeck[1] })
    expect(engine.publicView(passUntilRound(state, 4))).toMatchObject({ round: 4, season: 2 })
    expect(engine.publicView(passUntilRound(state, 6)).forecast).toBeNull()
  })

  it('finishes after the last round', () => {
    const state = passUntilRound(startedGame(), 7)
    expect(state.phase).toBe('finished')
    expect(state.turn).toBeNull()
    expect(state.round).toBe(6)
    expect(state.result).not.toBeNull()
    expect(refusal(state, 'ann', { type: 'loadBlind' })).toBe('game-finished')
    expect(refusal(state, 'ann', { type: 'chooseContracts', keep: [] })).toBe('game-finished')
  })
})
