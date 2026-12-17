// Service worker: the app works offline after the first visit.
// - app shell: precached, served cache-first, refreshed on each new VERSION
// - map tiles & fonts: cached as you browse (so a course you looked at works offline)
// - published shares: network-first, so updates show up
const VERSION = 'rws-v3';
const SHELL = [
  './', 'index.html', 'share.html', 'manifest.webmanifest',
  'css/base.css', 'css/app.css', 'css/share.css',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
  'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet-src.esm.js', 'vendor/exifr/exifr.mjs',
  'vendor/leaflet/images/marker-icon.png', 'vendor/leaflet/images/marker-icon-2x.png', 'vendor/leaflet/images/marker-shadow.png',
  'js/app.js', 'js/db.js', 'js/geo.js', 'js/gpx.js', 'js/i18n.js', 'js/photo-link.js', 'js/photos.js', 'js/privacy.js',
  'js/publish.js', 'js/runs.js', 'js/settings.js', 'js/share-build.js', 'js/share-core.js', 'js/share.js', 'js/tiles.js',
  'js/tracker.js', 'js/ui-lite.js', 'js/ui.js', 'js/zip.js',
  'js/game/pixel.js', 'js/game/player.js', 'js/game/road.js',
  'js/replay/exporter.js', 'js/replay/player.js', 'js/replay/renderer.js', 'js/replay/tilemap.js', 'js/replay/timeline.js',
  'js/views/compare.js', 'js/views/course-edit.js', 'js/views/courses.js', 'js/views/home.js', 'js/views/record.js',
  'js/views/review.js', 'js/views/run.js', 'js/views/settings.js',
];
const TILE_CACHE = 'rws-tiles';
const FONT_CACHE = 'rws-fonts';
const TILE_LIMIT = 1500;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('rws-v') && k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function trimTiles() {
  const c = await caches.open(TILE_CACHE);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - TILE_LIMIT; i++) await c.delete(keys[i]);
}

async function cacheFirst(req, cacheName, after) {
  const c = await caches.open(cacheName);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') { c.put(req, res.clone()); after?.(); }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/cyberjapandata\.gsi\.go\.jp|tile\.openstreetmap\.org/.test(url.hostname)) {
    e.respondWith(cacheFirst(req, TILE_CACHE, () => trimTiles()).catch(() => new Response('', { status: 504 })));
    return;
  }
  if (/fonts\.(googleapis|gstatic)\.com/.test(url.hostname)) {
    e.respondWith(cacheFirst(req, FONT_CACHE).catch(() => new Response('', { status: 504 })));
    return;
  }
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/shares/')) {
    e.respondWith(fetch(req).then((res) => { if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone())); return res; }).catch(() => caches.match(req)));
    return;
  }
  // app shell: cache first (ignoring ?query on html pages), then network
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    try { return await fetch(req); } catch { return (await caches.match('index.html')) || Response.error(); }
  })());
});
