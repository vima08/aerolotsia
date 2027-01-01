import { describe, expect, it } from 'vitest'
import { act, edit, engine, newGame, passUntilRound, startedGame } from '../engine/testing/kit.ts'
import { readIntent, readPrivateSnapshot, readPublicView, readSecretRecord } from './schema.ts'

const states = {
  setup: newGame(3),
  playing: startedGame(3),
  offer: act(startedGame(), 'ann', { type: 'drawContracts' }).state,
  finished: passUntilRound(startedGame(), 7),
}

describe('stored documents', () => {
  it.each(Object.entries(states))('survive writing and reading: %s', (_, state) => {
    const record = { startRev: 1, state, replies: { ann: { intentId: 'x', refusal: 'stale' as const } } }
    expect(readSecretRecord(JSON.stringify(record))).toEqual(record)
    const view = engine.publicView(state)
    expect(readPublicView(JSON.stringify(view))).toEqual(view)
    for (const id of state.playerOrder) {
      const snapshot = { view: engine.privateView(state, id), reply: null }
      expect(readPrivateSnapshot(JSON.stringify(snapshot))).toEqual(snapshot)
    }
  })

  it('without a map come from the time when there was only the small one', () => {
    const { map, ...state } = states.playing
    expect(map).toBe('small')
    expect(readSecretRecord(JSON.stringify({ startRev: 1, state, replies: {} }))?.state).toEqual(states.playing)
    const view = { ...engine.publicView(states.playing), map: undefined }
    expect(readPublicView(JSON.stringify(view))?.map).toBe('small')
  })

  it('without the time a contract was taken keep the penalty it was taken with', () => {
    const state = edit(states.playing, (draft) => {
      for (const player of Object.values(draft.players)) for (const held of player.contracts) Reflect.deleteProperty(held, 'drawn')
    })
    expect(JSON.stringify(state)).not.toContain('drawn')
    expect(readSecretRecord(JSON.stringify({ startRev: 1, state, replies: {} }))?.state).toEqual(states.playing)
  })

  it('read as null when damaged', () => {
    expect(readSecretRecord(null)).toBeNull()
    expect(readSecretRecord('not json')).toBeNull()
    expect(readSecretRecord(JSON.stringify({ startRev: 1, state: { ...states.playing, deck: ['gold'] }, replies: {} }))).toBeNull()
  })
})

describe('intents', () => {
  const intent = (action: unknown) => JSON.stringify({ intentId: 'x', expectedRev: 1, action })

  it('accept every kind of action', () => {
    for (const action of [
      { type: 'chooseContracts', keep: ['kromka-rog'] },
      { type: 'loadDock', dock: 0 },
      { type: 'loadBlind' },
      { type: 'claimRoute', routeId: 'kromka-fonar', payment: ['tea', 'gas'] },
      { type: 'drawContracts' },
      { type: 'turnVane', card: 'gas', rotation: 'cw' },
      { type: 'endTurn', discard: [] },
    ]) {
      expect(readIntent(intent(action))?.action).toEqual(action)
    }
  })

  it.each([
    [{ type: 'cheat' }],
    [{ type: 'loadDock', dock: '0' }],
    [{ type: 'claimRoute', routeId: 'kromka-fonar' }],
    [{ type: 'endTurn', discard: ['gold'] }],
    [{ type: 'endTurn', discard: Array(100).fill('tea') }],
    [null],
  ])('reject %j', (action) => {
    expect(readIntent(intent(action))).toBeNull()
  })
})
