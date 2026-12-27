export type Route = 'home' | 'table' | 'hand'

/** GitHub Pages has no server fallback, so the mode lives in the URL hash. */
export function parseRoute(hash: string): Route {
  const [path = ''] = hash.replace(/^#\/?/, '').split(/[/?]/)
  return path === 'table' || path === 'hand' ? path : 'home'
}
