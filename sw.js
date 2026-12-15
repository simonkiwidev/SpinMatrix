/*
 * Spin Matrix service worker: makes the app work fully offline.
 *
 * Strategy: cache-first for the app shell listed below, refreshed in the
 * background. Bump CACHE_VERSION whenever any of these files change, so
 * installed copies pick up the new version on their next launch.
 */
const CACHE_VERSION = 'spin-matrix-v5';

const APP_SHELL = [
  './',
  'manifest.json',
  'css/app.css',
  'js/app.js',
  'js/store.js',
  'js/random.js',
  'js/rules.js',
  'js/sound.js',
  'js/confetti.js',
  'js/styles/index.js',
  'js/styles/shared.js',
  'js/styles/wheel.js',
  'js/styles/roller.js',
  'js/styles/cards.js',
  'js/styles/dip.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-192.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      // 'reload' skips the browser's HTTP cache so a new version gets fresh files
      cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'reload' })))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Delete caches from older versions.
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      // Refresh the cached copy in the background when online.
      const network = fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
