/* service-worker.js · SSC Tracker offline shell · v3 (pack 1.25)
 * ------------------------------------------------------------------
 * v2 problem: the fetch handler was cache-first for EVERY same-origin GET.
 *   Once updateindex.html / sitedeck.html / update-loader.js landed in the
 *   cache, replacing them on the server changed nothing in the browser —
 *   deployments looked like "nothing new".
 * v3 fix:
 *   - CACHE generation bumped to shell-v3, so activate() deletes the old
 *     bucket (and every stale pack copy inside it) in one step.
 *   - Pack files (updateindex.html, sitedeck.html, update-loader.js) are
 *     NETWORK-FIRST with an offline cache fallback: a fresh deploy reaches
 *     every browser on the next load, offline still works.
 *   - Everything else (index.html, manifest, icons, cloud-config, supabase)
 *     stays cache-first exactly as before, so the app still opens offline.
 * Deploy: replace service-worker.js at the repo root. Browsers pick the new
 *   worker up on the next navigation; after it activates, ONE reload shows
 *   the newest pack. From then on updates propagate by themselves.
 */
const CACHE = 'orbit-ssc-2027-shell-v3';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './cloud-config.js',
  './supabase.min.js',
  './icons/icon-192.png',
  './icons/icon-512.png'
];
/* files that must ALWAYS come from the network when online */
const FRESH = /\/(?:updateindex\.html|sitedeck\.html|update-loader\.js)$/;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  /* ---- pack files: network-first, cache only as offline fallback ---- */
  if (FRESH.test(new URL(request.url).pathname)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: 'no-store' });
        /* cache-busted URLs (?v=…) are never stored — they'd bloat the bucket */
        if (response.ok && !new URL(request.url).search) {
          const cache = await caches.open(CACHE);
          cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }

  /* ---- app shell: cache-first, exactly like v2 ---- */
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE);
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      if (request.mode === 'navigate') return caches.match('./index.html');
      throw error;
    }
  })());
});
