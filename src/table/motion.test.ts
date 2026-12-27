import { describe, expect, it } from 'vitest'
import type { GameEvent } from '../engine/index.ts'
import { createRng } from '../engine/rng.ts'
import { chooseAction } from '../engine/testing/bot.ts'
import { engine } from '../engine/testing/kit.ts'
import { LONGEST, planMotions, type Motion } from './motion.ts'

const table = { wind: 'EW', docks: [['tea', 'salt'], [], []], discard: ['gas'] } as const
const at = { ...table, docks: table.docks.map((dock) => [...dock]), discard: [...table.discard] }
const event = (body: object) => ({ visibility: 'public', ...body }) as GameEvent
const flights = (motions: Motion[]) => motions.filter((motion) => motion.type === 'fly')

describe('timetable of animations', () => {
  it('refills a dock only after its cards have left', () => {
    const { motions } = planMotions(
      [
        event({ type: 'dockLoaded', playerId: 'ann', dock: 0, cards: ['copper', 'glass', 'tea'] }),
        event({ type: 'dockRefilled', dock: 0, cards: ['tea', 'salt'] }),
      ],
      at,
      at,
    )
    const [away, back] = [flights(motions).slice(0, 3), flights(motions).slice(3)]
    expect(away.map(({ from, to }) => [from, to])).toEqual([0, 1, 2].map((slot) => [`dock:0:${slot}`, 'player:ann']))
    expect(back.map(({ to, face }) => [to, face])).toEqual([['dock:0:0', 'back'], ['dock:0:1', 'back']])
    const landed = Math.max(...away.map((motion) => motion.at + motion.duration))
    expect(Math.min(...back.map((motion) => motion.at))).toBeGreaterThanOrEqual(landed)
  })

  it('does not reveal blind cargo', () => {
    const { motions } = planMotions([event({ type: 'blindLoaded', playerId: 'ann', count: 3 })], at, at)
    expect(flights(motions).map(({ face }) => face)).toEqual(['back', 'back', 'back'])
  })

  it('pays for a route while the airship takes off', () => {
    const claim = event({ type: 'routeClaimed', playerId: 'ann', routeId: 'r', payment: ['tea', 'gas'], secondBoard: false })
    const { motions } = planMotions([claim], at, at)
    expect(motions.map(({ type }) => type).sort()).toEqual(['fly', 'fly', 'hold', 'ship'])
    expect(motions.find(({ type }) => type === 'hold')).toMatchObject({ top: 'gas', at: 0 })
  })

  it('turns the wind the short way round', () => {
    const turn = (before: 'NS' | 'NW-SE', wind: 'NE-SW' | 'EW') =>
      planMotions([event({ type: 'roundStarted', round: 2, season: 1, wind })], { ...at, wind: before }, at).motions
    // 45° clockwise from north–south, although the drawn angles are 90 and -45.
    expect(turn('NS', 'NE-SW')).toMatchObject([{ type: 'wind', from: -45 }])
    expect(turn('NW-SE', 'EW')).toMatchObject([{ type: 'wind', from: 45 }])
    expect(planMotions([event({ type: 'roundStarted', round: 2, season: 1, wind: 'EW' })], at, at).motions).toEqual([])
  })

  it('stays short and points to existing places in whole games', () => {
    const seen = new Set<string>()
    let longestStep = 0
    for (let game = 1; game <= 40; game++) {
      const rng = createRng([game, 5, 5, 5])
      const playerIds = game % 2 ? ['ann', 'bob'] : ['ann', 'bob', 'cid']
      let state = engine.createGame({ playerIds, seed: [game, 6, 6, 6] })
      for (let step = 0; state.phase !== 'finished'; step++) {
        const before = engine.publicView(state)
        const mover = before.turn?.playerId ?? playerIds[step % playerIds.length] ?? ''
        const result = engine.applyAction(state, mover, chooseAction(before, engine.privateView(state, mover), rng))
        if (!result.ok) throw new Error(result.reason)
        state = result.state
        const after = engine.publicView(state)
        const { motions, duration } = planMotions(result.events.filter(({ visibility }) => visibility === 'public'), before, after)
        longestStep = Math.max(longestStep, duration)
        for (const motion of motions) {
          seen.add(motion.type)
          if (motion.type !== 'hold') expect(motion.duration).toBeLessThan(LONGEST)
          expect(motion.at).toBeGreaterThanOrEqual(0)
          if (motion.type === 'reveal') {
            const [, dock, slot] = motion.place.split(':').map(Number)
            expect(after.docks[dock ?? -1]?.[slot ?? -1]).toBeDefined()
          }
          if (motion.type === 'ship') expect(after.routes[motion.routeId]).toContain(motion.playerId)
        }
      }
    }
    expect([...seen].sort()).toEqual(['fly', 'hold', 'reveal', 'ship', 'wind'])
    expect(longestStep).toBeLessThan(3000)
  })
})
