import { useState, type ReactNode } from 'react'
import { MAPS } from '../content/maps.ts'
import type { Action, Island, PublicView, Reason, RouteOption } from '../engine/index.ts'
import type { PrivateSnapshot } from '../net/schema.ts'
import type { PlayerRoom, Seats } from '../net/transport.ts'
import { CargoCard } from '../shared/CargoCard.tsx'
import { CargoIcon } from '../shared/CargoIcon.tsx'
import { randomId } from '../shared/ids.ts'
import { CARDS, CARGO, REFUSAL_TEXT, cardsText, findContract, findRoute, pathName } from '../shared/labels.ts'
import { Results } from '../shared/Results.tsx'
import { WindAxis } from '../shared/WindAxis.tsx'
import { ContractChoice, DiscardPanel, RoutePanel, VanePanel } from './panels.tsx'
import { useArrivals } from './useArrivals.ts'
import { isWaiting, type SentIntent } from './waiting.ts'

type Panel = { type: 'route'; id: string } | { type: 'vane' } | { type: 'discard' }

interface Props {
  room: PlayerRoom
  seats: Seats
  game: PublicView
  rev: number
  own: PrivateSnapshot
  link: 'ready' | 'no-table' | 'offline'
}

function ActionButton({ blocked, onClick, children }: { blocked: Reason | null; onClick: () => void; children: ReactNode }) {
  return (
    <button className="button action" type="button" disabled={blocked !== null} onClick={onClick}>
      <span className="action-label">{children}</span>
      {blocked && <small>{REFUSAL_TEXT[blocked]}</small>}
    </button>
  )
}

