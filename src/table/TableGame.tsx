import type { PublicView } from '../engine/index.ts'
import type { Seats } from '../net/transport.ts'
import { CargoCard } from '../shared/CargoCard.tsx'
import { CompanyBadge } from '../shared/companies.tsx'
import { cardsText, plural } from '../shared/labels.ts'
import { Results } from '../shared/Results.tsx'
import { WindAxis } from '../shared/WindAxis.tsx'
import { GameMap } from './GameMap.tsx'

interface Props {
  game: PublicView
  seats: Seats
  log: readonly string[]
  onNewGame: () => void
}

export function TableGame({ game, seats, log, onNewGame }: Props) {
  if (game.result) {
    return (
      <main className="table-results">
        <Results result={game.result} seats={seats} />
        <button className="button" type="button" onClick={onNewGame}>
          Новая партия
        </button>
      </main>
    )
  }

  const name = (id: string) => seats[id]?.name ?? 'Игрок'
  return (
    <main className="table">
      <div className="table-map">
        <GameMap routes={game.routes} seats={seats} />
      </div>

      <section className="table-docks" aria-label="Рынок">
        {game.docks.map((cards, dock) => (
          <div key={dock} className="panel dock">
            <h2>Док {dock + 1}</h2>
            {cards.map((kind, index) => (
              <CargoCard key={index} kind={kind} />
            ))}
          </div>
        ))}
        <p className="table-decks">
          Колода: {cardsText(game.deckCount)}
          <br />
          Сброс: {cardsText(game.discard.length)}
          <br />
          Контракты: {game.contractDeckCount}
        </p>
      </section>

      <aside className="table-side">
        <h1>
          Раунд {game.round} из {game.rounds}
          <small>Сезон {game.season}</small>
        </h1>
        <div className="table-wind">
          <figure>
            <WindAxis axis={game.wind} size={96} />
            <figcaption>Ветер</figcaption>
          </figure>
          {game.forecast && (
            <figure className="forecast">
              <WindAxis axis={game.forecast} size={60} />
              <figcaption>Прогноз</figcaption>
            </figure>
          )}
        </div>

        <ul className="players" aria-label="Игроки">
          {game.players.map((player) => (
            <li key={player.id} className="panel" aria-current={game.turn?.playerId === player.id}>
              <CompanyBadge color={seats[player.id]?.color ?? 0} width={64} />
              <div>
                <strong>{name(player.id)}</strong>
                {seats[player.id]?.online === false && <em> не на связи</em>}
                <br />
                {cardsText(player.handCount)}, {plural(player.contractCount, 'контракт', 'контракта', 'контрактов')}
                <br />
                {player.choosingContracts && 'выбирает контракты'}
                {game.turn?.playerId === player.id && !player.choosingContracts && `осталось действий: ${game.turn.actionsLeft}`}
              </div>
              <strong className="player-points" aria-label="Очки за маршруты">
                {player.routePoints}
              </strong>
            </li>
          ))}
        </ul>

        <ol className="log" aria-label="Последние события">
          {log.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ol>
      </aside>
    </main>
  )
}
