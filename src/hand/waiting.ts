import type { PrivateSnapshot } from '../net/schema.ts'

export interface SentIntent {
  id: string
  rev: number
}

/**
 * Whether the phone still has to wait for the table. The table keeps only its latest reply, and
 * a press made just before a reload may be answered after this one, so a reply to `sent` may never
 * be seen. But once the game has moved on, `sent` has either been applied or become stale.
 * Starting contracts are different: there the other players move the game while this one waits.
 */
export function isWaiting(sent: SentIntent | null, own: PrivateSnapshot, rev: number, choosing: boolean): boolean {
  if (sent === null || own.reply?.intentId === sent.id) return false
  return rev === sent.rev || (choosing && own.view.offer !== null)
}
