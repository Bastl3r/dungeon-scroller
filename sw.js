/* ================================================================
   Dungeon Scroller — service worker
   Bump SW_VERSION together with APP_VERSION (index.html) and
   "version" (version.json) for every release so the automatic
   version check in the page, this cache name and version.json
   always agree. 
   Strategies:
     - navigations ....... network-first, cached page as offline fallback
     - static assets ..... cache-first (app shell is precached below)
     - version.json ...... network-only, never cached (version check
                           must always see the newest release)
   ================================================================ */
'use strict';

var SW_VERSION = '1.5.0';
var CACHE_NAME = 'dungeon-scroller-' + SW_VERSION;

var PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './vendor/three.min.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(PRECACHE_URLS); })
      /* Intentionally no skipWaiting() here: a new worker waits until
         the page (after its version check) posts SKIP_WAITING, so the
         user is never mid-game yanked onto a new version. */
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        if (name !== CACHE_NAME) return caches.delete(name);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  /* Version check endpoint: always fresh from the network.
     Offline fallback answers with this worker's own version. */
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(function () {
        return new Response(JSON.stringify({ name: 'Dungeon Scroller', version: SW_VERSION, channel: 'stable' }), {
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  /* HTML navigations: network-first so a new release is picked up
     immediately when online; cached page keeps the game playable offline. */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (cache) { cache.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('./index.html', { ignoreSearch: true });
      })
    );
    return;
  }

  /* Same-origin static assets (three.min.js, manifest, icons): cache-first. */
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then(function (cached) {
        if (cached) return cached;
        return fetch(req).then(function (res) {
          if (res.ok) {
            var copy = res.clone();
            caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
          }
          return res;
        });
      })
    );
  }
  /* Cross-origin requests: default browser handling. */
});
