import { useSyncExternalStore } from 'react'
import { installOffer, isAppleMobile, isInstalled } from '../shared/pwa.ts'

/** Shown before the player sits down: on iPhone the installed game does not share the seat with Safari. */
export function InstallHint() {
  const canInstall = useSyncExternalStore(installOffer.subscribe, installOffer.isAvailable)
  if (isInstalled()) return null
  if (canInstall) {
    return (
      <button className="button button-quiet" type="button" onClick={installOffer.accept}>
        Установить игру на телефон
      </button>
    )
  }
  if (!isAppleMobile()) return null
  return (
    <details className="install">
      <summary>Установить игру на телефон</summary>
      <p>
        Нажмите «Поделиться», затем «На экран „Домой“». Откройте игру с главного экрана и введите код партии: место за столом занимайте уже там.
      </p>
    </details>
  )
}
