import type { ReactNode } from 'react'
import type { Card } from '../engine/index.ts'
import { CARGO } from './labels.ts'

/** Every cargo has its own shape, so that it can be told apart without colour. */
const SHAPES: Readonly<Record<Card | 'mixed', ReactNode>> = {
  cloth: <path d="M12 4 21 20H3Z" />,
  copper: <path d="M7 3.5h10L22 12l-5 8.5H7L2 12Z" />,
  tea: <path d="M4 20C3 9 9 3 21 3c0 12-6 18-14 16.5M4 20 15 9" />,
  amber: <path d="M12 2.5c5 6 7 9 7 12a7 7 0 0 1-14 0c0-3 2-6 7-12Z" />,
  salt: <path d="M4 4h16v16H4Z" />,
  glass: <circle cx="12" cy="12" r="9" />,
  gas: <path d="M12 12a2 2 0 0 1 3-1.5c2.5 1.5 1.5 6-2 6.5-5 .7-8-4-6.5-8.500C8 4 14 2.5 18 5c3 2 4 5 3.5 8" fill="none" />,
  mixed: (
    <>
      <path d="M12 3v18M3 12h18M5.6 5.600l12.8 12.800M18.4 5.6 5.6 18.4" fill="none" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
}

/** Decorative on its own: put the name of the cargo next to it or into a label. */
export function CargoIcon({ kind, size = 24, x, y }: { kind: Card | 'mixed'; size?: number; x?: number; y?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      x={x}
      y={y}
      fill={CARGO[kind].color}
      stroke="#1B1F24"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {SHAPES[kind]}
    </svg>
  )
}
