import { networksOf } from './network.ts'
import type { Balance, Content, ContractResult, GameResult, GameState, HeldContract, PlayerId, PlayerResult } from './types.ts'

export function routePoints({ routes, balance }: Content, state: GameState, playerId: PlayerId): number {
  return routes
    .filter(({ id }) => state.routes[id]?.includes(playerId))
    .reduce((sum, { length }) => sum + (balance.routePoints[length] ?? 0), 0)
}

/** Points lost when a contract is not completed by the end of the game. */
export function missedPenalty(balance: Balance, value: number, drawn: boolean): number {
  return Math.ceil(value * (drawn ? balance.missedDrawnContract : balance.missedStartingContract))
}

function scoreContract(content: Content, { id, drawn, completion }: HeldContract): ContractResult {
  const value = content.contracts.find((contract) => contract.id === id)?.value ?? 0
  if (!completion) return { id, completion, points: -missedPenalty(content.balance, value, drawn) }
  return { id, completion, points: value + (completion === 'bonus' ? content.balance.sameSeasonBonus : 0) }
}

/** Negative when `a` ranks above `b`, 0 for a full tie. */
function rank(a: PlayerResult, b: PlayerResult): number {
  return b.total - a.total || b.completedContracts - a.completedContracts || b.cardsLeft - a.cardsLeft
}

export function scoreGame(content: Content, state: GameState): GameResult {
  const networkSizes = new Map(
    state.playerOrder.map((id) => [id, Math.max(0, ...networksOf(content, state, id).map(({ size }) => size))]),
  )
  const largest = Math.max(...networkSizes.values())

  const players = state.playerOrder.map((playerId): PlayerResult => {
    const player = state.players[playerId]
    const contracts = (player?.contracts ?? []).map((held) => scoreContract(content, held))
    const points = routePoints(content, state, playerId)
    const networkSize = networkSizes.get(playerId) ?? 0
    const networkBonus = networkSize > 0 && networkSize === largest ? content.balance.networkBonus : 0
    return {
      playerId,
      routePoints: points,
      contracts,
      completedContracts: contracts.filter(({ completion }) => completion).length,
      networkSize,
      networkBonus,
      cardsLeft: player?.hand.length ?? 0,
      total: points + networkBonus + contracts.reduce((sum, contract) => sum + contract.points, 0),
    }
  })

  const [best] = [...players].sort(rank)
  const winners = players.filter((player) => best && rank(player, best) === 0).map(({ playerId }) => playerId)
  return { players, winners }
}
