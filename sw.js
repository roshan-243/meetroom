// MeetRoom service worker: lets the app open offline.
// Same-site files: network first, falling back to the saved copy. CDN libraries: saved on first use.
const VER = 'meetroom-v2';
const SHELL = ['./', 'index.html', 'tutorial.html', 'privacy.html', 'terms.html', 'assets/logo.png', 'manifest.webmanifest', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-192-maskable.png', 'assets/icon-512-maskable.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VER)
    .then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === location.origin) {
    if (u.pathname.startsWith('/api/')) return;               // never cache the token function
    e.respondWith(
      fetch(r).then(res => {
        if (res.ok) { const cp = res.clone(); caches.open(VER).then(c => c.put(r, cp)); }
        return res;
      }).catch(() => caches.match(r, {ignoreSearch: true}).then(hit =>
        hit || (r.mode === 'navigate' ? caches.match('index.html') : Response.error())))
    );
  } else if (u.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => {
      if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(VER).then(c => c.put(r, cp)); }
      return res;
    })));
  }
});
