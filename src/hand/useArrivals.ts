import { useLayoutEffect, useRef } from 'react'
import type { PrivateView } from '../engine/index.ts'
import { CARDS } from '../shared/labels.ts'

type Own = Pick<PrivateView, 'hand' | 'contracts'>

/** Kinds of cargo the player has more of than before, and contracts that have just been completed. */
export function findArrivals(before: Own, after: Own) {
  const count = ({ hand }: Own, kind: string) => hand.filter((card) => card === kind).length
  const open = new Set(before.contracts.filter(({ completion }) => completion === null).map(({ id }) => id))
  return {
    cargo: CARDS.filter((kind) => count(after, kind) > count(before, kind)),
    completed: after.contracts.filter(({ id, completion }) => completion !== null && open.has(id)).map(({ id }) => id),
  }
}

/** Draws attention to what has changed. Nothing moves when the page opens with cards already in hand. */
export function useArrivals(own: Own) {
  const root = useRef<HTMLFieldSetElement>(null)
  const shown = useRef(own)
  useLayoutEffect(() => {
    const { cargo, completed } = findArrivals(shown.current, own)
    shown.current = own
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    cargo.forEach((kind, index) => {
      root.current
        ?.querySelector(`.cards [data-kind="${kind}"]`)
        ?.animate([{ opacity: 0, transform: 'translateY(-48px) rotate(-6deg)' }, { opacity: 1, transform: 'none' }], {
          delay: index * 60,
          duration: 380,
          easing: 'cubic-bezier(0.2, 0.8, 0.3, 1.2)',
          fill: 'backwards',
        })
    })
    for (const id of completed) {
      root.current
        ?.querySelector(`[data-contract="${CSS.escape(id)}"]`)
        ?.animate([{ backgroundColor: '#e4572e', transform: 'scale(1.04)' }, { backgroundColor: 'transparent', transform: 'none' }], 800)
    }
  }, [own])
  return root
}
