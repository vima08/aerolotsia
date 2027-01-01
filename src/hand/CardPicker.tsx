import type { Card } from '../engine/index.ts'
import { CargoIcon } from '../shared/CargoIcon.tsx'
import { CARDS, CARGO } from '../shared/labels.ts'

interface Props {
  hand: readonly Card[]
  picked: readonly Card[]
  /** How many cards have to be picked in total. */
  target: number
  /** The most cards of one kind that make sense here. */
  limit?: (kind: Card) => number
  /** Explains a limit that the player could take for a mistake. */
  note?: (kind: Card, held: number) => string | null
  onChange: (picked: Card[]) => void
}

/** Cards of one kind are the same, so the player picks amounts instead of single cards. */
export function CardPicker({ hand, picked, target, limit = () => Infinity, note, onChange }: Props) {
  const amount = (cards: readonly Card[], kind: Card) => cards.filter((card) => card === kind).length
  return (
    <ul className="picker">
      {CARDS.map((kind) => {
        const held = amount(hand, kind)
        const available = Math.min(limit(kind), held)
        const chosen = amount(picked, kind)
        if (available === 0) return null
        const { name } = CARGO[kind]
        const explanation = note?.(kind, held)
        return (
          <li key={kind}>
            <CargoIcon kind={kind} size={28} />
            <span>{name}</span>
            <button
              type="button"
              aria-label={`Убрать: ${name}`}
              disabled={chosen === 0}
              onClick={() => onChange(picked.filter((_, index) => index !== picked.indexOf(kind)))}
            >
              −
            </button>
            <output aria-label={`Выбрано: ${name}`}>
              {chosen} из {available}
            </output>
            <button
              type="button"
              aria-label={`Добавить: ${name}`}
              disabled={chosen >= available || picked.length >= target}
              onClick={() => onChange([...picked, kind])}
            >
              +
            </button>
            {explanation && <small>{explanation}</small>}
          </li>
        )
      })}
    </ul>
  )
}
