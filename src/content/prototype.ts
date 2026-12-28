import type { Axis, Content, Contract, Island, Route } from '../engine/types.ts'
import { prototypeBalance } from './balance.ts'

export const FIELD = { width: 1600, height: 900 } as const

const islands: Island[] = [
  { id: 'kromka', name: 'Кромка', x: 180, y: 200 },
  { id: 'fonar', name: 'Тихий Фонарь', x: 520, y: 150 },
  { id: 'rog', name: 'Медный Рог', x: 900, y: 180 },
  { id: 'chaika', name: 'Ржавая Чайка', x: 1360, y: 230 },
  { id: 'sad', name: 'Солёный Сад', x: 330, y: 520 },
  { id: 'pristan', name: 'Верхняя Пристань', x: 720, y: 470 },
  { id: 'zvon', name: 'Дальний Звон', x: 1150, y: 540 },
  { id: 'gnezdo', name: 'Гнездо', x: 640, y: 790 },
]

function route(a: string, b: string, length: number, cargo: Route['cargo'], axis: Axis): Route {
  return { id: `${a}-${b}`, a, b, length, cargo, axis }
}

const routes: Route[] = [
  route('kromka', 'fonar', 3, 'tea', 'EW'),
  route('fonar', 'rog', 3, 'mixed', 'EW'),
  route('rog', 'chaika', 4, 'salt', 'EW'),
  route('kromka', 'sad', 3, 'copper', 'NW-SE'),
  route('fonar', 'sad', 4, 'glass', 'NE-SW'),
  route('fonar', 'pristan', 3, 'mixed', 'NW-SE'),
  route('rog', 'pristan', 3, 'amber', 'NE-SW'),
  route('rog', 'zvon', 4, 'mixed', 'NW-SE'),
  route('chaika', 'zvon', 3, 'cloth', 'NE-SW'),
  route('sad', 'pristan', 4, 'salt', 'EW'),
  route('pristan', 'zvon', 4, 'tea', 'EW'),
  route('sad', 'gnezdo', 4, 'mixed', 'NW-SE'),
  route('pristan', 'gnezdo', 3, 'copper', 'NS'),
  route('gnezdo', 'zvon', 5, 'glass', 'NE-SW'),
]

function contract(a: string, b: string, value: number): Contract {
  return { id: `${a}-${b}`, a, b, value }
}

const contracts: Contract[] = [
  contract('kromka', 'chaika', 10),
  contract('kromka', 'zvon', 10),
  contract('kromka', 'gnezdo', 7),
  contract('kromka', 'pristan', 6),
  contract('kromka', 'rog', 6),
  contract('fonar', 'zvon', 7),
  contract('fonar', 'gnezdo', 6),
  contract('fonar', 'chaika', 7),
  contract('rog', 'sad', 7),
  contract('rog', 'gnezdo', 6),
  contract('chaika', 'sad', 11),
  contract('chaika', 'gnezdo', 8),
  contract('chaika', 'pristan', 7),
  contract('sad', 'zvon', 8),
]

export const prototypeContent: Content = {
  id: 'small',
  islands,
  routes,
  contracts,
  balance: prototypeBalance,
}
