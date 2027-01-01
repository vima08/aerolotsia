import {
  checkDrawContracts,
  checkLoadBlind,
  checkLoadDock,
  checkTurn,
  checkVane,
  currentPlayerId,
  excessCards,
  requirePlayer,
  routeOption,
  seasonOf,
} from './checks.ts'
import { routePoints } from './scoring.ts'
import { currentWind } from './wind.ts'
import type { Content, GameState, PlayerId, PrivateView, PublicView } from './types.ts'

// Views share no objects with the state, so a screen cannot change the game by accident.

/** Lists public fields one by one, so a new secret in the state cannot slip through. */
export function publicView(content: Content, state: GameState): PublicView {
  const playerId = currentPlayerId(content, state)
  return {
    map: state.map,
    phase: state.phase,
    round: state.round,
    rounds: content.balance.rounds,
    season: seasonOf(content, state.round),
    wind: currentWind(state),
    forecast: state.windDeck[state.round] ?? null,
    turn:
      state.turn && playerId !== null
        ? { playerId, position: state.turn.position, actionsLeft: state.turn.actionsLeft, vaneUsed: state.turn.vaneUsed }
        : null,
    players: state.playerOrder.map((id) => {
      const { hand, contracts, offer } = requirePlayer(state, id)
      return {
        id,
        handCount: hand.length,
        contractCount: contracts.length,
        choosingContracts: offer !== null,
        routePoints: routePoints(content, state, id),
      }
    }),
    docks: state.docks.map((cards) => [...cards]),
    deckCount: state.deck.length,
    discard: [...state.discard],
    contractDeckCount: state.contractDeck.length,
    routes: Object.fromEntries(Object.entries(state.routes).map(([id, owners]) => [id, [...owners]])),
    result: state.result && structuredClone(state.result),
  }
}

export function privateView(content: Content, state: GameState, playerId: PlayerId): PrivateView {
  const { hand, contracts, offer } = requirePlayer(state, playerId)
  return {
    playerId,
    hand: [...hand],
    contracts: contracts.map((held) => ({ ...held })),
    offer: offer && { ...offer, contracts: [...offer.contracts] },
    options: {
      docks: state.docks.map((_, dock) => checkLoadDock(content, state, playerId, dock)),
      loadBlind: checkLoadBlind(content, state, playerId),
      drawContracts: checkDrawContracts(content, state, playerId),
      turnVane: checkVane(content, state, playerId),
      endTurn: {
        blocked: checkTurn(content, state, playerId),
        discardCount: excessCards(content, state, playerId),
      },
      routes: Object.fromEntries(
        content.routes.map((route) => [route.id, routeOption(content, state, playerId, route)]),
      ),
    },
  }
}
