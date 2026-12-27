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

/** An id that survives a reload but differs between tabs. */
export function tabId(name: string): string {
  const key = `aerolotsia/${name}`
  const id = sessionStorage.getItem(key) ?? randomId()
  sessionStorage.setItem(key, id)
  return id
}
