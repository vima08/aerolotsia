import type { BotLevel } from '../bots/seats.ts'
import { MAP_IDS, MAPS } from '../content/maps.ts'
import type { Axis, Card, Contract, MapId, Route } from '../engine/index.ts'
import type { Refusal } from '../net/schema.ts'

export const CARGO: Readonly<Record<Card | 'mixed', { name: string; color: string }>> = {
  cloth: { name: 'Парусина', color: '#D9B8A6' },
  copper: { name: 'Медь', color: '#B5532A' },
  tea: { name: 'Чай', color: '#5E8C4A' },
  amber: { name: 'Янтарь', color: '#E0A526' },
  salt: { name: 'Соль', color: '#8FB8C9' },
  glass: { name: 'Стекло', color: '#7A5AA6' },
  gas: { name: 'Газ', color: '#F3E7D0' },
  mixed: { name: 'Пёстрый', color: '#CFC6B4' },
}

export const CARDS = ['cloth', 'copper', 'tea', 'amber', 'salt', 'glass', 'gas'] as const satisfies readonly Card[]

export const AXIS_NAMES: Readonly<Record<Axis, string>> = {
  EW: 'запад — восток',
  'NE-SW': 'северо-восток — юго-запад',
  NS: 'север — юг',
  'NW-SE': 'северо-запад — юго-восток',
}

export const COMPANY_NAMES = ['Полоса', 'Ромб', 'Чешуя', 'Точка', 'Шеврон'] as const

/** Clockwise from the horizontal line, for drawing. */
export const AXIS_ANGLES: Readonly<Record<Axis, number>> = { EW: 0, 'NE-SW': -45, NS: 90, 'NW-SE': 45 }

export const MAP_NAMES: Readonly<Record<MapId, string>> = { small: 'Малая', full: 'Полная' }

export const BOT_LEVEL_NAMES: Readonly<Record<BotLevel, string>> = { easy: 'Лёгкий', medium: 'Средний', strong: 'Сильный' }

/** An island has the same name on every map. */
const islandNames = new Map(MAP_IDS.flatMap((map) => MAPS[map].islands.map(({ id, name }) => [id, name])))

export function islandName(id: string): string {
  return islandNames.get(id) ?? id
}

export function pathName({ a, b }: Pick<Route | Contract, 'a' | 'b'>): string {
  return `${islandName(a)} — ${islandName(b)}`
}

export function findRoute(map: MapId, id: string): Route | undefined {
  return MAPS[map].routes.find((route) => route.id === id)
}

export function findContract(map: MapId, id: string): Contract | undefined {
  return MAPS[map].contracts.find((contract) => contract.id === id)
}

/** Russian has three plural forms: 1 карта, 2 карты, 5 карт. */
export function plural(count: number, one: string, few: string, many: string): string {
  const tens = Math.abs(count) % 100
  const ones = tens % 10
  const word = tens > 10 && tens < 20 ? many : ones === 1 ? one : ones > 1 && ones < 5 ? few : many
  return `${count} ${word}`
}

/** A minus sign as long as a plus. */
export const signed = (points: number) => (points > 0 ? `+${points}` : String(points).replace('-', '−'))

export const cardsText = (count: number) => plural(count, 'карта', 'карты', 'карт')

export const REFUSAL_TEXT: Readonly<Record<Refusal, string>> = {
  'unknown-player': 'Вы не участвуете в этой партии',
  'unknown-action': 'Стол не понял это действие',
  'setup-not-finished': 'Ждём, пока все выберут контракты',
  'game-finished': 'Партия закончена',
  'not-your-turn': 'Сейчас не ваш ход',
  'no-actions-left': 'Действия закончились',
  'contract-choice-pending': 'Сначала выберите контракты',
  'no-contract-choice': 'Выбирать не из чего',
  'invalid-contract-choice': 'Этих контрактов нет в предложенных',
  'too-few-contracts-kept': 'Нужно оставить больше контрактов',
  'no-contracts-left': 'Контракты закончились',
  'last-round': 'В последнем раунде контракты не берут',
  'unknown-dock': 'Такого дока нет',
  'dock-empty': 'Док пуст',
  'no-cargo-left': 'Груз закончился',
  'unknown-route': 'Такого маршрута нет',
  'route-already-yours': 'Маршрут уже ваш',
  'route-full': 'Оба места заняты',
  'second-board-not-allowed': 'Второй борт здесь не помещается',
  'not-enough-cargo': 'Не хватает груза',
  'invalid-payment': 'Эти карты не подходят для оплаты',
  'card-not-in-hand': 'Этой карты нет в руке',
  'vane-already-used': 'Флюгер уже использован в этом ходу',
  'invalid-rotation': 'Выберите сторону поворота',
  'invalid-discard': 'Сбросьте ровно столько карт, сколько лишних',
  stale: 'Ситуация на столе изменилась, попробуйте ещё раз',
  'bad-intent': 'Стол не понял это действие',
  'no-game': 'Партия ещё не началась',
}
