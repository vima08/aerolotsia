/** Chrome offers installation through this event, which TypeScript does not know yet. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>
}

let installPrompt: InstallPromptEvent | null = null
const installListeners = new Set<() => void>()

function setInstallPrompt(event: InstallPromptEvent | null) {
  installPrompt = event
  for (const listener of installListeners) listener()
}

/** The browser may offer installation before any screen is ready, so listen from the very start. */
export function preparePwa() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    setInstallPrompt(event as InstallPromptEvent)
  })
  window.addEventListener('appinstalled', () => setInstallPrompt(null))

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const { serviceWorker } = navigator
  serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
    .then(() => serviceWorker.ready)
    .then(({ active }) => {
      // The first visit loads its files before the worker starts, so it has to be told about them.
      const observer = new PerformanceObserver((list) => {
        const urls = list.getEntries().map(({ name }) => name)
        active?.postMessage({ type: 'loaded', script: runningScript(), urls })
      })
      observer.observe({ type: 'resource', buffered: true })
    })
    .catch((error: unknown) => console.warn('Offline mode is not available', error))
}

export const installOffer = {
  subscribe: (listener: () => void) => {
    installListeners.add(listener)
    return () => installListeners.delete(listener)
  },
  isAvailable: () => installPrompt !== null,
  accept: () => {
    void installPrompt?.prompt()
    // The browser allows one use of each event.
    setInstallPrompt(null)
  },
}

export function isInstalled(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
}

export function isAppleMobile(): boolean {
  // An iPad introduces itself as a Mac, but no Mac has a touch screen.
  return /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

/** The main script has a hash in its name, so a new name means a new version. */
export function mainScriptOf(html: string): string | null {
  return /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(html)?.[1] ?? null
}

function runningScript(): string | null {
  return document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null
}

export async function hasNewVersion(): Promise<boolean> {
  const response = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' })
  const published = response.ok ? mainScriptOf(await response.text()) : null
  return published !== null && published !== runningScript()
}
