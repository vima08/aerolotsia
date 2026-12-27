import { initializeApp } from 'firebase/app'
import {
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInAnonymously,
} from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, goOffline, goOnline, type Database } from 'firebase/database'
import { createFirebaseTransport } from './firebaseTransport.ts'

/** Not a secret: access is limited by `database.rules.json`. */
const production = {
  apiKey: 'AIzaSyBq-wqgrjEyzEJ9-SQwLfgpqAHHvVzMp94',
  authDomain: 'aerolotsia.firebaseapp.com',
  databaseURL: 'https://aerolotsia-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'aerolotsia',
  storageBucket: 'aerolotsia.firebasestorage.app',
  messagingSenderId: '876070364023',
  appId: '1:876070364023:web:ea12f9fbb37303ba95f772',
}

/** Used by `vite build --mode emulator`. Never reaches the real project. */
const emulated = {
  apiKey: 'demo',
  projectId: 'demo-aerolotsia',
  databaseURL: 'https://demo-aerolotsia-default-rtdb.firebaseio.com',
}

/** Shorter absences do not kill a connection. */
const ASLEEP_MS = 3000

/**
 * A phone that has been asleep may still believe in a connection that died long ago.
 * Opening a new one right away is faster and safer than waiting for a timeout.
 */
function reconnectAfterSleep(db: Database) {
  let hiddenAt: number | null = null
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
    } else if (hiddenAt !== null) {
      if (Date.now() - hiddenAt >= ASLEEP_MS) {
        goOffline(db)
        goOnline(db)
      }
      hiddenAt = null
    }
  })
}

/** Signs in without any account. The same browser keeps the same id, so a phone finds its seat again. */
export async function connectFirebase() {
  const emulator = import.meta.env.MODE === 'emulator'
  const app = initializeApp(emulator ? emulated : production)
  // The order matters. Safari on iPhone can lose IndexedDB while the page is asleep, and then the SDK
  // signs the player out and creates a new one without a seat. IndexedDB is here only to move the
  // sign-ins saved there earlier.
  const auth = initializeAuth(app, { persistence: [browserLocalPersistence, indexedDBLocalPersistence] })
  const db = getDatabase(app)
  if (emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectDatabaseEmulator(db, '127.0.0.1', 9000)
  }
  const { user } = await signInAnonymously(auth)
  // Every write of a signed-out page is refused, so start again and let the player reclaim the seat.
  onAuthStateChanged(auth, (current) => {
    if (current?.uid !== user.uid) window.location.reload()
  })
  reconnectAfterSleep(db)
  return createFirebaseTransport(db, user.uid)
}
