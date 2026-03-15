// MacroMenu Service Worker — Network-first strategy
//
// Always fetches fresh content from the server (so Vercel updates are instant).
// Falls back to the cache only when the device is offline.
// Only handles same-origin requests to avoid CORS issues with Google Fonts etc.

const CACHE = 'macromenu-v2'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => {
  // Delete old cache versions left over from previous deploys
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)

  // Only intercept same-origin requests — let fonts/external APIs go through normally
  if (url.origin !== self.location.origin) return

  event.respondWith(
    // Network first: always try the server so the latest deploy is used
    fetch(event.request)
      .then(response => {
        if (response.ok) {
          // Save a fresh copy in cache for offline use
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(event.request, copy))
        }
        return response
      })
      .catch(() =>
        // Offline fallback: serve from cache, or root index.html as last resort
        caches.match(event.request)
          .then(cached => cached || caches.match('/'))
      )
  )
})
