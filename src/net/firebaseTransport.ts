import { get, onDisconnect, onValue, ref, remove, serverTimestamp, set, update, type Database } from 'firebase/database'
import { asMeta, asSeat, asVersioned } from './schema.ts'
import { SCHEMA_VERSION, type HostRoom, type PlayerRoom, type Seats, type Transport, type Unsubscribe, type Watch } from './transport.ts'

function isDenied(error: unknown): boolean {
  return error instanceof Error && 'code' in error && String(error.code).toLowerCase().replace('_', '-').endsWith('permission-denied')
}

/** Rooms in Realtime Database. Access is limited by `database.rules.json`. */
export function createFirebaseTransport(db: Database, uid: string): Transport {
  const at = (code: string, path = '') => ref(db, `rooms/${code}${path && `/${path}`}`)

  function watchValue<T>(target: ReturnType<typeof ref>, read: (value: unknown) => T): Watch<T> {
    return (listener) =>
      onValue(
        target,
        (snapshot) => listener(read(snapshot.val())),
        (error) => console.error(error),
      )
  }

  const watchConnected = watchValue(ref(db, '.info/connected'), (value) => value === true)

  const watchSeats = (code: string) =>
    watchValue(at(code, 'seats'), (value) => {
      const seats: Seats = {}
      for (const [id, raw] of Object.entries(value ?? {})) {
        const seat = asSeat(raw)
        if (seat) seats[id] = seat
      }
      return seats
    })

  /**
   * Keeps a flag true while this tab is connected; the server clears it when the connection drops.
   * `owned` tells whether the flag still belongs to this tab when it stops.
   */
  function presence(code: string, path: string, owned: () => boolean): Unsubscribe {
    const flag = at(code, path)
    // A write can lose a race with a removed seat or a new table session, and that is fine.
    const attempt = (write: Promise<void>) =>
      write.catch((error: unknown) => {
        if (!isDenied(error)) console.error(error)
      })
    let connected = false
    let stopped = false

    const stopConnected = watchConnected((value) => {
      connected = value
      if (!connected) return
      // First the promise to go offline, then the online mark, so that it can never get stuck.
      void attempt(
        onDisconnect(flag)
          .set(false)
          .then(() => (stopped ? undefined : set(flag, true))),
      )
    })
    // Another tab of the same player may have closed and cleared the shared flag.
    const stopFlag = onValue(flag, (snapshot) => {
      if (snapshot.val() === false && connected && owned()) void attempt(set(flag, true))
    })

    return () => {
      stopped = true
      stopConnected()
      stopFlag()
      void attempt(onDisconnect(flag).cancel())
      if (owned()) void attempt(set(flag, false))
    }
  }

  function hostRoom(code: string): HostRoom {
    return {
      code,
      watchMeta: watchValue(at(code, 'meta'), asMeta),
      watchSeats: watchSeats(code),
      watchIntents: watchValue(at(code, 'intents'), (value) =>
        Object.entries(value ?? {}).flatMap(([id, intents]) =>
          Object.entries((intents ?? {}) as Record<string, unknown>).map(([intentId, json]) => ({
            uid: id,
            intentId,
            json: String(json),
          })),
        ),
      ),
      watchClaims: watchValue(at(code, 'claims'), (value) =>
        Object.fromEntries(Object.entries(value ?? {}).map(([id, playerId]) => [id, String(playerId)])),
      ),
      readSecret: async () => asVersioned((await get(at(code, 'secret'))).val()),
      claim: (session) =>
        set(at(code, 'meta'), { hostUid: uid, hostSession: session, hostOnline: true, schemaVersion: SCHEMA_VERSION }),
      stayOnline: (session) => {
        let active = true
        const stopSession = onValue(at(code, 'meta/hostSession'), (snapshot) => {
          active = snapshot.val() === session
        })
        const stopPresence = presence(code, 'meta/hostOnline', () => active)
        return () => {
          stopPresence()
          stopSession()
        }
      },
      publish: async (session, publication) => {
        const changes: Record<string, unknown> = {}
        // The rules compare this session with the active one, so a displaced table loses the whole step.
        if (publication.secret) changes.secret = { ...publication.secret, session }
        if (publication.public) changes.public = publication.public
        for (const [id, value] of Object.entries(publication.private)) changes[`private/${id}`] = value
        if (publication.handled) changes[`intents/${publication.handled.uid}/${publication.handled.intentId}`] = null
        for (const [id, seat] of Object.entries(publication.seats ?? {})) changes[`seats/${id}`] = seat
        if (publication.claimedBy !== undefined) changes[`claims/${publication.claimedBy}`] = null
        try {
          await update(at(code), changes)
          return true
        } catch (error) {
          if (isDenied(error) && (await get(at(code, 'meta/hostSession'))).val() !== session) return false
          throw error
        }
      },
      addSeat: (id, { name, color }) => set(at(code, `seats/${id}`), { name, color, online: true, joinedAt: serverTimestamp() }),
      setSeatColor: (id, color) => set(at(code, `seats/${id}/color`), color),
      removeSeat: (id) => remove(at(code, `seats/${id}`)),
      dropClaim: (id) => remove(at(code, `claims/${id}`)),
    }
  }

  function playerRoom(code: string): PlayerRoom {
    const mine = at(code, `seats/${uid}`)
    return {
      code,
      uid,
      watchMeta: watchValue(at(code, 'meta'), asMeta),
      watchSeats: watchSeats(code),
      watchPublic: watchValue(at(code, 'public'), asVersioned),
      watchPrivate: watchValue(at(code, `private/${uid}`), asVersioned),
      watchClaim: watchValue(at(code, `claims/${uid}`), (value) => (typeof value === 'string' ? value : null)),
      takeSeat: ({ name, color }) => set(mine, { name, color, online: true, joinedAt: serverTimestamp() }),
      leaveSeat: () => remove(mine),
      claimSeat: (playerId) => set(at(code, `claims/${uid}`), playerId),
      stayOnline: () => {
        let seated = true
        const stopSeat = onValue(mine, (snapshot) => {
          seated = snapshot.exists()
        })
        const stopPresence = presence(code, `seats/${uid}/online`, () => seated)
        return () => {
          stopPresence()
          stopSeat()
        }
      },
      sendIntent: async (intent) => {
        const node = at(code, `intents/${uid}/${intent.intentId}`)
        const json = JSON.stringify(intent)
        try {
          await set(node, json)
        } catch (error) {
          // After a lost connection Firebase sends the write again, and the rules refuse to replace
          // an intent. If it is there, it has been delivered.
          if (!isDenied(error) || (await get(node)).val() !== json) throw error
        }
      },
    }
  }

  return {
    kind: 'network',
    uid,
    watchConnected,
    createRoom: async (code, session) => {
      if ((await get(at(code, 'meta'))).exists()) return false
      await hostRoom(code).claim(session)
      return true
    },
    canClaim: ({ hostUid }) => hostUid === uid,
    hostRoom,
    playerRoom,
  }
}
