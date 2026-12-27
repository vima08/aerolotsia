import type { ReactNode } from 'react'
import type { PublicView } from '../engine/index.ts'
import { cargoArt, contractArt } from '../shared/art.ts'
import { CargoIcon } from '../shared/CargoIcon.tsx'
import { CARGO } from '../shared/labels.ts'

function Pile({ name, count, children }: { name: string; count: number; children: ReactNode }) {
  return (
    <figure>
      {children}
      <figcaption>
        {name}
        <strong>{count}</strong>
      </figcaption>
    </figure>
  )
}

export function Decks({ game }: { game: PublicView }) {
  const top = game.discard.at(-1)
  return (
    <section className="table-decks" aria-label="Колоды">
      <Pile name="Колода" count={game.deckCount}>
        <span className="card-face" data-place="deck" data-empty={game.deckCount === 0}>
          <img src={cargoArt('back')} alt="" />
        </span>
      </Pile>
      <Pile name="Сброс" count={game.discard.length}>
        <span className="card-slot" data-place="discard">
          {top && (
            <span className="card-face" style={{ backgroundColor: CARGO[top].color }}>
              <img src={cargoArt(top)} alt={`Сверху ${CARGO[top].name.toLowerCase()}`} />
              <span className="cargo-card-sign">
                <CargoIcon kind={top} />
              </span>
            </span>
          )}
        </span>
      </Pile>
      <Pile name="Контракты" count={game.contractDeckCount}>
        <span className="card-face card-face-contract" data-place="contracts" data-empty={game.contractDeckCount === 0}>
          <img src={contractArt} alt="" />
        </span>
      </Pile>
    </section>
  )
}
