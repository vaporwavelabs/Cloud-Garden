// Cloud Garden service worker: lets the game open with a weak signal or none at all, on a normal web host.
// (The boot loader in index.html registers it; it is not used inside the Claude preview, which does not allow it.)
//  - The page itself: network first with a 4 s limit, then the saved copy. So an update shows when the signal is good,
//    and the game still opens when it is not.
//  - Everything else (code, models, icons, fonts): the saved copy first, then the network, saving what comes back.
// Each build has its own cache (sw.js?v=<build>); older ones are removed when the new one takes over.
const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const CACHE = 'cloud-garden-sw-' + VERSION;
const CORE = ['./', './index.html', './app.js', './assets/mascot.webp', './assets/logo.webp'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('cloud-garden-sw-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin || req.headers.has('range')) return;
  const isPage = req.mode === 'navigate';
  if (isPage) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const res = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 4000))]);
        if (res && res.ok) c.put('./index.html', res.clone());
        return res;
      } catch (err) {
        return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
      }
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: false });
    if (hit) return hit;
    const res = await fetch(req);
    if (res && res.ok && res.status === 200) c.put(req, res.clone()).catch(() => {});
    return res;
  })());
});
