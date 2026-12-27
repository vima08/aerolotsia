import type { Card } from '../engine/index.ts'
import { CargoIcon } from './CargoIcon.tsx'
import { CARGO } from './labels.ts'

/** A plain stand-in for the illustrated card of stage 5. */
export function CargoCard({ kind, count }: { kind: Card; count?: number }) {
  const { name, color } = CARGO[kind]
  return (
    <span className={`cargo-card cargo-card-${kind}`} style={{ borderColor: color }}>
      <CargoIcon kind={kind} size={36} />
      <span className="cargo-card-name">{name}</span>
      {count !== undefined && <strong className="cargo-card-count">×{count}</strong>}
    </span>
  )
}
