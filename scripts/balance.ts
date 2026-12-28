// Plays many games with bots that try to win, and prints what the balance looks like.
// node scripts/balance.ts [games per row]
import { fullContent } from '../src/content/full.ts'
import { prototypeContent } from '../src/content/prototype.ts'
import { createEngine, type Balance, type Content, type GameEvent } from '../src/engine/index.ts'
import { planAction } from '../src/engine/testing/planner.ts'

const GAMES = Number(process.argv[2] ?? 200)

export function play(content: Content, players: number, games: number) {
  const engine = createEngine(content)
  const sum: Record<string, number> = {}
  const add = (key: string, value = 1) => (sum[key] = (sum[key] ?? 0) + value)
  const wins = Array<number>(players).fill(0)

  for (let game = 0; game < games; game++) {
    const playerIds = ['a', 'b', 'c', 'd', 'e'].slice(0, players)
    let state = engine.createGame({ playerIds, seed: [game, 7, 8, 9] })
    for (let step = 0; state.phase !== 'finished'; step++) {
      if (step > 2000) throw new Error('The game does not end')
      const table = engine.publicView(state)
      const mover = table.players.find((player) => player.choosingContracts)?.id ?? table.turn?.playerId ?? ''
      const action = planAction(content, table, engine.privateView(state, mover))
      const result = engine.applyAction(state, mover, action)
      if (!result.ok) throw new Error(`${JSON.stringify(action)} refused: ${result.reason}`)
      state = result.state
      add(action.type)
      if (action.type === 'endTurn') add('discarded', action.discard.length)
      result.events.forEach((event: GameEvent) => {
        if (event.type === 'deckReshuffled') add('reshuffles')
        if (event.type === 'dockLoaded') add('dockCards', event.cards.length)
        if (event.type === 'blindLoaded' && event.count < content.balance.blindCards) add('shortBlind')
        if (event.type === 'routeClaimed' && event.secondBoard) add('second')
      })
    }
    const { result } = state
    if (!result) continue
    const totals = result.players.map(({ total }) => total).sort((a, b) => b - a)
    add('best', totals[0])
    add('gap', (totals[0] ?? 0) - (totals[1] ?? 0))
    add('last', totals.at(-1))
    for (const player of result.players) {
      add('total', player.total)
      add('routePoints', player.routePoints)
      add('contractPoints', player.contracts.reduce((all, { points }) => all + points, 0))
      add('done', player.completedContracts)
      add('failed', player.contracts.length - player.completedContracts)
      add('bonus', player.contracts.filter(({ completion }) => completion === 'bonus').length)
      add('cardsLeft', player.cardsLeft)
    }
    if (result.players.filter(({ networkBonus }) => networkBonus > 0).length > 1) add('sharedNetwork')
    for (const id of result.winners) {
      const seat = (playerIds.indexOf(id) - state.startIndex + players) % players
      wins[seat] = (wins[seat] ?? 0) + 1 / result.winners.length
    }
  }

  const each = (key: string, by = games * players) => ((sum[key] ?? 0) / by).toFixed(1)
  const percent = (key: string, by: number) => `${Math.round((100 * (sum[key] ?? 0)) / by)}%`
  return {
    'очки 1-й/средн/посл': `${each('best', games)}/${each('total')}/${each('last', games)}`,
    'за маршруты': each('routePoints'),
    'за контракты': each('contractPoints'),
    маршрутов: each('claimRoute'),
    'взято контрактов': each('drawContracts'),
    'контр. вып/провал': `${each('done')}/${each('failed')}`,
    'в том же сезоне': each('bonus'),
    '2-й борт': percent('second', sum.claimRoute ?? 1),
    флюгер: each('turnVane'),
    'карт в доке': each('dockCards', sum.loadDock ?? 1),
    сброшено: each('discarded'),
    'сеть делят': percent('sharedNetwork', games),
    'перетасовок': each('reshuffles', games),
    'нехватка карт': each('shortBlind', games),
    'победы по местам': wins.map((won) => Math.round((100 * won) / games)).join('/'),
  }
}

const full = (balance: Partial<Balance>): Content => ({ ...fullContent, balance: { ...fullContent.balance, ...balance } })

const rows: [string, Content, number][] = [
  ['прототип, 2', prototypeContent, 2],
  ['прототип, 3', prototypeContent, 3],
  ...[2, 3, 4, 5].map((players): [string, Content, number] => [`полная, ${players}, 9 раундов`, full({}), players]),
  ...[3, 5].map((players): [string, Content, number] => [`полная, ${players}, 6 раундов`, full({ rounds: 6 }), players]),
]
if (import.meta.main) for (const [name, content, players] of rows) {
  console.log(`\n${name}`)
  console.log(Object.entries(play(content, players, GAMES)).map(([key, value]) => `  ${key}: ${value}`).join('\n'))
}
