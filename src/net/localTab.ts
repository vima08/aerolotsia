import { tabId } from '../shared/ids.ts'
import { createLocalTransport } from './local.ts'
import { LocalStore } from './localStore.ts'

/** Every tab of this browser is a separate player. */
export function connectLocalTab() {
  const store = new LocalStore(localStorage, new BroadcastChannel('aerolotsia'))

  // The browser can freeze a page on "back" and later show it again without a reload.
  window.addEventListener('pageshow', ({ persisted }) => {
    if (persisted) store.refresh()
  })
  return createLocalTransport(store, tabId('uid'), window)
}
