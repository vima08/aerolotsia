import { BOT_LEVELS, newBot, type BotLevel, type BotSeat } from '../bots/seats.ts'
import type { Seats } from '../net/transport.ts'
import { BOT_LEVEL_NAMES } from '../shared/labels.ts'

export function AddBot({ seats, onAdd }: { seats: Seats; onAdd: (bot: BotSeat) => void }) {
  const add = (level: BotLevel) => {
    const bot = newBot(level, seats)
    if (bot) onAdd(bot)
  }
  return (
    <div className="add-bot" role="group" aria-label="Добавить бота">
      <span>Добавить бота:</span>
      {BOT_LEVELS.map((level) => (
        <button key={level} className="button button-quiet" type="button" disabled={newBot(level, seats) === null} onClick={() => add(level)}>
          {BOT_LEVEL_NAMES[level]}
        </button>
      ))}
    </div>
  )
}
