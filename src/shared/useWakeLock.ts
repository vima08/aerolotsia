import { useEffect } from 'react'

/** Keeps the screen on while `active`. The browser drops the lock whenever the page is hidden. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let requesting = false
    let stopped = false

    const request = async () => {
      if (requesting || document.visibilityState !== 'visible' || (lock && !lock.released)) return
      requesting = true
      try {
        const next = await navigator.wakeLock.request('screen')
        if (stopped) await next.release()
        else lock = next
      } catch {
        // Refused, for example, on a low battery. The next touch tries again.
      } finally {
        requesting = false
      }
    }
    const retry = () => void request()

    retry()
    document.addEventListener('visibilitychange', retry)
    document.addEventListener('pointerup', retry)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', retry)
      document.removeEventListener('pointerup', retry)
      void lock?.release()
    }
  }, [active])
}
