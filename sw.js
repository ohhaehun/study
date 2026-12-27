/* 따로 설치한 앱에서만 쓴다: 한 번 열면 인터넷 없이도 켜진다. 새 버전은 다음에 열 때 받는다 */
const NAME = 'study-5';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== NAME).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  /* 노래 묶음은 새것을 먼저 받고, 인터넷이 없을 때만 저장된 것을 쓴다 */
  if (e.request.url.endsWith('/songs.locked.json')) return e.respondWith(caches.open(NAME).then(c => fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(async x => { const o = await c.match(e.request); if (o) return o; throw x; })));
  e.respondWith(caches.open(NAME).then(async c => { const old = await c.match(e.request), net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }); if (old) { net.catch(() => {}); return old; } return net; }));
});
