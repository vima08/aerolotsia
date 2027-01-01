import type { LocalStore } from './localStore.ts'
import { readMeta, readSeat, readVersioned } from './schema.ts'
import { SCHEMA_VERSION, type HostRoom, type Meta, type PlayerRoom, type Seat, type Seats, type Transport, type Unsubscribe, type Watch } from './transport.ts'

/** All tabs of one browser, no network. Secrets are not protected here: this is for local play and tests. */
export function createLocalTransport(store: LocalStore, uid: string, page: EventTarget = new EventTarget()): Transport {
  function paths(code: string) {
    const room = `aerolotsia/rooms/${code}`
    return {
      meta: `${room}/meta`,
      seats: `${room}/seats`,
      seat: (id: string) => `${room}/seats/${id}`,
      public: `${room}/public`,
      privates: `${room}/private`,
      private: (id: string) => `${room}/private/${id}`,
      secret: `${room}/secret`,
      claims: `${room}/claims`,
      claim: (id: string) => `${room}/claims/${id}`,
      intents: `${room}/intents`,
      intent: (id: string, intentId: string) => `${room}/intents/${id}/${intentId}`,
    }
  }

  function watchValue<T>(path: string, read: (json: string | null) => T): Watch<T> {
    return (listener) => store.watch(path, () => listener(read(store.read(path))))
  }

  function watchSeats(path: string): Watch<Seats> {
    return (listener) =>
      store.watch(path, () => {
        const seats: Seats = {}
        for (const [id, json] of store.children(path)) {
          const seat = readSeat(json)
          if (seat) seats[id] = seat
        }
        listener(seats)
      })
  }

  /** The local counterpart of a server-side disconnect hook. */
  function presence(set: (online: boolean) => void): Unsubscribe {
    const show = () => set(true)
    const hide = () => set(false)
    page.addEventListener('pageshow', show)
    page.addEventListener('pagehide', hide)
    show()
    return () => {
      page.removeEventListener('pageshow', show)
      page.removeEventListener('pagehide', hide)
      hide()
    }
  }

  function hostRoom(code: string): HostRoom {
    const at = paths(code)
    const writeMeta = (meta: Meta) => store.update({ [at.meta]: JSON.stringify(meta) })
    const editSeat = (id: string, change: Partial<Seat>) => {
      const seat = readSeat(store.read(at.seat(id)))
      if (seat) store.update({ [at.seat(id)]: JSON.stringify({ ...seat, ...change }) })
    }

    return {
      code,
      watchMeta: watchValue(at.meta, readMeta),
      watchSeats: watchSeats(at.seats),
      watchIntents: (listener) =>
        store.watch(at.intents, () => {
          const intents = [...store.children(at.intents)].map(([path, json]) => {
            const [id = '', intentId = ''] = path.split('/')
            return { uid: id, intentId, json }
          })
          listener(intents)
        }),
      watchClaims: (listener) =>
        store.watch(at.claims, () => listener(Object.fromEntries(store.children(at.claims)))),
      readSecret: () => Promise.resolve(readVersioned(store.read(at.secret))),
      claim: (session) => {
        writeMeta({ hostUid: uid, hostSession: session, hostOnline: true, schemaVersion: SCHEMA_VERSION })
        return Promise.resolve()
      },
      stayOnline: (session) => {
        // A page that was closed right after a step has saved it, but its message may have been lost.
        store.repeat([at.public, at.privates])
        return presence((hostOnline) => {
          const meta = readMeta(store.read(at.meta))
          if (meta?.hostSession === session && meta.hostOnline !== hostOnline) writeMeta({ ...meta, hostOnline })
        })
      },
      publish: (session, publication) => {
        if (readMeta(store.read(at.meta))?.hostSession !== session) return Promise.resolve(false)
        const changes: Record<string, string | null> = {}
        if (publication.secret) changes[at.secret] = JSON.stringify(publication.secret)
        if (publication.public) changes[at.public] = JSON.stringify(publication.public)
        for (const [id, value] of Object.entries(publication.private)) {
          changes[at.private(id)] = value && JSON.stringify(value)
        }
        if (publication.handled) changes[at.intent(publication.handled.uid, publication.handled.intentId)] = null
        for (const [id, seat] of Object.entries(publication.seats ?? {})) {
          changes[at.seat(id)] = seat && JSON.stringify(seat)
        }
        if (publication.claimedBy !== undefined) changes[at.claim(publication.claimedBy)] = null
        store.update(changes)
        return Promise.resolve(true)
      },
      addSeat: (id, { name, color }) => {
        const seat: Seat = { name, color, online: true, joinedAt: Date.now() }
        store.update({ [at.seat(id)]: JSON.stringify(seat) })
        return Promise.resolve()
      },
      setSeatColor: (id, color) => {
        editSeat(id, { color })
        return Promise.resolve()
      },
      removeSeat: (id) => {
        store.update({ [at.seat(id)]: null })
        return Promise.resolve()
      },
      dropClaim: (id) => {
        store.update({ [at.claim(id)]: null })
        return Promise.resolve()
      },
    }
  }

  function playerRoom(code: string): PlayerRoom {
    const at = paths(code)
    const mine = at.seat(uid)
    const writeSeat = (seat: Seat) => store.update({ [mine]: JSON.stringify(seat) })

    return {
      code,
      uid,
      watchMeta: watchValue(at.meta, readMeta),
      watchSeats: watchSeats(at.seats),
      watchPublic: watchValue(at.public, readVersioned),
      watchPrivate: watchValue(at.private(uid), readVersioned),
      watchClaim: watchValue(at.claim(uid), (value) => value),
      takeSeat: ({ name, color }) => {
        const joinedAt = readSeat(store.read(mine))?.joinedAt ?? Date.now()
        writeSeat({ name, color, online: true, joinedAt })
        return Promise.resolve()
      },
      leaveSeat: () => {
        store.update({ [mine]: null })
        return Promise.resolve()
      },
      claimSeat: (playerId) => {
        store.update({ [at.claim(uid)]: playerId })
        return Promise.resolve()
      },
      stayOnline: () =>
        presence((online) => {
          const seat = readSeat(store.read(mine))
          if (seat && seat.online !== online) writeSeat({ ...seat, online })
        }),
      sendIntent: (intent) => {
        store.update({ [at.intent(uid, intent.intentId)]: JSON.stringify(intent) })
        return Promise.resolve()
      },
    }
  }

  return {
    kind: 'local',
    uid,
    watchConnected: (listener) => {
      listener(true)
      return () => undefined
    },
    createRoom: async (code, session) => {
      if (store.read(paths(code).meta) !== null) return false
      await hostRoom(code).claim(session)
      return true
    },
    // Every tab has its own id here, but all of them are the same browser.
    canClaim: () => true,
    hostRoom,
    playerRoom,
  }
}
