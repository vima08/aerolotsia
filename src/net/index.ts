import type { Transport } from './transport.ts'

/** `?local` before the hash plays in the tabs of one browser, without any network. */
const isLocal = new URLSearchParams(window.location.search).has('local')

/** Starts connecting as soon as a game screen is loaded. Only the chosen implementation is downloaded. */
export const connecting: Promise<Transport> = isLocal
  ? import('./localTab.ts').then(({ connectLocalTab }) => connectLocalTab())
  : import('./firebaseApp.ts').then(({ connectFirebase }) => connectFirebase())
