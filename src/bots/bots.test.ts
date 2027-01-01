import { describe, expect, it } from 'vitest'
import { MAPS } from '../content/maps.ts'
import { createEngine, type Action, type MapId } from '../engine/index.ts'
import { createRng } from '../engine/rng.ts'
import { chooseBotAction, simplestAction } from './bot.ts'
import { BOT_LEVELS, botLevel, isBot, newBot, type BotLevel } from './seats.ts'

/** Bots play a whole game; the engine refuses anything illegal. */
function play(map: MapId, levels: readonly BotLevel[], game: number, choose = chooseBotAction) {
  const engine = createEngine(MAPS[map])
  const playerIds = levels.map((_, seat) => `p${seat}`)
  const rng = createRng([game, 1, 2, 3])
  const actions: Action[] = []
  let state = engine.createGame({ playerIds, seed: [game, levels.length, 1, 2] })
  while (state.phase !== 'finished') {
    if (actions.length > 1000) throw new Error('The game does not end')
    const table = engine.publicView(state)
    const mover = table.players.find((player) => player.choosingContracts)?.id ?? table.turn?.playerId ?? ''
    const action = choose(MAPS[map], levels[playerIds.indexOf(mover)] ?? 'medium', table, engine.privateView(state, mover), rng)
    const result = engine.applyAction(state, mover, action)
    if (!result.ok) throw new Error(`${JSON.stringify(action)}: ${result.reason}`)
    actions.push(action)
    state = result.state
  }
  return { actions, players: state.result?.players ?? [], winners: state.result?.winners ?? [] }
}

describe('bots', () => {
  it.each(BOT_LEVELS.flatMap((level) => [['small', 2, level], ['small', 3, level], ['full', 2, level], ['full', 5, level]] as const))(
    'finish games on the %s map, %i players, %s, by legal moves only',
    (map, count, level) => {
      for (let game = 0; game < 8; game++) expect(play(map, Array<BotLevel>(count).fill(level), game).players).toHaveLength(count)
    },
  )

  it('are stronger on the medium level', () => {
    for (const map of ['small', 'full'] as const) {
      let wins = 0
      const games = 40
      for (let game = 0; game < games; game++) {
        const medium = game % 2
        const levels = [0, 1].map((seat): BotLevel => (seat === medium ? 'medium' : 'easy'))
        if (play(map, levels, game).winners.includes(`p${medium}`)) wins++
      }
      expect(wins / games, map).toBeGreaterThan(0.6)
    }
  })

  it('leave the vane and new contracts alone on the easy level', () => {
    const kinds = new Set(Array.from({ length: 10 }, (_, game) => play('full', ['easy', 'easy', 'easy'], game).actions.map(({ type }) => type)).flat())
    expect([...kinds].sort()).toEqual(['chooseContracts', 'claimRoute', 'endTurn', 'loadBlind', 'loadDock'])
  })

  it('always have a simple legal move in reserve', () => {
    expect(play('small', ['easy', 'easy', 'easy'], 1, (_content, _level, _table, own) => simplestAction(own)).players).toHaveLength(3)
  })
})

describe('seats of bots', () => {
  const human = { name: 'Аня', color: 1, online: true, joinedAt: 1 }

  it('get a free name and company until the table is full', () => {
    const seats: Record<string, typeof human> = { ann: human }
    for (const level of ['easy', 'medium', 'easy', 'medium'] as const) {
      const bot = newBot(level, seats)
      if (!bot) throw new Error('No seat')
      expect(botLevel(bot.id)).toBe(level)
      seats[bot.id] = { ...human, name: bot.name, color: bot.color }
    }
    expect(newBot('easy', seats)).toBeNull()
    expect(new Set(Object.values(seats).map(({ name }) => name)).size).toBe(5)
    expect(new Set(Object.values(seats).map(({ color }) => color)).size).toBe(5)
  })

  it('cannot be confused with the sign-in id of a person', () => {
    expect(isBot('0miTmjqOKjexl0Ug3lAhMcfynSJ3')).toBe(false)
    expect(botLevel('0miTmjqOKjexl0Ug3lAhMcfynSJ3')).toBeNull()
    expect(botLevel('bot-later-3')).toBe('medium')
  })
})
