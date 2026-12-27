import { expect, it } from 'vitest'
import { cardsText } from './labels.ts'

it.each([
  [0, '0 карт'],
  [1, '1 карта'],
  [3, '3 карты'],
  [5, '5 карт'],
  [11, '11 карт'],
  [12, '12 карт'],
  [21, '21 карта'],
])('%i is written as %s', (count, text) => {
  expect(cardsText(count)).toBe(text)
})
