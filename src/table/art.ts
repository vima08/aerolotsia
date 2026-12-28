import { MAPS } from '../content/maps.ts'
import { cargoArt, contractArt } from '../shared/art.ts'
import { CARDS } from '../shared/labels.ts'

const COMPANIES = 5
const CLOUDS = 4
const art = (file: string) => `${import.meta.env.BASE_URL}art/table/${file}.webp`

export const islandArt = (id: string) => art(`island-${id}`)
export const shipArt = (color: number) => art(`ship-${color + 1}`)
export const cloudArt = Array.from({ length: CLOUDS }, (_, index) => art(`cloud-${index + 1}`))

/** Loads everything while players are still sitting down, so that the first animation has its pictures. */
export function preloadArt() {
  const files = [
    ...new Set(Object.values(MAPS).flatMap(({ islands }) => islands.map(({ id }) => islandArt(id)))),
    ...Array.from({ length: COMPANIES }, (_, color) => shipArt(color)),
    ...[...CARDS, 'back' as const].map(cargoArt),
    contractArt,
  ]
  for (const file of files) new Image().src = file
}
