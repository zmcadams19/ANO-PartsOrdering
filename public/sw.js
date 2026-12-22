// Opens the crew form with no signal. Uses the newest files when online and the saved copy when not.
const CACHE = 'ano-inventory-2', FILES = ['./', 'app.css', 'form.js', 'match.js', 'logo.png', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/office')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    const slow = new Promise((_, no) => setTimeout(no, 4000));   // one bar of signal: don't wait forever
    try { return await Promise.race([net, slow]); } catch {
      net.catch(() => {});
      return await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' ? c.match('./') : net);
    }
  })());
});
