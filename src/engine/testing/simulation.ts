import { expect, it } from 'vitest'
import type { Action, GameState } from '../index.ts'
import { createRng } from '../rng.ts'
import { chooseAction } from './bot.ts'
import { allCards, allContracts, currentPlayer, engine } from './kit.ts'
import { scramble } from './scramble.ts'

const GAMES = 1000
const BATCHES = 8
const EXERCISED = [
  'chooseContracts',
  'loadDock',
  'loadBlind',
  'claimRoute',
  'drawContracts',
  'turnVane',
  'endTurn',
  'deckReshuffled',
  'ownerCompensated',
]

const fullDeck = allCards(engine.createGame({ playerIds: ['a', 'b'], seed: [0, 0, 0, 0] })).sort().join()

function fail(message: string): never {
  throw new Error(message)
}

function checkState(state: GameState) {
  if (allCards(state).sort().join() !== fullDeck) fail('Cargo cards appeared or vanished')
  const contracts = allContracts(state)
  if (contracts.length !== 14 || new Set(contracts).size !== 14) fail('Contracts appeared or vanished')
  if (state.docks.some((dock) => dock.length > 4)) fail('A dock is too large')
  for (const owners of Object.values(state.routes)) {
    if (owners.length > 2 || new Set(owners).size !== owners.length) fail('Too many boards on a route')
  }
}

function checkViews(state: GameState) {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  if (!same(engine.publicView(state), engine.publicView(scramble(state)))) fail('The public view leaks a secret')
  for (const id of state.playerOrder) {
    if (!same(engine.privateView(state, id), engine.privateView(scramble(state, id), id))) fail('A private view leaks a secret')
  }
}

function play(game: number, seen: Map<string, number>) {
  const count = (key: string) => seen.set(key, (seen.get(key) ?? 0) + 1)
  const playerIds = ['a', 'b', 'c'].slice(0, 2 + (Math.floor(game / BATCHES) % 2))
  const botRng = createRng([game, 1, 2, 3])
  let state = engine.createGame({ playerIds, seed: [game, 4, 5, 6] })
  checkState(state)

  for (let step = 0; state.phase !== 'finished'; step++) {
    if (step > 500) fail('The game does not end')
    const table = engine.publicView(state)
    const mover = table.players.find((player) => player.choosingContracts)?.id ?? currentPlayer(state)
    const action: Action = chooseAction(table, engine.privateView(state, mover), botRng)

    const result = engine.applyAction(state, mover, action)
    if (!result.ok) fail(`${JSON.stringify(action)} was offered but refused: ${result.reason}`)
    state = result.state

    count(action.type)
    for (const event of result.events) {
      if (event.type === 'deckReshuffled' || event.type === 'ownerCompensated') count(event.type)
      if (event.visibility !== 'public' && !playerIds.includes(event.visibility)) fail('Unknown event visibility')
    }
    if (action.type === 'endTurn' && (state.players[mover]?.hand.length ?? 0) > 10) fail('The hand is over the limit')
    checkState(state)
    checkViews(state)
  }

  count('games')
  if (state.result?.winners.length === 0) fail('Nobody won')
}

/** Each batch lives in its own test file, so that Vitest plays them in parallel. */
export function testBatch(batch: number) {
  it(`${GAMES / BATCHES} bot games of ${GAMES}, batch ${batch}, break no invariant`, { timeout: 120_000 }, () => {
    const seen = new Map<string, number>()
    for (let game = batch; game < GAMES; game += BATCHES) play(game, seen)

    expect(seen.get('games')).toBe(GAMES / BATCHES)
    // The bots must really exercise the rules, otherwise the run proves little.
    for (const type of EXERCISED) expect(seen.get(type) ?? 0, type).toBeGreaterThan(0)
  })
}
