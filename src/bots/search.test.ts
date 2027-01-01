import { describe, expect, it } from 'vitest'
import { MAPS } from '../content/maps.ts'
import { createEngine } from '../engine/index.ts'
import { createRng } from '../engine/rng.ts'
import { imagineGame } from './imagine.ts'
import { planAction } from './planner.ts'
import { searchAction } from './search.ts'
import { decide, playBots } from './testing/play.ts'

describe('an imagined game', () => {
  it.each([['small', 2], ['small', 3], ['full', 5]] as const)('looks to the bot like the real one on the %s map, %i players', (map, count) => {
    const content = MAPS[map]
    const engine = createEngine(content)
    const rng = createRng([1, 2, 3, 4])
    playBots(content, Array.from({ length: count }, () => 'medium' as const), 1, {
      watch: (state, mover) => {
        const table = engine.publicView(state)
        const own = engine.privateView(state, mover)
        const imagined = imagineGame(content, table, own, rng)
        expect(engine.privateView(imagined, mover)).toEqual(own)
        // Nobody knows the contracts of the rivals, so they are not imagined.
        const known = (view: typeof table) => ({
          ...view,
          contractDeckCount: 0,
          players: view.players.map((player) => ({ ...player, contractCount: 0, choosingContracts: false })),
        })
        expect(known(engine.publicView(imagined))).toEqual(known(table))
        const cards = [...imagined.deck, ...imagined.discard, ...imagined.docks.flat(), ...Object.values(imagined.players).flatMap(({ hand }) => hand)]
        expect([...cards].sort()).toEqual([...state.deck, ...state.discard, ...state.docks.flat(), ...Object.values(state.players).flatMap(({ hand }) => hand)].sort())
      },
    })
  })
})

describe('the strong bot', () => {
  it('beats the medium one', () => {
    let strong = 0
    let medium = 0
    for (let game = 0; game < 10; game++) {
      const seat = game % 2
      const { players } = playBots(MAPS.small, seat === 0 ? ['strong', 'medium'] : ['medium', 'strong'], game)
      for (const { playerId, total } of players) {
        if (playerId === `p${seat}`) strong += total
        else medium += total
      }
    }
    expect(strong).toBeGreaterThan(medium)
  }, 60_000)

  it('finishes a game for five on the full map even when hurried', () => {
    expect(playBots(MAPS.full, ['strong', 'medium', 'strong', 'easy', 'strong'], 1, { patience: 500 }).players).toHaveLength(5)
  }, 60_000)

  it('follows the plan when it has no time at all', () => {
    const engine = createEngine(MAPS.small)
    const state = engine.createGame({ playerIds: ['ann', 'bob'], seed: [1, 2, 3, 4] })
    const views = [engine.publicView(state), engine.privateView(state, 'ann')] as const
    expect(decide(searchAction(MAPS.small, ...views, createRng([1, 2, 3, 4])), 0)).toEqual(planAction(MAPS.small, ...views))
  })
})
