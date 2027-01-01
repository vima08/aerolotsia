import { randomInt, shuffle } from '../rng.ts'
import type { GameState, PlayerId } from '../index.ts'

/**
 * Replaces everything the viewer must not know with other random values of the same size.
 * If a view changes after this, it leaks a secret. Without a viewer, all private data is replaced.
 */
export function scramble(state: GameState, viewer?: PlayerId): GameState {
  const draft = JSON.parse(JSON.stringify(state)) as GameState
  const rng: GameState['rng'] = [draft.rng[1] ^ 5, draft.rng[2], draft.rng[3], draft.rng[0]].map((n) => n >>> 0) as GameState['rng']
  const others = Object.entries(draft.players).flatMap(([id, player]) => (id === viewer ? [] : [player]))

  const cards = shuffle(rng, [...draft.deck, ...others.flatMap(({ hand }) => hand)])
  for (const player of others) player.hand = cards.splice(0, player.hand.length)
  draft.deck = cards

  const contracts = shuffle(rng, [
    ...draft.contractDeck,
    ...others.flatMap(({ contracts: held, offer }) => [...held.map(({ id }) => id), ...(offer?.contracts ?? [])]),
  ])
  for (const player of others) {
    const completions = [null, 'plain', 'bonus'] as const
    player.contracts = contracts.splice(0, player.contracts.length).map((id) => ({
      id,
      season: 1 + randomInt(rng, 2),
      drawn: randomInt(rng, 2) === 1,
      completion: completions[randomInt(rng, 3)] ?? null,
    }))
    if (player.offer) player.offer.contracts = contracts.splice(0, player.offer.contracts.length)
  }
  draft.contractDeck = contracts

  // The current wind and the forecast are public, the rest of the wind deck is not.
  draft.windDeck = [...draft.windDeck.slice(0, draft.round + 1), ...shuffle(rng, draft.windDeck.slice(draft.round + 1))]
  draft.rng = rng
  return draft
}
