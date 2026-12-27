import type { Axis, Card, GameEvent, PublicView } from '../engine/index.ts'
import { AXIS_ANGLES } from '../shared/labels.ts'

/** Points of the table between which cards fly; elements carry them in `data-place`. */
export type Place = 'deck' | 'discard' | 'contracts' | `dock:${number}` | `dock:${number}:${number}` | `player:${string}`
export type Face = Card | 'back' | 'contract'

interface Timed {
  /** Milliseconds from the start of the step. */
  at: number
  duration: number
}

export type Motion = Timed &
  (
    | { type: 'fly'; face: Face; from: Place; to: Place }
    /** The real element is already there; it stays hidden until `at` and then turns up. */
    | { type: 'reveal'; place: Place }
    /** Keeps showing the old top of the discard pile until the new cards land. */
    | { type: 'hold'; top: Card | null }
    | { type: 'ship'; routeId: string; playerId: string }
    | { type: 'wind'; from: number; axis: Axis }
  )

export interface Plan {
  motions: Motion[]
  duration: number
}

/** AGENTS.md: every animation is shorter than this. */
export const LONGEST = 900
const FLIGHT = 460
const REVEAL = 180
const SHIP = 850
const WIND = 700
const STAGGER = 60
const LAST_START = 380

/** The wind has no direction, so half a turn changes nothing: takes the short way round. */
function windTurn(before: Axis, after: Axis): number {
  const turn = AXIS_ANGLES[after] - AXIS_ANGLES[before]
  return turn > 90 ? turn - 180 : turn <= -90 ? turn + 180 : turn
}

type Table = Pick<PublicView, 'wind' | 'docks' | 'discard'>

/** Turns the public events of one step into a timetable. Never decides anything about the game. */
export function planMotions(events: readonly GameEvent[], before: Table, after: Table): Plan {
  const motions: Motion[] = []
  let now = 0
  let wind = before.wind

  /** Returns the time when the last of the cards lands. */
  const fly = (faces: readonly Face[], from: (index: number) => Place, to: (index: number) => Place): number => {
    const stagger = Math.min(STAGGER, LAST_START / Math.max(1, faces.length - 1))
    faces.forEach((face, index) => {
      motions.push({ type: 'fly', face, from: from(index), to: to(index), at: now + index * stagger, duration: FLIGHT })
    })
    return now + Math.max(0, faces.length - 1) * stagger + FLIGHT
  }
  const discard = (cards: readonly Card[], playerId: string) => {
    if (cards.length === 0) return now
    const landed = fly(cards, () => `player:${playerId}`, () => 'discard')
    motions.push({ type: 'hold', top: before.discard.at(-1) ?? null, at: 0, duration: landed })
    return landed
  }
  const backs = (count: number, face: Face = 'back') => Array.from({ length: count }, () => face)
  const turnWind = (axis: Axis) => {
    const from = -windTurn(wind, axis)
    wind = axis
    if (from !== 0) motions.push({ type: 'wind', from, axis, at: now, duration: WIND })
  }

  let refilled = 0
  for (const event of events) {
    if (event.type !== 'dockRefilled' && refilled > now) now = refilled
    switch (event.type) {
      case 'dockLoaded':
        now = fly(event.cards, (index) => `dock:${event.dock}:${index}`, () => `player:${event.playerId}`)
        break
      case 'dockRefilled': {
        // Several docks are filled one after another, but the flights overlap.
        const first = (after.docks[event.dock]?.length ?? 0) - event.cards.length
        event.cards.forEach((_, index) => {
          const place: Place = `dock:${event.dock}:${first + index}`
          motions.push({ type: 'fly', face: 'back', from: 'deck', to: place, at: now, duration: FLIGHT })
          motions.push({ type: 'reveal', place, at: now + FLIGHT, duration: REVEAL })
          refilled = now + FLIGHT + REVEAL
          now += STAGGER * 1.5
        })
        break
      }
      case 'blindLoaded':
        now = fly(backs(event.count), () => 'deck', () => `player:${event.playerId}`)
        break
      case 'routeClaimed': {
        const paid = discard(event.payment, event.playerId)
        motions.push({ type: 'ship', routeId: event.routeId, playerId: event.playerId, at: now, duration: SHIP })
        now = Math.max(paid, now + SHIP)
        break
      }
      case 'ownerCompensated':
        now = fly(backs(event.count), () => 'deck', () => `player:${event.playerId}`)
        break
      case 'contractsOffered':
        now = fly(backs(event.count, 'contract'), () => 'contracts', () => `player:${event.playerId}`)
        break
      case 'contractsChosen':
        if (event.returned > 0) now = fly(backs(event.returned, 'contract'), () => `player:${event.playerId}`, () => 'contracts')
        break
      case 'vaneTurned': {
        const landed = discard([event.card], event.playerId)
        turnWind(event.wind)
        now = Math.max(landed, now + WIND)
        break
      }
      case 'cargoDiscarded':
        now = discard(event.cards, event.playerId)
        break
      case 'deckReshuffled':
        now = fly(backs(5), () => 'discard', () => 'deck')
        break
      case 'roundStarted':
        turnWind(event.wind)
        break
      default:
    }
  }
  const duration = Math.max(0, ...motions.map(({ at, duration: length }) => at + length))
  return { motions, duration }
}
