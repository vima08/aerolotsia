import { isLocal } from '../shared/mode.ts'
import type { Transport } from './transport.ts'

/** Starts connecting as soon as a game screen is loaded. Only the chosen implementation is downloaded. */
export const connecting: Promise<Transport> = isLocal
  ? import('./localTab.ts').then(({ connectLocalTab }) => connectLocalTab())
  : import('./firebaseApp.ts').then(({ connectFirebase }) => connectFirebase())
