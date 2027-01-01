import { useState } from 'react'
import { botLevel, isBot, type BotSeat } from '../bots/seats.ts'
import { MAPS } from '../content/maps.ts'
import type { MapId } from '../engine/index.ts'
import { seatOrder } from '../host/dealer.ts'
import type { Seats, Transport } from '../net/transport.ts'
import { BOT_LEVEL_NAMES } from '../shared/labels.ts'
import { hashFor } from '../shared/route.ts'
import { AddBot } from './AddBot.tsx'
import { MapChoice } from './MapChoice.tsx'
import { QrCode } from './QrCode.tsx'
import { Ship } from './Ship.tsx'

interface Props {
  code: string
  kind: Transport['kind']
  seats: Seats
  onStart: (map: MapId) => void
  onRemove: (uid: string) => void
  onAddBot: (bot: BotSeat) => void
}

export function Lobby({ code, kind, seats, onStart, onRemove, onAddBot }: Props) {
  const [chosen, setChosen] = useState<MapId>('small')
  const players = seatOrder(seats)
  const map = players.length > MAPS.small.balance.maxPlayers ? 'full' : chosen
  const { minPlayers, maxPlayers } = MAPS[map].balance
  const site = window.location.origin + window.location.pathname
  const people = players.some((uid) => !isBot(uid))
  const canStart = people && players.length >= minPlayers && players.length <= maxPlayers

  return (
    <main className="lobby">
      <section className="lobby-join" aria-label="Вход">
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
      </section>

      <section className="lobby-party" aria-label="За столом">
        <ul className="players" aria-label="Игроки">
          {players.map((uid) => {
            const seat = seats[uid]
            const level = botLevel(uid)
            return (
              seat && (
                <li key={uid} className="panel">
                  <Ship color={seat.color} />
                  <strong>
                    {seat.name}
                    {level ? <em> {BOT_LEVEL_NAMES[level].toLowerCase()}</em> : !seat.online && <em> не на связи</em>}
                  </strong>
                  <button className="button button-quiet" type="button" onClick={() => onRemove(uid)} aria-label={`Убрать: ${seat.name}`}>
                    Убрать
                  </button>
                </li>
              )
            )
          })}
        </ul>

        <AddBot seats={seats} onAdd={onAddBot} />
        <MapChoice value={map} players={players.length} onChange={setChosen} />
        <button className="button" type="button" disabled={!canStart} onClick={() => onStart(map)}>
          Начать партию
        </button>
        {!canStart && (
          <p>
            {people
              ? `Нужно игроков: ${minPlayers}–${maxPlayers}, считая ботов. Сейчас: ${players.length}.`
              : 'Нужен хотя бы один живой игрок.'}
          </p>
        )}
      </section>
    </main>
  )
}
