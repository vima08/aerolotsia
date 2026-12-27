import { cargoArt, contractArt } from '../shared/art.ts'
import { AXIS_ANGLES } from '../shared/labels.ts'
import type { Face, Motion, Place, Plan } from './motion.ts'

/** When the table is this far behind the game, it drops the rest and catches up. */
const MAX_LAG_MS = 1500
const EASE = 'cubic-bezier(0.3, 0.1, 0.2, 1)'
const GUST_LINES = 7

export interface Stage {
  play(plan: Plan): void
  clear(): void
}

/**
 * Draws the timetable over the table. The table underneath always shows the current state,
 * so an animation may be skipped or cut short at any moment.
 */
export function createStage(root: HTMLElement, layer: HTMLElement): Stage {
  const running = new Set<Animation>()
  let busyUntil = 0

  const find = (place: Place) => root.querySelector<HTMLElement>(`[data-place="${CSS.escape(place)}"]`)
  /** A card taken from a dock has already gone from the page, but its dock is still there. */
  const locate = (place: Place) => find(place) ?? find(place.split(':').slice(0, 2).join(':') as Place)

  const run = (element: Element, frames: Keyframe[], options: KeyframeAnimationOptions, whenOver?: () => void) => {
    const animation = element.animate(frames, options)
    running.add(animation)
    const over = () => {
      running.delete(animation)
      whenOver?.()
    }
    animation.addEventListener('finish', over)
    animation.addEventListener('cancel', over)
  }

  const ghost = (face: Face) => {
    const image = document.createElement('img')
    image.className = face === 'contract' ? 'ghost ghost-contract' : 'ghost'
    image.src = face === 'contract' ? contractArt : cargoArt(face)
    image.alt = ''
    layer.append(image)
    return image
  }

  /** Cards shrink on their way to a player and take the size of the pile they come from. */
  const scaleAt = (place: Place, card: HTMLElement) => {
    if (place.startsWith('player:')) return 0.55
    const pile = find(place)
    return pile ? pile.offsetWidth / card.offsetWidth : 1
  }

  /** Puts the middle of a ghost onto the middle of an element. */
  const over = (element: Element) => {
    const box = element.getBoundingClientRect()
    return `translate(${box.x + box.width / 2}px, ${box.y + box.height / 2}px) translate(-50%, -50%)`
  }

  const start = (motion: Motion, delay: number) => {
    const timing = { delay, duration: motion.duration, easing: EASE }
    switch (motion.type) {
      case 'fly': {
        const [from, to] = [locate(motion.from), locate(motion.to)]
        if (!from || !to) return
        const card = ghost(motion.face)
        const at = (place: Place, element: Element) => `${over(element)} scale(${scaleAt(place, card)})`
        const [first, last] = [at(motion.from, from), at(motion.to, to)]
        const fades = motion.to.startsWith('player:')
        run(card, [{ opacity: 1, transform: first }, { opacity: 1, offset: 0.85 }, { opacity: fades ? 0 : 1, transform: last }], timing, () => card.remove())
        return
      }
      case 'reveal': {
        const card = find(motion.place)?.closest('.cargo-card')
        if (card) run(card, [{ opacity: 0, transform: 'scaleX(0)' }, { opacity: 1, transform: 'none' }], { ...timing, fill: 'backwards' })
        return
      }
      case 'hold': {
        const pile = find('discard')
        if (!pile) return
        const timeToLand = { duration: delay + motion.duration }
        // Nothing was there: the first card stays hidden, and the empty slot is seen.
        if (motion.top === null) return pile.firstElementChild ? run(pile.firstElementChild, [{ opacity: 0 }, { opacity: 0 }], timeToLand) : undefined
        const card = ghost(motion.top)
        layer.prepend(card)
        const transform = `${over(pile)} scale(${scaleAt('discard', card)})`
        run(card, [{ opacity: 1, transform }, { opacity: 1, transform }], timeToLand, () => card.remove())
        return
      }
      case 'ship': {
        const key = CSS.escape(`${motion.routeId}/${motion.playerId}`)
        const ship = root.querySelector<SVGElement>(`[data-ship="${key}"]`)
        const { dx = '0', dy = '0' } = ship?.dataset ?? {}
        if (ship) run(ship, [{ opacity: 0, transform: `translate(${dx}px, ${dy}px)` }, { opacity: 1, offset: 0.2 }, { opacity: 1, transform: 'none' }], { ...timing, fill: 'backwards' })
        for (const lane of root.querySelectorAll(`[data-lane="${key}"]`)) run(lane, [{ opacity: 0 }, { opacity: 1 }], { ...timing, fill: 'backwards' })
        return
      }
      case 'wind': {
        const vane = root.querySelector('[data-wind] svg')
        if (vane) run(vane, [{ transform: `rotate(${motion.from}deg)` }, { transform: 'none' }], { ...timing, fill: 'backwards' })
        const map = root.querySelector('.map')
        if (!map) return
        const gust = document.createElement('div')
        gust.className = 'gust'
        gust.append(...Array.from({ length: GUST_LINES }, () => document.createElement('i')))
        layer.append(gust)
        const place = `${over(map)} rotate(${AXIS_ANGLES[motion.axis]}deg)`
        run(gust, [{ opacity: 0, transform: `${place} translateX(-30%)` }, { opacity: 0.7, offset: 0.5 }, { opacity: 0, transform: `${place} translateX(30%)` }], { ...timing, easing: 'linear' }, () => gust.remove())
      }
    }
  }

  const clear = () => {
    busyUntil = 0
    for (const animation of [...running]) animation.cancel()
    layer.replaceChildren()
  }

  return {
    clear,
    play: ({ motions, duration }) => {
      if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return clear()
      if (busyUntil - performance.now() > MAX_LAG_MS) clear()
      const wait = Math.max(0, busyUntil - performance.now())
      for (const motion of motions) start(motion, wait + motion.at)
      busyUntil = performance.now() + wait + duration
    },
  }
}

