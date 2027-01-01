import { createEngine, type Action, type Content, type GameState, type PlayerId, type PrivateView, type PublicView } from '../../engine/index.ts'
import { createRng } from '../../engine/rng.ts'
import { chooseBotAction } from '../bot.ts'
import type { Thought } from '../search.ts'
import type { BotLevel } from '../seats.ts'

/** Thinks to the end, or for so many imagined moves. */
export function decide(thought: Thought, patience = Infinity): Action {
  for (let moves = 0; ; moves++) {
    const step = thought.next(moves > patience)
    if (step.done) return step.value
  }
}

interface Options {
  /** How many moves the strong bot may imagine before it is hurried. */
  patience?: number
  choose?: (level: BotLevel, table: PublicView, own: PrivateView) => Action
  watch?: (state: GameState, mover: PlayerId) => void
}

/** Bots play a whole game; the engine refuses anything illegal. Player `p0` has the first level, and so on. */
export function playBots(content: Content, levels: readonly BotLevel[], game: number, { patience, choose, watch }: Options = {}) {
  const engine = createEngine(content)
  const playerIds = levels.map((_, seat) => `p${seat}`)
  const rng = createRng([game, 1, 2, 3])
  const actions: Action[] = []
  let state = engine.createGame({ playerIds, seed: [game, levels.length, 1, 2] })
  while (state.phase !== 'finished') {
    if (actions.length > 1000) throw new Error('The game does not end')
    const table = engine.publicView(state)
    const mover = table.players.find((player) => player.choosingContracts)?.id ?? table.turn?.playerId ?? ''
    watch?.(state, mover)
    const level = levels[playerIds.indexOf(mover)] ?? 'medium'
    const own = engine.privateView(state, mover)
    const action = choose ? choose(level, table, own) : decide(chooseBotAction(content, level, table, own, rng), patience)
    const result = engine.applyAction(state, mover, action)
    if (!result.ok) throw new Error(`${JSON.stringify(action)}: ${result.reason}`)
    actions.push(action)
    state = result.state
  }
  return { actions, players: state.result?.players ?? [], winners: state.result?.winners ?? [] }
}
