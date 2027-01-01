import { COMPANY_COUNT, type Seats } from '../net/transport.ts'

export const BOT_LEVELS = ['easy', 'medium', 'strong'] as const
export type BotLevel = (typeof BOT_LEVELS)[number]

/** One for every company, so the names never run out. The name alone tells everyone who is a bot. */
const NAMES = ['Бот Штурман', 'Бот Боцман', 'Бот Механик', 'Бот Юнга', 'Бот Лоцман'] as const

/**
 * A bot is an ordinary seat whose id says what it is: the access rules allow no extra fields.
 * Sign-in ids have no hyphens, so a person can never be taken for a bot.
 */
export const isBot = (id: string) => id.startsWith('bot-')

export function botLevel(id: string): BotLevel | null {
  if (!isBot(id)) return null
  return BOT_LEVELS.find((level) => id.startsWith(`bot-${level}-`)) ?? 'medium'
}

export interface BotSeat {
  id: string
  name: string
  color: number
}

/** A free name and company for one more bot, `null` when the table is full. */
export function newBot(level: BotLevel, seats: Seats): BotSeat | null {
  const taken = Object.values(seats)
  const index = NAMES.findIndex((free) => !taken.some((seat) => seat.name === free))
  const color = Array.from({ length: COMPANY_COUNT }, (_, at) => at).find((at) => !taken.some((seat) => seat.color === at))
  const name = NAMES[index]
  if (name === undefined || color === undefined || taken.length >= COMPANY_COUNT) return null
  return { id: `bot-${level}-${index}`, name, color }
}
