/*
 * Keeps a copy of the app in the browser, so it opens at once while the free server wakes up, and Pass & Play, the
 * Daily and Mapple work offline. The build fills in the two constants (see vite.config.ts). Nothing under /api is kept.
 */
const VERSION = '__VERSION__';
const FILES = '__FILES__';
const CACHE = `meridian-${VERSION}`;
/** How long a page load waits for the server before the kept copy opens instead. */
const PATIENCE_MS = 2500;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

// No skipWaiting: an open tab keeps the files it started with until every tab is closed.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('meridian-') && key !== CACHE).map((key) => caches.delete(key))))
  );
});

async function openPage(request) {
  const kept = () => caches.match('/', { cacheName: CACHE });
  const fromServer = fetch(request).then((res) => (res.ok ? res : Promise.reject(new Error(`HTTP ${res.status}`))));
  const patience = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS));
  const first = await Promise.race([fromServer, patience.then(kept)]).catch(kept);
  return first ?? fromServer.catch(() => Response.error());
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin || pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else if (FILES.includes(pathname)) event.respondWith(caches.match(request, { cacheName: CACHE }).then((kept) => kept ?? fetch(request)));
});
