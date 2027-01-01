import { suggestPayment, without } from '../engine/cards.ts'
import { missedPenalty } from '../engine/scoring.ts'
import { ROTATION_STEP, turnAxis, windModifier } from '../engine/wind.ts'
import type { Action, Card, Content, ContractId, PrivateView, PublicView, Route, Rotation } from '../engine/index.ts'

/** What a load brings on average, to turn the length of a plan into actions. */
const CARDS_PER_LOAD = 3.2
/** Looks for new contracts when the plan leaves at least this many actions. */
const SPARE_FOR_CONTRACTS = 5

/** Routes by the island they touch. The same for the whole game, and a thinking bot asks for it all the time. */
const neighbours = new WeakMap<Content, ReadonlyMap<string, readonly Route[]>>()
function routesFrom(content: Content, island: string): readonly Route[] {
  let known = neighbours.get(content)
  if (!known) {
    known = new Map(content.islands.map(({ id }) => [id, content.routes.filter(({ a, b }) => a === id || b === id)]))
    neighbours.set(content, known)
  }
  return known.get(island) ?? []
}

/** Plans made earlier in the same turn, by player. Saves most of the work when many moves are imagined. */
export type PlanMemory = Map<string, { round: number; contracts: number; planned: ReadonlySet<Route> }>

/**
 * Plays to win: connects its contracts by the cheapest routes and loads the cargo they need.
 * Knows only what a real player sees. Plays for the medium bot and measures the balance.
 */
