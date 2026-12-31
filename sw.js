// Keeps a copy of the page on the device so it opens offline.
// Only this site's own files pass through here; sync traffic is never stored.
// Change VERSION (and the one in app.js) with every release.
const VERSION = '1';
const CACHE = 'cramberry-' + VERSION;
const FILES = ['./', 'app.css', 'app.js', 'store.js', 'crypt.js', 'sync.js', 'manifest.webmanifest',
  'assets/sample.png', 'assets/sample.wav', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('cramberry-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
