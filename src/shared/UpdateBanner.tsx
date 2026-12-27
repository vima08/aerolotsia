import { useEffect, useState } from 'react'
import { hasNewVersion } from './pwa.ts'

const CHECK_EVERY_MS = 15 * 60_000

/** Offers a new version and never reloads on its own: that could interrupt a turn. */
export function UpdateBanner() {
  const [state, setState] = useState<'current' | 'outdated' | 'postponed'>('current')

  useEffect(() => {
    if (!import.meta.env.PROD || state !== 'current') return
    const check = () => {
      if (document.visibilityState !== 'visible') return
      hasNewVersion()
        .then((outdated) => {
          if (outdated) setState('outdated')
        })
        // Without a connection there is nothing to offer.
        .catch(() => undefined)
    }
    const timer = setInterval(check, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [state])

  if (state !== 'outdated') return null
  return (
    <aside className="update" aria-label="Обновление">
      <p>Вышла новая версия. Партия сохранится.</p>
      <button className="button" type="button" onClick={() => window.location.reload()}>
        Обновить
      </button>
      <button className="button button-quiet" type="button" onClick={() => setState('postponed')}>
        Позже
      </button>
    </aside>
  )
}
