import { prototypeBalance } from '../content/balance.ts'
import { seatOrder } from '../host/dealer.ts'
import type { Seats, Transport } from '../net/transport.ts'
import { CompanyBadge } from '../shared/companies.tsx'
import { hashFor } from '../shared/route.ts'
import { QrCode } from './QrCode.tsx'

interface Props {
  code: string
  kind: Transport['kind']
  seats: Seats
  onStart: () => void
  onRemove: (uid: string) => void
}

export function Lobby({ code, kind, seats, onStart, onRemove }: Props) {
  const { minPlayers, maxPlayers } = prototypeBalance
  const players = seatOrder(seats)
  const site = window.location.origin + window.location.pathname
  const canStart = players.length >= minPlayers && players.length <= maxPlayers

  return (
    <main className="screen lobby">
      <p>Код партии</p>
      <h1 className="room-code" data-testid="room-code">
        {code}
      </h1>
      {kind === 'network' ? (
        <>
          <QrCode text={site + hashFor('hand', code)} label="QR-код для входа с телефона" />
          <p>
            Наведите камеру телефона на код или откройте {site.replace(/^https?:\/\//, '').replace(/\/$/, '')}, выберите «Рука» и введите
            цифры.
          </p>
        </>
      ) : (
        <>
          <p>Партия без сети: откройте «Руку» каждого игрока в отдельной вкладке этого браузера.</p>
          <a className="button button-quiet" href={hashFor('hand', code)} target="_blank" rel="noopener">
            Открыть «Руку» в новой вкладке
          </a>
        </>
      )}

      <ul className="players" aria-label="Игроки">
        {players.map((uid) => {
          const seat = seats[uid]
          return (
            seat && (
              <li key={uid} className="panel">
                <CompanyBadge color={seat.color} width={64} />
                <strong>
                  {seat.name}
                  {!seat.online && <em> не на связи</em>}
                </strong>
                <button className="button button-quiet" type="button" onClick={() => onRemove(uid)} aria-label={`Убрать: ${seat.name}`}>
                  Убрать
                </button>
              </li>
            )
          )
        })}
      </ul>

      <button className="button" type="button" disabled={!canStart} onClick={onStart}>
        Начать партию
      </button>
      {!canStart && (
        <p>
          Нужно игроков: {minPlayers}–{maxPlayers}. Сейчас: {players.length}.
        </p>
      )}
    </main>
  )
}
