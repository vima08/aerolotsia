import type { Card } from '../engine/index.ts'

/** Files of `public/art`. The names are listed in ART_GUIDE.md. */
const art = (file: string) => `${import.meta.env.BASE_URL}art/${file}.webp`

export const cargoArt = (kind: Card | 'back') => art(`cargo/${kind}`)
export const contractArt = art('contract/back')
