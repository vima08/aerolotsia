import { applyAction, createGame, renamePlayer } from './game.ts'
import { privateView, publicView } from './views.ts'
import type { Action, ApplyResult, Content, GameState, PlayerId, PrivateView, PublicView, Seed } from './types.ts'

export type * from './types.ts'

export interface Engine {
  createGame(setup: { playerIds: readonly PlayerId[]; seed: Seed }): GameState
  applyAction(state: GameState, playerId: PlayerId, action: Action): ApplyResult
  /** The same game with one player known by a new id, for someone who has lost the old one. */
  renamePlayer(state: GameState, from: PlayerId, to: PlayerId): GameState
  /** What the table and every player may see. */
  publicView(state: GameState): PublicView
  /** What only this player may see, with the moves available to them. */
  privateView(state: GameState, playerId: PlayerId): PrivateView
}

/** The rules for a given map and balance. Pure: no clock, network or outside randomness. */
export function createEngine(content: Content): Engine {
  return {
    createGame: ({ playerIds, seed }) => createGame(content, playerIds, seed),
    applyAction: (state, playerId, action) => applyAction(content, state, playerId, action),
    renamePlayer,
    publicView: (state) => publicView(content, state),
    privateView: (state, playerId) => privateView(content, state, playerId),
  }
}
