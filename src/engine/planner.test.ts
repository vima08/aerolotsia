import { expect, it } from 'vitest'
import { fullContent } from '../content/full.ts'
import { createEngine } from './index.ts'
import { planAction } from './testing/planner.ts'

it.each([2, 3, 4, 5])('%i planning bots finish games on the full map by legal moves only', (players) => {
  const engine = createEngine(fullContent)
  const playerIds = ['a', 'b', 'c', 'd', 'e'].slice(0, players)
  for (let game = 0; game < 5; game++) {
    let state = engine.createGame({ playerIds, seed: [game, players, 1, 2] })
    for (let step = 0; state.phase !== 'finished'; step++) {
      if (step > 1000) throw new Error('The game does not end')
      const table = engine.publicView(state)
      const mover = table.players.find((player) => player.choosingContracts)?.id ?? table.turn?.playerId ?? ''
      const result = engine.applyAction(state, mover, planAction(fullContent, table, engine.privateView(state, mover)))
      if (!result.ok) throw new Error(result.reason)
      state = result.state
    }
    expect(state.result?.players).toHaveLength(players)
    expect(state.result?.players.some(({ completedContracts }) => completedContracts > 0)).toBe(true)
  }
})
