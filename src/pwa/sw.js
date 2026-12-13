// Cha Ride service worker: cache-first and offline after the first visit. A new version installs quietly,
// waits, and takes over only when the viewer taps "Update" (the page sends SKIP_WAITING). Same-origin GETs only; nothing is ever sent anywhere.
const VERSION = '__VERSION__-__BUILD__', CACHE = 'cha-ride-' + VERSION;
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('cha-ride-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), scope = new URL('./', self.location.href).pathname;
  if (r.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(scope)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(r, { ignoreSearch: true }).then(hit => hit || fetch(r).then(res => { if (res.ok && res.type === 'basic' && !res.redirected) c.put(r, res.clone()); return res; }).catch(() => r.mode === 'navigate' ? c.match('./index.html') : Response.error()))));
});
