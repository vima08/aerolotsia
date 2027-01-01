import { useState } from 'react'
import type { Action, Axis, Card, ContractOffer, PublicView, Route, RouteOption } from '../engine/index.ts'
import { MAPS } from '../content/maps.ts'
import { missedPenalty } from '../engine/scoring.ts'
import { turnAxis } from '../engine/wind.ts'
import { AXIS_NAMES, CARDS, CARGO, REFUSAL_TEXT, cardsText, findContract, pathName, plural, signed } from '../shared/labels.ts'
import { WindAxis } from '../shared/WindAxis.tsx'
import { CargoIcon } from '../shared/CargoIcon.tsx'
import { CardPicker } from './CardPicker.tsx'

type Send = (action: Action) => void

export function ContractChoice({ game, offer, onSend }: { game: PublicView; offer: ContractOffer; onSend: Send }) {
  const { map, phase, round, rounds } = game
  const drawn = phase !== 'setup'
  // Every player has one turn a round, and the contracts are drawn during the player's own turn.
  const turnsLeft = plural(rounds - round + 1, 'ход', 'хода', 'ходов')
  const [keep, setKeep] = useState<string[]>(offer.contracts)
  const toggle = (id: string) => setKeep(keep.includes(id) ? keep.filter((other) => other !== id) : [...keep, id])
  const missing = offer.minKept - keep.length
  return (
    <section className="panel" aria-label="Выбор контрактов">
      <h2>Какие контракты оставить?</h2>
      <p>
        Не меньше {offer.minKept}. До конца партии у вас {turnsLeft}
        {drawn && ', считая этот'}.
      </p>
      <ul className="choices">
        {offer.contracts.map((id) => {
          const contract = findContract(map, id)
          return (
            <li key={id}>
              <label>
                <input type="checkbox" checked={keep.includes(id)} onChange={() => toggle(id)} />
                <span>{contract ? pathName(contract) : id}</span>
                {contract && (
                  <span className="stakes">
                    <strong>{signed(contract.value)}</strong>
                    <small>не успеть: {signed(-missedPenalty(MAPS[map].balance, contract.value, drawn))}</small>
                  </span>
                )}
              </label>
            </li>
          )
        })}
      </ul>
      <button className="button" type="button" disabled={missing > 0} onClick={() => onSend({ type: 'chooseContracts', keep })}>
        {missing > 0 ? `Выберите ещё ${missing}` : `Оставить: ${keep.length}`}
      </button>
    </section>
  )
}

interface RoutePanelProps {
  route: Route
  option: RouteOption
  hand: Card[]
  onSend: Send
  onClose: () => void
}

export function RoutePanel({ route, option, hand, onSend, onClose }: RoutePanelProps) {
  const [payment, setPayment] = useState(option.payment ?? [])
  const cost = option.cost ?? 0
  const limit = (kind: Card) => {
    if (kind === 'gas') return cost
    if (route.cargo === 'mixed') return 1
    return kind === route.cargo ? cost : 0
  }
  const note = (kind: Card, held: number) =>
    route.cargo === 'mixed' && kind !== 'gas' && held > 1 ? `В руке ${held}, но подходит только одна` : null
  // The same for the whole time the panel is open, so that the buttons never move under the thumb.
  const canSwap = CARDS.reduce((sum, kind) => sum + Math.min(limit(kind), hand.filter((card) => card === kind).length), 0) > cost
  return (
    <section className="panel sheet" aria-label="Оплата маршрута">
      <h2>{pathName(route)}</h2>
      <p>
        <CargoIcon kind={route.cargo} /> Цена: {cardsText(cost)}
        {option.secondBoard && ', второй борт'}.{' '}
        {route.cargo === 'mixed' ? 'Все карты должны быть разных видов.' : `Груз: ${CARGO[route.cargo].name.toLowerCase()}.`} Газ заменяет любую.
      </p>
      {option.blocked ? (
        <p className="error">{REFUSAL_TEXT[option.blocked]}</p>
      ) : (
        <>
          {canSwap && <p className="hint">Карты уже выбраны. Чтобы заменить одну, сначала уберите её кнопкой «−».</p>}
          <CardPicker hand={hand} picked={payment} target={cost} limit={limit} note={note} onChange={setPayment} />
          <button
            className="button"
            type="button"
            disabled={payment.length !== cost}
            onClick={() => onSend({ type: 'claimRoute', routeId: route.id, payment })}
          >
            {payment.length === cost ? 'Занять маршрут' : `Выбрано ${payment.length} из ${cost}`}
          </button>
        </>
      )}
      <button className="button button-quiet" type="button" onClick={onClose}>
        Отмена
      </button>
    </section>
  )
}

interface VanePanelProps {
  wind: Axis
  hand: Card[]
  onSend: Send
  onClose: () => void
}

export function VanePanel({ wind, hand, onSend, onClose }: VanePanelProps) {
  const [card, setCard] = useState<Card | null>(null)
  return (
    <section className="panel sheet" aria-label="Флюгер">
      <h2>Повернуть ветер на 45°</h2>
      <p>Какую карту сбросить?</p>
      <div className="kinds">
        {CARDS.filter((kind) => hand.includes(kind)).map((kind) => (
          <button key={kind} type="button" aria-pressed={card === kind} onClick={() => setCard(kind)}>
            <CargoIcon kind={kind} size={28} /> {CARGO[kind].name}
          </button>
        ))}
      </div>
      {(['ccw', 'cw'] as const).map((rotation) => {
        const axis = turnAxis(wind, rotation)
        return (
          <button
            key={rotation}
            className="button vane"
            type="button"
            disabled={!card}
            onClick={() => card && onSend({ type: 'turnVane', card, rotation })}
          >
            <WindAxis axis={axis} size={40} />
            {rotation === 'cw' ? 'По часовой' : 'Против часовой'}: {AXIS_NAMES[axis]}
          </button>
        )
      })}
      <button className="button button-quiet" type="button" onClick={onClose}>
        Отмена
      </button>
    </section>
  )
}

interface DiscardPanelProps {
  hand: Card[]
  count: number
  onSend: Send
  onClose: () => void
}

export function DiscardPanel({ hand, count, onSend, onClose }: DiscardPanelProps) {
  const [discard, setDiscard] = useState<Card[]>([])
  return (
    <section className="panel sheet" aria-label="Сброс лишних карт">
      <h2>Лишний груз: {cardsText(count)}</h2>
      <CardPicker hand={hand} picked={discard} target={count} onChange={setDiscard} />
      <button className="button" type="button" disabled={discard.length !== count} onClick={() => onSend({ type: 'endTurn', discard })}>
        {discard.length === count ? 'Сбросить и закончить ход' : `Выбрано ${discard.length} из ${count}`}
      </button>
      <button className="button button-quiet" type="button" onClick={onClose}>
        Отмена
      </button>
    </section>
  )
}
