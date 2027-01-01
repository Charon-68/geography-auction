/*
 * Keeps a copy of the app in the browser, so it opens at once while the free server wakes up, and Pass & Play, the
 * Daily and Mapple work offline. The build fills in the two constants (see vite.config.ts). Nothing under /api is kept.
 */
const VERSION = '__VERSION__';
const FILES = '__FILES__';
const CACHE = `meridian-2-${VERSION}`;
/** Kept by a build from before 2027-01-01, whose pages cannot ask for a newer one. */
const isOld = (key) => key.startsWith('meridian-') && !key.startsWith('meridian-2-');
/** How long a page load waits for the server before the kept copy opens instead. */
const PATIENCE_MS = 2500;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(async () => {
        if ((await caches.keys()).some(isOld) && (await openTabs()).every(isCalm)) await self.skipWaiting();
      })
  );
});

/*
 * A new build waits, because an open tab needs the files it started with. Without more it would wait for as long as any
 * tab is open, and whoever comes back while the server sleeps would see the old site again and again. So the page asks
 * for the new build when nothing is being played (src/utils/update.ts). Pages from before that are reloaded from here.
 */
const openTabs = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });
const isCalm = ({ url }) => /^\/(hangout|tiers|h\/\w+)?$/.test(new URL(url).pathname);

self.addEventListener('message', (event) => {
  if (event.data === 'take-over') event.waitUntil(openTabs().then((tabs) => tabs.length <= 1 && self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      await Promise.all(keys.filter((key) => key.startsWith('meridian-') && key !== CACHE).map((key) => caches.delete(key)));
      if (!keys.some(isOld)) return;
      await self.clients.claim();
      // Not waited for: the reload itself waits until this worker is active.
      for (const tab of await openTabs()) if (isCalm(tab)) void tab.navigate(tab.url).catch(() => {});
    })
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
