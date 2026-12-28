import { MAPS } from '../content/maps.ts'
import { createEngine, type Engine, type MapId } from '../engine/index.ts'

export const engines: Readonly<Record<MapId, Engine>> = { small: createEngine(MAPS.small), full: createEngine(MAPS.full) }