export function planAction(content: Content, table: PublicView, own: PrivateView, memory?: PlanMemory): Action {
  const { balance } = content
  const { options, offer, hand, playerId } = own
  const position = table.players.findIndex(({ id }) => id === playerId)
  const actionsLeft =
    (table.rounds - table.round) * balance.actionsPerTurn +
    (table.turn?.playerId === playerId ? table.turn.actionsLeft : table.phase === 'setup' || position < 0 ? balance.actionsPerTurn : 0)

  /** Cards for a route without the wind; `Infinity` when it is closed to this player. */
  const price = (route: Route): number => {
    const owners = table.routes[route.id]
    if (!owners) return route.length
    if (owners.includes(playerId)) return 0
    if (owners.length >= 2 || (owners.length === 1 && route.length < balance.secondBoardMinLength)) return Infinity
    return route.length + owners.length * balance.secondBoardSurcharge
  }
  const actionsFor = (routes: Iterable<Route>, cards: number) => {
    const list = [...routes]
    const needed = list.reduce((sum, route) => sum + price(route), 0)
    return list.length + Math.max(0, needed - cards) / CARDS_PER_LOAD
  }

  const pathFor = (id: ContractId, planned: ReadonlySet<Route>): Route[] | null => {
    const contract = content.contracts.find((other) => other.id === id)
    if (!contract) return null
    const reached = new Map<string, { cost: number; via: Route | null; from: string }>([[contract.a, { cost: 0, via: null, from: '' }]])
    const open = new Set([contract.a])
    while (open.size > 0) {
      let island = ''
      let cost = Infinity
      for (const id of open) {
        const known = reached.get(id)?.cost ?? Infinity
        if (known < cost) [island, cost] = [id, known]
      }
      if (island === '') return null
      open.delete(island)
      if (island === contract.b) {
        const path: Route[] = []
        for (let step = reached.get(island); step?.via; step = reached.get(step.from)) {
          if (price(step.via) > 0) path.unshift(step.via)
        }
        return path
      }
      for (const route of routesFrom(content, island)) {
        const next = route.a === island ? route.b : route.a
        // Two more cards per route: every claim costs an action as well.
        const total = cost + (planned.has(route) || price(route) === 0 ? 0 : price(route) + 2)
        if (total >= (reached.get(next)?.cost ?? Infinity)) continue
        reached.set(next, { cost: total, via: route, from: island })
        open.add(next)
      }
    }
    return null
  }

  /** Takes contracts one by one while there is time for them. */
  const makePlan = (ids: readonly ContractId[]) => {
    const planned = new Set<Route>()
    const rest = new Set(ids)
    let gain = 0
    while (rest.size > 0) {
      const choices = [...rest].flatMap((id) => {
        const path = pathFor(id, planned)
        const value = content.contracts.find((other) => other.id === id)?.value ?? 0
        if (!path || actionsFor(new Set([...planned, ...path]), hand.length) > actionsLeft) return []
        return [{ id, path, value, rate: value / (1 + actionsFor(path.filter((route) => !planned.has(route)), 0)) }]
      })
      const best = choices.sort((a, b) => b.rate - a.rate)[0]
      if (!best) break
      best.path.forEach((route) => planned.add(route))
      rest.delete(best.id)
      gain += best.value
    }
    for (const id of rest) {
      const value = content.contracts.find((other) => other.id === id)?.value ?? 0
      gain -= missedPenalty(balance, value, own.contracts.find((held) => held.id === id)?.drawn ?? table.phase !== 'setup')
    }
    for (const route of planned) gain += balance.routePoints[route.length] ?? 0
    // A tight plan often fails, so spare actions are worth something too.
    return { planned, gain: gain + Math.max(0, actionsLeft - actionsFor(planned, hand.length)) * 1.2 }
  }

  const open = own.contracts.filter(({ completion }) => !completion).map(({ id }) => id)

  if (offer) {
    const subsets = Array.from({ length: 1 << offer.contracts.length }, (_, mask) => offer.contracts.filter((_id, bit) => mask & (1 << bit)))
    const allowed = subsets.filter((keep) => keep.length >= offer.minKept)
    const scored = allowed.map((keep) => ({ keep, gain: makePlan([...open, ...keep]).gain }))
    return { type: 'chooseContracts', keep: scored.sort((a, b) => b.gain - a.gain)[0]?.keep ?? offer.contracts }
  }

  const recall = (): ReadonlySet<Route> => {
    const known = memory?.get(playerId)
    if (known?.round === table.round && known.contracts === own.contracts.length) return new Set([...known.planned].filter((route) => price(route) > 0))
    const { planned } = makePlan(open)
    memory?.set(playerId, { round: table.round, contracts: own.contracts.length, planned })
    return planned
  }
  const planned = recall()
  const points = (route: Route) => balance.routePoints[route.length] ?? 0
  const endTurn = (): Action => {
    const useful = need(hand)
    const discard = [...hand].sort((a, b) => useful(a) - useful(b)).slice(0, options.endTurn.discardCount)
    return { type: 'endTurn', discard }
  }

  /** How much one more card of a kind helps the plan. */
  function need(held: readonly Card[]) {
    const amount = (card: Card) => held.filter((other) => other === card).length
    return (card: Card): number => {
      if (card === 'gas') return 2
      let worth = amount(card) === 0 ? 0.6 : 0.35
      for (const route of planned) {
        if (route.cargo === card && amount(card) <= price(route)) worth = Math.max(worth, 1.5)
        if (route.cargo === 'mixed' && amount(card) === 0) worth = Math.max(worth, 1.1)
      }
      return worth
    }
  }

  if (!table.turn?.actionsLeft) return endTurn()

  const claims = content.routes.flatMap((route) => {
    const option = options.routes[route.id]
    return option && !option.blocked && option.payment ? [{ route, payment: option.payment, cost: option.cost ?? 0 }] : []
  })
  const wanted = claims.filter(({ route }) => planned.has(route)).sort((a, b) => a.cost - a.route.length - (b.cost - b.route.length) || b.route.length - a.route.length)
  if (wanted[0]) return { type: 'claimRoute', routeId: wanted[0].route.id, payment: wanted[0].payment }

  if (!options.turnVane) {
    for (const route of planned) {
      const cost = options.routes[route.id]?.cost
      if (cost === null || cost === undefined) continue
      for (const rotation of Object.keys(ROTATION_STEP) as Rotation[]) {
        const change = windModifier(balance, turnAxis(table.wind, rotation), route.axis) - windModifier(balance, table.wind, route.axis)
        if (change >= 0) continue
        const payment = suggestPayment(route.cargo, cost + change, hand)
        const spare = payment && without(hand, payment)?.sort((a, b) => need(hand)(a) - need(hand)(b))[0]
        if (spare && spare !== 'gas') return { type: 'turnVane', card: spare, rotation }
      }
    }
  }

  const spareActions = actionsLeft - actionsFor(planned, hand.length)
  if (!options.drawContracts && spareActions >= SPARE_FOR_CONTRACTS) return { type: 'drawContracts' }

  // Nothing planned can be claimed: spend cards on points when there is time, or when they would be lost anyway.
  const extra = claims.sort((a, b) => points(b.route) / (b.cost + 1) - points(a.route) / (a.cost + 1) || b.cost - a.cost)[0]
  if (extra && (planned.size === 0 || spareActions > 3 || actionsLeft === 1 || hand.length > balance.handLimit)) {
    return { type: 'claimRoute', routeId: extra.route.id, payment: extra.payment }
  }

  const useful = need(hand)
  const loads: { action: Action; worth: number }[] = options.docks.flatMap((blocked, dock) =>
    blocked ? [] : [{ action: { type: 'loadDock', dock }, worth: (table.docks[dock] ?? []).reduce((sum, card) => sum + useful(card), 0) }],
  )
  if (!options.loadBlind) {
    const kinds: Card[] = ['cloth', 'copper', 'tea', 'amber', 'salt', 'glass']
    const average = kinds.reduce((sum, card) => sum + useful(card), 0) / kinds.length
    loads.push({ action: { type: 'loadBlind' }, worth: balance.blindCards * (average * 0.88 + 2 * 0.12) })
  }
  return loads.sort((a, b) => b.worth - a.worth)[0]?.action ?? endTurn()
}
