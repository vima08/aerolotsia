import { isValidPayment, suggestPayment, without } from './cards.ts'
import { ROTATION_STEP, currentWind, windModifier } from './wind.ts'
import type { Action, Card, Content, ContractId, GameState, PlayerId, PlayerState, Reason, Route, RouteOption } from './types.ts'

// Every rule that can refuse an action lives here. `applyAction` and the private view share these
// checks, so a phone never offers a move that the engine would then refuse.

export function requirePlayer(state: GameState, playerId: PlayerId): PlayerState {
  const player = Object.hasOwn(state.players, playerId) ? state.players[playerId] : undefined
  if (!player) throw new Error(`Unknown player ${playerId}`)
  return player
}

export function seasonOf({ balance }: Content, round: number): number {
  return Math.ceil(round / balance.roundsPerSeason)
}

export function currentPlayerId(content: Content, state: GameState): PlayerId | null {
  if (!state.turn) return null
  const shift = state.startIndex + seasonOf(content, state.round) - 1
  return state.playerOrder[(shift + state.turn.position) % state.playerOrder.length] ?? null
}

export function checkTurn(content: Content, state: GameState, playerId: PlayerId): Reason | null {
  if (state.phase === 'finished') return 'game-finished'
  if (state.phase === 'setup') return 'setup-not-finished'
  if (currentPlayerId(content, state) !== playerId) return 'not-your-turn'
  return requirePlayer(state, playerId).offer ? 'contract-choice-pending' : null
}

function checkMainAction(content: Content, state: GameState, playerId: PlayerId): Reason | null {
  return checkTurn(content, state, playerId) ?? (state.turn?.actionsLeft ? null : 'no-actions-left')
}

export function checkLoadDock(content: Content, state: GameState, playerId: PlayerId, dock: number): Reason | null {
  const reason = checkMainAction(content, state, playerId)
  if (reason) return reason
  const cards = state.docks[dock]
  if (!cards) return 'unknown-dock'
  return cards.length > 0 ? null : 'dock-empty'
}

export function checkLoadBlind(content: Content, state: GameState, playerId: PlayerId): Reason | null {
  const reason = checkMainAction(content, state, playerId)
  return reason ?? (state.deck.length + state.discard.length > 0 ? null : 'no-cargo-left')
}

export function checkDrawContracts(content: Content, state: GameState, playerId: PlayerId): Reason | null {
  const reason = checkMainAction(content, state, playerId)
  if (reason) return reason
  // Otherwise a spare last action is best spent on contracts that happen to be connected already.
  if (state.round >= content.balance.rounds) return 'last-round'
  return state.contractDeck.length > 0 ? null : 'no-contracts-left'
}

/** The price and availability of a route, before the player picks the exact cards. */
export function routeOption(content: Content, state: GameState, playerId: PlayerId, route: Route): RouteOption {
  const { balance } = content
  const owners = state.routes[route.id] ?? []
  const secondBoard = owners.length > 0
  const turnReason = checkMainAction(content, state, playerId)

  const closed: Reason | null = owners.includes(playerId)
    ? 'route-already-yours'
    : owners.length >= 2
      ? 'route-full'
      : secondBoard && route.length < balance.secondBoardMinLength
        ? 'second-board-not-allowed'
        : null
  if (closed) return { cost: null, secondBoard, payment: null, blocked: turnReason ?? closed }

  const wind = windModifier(balance, currentWind(state), route.axis)
  const surcharge = secondBoard ? balance.secondBoardSurcharge : 0
  const cost = Math.max(balance.minRouteCost, route.length + wind + surcharge)
  const payment = suggestPayment(route.cargo, cost, requirePlayer(state, playerId).hand)
  return { cost, secondBoard, payment, blocked: turnReason ?? (payment ? null : 'not-enough-cargo') }
}

function checkClaimRoute(
  content: Content,
  state: GameState,
  playerId: PlayerId,
  routeId: string,
  payment: readonly Card[],
): Reason | null {
  const turnReason = checkMainAction(content, state, playerId)
  if (turnReason) return turnReason
  const route = content.routes.find(({ id }) => id === routeId)
  if (!route) return 'unknown-route'
  const { cost, blocked } = routeOption(content, state, playerId, route)
  if (blocked) return blocked
  if (!without(requirePlayer(state, playerId).hand, payment)) return 'card-not-in-hand'
  return cost !== null && isValidPayment(route.cargo, cost, payment) ? null : 'invalid-payment'
}

export function checkVane(content: Content, state: GameState, playerId: PlayerId): Reason | null {
  const reason = checkTurn(content, state, playerId)
  if (reason) return reason
  if (state.turn?.vaneUsed) return 'vane-already-used'
  return requirePlayer(state, playerId).hand.length > 0 ? null : 'not-enough-cargo'
}

export function excessCards({ balance }: Content, state: GameState, playerId: PlayerId): number {
  return Math.max(0, requirePlayer(state, playerId).hand.length - balance.handLimit)
}

function checkEndTurn(content: Content, state: GameState, playerId: PlayerId, discard: readonly Card[]): Reason | null {
  const reason = checkTurn(content, state, playerId)
  if (reason) return reason
  if (discard.length !== excessCards(content, state, playerId)) return 'invalid-discard'
  return without(requirePlayer(state, playerId).hand, discard) ? null : 'card-not-in-hand'
}

function checkChooseContracts(state: GameState, playerId: PlayerId, keep: readonly ContractId[]): Reason | null {
  if (state.phase === 'finished') return 'game-finished'
  const { offer } = requirePlayer(state, playerId)
  if (!offer) return 'no-contract-choice'
  if (new Set(keep).size !== keep.length || keep.some((id) => !offer.contracts.includes(id))) {
    return 'invalid-contract-choice'
  }
  return keep.length < offer.minKept ? 'too-few-contracts-kept' : null
}

export function checkAction(content: Content, state: GameState, playerId: PlayerId, action: Action): Reason | null {
  if (!Object.hasOwn(state.players, playerId)) return 'unknown-player'
  switch (action.type) {
    case 'chooseContracts':
      return checkChooseContracts(state, playerId, action.keep)
    case 'loadDock':
      return checkLoadDock(content, state, playerId, action.dock)
    case 'loadBlind':
      return checkLoadBlind(content, state, playerId)
    case 'claimRoute':
      return checkClaimRoute(content, state, playerId, action.routeId, action.payment)
    case 'drawContracts':
      return checkDrawContracts(content, state, playerId)
    case 'turnVane': {
      const reason = checkVane(content, state, playerId)
      if (reason) return reason
      if (!Object.hasOwn(ROTATION_STEP, action.rotation)) return 'invalid-rotation'
      return requirePlayer(state, playerId).hand.includes(action.card) ? null : 'card-not-in-hand'
    }
    case 'endTurn':
      return checkEndTurn(content, state, playerId, action.discard)
    default:
      return 'unknown-action'
  }
}
