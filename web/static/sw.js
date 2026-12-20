/* Service worker: offline app shell + opportunistic map-tile cache.
 * Bump VERSION whenever any shell file changes.
 */
const VERSION = 'v26';
const SHELL_CACHE = `shell-${VERSION}`;
const TILE_CACHE = 'tiles';
const TILE_LIMIT = 12000;

const SHELL = [
  './',
  'index.html',
  'app.css',
  'app.js',
  'db.js',
  'vendor/leaflet.js',
  'vendor/leaflet.css',
  'vendor/leaflet.markercluster.js',
  'vendor/pmtiles.js',
  'vendor/protomaps-leaflet.js',
  'vendor/MarkerCluster.css',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' = straight from the server, never from Safari's HTTP cache,
  // otherwise a new version could be installed with old files
  e.waitUntil(caches.open(SHELL_CACHE)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('shell-') && k !== SHELL_CACHE)
        .map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'clear-tiles') caches.delete(TILE_CACHE);
});

let putsSinceTrim = 0;

async function trimTiles() {
  const cache = await caches.open(TILE_CACHE);
  const keys = await cache.keys();
  if (keys.length > TILE_LIMIT) {
    // keys are in insertion order; drop the oldest tenth
    for (const key of keys.slice(0, Math.ceil(TILE_LIMIT / 10))) {
      await cache.delete(key);
    }
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  // API: network only – the app handles failures (offline copies, log queue)
  if (url.origin === location.origin && url.pathname.startsWith('/api/')) return;
  // offline map file: range requests straight to the server (stored in IndexedDB, not here)
  if (url.origin === location.origin && url.pathname.startsWith('/offline/')) return;

  // map tiles + log photos: cache-first so visited content works offline
  if (url.hostname === 'api.mapy.com' || url.hostname === 'tile.openstreetmap.org'
      || url.hostname === 'img.geocaching.com') {
    e.respondWith((async () => {
      const cache = await caches.open(TILE_CACHE);
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') {
        cache.put(e.request, res.clone());
        // listing the whole cache is O(n): only check the size every 200 puts
        if (++putsSinceTrim >= 200) { putsSinceTrim = 0; trimTiles(); }
      }
      return res;
    })());
    return;
  }

  // app shell: cache-first, refresh in background
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const hit = await cache.match(e.request);
      const refresh = fetch(e.request, { cache: 'no-cache' }).then((res) => {
        if (res.ok) cache.put(e.request, res.clone());
        return res;
      }).catch(() => hit);
      return hit || refresh;
    })());
  }
});
