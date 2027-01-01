import type { Action } from '../engine/index.ts'

/** 2: a game may be played on the full map. 3: the last round refuses new contracts. Older rooms stay readable. */
export const SCHEMA_VERSION = 3
export const COMPANY_COUNT = 5

/** Stored as a string: Realtime Database would drop empty arrays and `null`. */
export interface Versioned {
  rev: number
  json: string
}

export interface Meta {
  hostUid: string
  /** The one table tab that is allowed to deal. */
  hostSession: string
  hostOnline: boolean
  schemaVersion: number
}

export interface Seat {
  name: string
  /** Company index, from 0. */
  color: number
  online: boolean
  joinedAt: number
}

export type Seats = Record<string, Seat>

export interface Intent {
  intentId: string
  expectedRev: number
  action: Action
}

export interface PendingIntent {
  uid: string
  intentId: string
  json: string
}

/** Everything the dealer writes after one step. Applied as a whole or not at all. */
export interface Publication {
  secret?: Versioned
  public?: Versioned
  /** `null` removes the node. */
  private: Record<string, Versioned | null>
  handled?: { uid: string; intentId: string }
  /** Seats that move together with the step; `null` removes a seat. */
  seats?: Record<string, Seat | null>
  /** The device whose claim this step has satisfied. */
  claimedBy?: string
}

/** Devices that ask for the seat of a player, by device id. */
export type Claims = Record<string, string>

export type Unsubscribe = () => void
/** Reports the current value right away or as soon as it is known, then every change. */
export type Watch<T> = (listener: (value: T) => void) => Unsubscribe

interface Room {
  readonly code: string
  readonly watchMeta: Watch<Meta | null>
  readonly watchSeats: Watch<Seats>
}

export interface HostRoom extends Room {
  readonly watchIntents: Watch<PendingIntent[]>
  readonly watchClaims: Watch<Claims>
  readSecret(): Promise<Versioned | null>
  /** Makes this session the active table, displacing any other one. */
  claim(session: string): Promise<void>
  /** Marks the table as present until the page is closed or the result is called. */
  stayOnline(session: string): Unsubscribe
  /** Resolves to `false`, changing nothing, when another session has taken over. */
  publish(session: string, publication: Publication): Promise<boolean>
  /** For bots: people take their seats themselves. */
  addSeat(uid: string, seat: { name: string; color: number }): Promise<void>
  setSeatColor(uid: string, color: number): Promise<void>
  removeSeat(uid: string): Promise<void>
  dropClaim(uid: string): Promise<void>
}

export interface PlayerRoom extends Room {
  readonly uid: string
  readonly watchPublic: Watch<Versioned | null>
  readonly watchPrivate: Watch<Versioned | null>
  /** The player whose seat this device is asking for. */
  readonly watchClaim: Watch<string | null>
  takeSeat(seat: { name: string; color: number }): Promise<void>
  leaveSeat(): Promise<void>
  /** Asks the table for the seat of a player who has lost their sign-in; `null` takes the request back. */
  claimSeat(playerId: string | null): Promise<void>
  stayOnline(): Unsubscribe
  sendIntent(intent: Intent): Promise<void>
}

export interface Transport {
  /** `local`: tabs of one browser, no network. */
  readonly kind: 'local' | 'network'
  readonly uid: string
  /** Whether this device has a live connection right now. */
  readonly watchConnected: Watch<boolean>
  /** Resolves to `false` when the code is taken. */
  createRoom(code: string, session: string): Promise<boolean>
  /** Whether this browser may take the table over from another tab. */
  canClaim(meta: Meta): boolean
  hostRoom(code: string): HostRoom
  playerRoom(code: string): PlayerRoom
}
