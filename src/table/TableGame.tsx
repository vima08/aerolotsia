import { useState } from 'react'
import type { GameEvent, MapId, PublicView } from '../engine/index.ts'
import { MAPS } from '../content/maps.ts'
import type { Seats } from '../net/transport.ts'
import { CargoCard } from '../shared/CargoCard.tsx'
import { cardsText, plural } from '../shared/labels.ts'
import { Results } from '../shared/Results.tsx'
import { WindAxis } from '../shared/WindAxis.tsx'
import { Decks } from './Decks.tsx'
import { GameMap } from './GameMap.tsx'
import { MapChoice } from './MapChoice.tsx'
import { Ship } from './Ship.tsx'
import { useStage } from './useStage.ts'

interface PlayfieldProps {
  rev: number
  game: PublicView
  /** What has just happened, only for animations. */
  events: readonly GameEvent[]
  seats: Seats
  log: readonly string[]
}

export function TableGame({ onNewGame, onSeats, ...props }: PlayfieldProps & { onNewGame: (map: MapId) => void; onSeats: () => void }) {
  const { game, seats } = props
  const [chosen, setChosen] = useState<MapId | null>(null)
  if (game.result) {
    const players = Object.keys(seats).length
    const map = players > MAPS.small.balance.maxPlayers ? 'full' : (chosen ?? game.map)
    return (
      <main className="table-results">
        <Results map={game.map} result={game.result} seats={seats} company={(color) => <Ship color={color} />} />
        <div className="next-game">
          <MapChoice value={map} players={players} onChange={setChosen} />
          <button className="button" type="button" onClick={() => onNewGame(map)}>
            Новая партия
          </button>
          <button className="button button-quiet" type="button" onClick={onSeats}>
            Сменить состав
          </button>
        </div>
      </main>
    )
  }

  return <Playfield {...props} />
}

function Playfield({ rev, game, events, seats, log }: PlayfieldProps) {
  const { root, layer } = useStage(rev, game, events)
  const name = (id: string) => seats[id]?.name ?? 'Игрок'
  return (
    <main className="table" ref={root}>
      <div className="table-map">
        <GameMap map={game.map} routes={game.routes} seats={seats} />
      </div>

      <section className="table-docks" aria-label="Рынок">
        {game.docks.map((cards, dock) => (
          <div key={dock} className="panel dock" data-place={`dock:${dock}`}>
            <h2>Док {dock + 1}</h2>
            {cards.map((kind, index) => (
              <CargoCard key={index} kind={kind} place={`dock:${dock}:${index}`} />
            ))}
          </div>
        ))}
      </section>

      <aside className="table-side">
        <h1>
          Раунд {game.round} из {game.rounds}
          <small>Сезон {game.season}</small>
        </h1>
        <div className="table-wind">
          <figure data-wind>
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
            <li key={player.id} className="panel" data-place={`player:${player.id}`} aria-current={game.turn?.playerId === player.id}>
              <Ship color={seats[player.id]?.color ?? 0} />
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

        <Decks game={game} />

        <ol className="log" aria-label="Последние события">
          {log.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ol>
      </aside>

      <div className="stage" ref={layer} aria-hidden="true" />
    </main>
  )
}
