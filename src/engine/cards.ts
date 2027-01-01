import { shuffle } from './rng.ts'
import type { Balance, Card, CargoKind, GameEvent, GameState, Route } from './types.ts'

const CARGO: readonly CargoKind[] = ['cloth', 'copper', 'tea', 'amber', 'salt', 'glass']

export function buildCargoDeck(balance: Balance): Card[] {
  const cargo = CARGO.flatMap((kind) => Array<Card>(balance.cardsPerCargo).fill(kind))
  return [...cargo, ...Array<Card>(balance.gasCards).fill('gas')]
}

/** Draws up to `count` cards; fewer when both the deck and the discard pile run out. */
export function drawCards(state: GameState, count: number, events: GameEvent[]): Card[] {
  const drawn = state.deck.splice(0, count)
  if (drawn.length < count && state.discard.length > 0) {
    state.deck = shuffle(state.rng, state.discard)
    state.discard = []
    events.push({ type: 'deckReshuffled', visibility: 'public', count: state.deck.length })
    drawn.push(...state.deck.splice(0, count - drawn.length))
  }
  return drawn
}

/** The hand without the given cards, or `null` when some of them are not there. */
export function without(hand: readonly Card[], cards: readonly Card[]): Card[] | null {
  const rest = [...hand]
  for (const card of cards) {
    const index = rest.indexOf(card)
    if (index < 0) return null
    rest.splice(index, 1)
  }
  return rest
}

export function isValidPayment(cargo: Route['cargo'], cost: number, payment: readonly Card[]): boolean {
  const kinds = payment.filter((card) => card !== 'gas')
  if (payment.length !== cost) return false
  return cargo === 'mixed' ? new Set(kinds).size === kinds.length : kinds.every((kind) => kind === cargo)
}

/** The payment that spends the least gas, or `null` when the hand is not enough. */
export function suggestPayment(cargo: Route['cargo'], cost: number, hand: readonly Card[]): Card[] | null {
  if (hand.length < cost) return null
  const amount = (card: Card) => hand.filter((held) => held === card).length
  const suitable: Card[] =
    cargo === 'mixed'
      ? CARGO.filter((kind) => amount(kind) > 0).sort((a, b) => amount(b) - amount(a))
      : hand.filter((card) => card === cargo)
  const payment = suitable.slice(0, cost)
  const gas = cost - payment.length
  return gas > amount('gas') ? null : [...payment, ...Array<Card>(gas).fill('gas')]
}
