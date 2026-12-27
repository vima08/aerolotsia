import { useEffect, useLayoutEffect, useRef } from 'react'
import type { GameEvent, PublicView } from '../engine/index.ts'
import { planMotions } from './motion.ts'
import { createStage, type Stage } from './stage.ts'

/** Plays the events of every new step once. A freshly opened table starts without any. */
export function useStage(rev: number, game: PublicView, events: readonly GameEvent[]) {
  const root = useRef<HTMLElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage>(null)
  const shown = useRef({ rev, game })

  useEffect(() => {
    if (!root.current || !layer.current) return
    const created = createStage(root.current, layer.current)
    stage.current = created
    return () => created.clear()
  }, [])

  // Before painting: otherwise a card would flash in its new place before flying there.
  useLayoutEffect(() => {
    const before = shown.current
    if (before.rev === rev) return
    shown.current = { rev, game }
    stage.current?.play(planMotions(events, before.game, game))
  }, [rev, game, events])

  return { root, layer }
}
