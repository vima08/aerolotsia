import type { Unsubscribe } from './transport.ts'

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
type Changes = Record<string, string | null>

function isChanges(data: unknown): data is Changes {
  return (
    typeof data === 'object' &&
    data !== null &&
    Object.values(data).every((value) => value === null || typeof value === 'string')
  )
}

/**
 * A tiny shared tree for tabs of one browser. localStorage keeps it across reloads, and
 * BroadcastChannel carries the changes themselves: another tab may receive a message before
 * the same write becomes visible in its localStorage, so it must not read the value from there.
 */
export class LocalStore {
  private readonly storage: KeyValueStorage
  private readonly channel: BroadcastChannel
  private readonly values = new Map<string, string>()
  private readonly watchers = new Set<{ path: string; listener: () => void }>()

  constructor(storage: KeyValueStorage, channel: BroadcastChannel) {
    this.storage = storage
    this.channel = channel
    channel.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (isChanges(event.data)) this.apply(event.data)
    })
    this.load()
  }

  /** Reads everything again, for a page that was frozen and missed some messages. */
  refresh() {
    this.load()
    for (const { listener } of [...this.watchers]) listener()
  }

  read(path: string): string | null {
    return this.values.get(path) ?? null
  }

  /** Everything below `path`, by relative path. */
  children(path: string): Map<string, string> {
    const prefix = `${path}/`
    return new Map(
      [...this.values].flatMap(([key, value]) => (key.startsWith(prefix) ? [[key.slice(prefix.length), value]] : [])),
    )
  }

  /** Applies all changes first and only then tells anyone, so nobody reacts to a half-written step. */
  update(changes: Changes) {
    for (const [path, value] of Object.entries(changes)) {
      if (value === null) this.storage.removeItem(path)
      else this.storage.setItem(path, value)
    }
    this.channel.postMessage(changes)
    this.apply(changes)
  }

  /** Sends the current values below `paths` to the other tabs again. */
  repeat(paths: string[]) {
    const known = [...this.values].filter(([key]) => paths.some((path) => key === path || key.startsWith(`${path}/`)))
    this.channel.postMessage(Object.fromEntries(known))
  }

  /** Calls the listener now and after every change of `path` or anything below it. */
  watch(path: string, listener: () => void): Unsubscribe {
    const watcher = { path, listener }
    this.watchers.add(watcher)
    listener()
    return () => this.watchers.delete(watcher)
  }

  private load() {
    this.values.clear()
    for (let i = 0; i < this.storage.length; i++) {
      const key = this.storage.key(i)
      const value = key === null ? null : this.storage.getItem(key)
      if (key !== null && value !== null) this.values.set(key, value)
    }
  }

  private apply(changes: Changes) {
    for (const [path, value] of Object.entries(changes)) {
      if (value === null) this.values.delete(path)
      else this.values.set(path, value)
    }
    const changed = Object.keys(changes)
    for (const { path, listener } of [...this.watchers]) {
      if (changed.some((other) => other === path || other.startsWith(`${path}/`))) listener()
    }
  }
}
