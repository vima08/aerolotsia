export type Mode = 'home' | 'table' | 'hand'

export interface Route {
  mode: Mode
  /** The room code, `null` when it is missing or malformed. */
  room: string | null
}

/** GitHub Pages has no server fallback, so the mode and the room live in the URL hash. */
export function parseRoute(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?')
  const name = path.replace(/\/$/, '')
  const mode = name === 'table' || name === 'hand' ? name : 'home'
  const room = new URLSearchParams(query).get('room') ?? ''
  return { mode, room: /^\d{6}$/.test(room) ? room : null }
}

export function hashFor(mode: 'table' | 'hand', room: string): string {
  return `#/${mode}?room=${room}`
}
