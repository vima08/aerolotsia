import { describe, expect, it } from 'vitest'
import type { Card, GameState } from './index.ts'
import { act, currentPlayer, edit, engine, eventTypes, open, passUntilRound, playerOf, refusal, startedGame, withContracts, withHand, withWind } from './testing/kit.ts'

const claimTea = { type: 'claimRoute', routeId: 'kromka-fonar', payment: ['tea', 'tea', 'tea'] as Card[] } as const

/** ann owns fonar-rog, so kromka-fonar would connect kromka and rog. */
function oneRouteAway(state: GameState): GameState {
  const ready = withHand(withWind(state, 'NE-SW'), 'ann', ['tea', 'tea', 'tea'])
  return edit(ready, (draft) => {
    draft.routes['fonar-rog'] = ['ann']
  })
}

function onTop(state: GameState, ids: string[]): GameState {
  return edit(state, (draft) => {
    for (const player of Object.values(draft.players)) {
      draft.contractDeck.push(...player.contracts.map(({ id }) => id))
      player.contracts = []
    }
    draft.contractDeck = [...ids, ...draft.contractDeck.filter((id) => !ids.includes(id))]
  })
}

describe('drawing contracts', () => {
  it('spends an action and offers 2, visible only to the player', () => {
    const state = startedGame()
    const top = state.contractDeck.slice(0, 2)
    const { state: next, events } = act(state, 'ann', { type: 'drawContracts' })
    expect(playerOf(next, 'ann').offer).toEqual({ contracts: top, minKept: 1 })
    expect(next.contractDeck).toEqual(state.contractDeck.slice(2))
    expect(next.turn?.actionsLeft).toBe(1)
    expect(events).toEqual([
      { type: 'contractsOffered', visibility: 'public', playerId: 'ann', count: 2 },
      { type: 'contractsRevealed', visibility: 'ann', contracts: top },
    ])
  })

  it('blocks everything else until the choice is made', () => {
    const { state } = act(startedGame(), 'ann', { type: 'drawContracts' })
    expect(refusal(state, 'ann', { type: 'loadBlind' })).toBe('contract-choice-pending')
    expect(refusal(state, 'ann', { type: 'drawContracts' })).toBe('contract-choice-pending')
    expect(refusal(state, 'ann', { type: 'turnVane', card: 'gas', rotation: 'cw' })).toBe('contract-choice-pending')
    expect(refusal(state, 'ann', { type: 'endTurn', discard: [] })).toBe('contract-choice-pending')
    expect(refusal(state, 'ann', { type: 'chooseContracts', keep: [] })).toBe('too-few-contracts-kept')
  })

  it('keeps the chosen one and puts the other under the deck', () => {
    const drawn = act(startedGame(), 'ann', { type: 'drawContracts' }).state
    const [a = '', b = ''] = playerOf(drawn, 'ann').offer?.contracts ?? []
    const { state, events } = act(drawn, 'ann', { type: 'chooseContracts', keep: [b] })
    expect(playerOf(state, 'ann').contracts.at(-1)).toEqual(open(b, 1, true))
    expect(state.contractDeck.at(-1)).toBe(a)
    expect(state.turn?.actionsLeft).toBe(1)
    expect(events[0]).toEqual({ type: 'contractsChosen', visibility: 'public', playerId: 'ann', kept: 1, returned: 1 })
  })

  it('offers the last contract alone and then nothing', () => {
    const last = edit(startedGame(), (draft) => {
      playerOf(draft, 'bob').contracts.push(...draft.contractDeck.splice(1).map((id) => open(id)))
    })
    const drawn = act(last, 'ann', { type: 'drawContracts' }).state
    const offer = playerOf(drawn, 'ann').offer
    expect(offer?.contracts).toHaveLength(1)
    const { state } = act(drawn, 'ann', { type: 'chooseContracts', keep: offer?.contracts ?? [] })
    expect(refusal(state, 'ann', { type: 'drawContracts' })).toBe('no-contracts-left')
  })
})

describe('the last round', () => {
  it('has no new contracts', () => {
    const before = passUntilRound(startedGame(), 5)
    expect(engine.privateView(before, currentPlayer(before)).options.drawContracts).toBeNull()
    const last = passUntilRound(before, 6)
    const id = currentPlayer(last)
    expect(refusal(last, id, { type: 'drawContracts' })).toBe('last-round')
    expect(engine.privateView(last, id).options.drawContracts).toBe('last-round')
  })
})

describe('completing contracts', () => {
  it('gives the bonus in the season the contract was received', () => {
    const state = withContracts(oneRouteAway(startedGame()), 'ann', [open('kromka-rog'), open('kromka-chaika')])
    const { state: next, events } = act(state, 'ann', claimTea)
    expect(playerOf(next, 'ann').contracts.map(({ completion }) => completion)).toEqual(['bonus', null])
    expect(events).toContainEqual({ type: 'contractCompleted', visibility: 'ann', contractId: 'kromka-rog' })
    expect(eventTypes(events)).not.toContain('contractCompleted')
  })

  it('gives no bonus in a later season', () => {
    const later = edit(passUntilRound(startedGame(), 4), (draft) => {
      draft.startIndex = 1
    })
    const state = withContracts(oneRouteAway(later), 'ann', [open('kromka-rog', 1)])
    const { state: next } = act(state, 'ann', claimTea)
    expect(playerOf(next, 'ann').contracts[0]?.completion).toBe('plain')
  })

  it('gives no bonus for a contract that was already connected when received', () => {
    const connected = edit(startedGame(), (draft) => {
      draft.routes['kromka-fonar'] = ['ann']
      draft.routes['fonar-rog'] = ['bob', 'ann']
    })
    const drawn = act(onTop(connected, ['kromka-rog', 'kromka-chaika']), 'ann', { type: 'drawContracts' }).state
    const { state } = act(drawn, 'ann', { type: 'chooseContracts', keep: ['kromka-rog'] })
    expect(playerOf(state, 'ann').contracts).toEqual([{ id: 'kromka-rog', season: 1, drawn: true, completion: 'plain' }])
  })

  it('records the season in which a contract was drawn', () => {
    const later = edit(passUntilRound(startedGame(), 4), (draft) => {
      draft.startIndex = 1
    })
    const drawn = act(later, 'ann', { type: 'drawContracts' }).state
    const keep = playerOf(drawn, 'ann').offer?.contracts ?? []
    const { state } = act(drawn, 'ann', { type: 'chooseContracts', keep })
    expect(playerOf(state, 'ann').contracts.slice(-2).map(({ season }) => season)).toEqual([2, 2])
  })

  it("ignores other companies' routes", () => {
    const state = edit(withContracts(oneRouteAway(startedGame()), 'ann', [open('kromka-rog')]), (draft) => {
      draft.routes['fonar-rog'] = ['bob']
    })
    const { state: next } = act(state, 'ann', claimTea)
    expect(playerOf(next, 'ann').contracts[0]?.completion).toBeNull()
  })
})
