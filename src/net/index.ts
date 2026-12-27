import { tabId } from '../shared/ids.ts'
import { createLocalTransport } from './local.ts'
import { LocalStore } from './localStore.ts'

const store = new LocalStore(localStorage, new BroadcastChannel('aerolotsia'))

// The browser can freeze a page on "back" and later show it again without a reload.
window.addEventListener('pageshow', ({ persisted }) => {
  if (persisted) store.refresh()
})

/** Every tab is a separate player until Firebase arrives. */
export const transport = createLocalTransport(store, tabId('uid'), window)
