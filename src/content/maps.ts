import type { Content, MapId } from '../engine/types.ts'
import { fullContent } from './full.ts'
import { prototypeContent } from './prototype.ts'

export const MAPS: Readonly<Record<MapId, Content>> = { small: prototypeContent, full: fullContent }
export const MAP_IDS = ['small', 'full'] as const satisfies readonly MapId[]

/** Seats at the table; a particular map may take fewer players. */
export const MAX_PLAYERS = Math.max(...MAP_IDS.map((id) => MAPS[id].balance.maxPlayers))
