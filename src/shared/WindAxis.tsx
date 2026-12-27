import type { Axis } from '../engine/index.ts'
import { AXIS_NAMES } from './labels.ts'

const ANGLES: Readonly<Record<Axis, number>> = { EW: 0, 'NE-SW': -45, NS: 90, 'NW-SE': 45 }

/** The wind has an axis, not a direction, so the arrow has two heads. */
export function WindAxis({ axis, size = 48 }: { axis: Axis; size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} role="img" aria-label={`Ветер: ${AXIS_NAMES[axis]}`}>
      <circle cx="24" cy="24" r="22" fill="#2D5A60" stroke="#F3E7D0" strokeWidth="2" />
      <g transform={`rotate(${ANGLES[axis]} 24 24)`} stroke="#F3E7D0" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 24h32M15 16l-8 8 8 8M33 16l8 8-8 8" />
      </g>
    </svg>
  )
}
