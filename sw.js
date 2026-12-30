/*
 * Spin Matrix service worker: makes the app work fully offline.
 *
 * Strategy: network first. When online, every file is fetched fresh (so a
 * new version shows straight away) and the saved copy is updated. When
 * offline, or the network is too slow, the saved copy is used instead.
 *
 * Bump CACHE_VERSION (and APP_VERSION in js/app.js) on every release.
 */
const CACHE_VERSION = 'spin-matrix-v13';
const NETWORK_TIMEOUT_MS = 4000;   // after this, use the saved copy (slow gym wifi)

const APP_SHELL = [
  './',
  'manifest.json',
  'css/app.css',
  'css/clay.css',
  'css/signature.css',
  'css/graphite.css',
  'css/blush.css',
  'fonts/fraunces-soft-latin.woff2',
  'fonts/fraunces-soft-latin-ext.woff2',
  'fonts/archivo-latin-800-normal.woff2',
  'img/blush-paper.webp',
  'icons/blush-hub.webp',
  'icons/blush-pinwheel.webp',
  'icons/blush-pointer.svg',
  'fonts/archivo-latin-500-normal.woff2',
  'fonts/archivo-latin-700-normal.woff2',
  'fonts/archivo-latin-800-italic.woff2',
  'fonts/archivo-latin-900-italic.woff2',
  'img/paper.webp',
  'icons/pinwheel.webp',
  'icons/pinwheel-gloss.webp',
  'fonts/fredoka-latin-500-normal.woff2',
  'fonts/fredoka-latin-600-normal.woff2',
  'fonts/fredoka-latin-700-normal.woff2',
  'img/box-closed.webp',
  'img/box-open.webp',
  'img/card-back.webp',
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
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE_VERSION);
  // 'no-cache' makes the browser check with the server instead of reusing
  // its own HTTP cache, so we never mistake an old file for a fresh one.
  const fresh = fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res && res.ok && !res.redirected) cache.put(req, res.clone());
    return res;
  });
  try {
    return await Promise.race([
      fresh,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS))
    ]);
  } catch {
    const cached = await cache.match(req, { ignoreSearch: true })
      || (req.mode === 'navigate' && await cache.match('./'));
    if (cached) return cached;
    return fresh;   // nothing saved yet: wait for the network after all
  }
}
