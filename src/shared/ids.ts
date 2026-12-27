const hex = (byte: number) => byte.toString(16).padStart(2, '0')

/** `crypto.randomUUID` needs HTTPS, this also works on a plain local address. */
export function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), hex).join('')
}

/** Digits only: easy to read from a TV and to type with one thumb. */
export function randomRoomCode(): string {
  const [number = 0] = crypto.getRandomValues(new Uint32Array(1))
  return String(number % 1_000_000).padStart(6, '0')
}

const storageKey = (name: string) => `aerolotsia/${name}`

/** An id that survives a reload but differs between tabs. */
export function tabId(name: string): string {
  const id = sessionStorage.getItem(storageKey(name)) ?? randomId()
  sessionStorage.setItem(storageKey(name), id)
  return id
}

/** Holds a browser-wide lock until the page is gone. Resolves to `false` when another page holds it. */
function holdLock(name: string, patienceMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    navigator.locks
      .request(name, { signal: AbortSignal.timeout(patienceMs) }, () => {
        resolve(true)
        return new Promise<never>(() => undefined)
      })
      .catch(() => resolve(false))
  })
}

/**
 * Like `tabId`, but also different in a duplicated tab, which starts with a copy of sessionStorage.
 * After a reload the old page may need a moment to let the lock go.
 */
export async function exclusiveTabId(name: string): Promise<string> {
  const id = tabId(name)
  // Locks need HTTPS; without them duplicated tabs cannot be told apart.
  if (!('locks' in navigator) || (await holdLock(`${storageKey(name)}/${id}`, 1000))) return id
  sessionStorage.removeItem(storageKey(name))
  return exclusiveTabId(name)
}
