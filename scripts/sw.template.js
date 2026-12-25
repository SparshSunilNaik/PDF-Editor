// Keeps the app itself available offline. It only ever answers requests for this site's own files,
// and never sees documents: those are read from disk by the page and are not requests at all.
const VERSION = '__VERSION__', CACHE = `pdf-editor-${VERSION}`, FILES = __FILES__;
const at = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map(at)))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('pdf-editor-') && n !== CACHE).map((n) => caches.delete(n))))));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || !r.url.startsWith(self.registration.scope)) return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).catch(() => caches.match(at(''), { cacheName: CACHE, ignoreVary: true }))); return; }
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(r, { ignoreSearch: true, ignoreVary: true });
    if (hit) return hit;
    const res = await fetch(r);
    // Bigger pieces, such as the reading data for OCR, are kept after their first use.
    if (res.status === 200 && /\/(vendor|fonts|assets)\//.test(u.pathname)) c.put(r, res.clone());
    return res;
  })());
});
