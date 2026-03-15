// MacroMenu Service Worker
// Required for PWA install prompt to appear in Chrome/Android.
// Caches the app shell so it also works offline.

const CACHE = 'macromenu-v1'

// On install: cache the core app files
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache =>
      cache.addAll(['/', '/manifest.json', '/icon.svg'])
    )
  )
  self.skipWaiting()
})

// On activate: remove old caches from previous versions
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  )
  self.clients.claim()
})

// On fetch: serve from cache if available, otherwise go to network
self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request).then(cached => cached || fetch(event.request))
  )
})
