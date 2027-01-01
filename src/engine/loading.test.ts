import { describe, expect, it } from 'vitest'
import { act, allCards, edit, eventTypes, pass, playerOf, refusal, startedGame } from './testing/kit.ts'

describe('loading a dock', () => {
  it('takes the whole dock, refills it to 2 and adds 1 to the others', () => {
    const state = startedGame()
    const taken = state.docks[1] ?? []
    const { state: next, events } = act(state, 'ann', { type: 'loadDock', dock: 1 })
    expect(playerOf(next, 'ann').hand).toEqual([...playerOf(state, 'ann').hand, ...taken])
    expect(next.docks.map((dock) => dock.length)).toEqual([3, 2, 3])
    expect(next.docks[0]?.slice(0, 2)).toEqual(state.docks[0])
    expect(next.turn?.actionsLeft).toBe(1)
    expect(events[0]).toEqual({ type: 'dockLoaded', visibility: 'public', playerId: 'ann', dock: 1, cards: taken })
    expect(eventTypes(events).filter((type) => type === 'dockRefilled')).toHaveLength(3)
  })

  it('never grows a dock beyond 4 cards', () => {
    let state = startedGame()
    for (const id of ['ann', 'bob']) {
      for (let i = 0; i < 2; i++) state = act(state, id, { type: 'loadDock', dock: 0 }).state
      expect(state.docks.map((dock) => dock.length)).toEqual([2, 4, 4])
      state = pass(state, id).state
    }
    const { state: next } = act(state, 'ann', { type: 'loadDock', dock: 1 })
    expect(next.docks.map((dock) => dock.length)).toEqual([3, 2, 4])
  })

  it('refuses unknown and empty docks', () => {
    const state = startedGame()
    for (const dock of [-1, 3, 0.5]) expect(refusal(state, 'ann', { type: 'loadDock', dock })).toBe('unknown-dock')
    const empty = edit(state, (draft) => {
      draft.deck.push(...(draft.docks[0] ?? []))
      draft.docks[0] = []
    })
    expect(refusal(empty, 'ann', { type: 'loadDock', dock: 0 })).toBe('dock-empty')
  })
})

describe('loading blind', () => {
  it('takes 3 cards from the deck and leaves the docks alone', () => {
    const state = startedGame()
    const { state: next, events } = act(state, 'ann', { type: 'loadBlind' })
    const drawn = playerOf(next, 'ann').hand.slice(4)
    expect(drawn).toHaveLength(3)
    expect(next.docks).toEqual(state.docks)
    expect(next.deck).toHaveLength(state.deck.length - 3)
    expect(next.turn?.actionsLeft).toBe(1)
    expect(events).toEqual([
      { type: 'blindLoaded', visibility: 'public', playerId: 'ann', count: 3 },
      { type: 'cargoReceived', visibility: 'ann', cards: drawn },
    ])
  })
})

describe('an exhausted deck', () => {
  const almostEmpty = (left: number) =>
    edit(startedGame(), (draft) => {
      draft.discard = draft.deck.splice(left)
    })

  it('reshuffles the discard pile in the middle of a draw', () => {
    const state = almostEmpty(1)
    const { state: next, events } = act(state, 'ann', { type: 'loadBlind' })
    expect(playerOf(next, 'ann').hand).toHaveLength(7)
    expect(next.discard).toEqual([])
    expect(next.deck).toHaveLength(state.discard.length - 2)
    const reshuffled = [...playerOf(next, 'ann').hand.slice(5), ...next.deck]
    expect(reshuffled).not.toEqual(state.discard)
    expect([...reshuffled].sort()).toEqual([...state.discard].sort())
    expect(allCards(next)).toHaveLength(82)
    expect(eventTypes(events)).toContain('deckReshuffled')
  })

  it('gives what is left when the discard pile is empty too', () => {
    const drained = (left: number) =>
      edit(startedGame(), (draft) => {
        playerOf(draft, 'bob').hand.push(...draft.deck.splice(left))
      })
    const { state: next } = act(drained(2), 'ann', { type: 'loadBlind' })
    expect(playerOf(next, 'ann').hand).toHaveLength(6)
    expect(refusal(drained(0), 'ann', { type: 'loadBlind' })).toBe('no-cargo-left')

    const { state: dock } = act(drained(1), 'ann', { type: 'loadDock', dock: 0 })
    expect(dock.docks.map((cards) => cards.length)).toEqual([1, 2, 2])
  })
})