/** The phone has no map, and the list is long: helps to find a route seen on the table. */
function IslandFilter({ islands, value, onChange }: { islands: readonly Island[]; value: string; onChange: (id: string) => void }) {
  const sorted = [...islands].sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  return (
    <select className="island-filter" aria-label="Остров" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Все острова</option>
      {sorted.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  )
}

/** Already shown in the status line, no need to repeat them for every route. */
const TURN_REASONS: ReadonlySet<Reason> = new Set(['not-your-turn', 'setup-not-finished', 'contract-choice-pending', 'no-actions-left'])

function availability({ blocked, cost }: RouteOption): number {
  if (!blocked) return 0
  return cost === null ? 2 : 1
}

export function HandGame({ room, seats, game, rev, own, link }: Props) {
  const { view, reply } = own
  const { hand, contracts, offer, options } = view
  const controls = useArrivals(view)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [island, setIsland] = useState('')
  const [sent, setSent] = useState<SentIntent | null>(null)
  const [undelivered, setUndelivered] = useState(false)

  const busy = isWaiting(sent, own, rev, game.phase === 'setup')
  const refusal = sent !== null && reply?.intentId === sent.id ? reply.refusal : null

  const send = (action: Action) => {
    const intentId = randomId()
    setSent({ id: intentId, rev })
    setPanel(null)
    setUndelivered(false)
    room.sendIntent({ intentId, expectedRev: rev, action }).catch((error: unknown) => {
      console.error(error)
      setSent(null)
      setUndelivered(true)
    })
  }

  if (game.result) return <Results map={game.map} result={game.result} seats={seats} />

  const statusText = () => {
    if (link === 'offline') return 'Нет связи'
    if (link === 'no-table') return 'Ждём стол'
    if (busy) return 'Отправляем…'
    if (myTurn) return `Ваш ход, действий: ${game.turn?.actionsLeft}`
    if (game.phase === 'setup') return offer ? 'Выберите контракты' : 'Ждём остальных'
    return `Ходит ${mover}`
  }

  const myTurn = game.turn?.playerId === view.playerId
  const mover = game.turn && (seats[game.turn.playerId]?.name ?? 'Игрок')
  const route = panel?.type === 'route' ? findRoute(game.map, panel.id) : undefined
  const routeOption = route && options.routes[route.id]
  const routes = MAPS[game.map].routes
    .filter(({ a, b }) => island === '' || a === island || b === island)
    .flatMap((item) => {
      const option = options.routes[item.id]
      return option ? [{ route: item, option }] : []
    })
    .sort((a, b) => availability(a.option) - availability(b.option) || (a.option.cost ?? 0) - (b.option.cost ?? 0))

  const endTurn = () => {
    if (options.endTurn.discardCount > 0) setPanel({ type: 'discard' })
    else send({ type: 'endTurn', discard: [] })
  }

  return (
    <>
      <header className="hand-status">
        <WindAxis axis={game.wind} size={44} />
        {game.forecast && (
          <span className="forecast">
            <WindAxis axis={game.forecast} size={28} />
            <small>прогноз</small>
          </span>
        )}
        <span>
          Раунд {game.round}/{game.rounds}
        </span>
        <strong role="status">
          {statusText()}
        </strong>
      </header>
      {(refusal ?? undelivered) && (
        <p className="error" role="alert">
          {refusal ? REFUSAL_TEXT[refusal] : 'Стол не получил это действие, попробуйте ещё раз'}
        </p>
      )}

      {/* The keys drop a half-made choice whenever the table changes. */}
      <fieldset ref={controls} className="hand-controls" disabled={busy || link !== 'ready'}>
        {offer && <ContractChoice key={offer.contracts.join()} map={game.map} offer={offer} onSend={send} />}
        {route && routeOption && (
          <RoutePanel key={`${route.id}-${rev}`} route={route} option={routeOption} hand={hand} onSend={send} onClose={() => setPanel(null)} />
        )}
        {panel?.type === 'vane' && !options.turnVane && (
          <VanePanel key={rev} wind={game.wind} hand={hand} onSend={send} onClose={() => setPanel(null)} />
        )}
        {panel?.type === 'discard' && options.endTurn.discardCount > 0 && (
          <DiscardPanel key={rev} hand={hand} count={options.endTurn.discardCount} onSend={send} onClose={() => setPanel(null)} />
        )}

        <section aria-label="Груз">
          <h2>Груз: {cardsText(hand.length)}</h2>
          <div className="cards">
            {CARDS.filter((kind) => hand.includes(kind)).map((kind) => (
              <CargoCard key={kind} kind={kind} count={hand.filter((card) => card === kind).length} />
            ))}
          </div>
        </section>

        <section aria-label="Мои контракты" hidden={contracts.length === 0}>
          <h2>Контракты</h2>
          <ul className="contracts">
            {contracts.map(({ id, completion }) => {
              const contract = findContract(game.map, id)
              return (
                <li key={id} data-contract={id} data-completed={completion !== null}>
                  <span>{contract ? pathName(contract) : id}</span>
                  <strong>
                    {completion && '✓ '}
                    {contract?.value}
                    {completion === 'bonus' && ' +2'}
                  </strong>
                </li>
              )
            })}
          </ul>
        </section>

        {myTurn && !offer && (
          <section aria-label="Действия" className="actions">
            <h2>Погрузка</h2>
            {options.docks.map((blocked, dock) => (
              <ActionButton key={dock} blocked={blocked} onClick={() => send({ type: 'loadDock', dock })}>
                Док {dock + 1}
                {game.docks[dock]?.map((kind, index) => (
                  <span key={index} role="img" aria-label={CARGO[kind].name}>
                    <CargoIcon kind={kind} />
                  </span>
                ))}
              </ActionButton>
            ))}
            <ActionButton blocked={options.loadBlind} onClick={() => send({ type: 'loadBlind' })}>
              3 карты вслепую
            </ActionButton>
            <h2>Другое</h2>
            <ActionButton blocked={options.drawContracts} onClick={() => send({ type: 'drawContracts' })}>
              Взять контракты
            </ActionButton>
            <ActionButton blocked={options.turnVane} onClick={() => setPanel({ type: 'vane' })}>
              Флюгер
            </ActionButton>
            <ActionButton blocked={options.endTurn.blocked} onClick={endTurn}>
              Закончить ход
            </ActionButton>
          </section>
        )}

        <section aria-label="Маршруты">
          <h2>Маршруты</h2>
          <IslandFilter islands={MAPS[game.map].islands} value={island} onChange={setIsland} />
          <ul className="routes">
            {routes.map(({ route: item, option }) => (
              <li key={item.id}>
                <button type="button" disabled={option.blocked !== null} onClick={() => setPanel({ type: 'route', id: item.id })}>
                  <span className="route-cargo" role="img" aria-label={CARGO[item.cargo].name}>
                    <CargoIcon kind={item.cargo} size={28} />
                  </span>
                  <span className="route-name">
                    {pathName(item)}
                    {option.secondBoard && option.cost !== null && <small>второй борт</small>}
                    {option.blocked && !TURN_REASONS.has(option.blocked) && <small>{REFUSAL_TEXT[option.blocked]}</small>}
                  </span>
                  {option.cost !== null && <strong>{cardsText(option.cost)}</strong>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </fieldset>
    </>
  )
}
