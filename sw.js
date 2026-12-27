/* 따로 설치한 앱에서만 쓴다: 한 번 열면 인터넷 없이도 켜진다.
   새 버전은 뒤에서 모두 받아 둔 다음에 바꾸므로, 받다가 끊겨도 쓰던 앱은 그대로 열린다 */
const NAME = 'study-11';
const SHELL = ['./', 'index.html', 'app.js', 'flow.js', 'arrange.js', 'piano.js', 'claude.js', 'vendor/anthropic.js', 'app.webmanifest', 'icon-180.png'];
const FONT = 'https://cdn.jsdelivr.net/npm/pretendard@';
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(NAME); await c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'})));
  /* 피아노 소리, 글꼴, 노래처럼 이미 받아 둔 것은 새 저장소로 옮긴다 */
  for (const k of await caches.keys()) if (k !== NAME && k.startsWith('study-')) { const o = await caches.open(k); for (const q of await o.keys()) if (!await c.match(q)) { const r = await o.match(q); if (r) await c.put(q, r).catch(() => {}); } }
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== NAME && x.startsWith('study-')).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = e.request.url, font = url.startsWith(FONT);
  if (e.request.method !== 'GET' || (new URL(url).origin !== location.origin && !font)) return;
  /* 노래 묶음은 새것을 먼저 받고, 인터넷이 없을 때만 저장된 것을 쓴다 */
  if (url.endsWith('/songs.locked.json')) return e.respondWith(caches.open(NAME).then(c => fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(async x => { const o = await c.match(e.request); if (o) return o; throw x; })));
  /* 앱 파일은 받아 둔 것을 쓴다. 새 파일은 새 버전을 설치할 때만 들어온다 */
  e.respondWith(caches.open(NAME).then(async c => { const old = await c.match(e.request, {ignoreSearch: e.request.mode === 'navigate'}); if (old) return old; const r = await fetch(e.request); if (r.ok || font && r.type === 'opaque') c.put(e.request, r.clone()).catch(() => {}); return r; }));
});
