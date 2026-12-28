import type { Axis, Content, Contract, Island, Route } from '../engine/types.ts'
import { fullBalance } from './balance.ts'

const islands: Island[] = [
  { id: 'kromka', name: 'Кромка', x: 116, y: 134 },
  { id: 'pochta', name: 'Птичья Почта', x: 470, y: 103 },
  { id: 'fonar', name: 'Тихий Фонарь', x: 643, y: 249 },
  { id: 'kompas', name: 'Кривой Компас', x: 836, y: 116 },
  { id: 'rog', name: 'Медный Рог', x: 1228, y: 170 },
  { id: 'chaika', name: 'Ржавая Чайка', x: 1492, y: 133 },
  { id: 'griby', name: 'Грибной Ярус', x: 110, y: 447 },
  { id: 'sad', name: 'Солёный Сад', x: 469, y: 388 },
  { id: 'pristan', name: 'Верхняя Пристань', x: 745, y: 536 },
  { id: 'uley', name: 'Янтарный Улей', x: 1001, y: 326 },
  { id: 'zvon', name: 'Дальний Звон', x: 1173, y: 506 },
  { id: 'klyuch', name: 'Бездонный Ключ', x: 1480, y: 414 },
  { id: 'kit', name: 'Спящий Кит', x: 133, y: 732 },
  { id: 'melnitsa', name: 'Сонная Мельница', x: 378, y: 753 },
  { id: 'gnezdo', name: 'Гнездо', x: 751, y: 830 },
  { id: 'kotel', name: 'Тёплый Котёл', x: 979, y: 666 },
  { id: 'yakor', name: 'Забытый Якорь', x: 1178, y: 830 },
  { id: 'polmosta', name: 'Половина Моста', x: 1480, y: 787 },
]

function route(a: string, b: string, length: number, cargo: Route['cargo'], axis: Axis): Route {
  return { id: `${a}-${b}`, a, b, length, cargo, axis }
}

const routes: Route[] = [
  route('kromka', 'pochta', 4, 'copper', 'EW'),
  route('kromka', 'griby', 3, 'tea', 'NS'),
  route('kromka', 'sad', 5, 'mixed', 'NW-SE'),
  route('pochta', 'fonar', 2, 'mixed', 'NW-SE'),
  route('pochta', 'kompas', 4, 'amber', 'EW'),
  route('pochta', 'sad', 3, 'glass', 'NS'),
  route('fonar', 'kompas', 2, 'salt', 'NE-SW'),
  route('fonar', 'sad', 2, 'cloth', 'NE-SW'),
  route('kompas', 'rog', 4, 'cloth', 'EW'),
  route('kompas', 'uley', 3, 'mixed', 'NW-SE'),
  route('rog', 'chaika', 3, 'mixed', 'EW'),
  route('rog', 'uley', 3, 'tea', 'NE-SW'),
  route('rog', 'zvon', 4, 'salt', 'NS'),
  route('rog', 'klyuch', 4, 'glass', 'NW-SE'),
  route('chaika', 'klyuch', 3, 'amber', 'NS'),
  route('griby', 'sad', 4, 'mixed', 'EW'),
  route('griby', 'kit', 3, 'copper', 'NS'),
  route('sad', 'pristan', 3, 'salt', 'NW-SE'),
  route('sad', 'kit', 5, 'amber', 'NE-SW'),
  route('pristan', 'uley', 4, 'glass', 'NE-SW'),
  route('pristan', 'melnitsa', 5, 'tea', 'NE-SW'),
  route('pristan', 'gnezdo', 3, 'mixed', 'NS'),
  route('pristan', 'kotel', 3, 'mixed', 'NW-SE'),
  route('uley', 'zvon', 2, 'amber', 'NW-SE'),
  route('uley', 'kotel', 4, 'mixed', 'NS'),
  route('zvon', 'kotel', 3, 'copper', 'NE-SW'),
  route('zvon', 'yakor', 3, 'mixed', 'NS'),
  route('zvon', 'polmosta', 5, 'cloth', 'NW-SE'),
  route('klyuch', 'polmosta', 4, 'mixed', 'NS'),
  route('kit', 'melnitsa', 2, 'mixed', 'EW'),
  route('melnitsa', 'gnezdo', 4, 'copper', 'EW'),
  route('gnezdo', 'kotel', 3, 'cloth', 'NE-SW'),
  route('gnezdo', 'yakor', 5, 'salt', 'EW'),
  route('kotel', 'yakor', 3, 'tea', 'NW-SE'),
  route('yakor', 'polmosta', 3, 'glass', 'EW'),
]

function contract(a: string, b: string, value: number): Contract {
  return { id: `${a}-${b}`, a, b, value }
}

const contracts: Contract[] = [
  contract('kromka', 'fonar', 6),
  contract('kromka', 'chaika', 15),
  contract('kromka', 'zvon', 13),
  contract('kromka', 'melnitsa', 8),
  contract('pochta', 'pristan', 6),
  contract('pochta', 'uley', 7),
  contract('pochta', 'kit', 8),
  contract('pochta', 'polmosta', 14),
  contract('fonar', 'chaika', 9),
  contract('fonar', 'griby', 6),
  contract('fonar', 'gnezdo', 8),
  contract('kompas', 'klyuch', 8),
  contract('kompas', 'gnezdo', 10),
  contract('kompas', 'kotel', 7),
  contract('kompas', 'polmosta', 10),
  contract('rog', 'kit', 13),
  contract('rog', 'melnitsa', 12),
  contract('rog', 'gnezdo', 10),
  contract('rog', 'polmosta', 8),
  contract('chaika', 'griby', 15),
  contract('chaika', 'gnezdo', 13),
  contract('griby', 'zvon', 13),
  contract('griby', 'yakor', 13),
  contract('sad', 'zvon', 9),
  contract('sad', 'klyuch', 12),
  contract('sad', 'kotel', 6),
  contract('sad', 'yakor', 9),
  contract('pristan', 'zvon', 6),
  contract('pristan', 'kit', 7),
  contract('pristan', 'yakor', 6),
  contract('uley', 'melnitsa', 9),
  contract('uley', 'yakor', 5),
  contract('uley', 'polmosta', 7),
  contract('klyuch', 'melnitsa', 16),
  contract('klyuch', 'kotel', 10),
  contract('kit', 'kotel', 9),
]

/** A draft of the full map. The game does not use it yet. */
export const fullContent: Content = {
  islands,
  routes,
  contracts,
  balance: fullBalance,
}
