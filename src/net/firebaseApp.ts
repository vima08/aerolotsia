import { initializeApp } from 'firebase/app'
import { browserLocalPersistence, connectAuthEmulator, indexedDBLocalPersistence, initializeAuth, signInAnonymously } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase } from 'firebase/database'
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

/** Signs in without any account. The same browser keeps the same id, so a phone finds its seat again. */
export async function connectFirebase() {
  const emulator = import.meta.env.MODE === 'emulator'
  const app = initializeApp(emulator ? emulated : production)
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
  const db = getDatabase(app)
  if (emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectDatabaseEmulator(db, '127.0.0.1', 9000)
  }
  const { user } = await signInAnonymously(auth)
  return createFirebaseTransport(db, user.uid)
}
