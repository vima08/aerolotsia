import type { RngState, Seed } from './types.ts'

/** sfc32: 128 bits of state, plain uint32 numbers that survive JSON. */
export function createRng(seed: Seed): RngState {
  const rng = seed.map((word) => word >>> 0) as RngState
  for (let i = 0; i < 16; i++) nextUint32(rng)
  return rng
}

function nextUint32(rng: RngState): number {
  const [a, b, c, counter] = rng
  const result = (a + b + counter) >>> 0
  rng[0] = (b ^ (b >>> 9)) >>> 0
  rng[1] = (c + (c << 3)) >>> 0
  rng[2] = (((c << 21) | (c >>> 11)) + result) >>> 0
  rng[3] = (counter + 1) >>> 0
  return result
}

/** A uniform integer from 0 to `limit - 1`. Advances `rng`. */
export function randomInt(rng: RngState, limit: number): number {
  const fair = Math.floor(0x1_0000_0000 / limit) * limit
  let value = nextUint32(rng)
  while (value >= fair) value = nextUint32(rng)
  return value % limit
}

/** Shuffles `items` in place and returns them. Advances `rng`. */
export function shuffle<T>(rng: RngState, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1)
    const picked = items[j] as T
    items[j] = items[i] as T
    items[i] = picked
  }
  return items
}
