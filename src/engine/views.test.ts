import { describe, expect, it } from 'vitest'
import { act, edit, engine, newGame, open, passUntilRound, playerOf, startedGame, withContracts } from './testing/kit.ts'
import { scramble } from './testing/scramble.ts'

describe('public view', () => {
  it('shows exactly the agreed fields', () => {
    const view = engine.publicView(startedGame())
    expect(Object.keys(view).sort()).toEqual([
      'contractDeckCount', 'deckCount', 'discard', 'docks', 'forecast', 'map', 'phase', 'players', 'result', 'round',
      'rounds', 'routes', 'season', 'turn', 'wind',
    ])
    expect(view.players).toEqual([
      { id: 'ann', handCount: 4, contractCount: 3, choosingContracts: false, routePoints: 0 },
      { id: 'bob', handCount: 4, contractCount: 3, choosingContracts: false, routePoints: 0 },
    ])
    expect(view).toMatchObject({ deckCount: 82 - 8 - 6, contractDeckCount: 8, rounds: 6, result: null })
    expect(view.turn).toEqual({ playerId: 'ann', position: 0, actionsLeft: 2, vaneUsed: false })
  })

  it('shows who is still choosing contracts', () => {
    const state = act(newGame(), 'bob', { type: 'chooseContracts', keep: playerOf(newGame(), 'bob').offer?.contracts ?? [] }).state
    expect(engine.publicView(state).players.map((player) => player.choosingContracts)).toEqual([true, false])
    expect(engine.publicView(state).turn).toBeNull()
  })

  it('does not depend on any secret', () => {
    for (const state of [newGame(3), startedGame(3), act(startedGame(), 'ann', { type: 'drawContracts' }).state]) {
      const other = scramble(state)
      expect(other).not.toEqual(state)
      expect(engine.publicView(other)).toEqual(engine.publicView(state))
    }
  })

  it('does not reveal completed contracts before the end', () => {
    const state = withContracts(startedGame(), 'ann', [open('kromka-rog'), open('rog-sad')])
    const completed = edit(state, (draft) => {
      for (const held of playerOf(draft, 'ann').contracts) held.completion = 'bonus'
    })
    expect(engine.publicView(completed)).toEqual(engine.publicView(state))
  })
})

describe('private view', () => {
  it("shows the player's own cards, contracts and offer", () => {
    const { state } = act(startedGame(), 'ann', { type: 'drawContracts' })
    const { hand, contracts, offer } = playerOf(state, 'ann')
    expect(engine.privateView(state, 'ann')).toMatchObject({ playerId: 'ann', hand, contracts, offer })
  })

  it("does not depend on other players' secrets", () => {
    for (const state of [newGame(3), startedGame(3), act(startedGame(), 'ann', { type: 'drawContracts' }).state]) {
      for (const id of state.playerOrder) {
        expect(engine.privateView(scramble(state, id), id)).toEqual(engine.privateView(state, id))
      }
    }
  })

  it('explains why nothing is available in another turn, but still shows prices', () => {
    const { options } = engine.privateView(startedGame(), 'bob')
    expect(options.docks).toEqual(['not-your-turn', 'not-your-turn', 'not-your-turn'])
    expect(options).toMatchObject({
      loadBlind: 'not-your-turn', drawContracts: 'not-your-turn', turnVane: 'not-your-turn', endTurn: { blocked: 'not-your-turn' },
    })
    expect(options.routes['kromka-fonar']?.blocked).toBe('not-your-turn')
    expect(options.routes['kromka-fonar']?.cost).toBeGreaterThan(0)
  })

  it('refuses strangers', () => {
    expect(() => engine.privateView(startedGame(), 'eve')).toThrow()
  })
})

it('views share no objects with the state', () => {
  const objectsIn = (value: unknown): object[] =>
    typeof value === 'object' && value !== null ? [value, ...Object.values(value).flatMap(objectsIn)] : []
  const claimed = edit(startedGame(), (draft) => {
    draft.routes['kromka-fonar'] = ['bob']
  })
  for (const state of [newGame(), act(claimed, 'ann', { type: 'drawContracts' }).state, passUntilRound(claimed, 7)]) {
    const own = new Set(objectsIn(state))
    const seen = [engine.publicView(state), ...state.playerOrder.map((id) => engine.privateView(state, id))]
    expect(objectsIn(seen).filter((object) => own.has(object))).toEqual([])
  }
})
