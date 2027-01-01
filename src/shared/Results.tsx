import type { ReactNode } from 'react'
import type { GameResult, MapId } from '../engine/index.ts'
import type { Seats } from '../net/transport.ts'
import { CompanyBadge } from './companies.tsx'
import { findContract, pathName } from './labels.ts'

const signed = (points: number) => (points > 0 ? `+${points}` : String(points).replace('-', '−'))

interface Props {
  map: MapId
  result: GameResult
  seats: Seats
  /** The table shows painted airships, which phones do not download. */
  company?: (color: number) => ReactNode
}

export function Results({ map, result, seats, company = (color) => <CompanyBadge color={color} /> }: Props) {
  const name = (id: string) => seats[id]?.name ?? 'Игрок'
  const winners = result.winners.map(name)
  return (
    <section className="results" aria-label="Итоги">
      <h1>{winners.length === 1 ? `Победа: ${winners[0]}` : `Общая победа: ${winners.join(', ')}`}</h1>
      <div className="results-players">
        {[...result.players]
          .sort((a, b) => b.total - a.total)
          .map((player) => (
            <article key={player.playerId} className="panel">
              <h2>
                {company(seats[player.playerId]?.color ?? 0)}
                <span className="results-name">{name(player.playerId)}</span>
                <strong className="results-total">{player.total}</strong>
              </h2>
              <dl>
                <dt>Маршруты</dt>
                <dd>{signed(player.routePoints)}</dd>
                <dt>Самая большая сеть, островов: {player.networkSize}</dt>
                <dd>{signed(player.networkBonus)}</dd>
                {player.contracts.map(({ id, completion, points }) => {
                  const contract = findContract(map, id)
                  return [
                    <dt key={id}>
                      {completion ? '✓' : '✗'} {contract ? pathName(contract) : id}
                      {completion === 'bonus' && ' (в том же сезоне)'}
                    </dt>,
                    <dd key={`${id}-points`}>{signed(points)}</dd>,
                  ]
                })}
              </dl>
            </article>
          ))}
      </div>
    </section>
  )
}
