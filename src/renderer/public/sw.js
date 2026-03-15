// MacroMenu Service Worker — Network-first + manual update control
//
// New versions do NOT activate automatically.
// The app shows an "Update available" banner and the user triggers the update.
// This prevents the app from refreshing mid-use and losing unsaved state.

const CACHE = 'macromenu-v2'

self.addEventListener('install', () => {
  // Do NOT call skipWaiting() here — wait for the user to trigger the update
})

self.addEventListener('activate', event => {
  // Remove caches from old versions
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

// The app posts { type: 'SKIP_WAITING' } when the user clicks "Update"
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)

  // Only intercept same-origin requests — let fonts/external APIs pass through
  if (url.origin !== self.location.origin) return

  event.respondWith(
    // Network first: always load fresh from Vercel
    fetch(event.request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(event.request, copy))
        }
        return response
      })
      .catch(() =>
        // Offline fallback: serve from cache
        caches.match(event.request).then(cached => cached || caches.match('/'))
      )
  )
})
