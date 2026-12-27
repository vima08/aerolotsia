import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Watch } from '../net/transport.ts'
import { parseRoute, type Route } from './route.ts'

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribeToHash, () => window.location.hash))
}

/** The latest value of a stable `watch`, `undefined` until the first one arrives. */
export function useWatch<T>(watch: Watch<T>): T | undefined {
  const [value, setValue] = useState<{ current: T }>()
  useEffect(() => watch((current) => setValue({ current })), [watch])
  return value?.current
}
