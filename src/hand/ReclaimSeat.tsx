import { isBot } from '../bots/seats.ts'
import type { PublicView } from '../engine/index.ts'
import type { PlayerRoom, Seats } from '../net/transport.ts'
import { CompanyBadge } from '../shared/companies.tsx'

interface Props {
  room: PlayerRoom
  game: PublicView
  seats: Seats
  /** The player whose seat has already been asked for. */
  claim: string | null
}

/** For a phone that has lost its sign-in, or a player who moved to another browser. */
export function ReclaimSeat({ room, game, seats, claim }: Props) {
  const ask = (playerId: string | null) => {
    room.claimSeat(playerId).catch((error: unknown) => console.error(error))
  }

  if (claim !== null) {
    return (
      <main className="screen">
        <h1>Подтвердите на столе</h1>
        <p role="status">Просим вернуть место игрока {seats[claim]?.name}. На столе нажмите «Вернуть место».</p>
        <button className="button button-quiet" type="button" onClick={() => ask(null)}>
          Отмена
        </button>
      </main>
    )
  }
  return (
    <main className="screen">
      <h1>Партия уже идёт</h1>
      <p>Вы в ней играли? Выберите себя, и стол вернёт вам место и карты.</p>
      {game.players.map(({ id }) => {
        const seat = seats[id]
        return (
          seat &&
          !isBot(id) && (
            <button key={id} className="button reclaim" type="button" onClick={() => ask(id)}>
              <CompanyBadge color={seat.color} />
              {seat.name}
              <small>{seat.online ? 'на связи' : 'не на связи'}</small>
            </button>
          )
        )
      })}
      <p>Новые игроки смогут сесть за стол, когда партия закончится.</p>
    </main>
  )
}
