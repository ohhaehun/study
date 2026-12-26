/* 따로 설치한 앱에서만 쓴다: 한 번 열면 인터넷 없이도 켜진다. 새 버전은 다음에 열 때 받는다 */
const NAME = 'study-3';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== NAME).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(async c => { const old = await c.match(e.request), net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }); if (old) { net.catch(() => {}); return old; } return net; }));
});
