// Compares the levels of bots in real games: every seat is taken by every level in turn.
// node scripts/levels.ts <small|full> <games> <level> <level> [level…]
import { MAPS } from '../src/content/maps.ts'
import { BOT_LEVELS, type BotLevel } from '../src/bots/seats.ts'
import { playBots } from '../src/bots/testing/play.ts'

const [map, games, ...names] = process.argv.slice(2)
const levels = names.filter((name): name is BotLevel => (BOT_LEVELS as readonly string[]).includes(name))
if ((map !== 'small' && map !== 'full') || !Number(games) || levels.length < 2 || levels.length !== names.length) {
  throw new Error('Usage: node scripts/levels.ts <small|full> <games> <level> <level> [level…]')
}

const table: Record<string, { points: number; wins: number; seats: number }> = {}
for (let game = 0; game < Number(games); game++) {
  const seated = levels.map((_, seat) => levels[(seat + game) % levels.length] ?? 'medium')
  const { players, winners } = playBots(MAPS[map], seated, game)
  players.forEach(({ playerId, total }, seat) => {
    const row = (table[seated[seat] ?? ''] ??= { points: 0, wins: 0, seats: 0 })
    row.points += total
    row.seats += 1
    if (winners.includes(playerId)) row.wins += 1 / winners.length
  })
}
console.table(
  Object.fromEntries(
    Object.entries(table).map(([level, { points, wins, seats }]) => [
      level,
      { 'points on average': (points / seats).toFixed(1), 'wins per seat': `${Math.round((100 * wins) / seats)}%` },
    ]),
  ),
)
