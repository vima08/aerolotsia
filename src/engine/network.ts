import type { Content, GameState, IslandId, PlayerId } from './types.ts'

/** Groups of islands connected by the player's own routes. Untouched islands are left out. */
export function networksOf(content: Content, state: GameState, playerId: PlayerId): Set<IslandId>[] {
  let networks: Set<IslandId>[] = []
  for (const { id, a, b } of content.routes) {
    if (!state.routes[id]?.includes(playerId)) continue
    const touching = networks.filter((network) => network.has(a) || network.has(b))
    const merged = new Set([a, b, ...touching.flatMap((network) => [...network])])
    networks = [...networks.filter((network) => !touching.includes(network)), merged]
  }
  return networks
}

export function isConnected(networks: readonly Set<IslandId>[], a: IslandId, b: IslandId): boolean {
  return networks.some((network) => network.has(a) && network.has(b))
}
