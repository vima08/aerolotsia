// Lets the installed game open without a connection. It never decides on its own to show an old
// version: the page comes from the network whenever there is one, and only files that a device
// has really used are kept, so a phone does not download the code or art of the table.

const CACHE = 'aerolotsia-v1'
const MAX_ASSETS = 60
const SLOW_NETWORK_MS = 4000

const page = self.registration.scope
const assets = `${page}assets/`
const art = `${page}art/`

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => names.filter((name) => name.startsWith('aerolotsia-') && name !== CACHE))
      .then((old) => Promise.all(old.map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = request.url.split(/[?#]/)[0]
  if (request.method !== 'GET') return
  if (request.mode === 'navigate' && url === page) event.respondWith(openPage())
  else if (url.startsWith(assets)) event.respondWith(openAsset(url))
  else if (url.startsWith(art)) event.respondWith(openArt(event, url))
})

/**
 * The page reports what it runs on. Only then is it saved, next to its files: a page saved
 * as soon as it arrives could later open without a connection and find its files missing.
 */
self.addEventListener('message', (event) => {
  const { type, script, urls } = event.data ?? {}
  if (type === 'loaded' && script && Array.isArray(urls)) event.waitUntil(remember(script, urls))
})

async function remember(script, urls) {
  await Promise.all(urls.filter((url) => url.startsWith(assets)).map(openAsset))
  const cache = await caches.open(CACHE)
  for (const url of urls.filter((url) => url.startsWith(art))) {
    if (!(await cache.match(url))) await refreshArt(cache, url)
  }
  const saved = await cache.match(page)
  if (saved && (await saved.text()).includes(script)) return
  const fresh = await fetch(page, { cache: 'no-cache' })
  // A still newer version may have been published while this one was loading.
  if (fresh.ok && (await fresh.clone().text()).includes(script)) await cache.put(page, fresh)
}

async function openPage() {
  const cache = await caches.open(CACHE)
  const saved = await cache.match(page)
  const fresh = fetch(page, { cache: 'no-cache' })
  if (!saved) return fresh
  const patience = new Promise((resolve) => setTimeout(() => resolve(saved), SLOW_NETWORK_MS))
  return Promise.race([fresh.then((response) => (response.ok ? response : saved)).catch(() => saved), patience])
}

/** Asset names contain a hash of the content, so a saved file is never outdated. */
async function openAsset(url) {
  const cache = await caches.open(CACHE)
  const saved = await cache.match(url)
  if (saved) return saved
  const response = await fetch(url)
  if (response.ok) {
    await cache.put(url, response.clone())
    const kept = (await cache.keys()).filter((request) => request.url.startsWith(assets))
    await Promise.all(kept.slice(0, Math.max(0, kept.length - MAX_ASSETS)).map((request) => cache.delete(request)))
  }
  return response
}

/** Pictures keep their names when they change: the saved one is shown at once and renewed for the next time. */
async function openArt(event, url) {
  const cache = await caches.open(CACHE)
  const saved = await cache.match(url)
  const fresh = refreshArt(cache, url)
  if (!saved) return fresh
  event.waitUntil(fresh.catch(() => undefined))
  return saved
}

async function refreshArt(cache, url) {
  const response = await fetch(url, { cache: 'no-cache' })
  if (response.ok) await cache.put(url, response.clone())
  return response
}
