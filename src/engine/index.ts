import type { Action, ApplyResult, Content, GameState, PlayerId, PrivateView, PublicView, Seed } from './types.ts'

export type * from './types.ts'

export interface Engine {
  createGame(setup: { playerIds: readonly PlayerId[]; seed: Seed }): GameState
  applyAction(state: GameState, playerId: PlayerId, action: Action): ApplyResult
  publicView(state: GameState): PublicView
  privateView(state: GameState, playerId: PlayerId): PrivateView
}

export function createEngine(_content: Content): Engine {
  const todo = () => {
    throw new Error('Not implemented')
  }
  return { createGame: todo, applyAction: todo, publicView: todo, privateView: todo }
}
