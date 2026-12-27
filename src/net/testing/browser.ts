import { afterEach } from 'vitest'
import { randomId } from '../../shared/ids.ts'
import { createLocalTransport } from '../local.ts'
import { LocalStore } from '../localStore.ts'

class MemoryStorage {
  private readonly data = new Map<string, string>()
  get length() {
    return this.data.size
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null
  }
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.data.set(key, value)
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
}

const channels: BroadcastChannel[] = []
afterEach(() => {
  for (const channel of channels.splice(0)) channel.close()
})

/** One browser: its tabs share storage and hear each other through a real BroadcastChannel. */
export function createBrowser() {
  const storage = new MemoryStorage()
  const name = `test-${randomId()}`
  const store = ({ frozenStorage = false } = {}) => {
    const channel = new BroadcastChannel(name)
    channels.push(channel)
    return new LocalStore(frozenStorage ? new MemoryStorage() : storage, channel)
  }
  return {
    storage,
    store,
    tab(uid: string) {
      const page = new EventTarget()
      return { page, transport: createLocalTransport(store(), uid, page) }
    },
  }
}
