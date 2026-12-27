import type { Card } from '../engine/index.ts'
import { cargoArt } from './art.ts'
import { CargoIcon } from './CargoIcon.tsx'
import { CARGO } from './labels.ts'

interface Props {
  kind: Card
  count?: number
  /** Where animations find this card. */
  place?: string
}

/** The sign and the name do not depend on the picture, so the card is readable while it loads. */
export function CargoCard({ kind, count, place }: Props) {
  const { name, color } = CARGO[kind]
  return (
    <span className="cargo-card" data-kind={kind}>
      <span className="card-face" data-place={place} style={{ backgroundColor: color }}>
        <img src={cargoArt(kind)} alt="" />
        <span className="cargo-card-sign">
          <CargoIcon kind={kind} />
        </span>
        {count !== undefined && <strong className="cargo-card-count">×{count}</strong>}
      </span>
      <span className="cargo-card-name">{name}</span>
    </span>
  )
}
