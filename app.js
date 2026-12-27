'use strict';
{
const $ = id => document.getElementById(id);
const ESC = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
const ic = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const pad = n => String(n).padStart(2, '0');
/* 글꼴은 화면을 다 그린 뒤에 입힌다. 인터넷이 느려도 앱은 바로 열린다 */
{ const l = document.createElement('link'); l.rel = 'stylesheet'; l.media = 'print'; l.onload = () => { l.media = 'all'; if (typeof thumbs === 'function') setTimeout(() => thumbs(true), 300); }; l.href = 'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.css'; document.head.append(l); }
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem('sp.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('sp.' + k, JSON.stringify(v)); return true; } catch { return false; } }
};

/* ---------- 설정과 날짜 ---------- */
const BASE = {
  goal: 180, dayStart: 0, focus: 25, brk: 5, long: 15, exam: 80, sound: true, auto: false, nudge: 50, fs: true, sky: 'dusk', amb: '', vol: 45, pno: null, pvol: 60, model: 'claude-opus-5-6', song: '', am: [], hide: true, flow: 1,
  availWd: 180, availWe: 300, off: [], pace: 'mid', how: 'hint',
  subj: [['kor','국어',5],['mat','수학',1],['eng','영어',2],['his','한국사',4],['soc','사회',7],['sci','과학',6],['etc','기타',3]].map(([id, n, c]) => ({id, n, c}))
};
const S = {tasks: {}, goals: {}, days: {}, state: {}, songs: {}};
const cfg = () => ({...BASE, ...(S.state.settings || {})});
const subj = id => cfg().subj.find(s => s.id === id);
const WD = '일월화수목금토';
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayOf = ts => ymd(new Date(ts - cfg().dayStart * 36e5));
const today = () => dayOf(Date.now());
const toD = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c, 12); };
const isDay = s => /^\d{4}-\d\d-\d\d$/.test(s || '') && ymd(toD(s)) === s;
const addD = (s, n) => { const d = toD(s); d.setDate(d.getDate() + n); return ymd(d); };
const gap = (a, b) => Math.round((toD(b) - toD(a)) / 864e5);
const wday = s => toD(s).getDay();
const monday = s => addD(s, -((wday(s) + 6) % 7));
const md_ = s => `${+s.slice(5, 7)}월 ${+s.slice(8)}일`;
const nice = s => { const n = gap(today(), s); return n === 0 ? '오늘' : n === 1 ? '내일' : n === -1 ? '어제' : `${md_(s)} ${WD[wday(s)]}`; };
const dday = s => { const n = gap(today(), s); return n === 0 ? 'D-day' : n > 0 ? 'D-' + n : 'D+' + -n; };
const hm = m => { m = Math.round(m); const h = Math.floor(m / 60); return h ? (m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`) : `${m}분`; };
const clock = ts => { const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };

/* 클로드 밖에서 따로 열린 앱인가 */
const SOLO = !window.claude && location.protocol === 'https:' && window.top === window;
const homeApp = () => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches; } catch { return false; } };
const APP = SOLO && homeApp();

/* ---------- 저장소: 로그인 계정(db) 또는 이 기기(localStorage) ---------- */
const COLS = ['tasks', 'goals', 'days', 'state', 'songs'];
const base = {tasks: {}, goals: {}, days: {}, state: {}, songs: {}}, pend = {tasks: {}, goals: {}, days: {}, state: {}, songs: {}};
let db = null, root = '', mode = 'wait', stale = false, broken = false, loaded = {};
let opened; const ready = new Promise(r => opened = r);
const chain = {}; let busy = 0; const line = [];
const slot = () => busy < 4 ? (busy++, Promise.resolve()) : new Promise(r => line.push(r));
const free = () => { const n = line.shift(); if (n) n(); else busy--; };
const merge = (a, b) => { const o = {...a}; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? merge(o[k], b[k]) : b[k]; return o; };
const calc = c => { const o = {...base[c]}; for (const id in pend[c]) if (pend[c][id].v === null) delete o[id]; else o[id] = pend[c][id].v; S[c] = o; };
const wait = ms => new Promise(r => setTimeout(r, ms));

/* 이 기기에 저장할 때: 다른 창이 그사이 저장한 것 위에 더한다. 자리가 없어 실패하면 알리고, 다음에 저장할 때 함께 넣는다 */
const owed = new Map();
function fromLocal() {
  const now = ls.get('data'); if (now) COLS.forEach(k => { base[k] = now[k] || {}; });
  for (const o of owed.values()) { const l = {...base[o.c]}; if (o.v === null) delete l[o.id]; else l[o.id] = o.part ? merge(l[o.id] || {}, o.part) : o.v; base[o.c] = l; }
}
function keepLocal(c, id, v, part) {
  const key = c + '/' + id, was = owed.get(key); owed.set(key, {c, id, v, part: part && v !== null && (!was || was.part) ? merge(was ? was.part : {}, part) : null});
  fromLocal(); const good = ls.set('data', base); if (good) owed.clear(); if (broken === good) { broken = !good; later(() => render()); }
  COLS.forEach(calc);
}
addEventListener('storage', e => { if (mode === 'local' && e.key === 'sp.data' && e.newValue) { fromLocal(); COLS.forEach(calc); adopt(); render(); } });
/* 날마다 처음 열 때 하나씩, 사흘 치를 남긴다. 기록이 깨졌으면 가장 최근 것으로 되살린다 */
function openLocal() {
  let raw = null; try { raw = localStorage.getItem('sp.data'); } catch {}
  const old = ls.get('bak') || []; let now = ls.get('data');
  if (raw && !now && old[0]) { try { localStorage.setItem('sp.bad', raw); } catch {} now = old[0].data; ls.set('data', now); setTimeout(() => toast(`기록이 손상돼서 ${md_(old[0].d)} 자동 백업으로 되살렸어요`), 600); }
  else if (now && old[0]?.d !== today() && ['tasks', 'days', 'goals'].some(k => Object.keys(now[k] || {}).length)) { const l = [{d: today(), data: now}, ...old].slice(0, raw.length > 9e5 ? 1 : 3); while (l.length && !ls.set('bak', l)) l.pop(); }
  navigator.storage?.persist?.().catch(() => {}); return now || {};
}

function write(c, id, v, part) {
  const tok = {v}; pend[c][id] = tok; calc(c); render();
  const key = c + '/' + id;
  chain[key] = (chain[key] || Promise.resolve()).then(() => ready).then(async () => {
    if (mode === 'db') {
      await slot();
      try {
        for (let n = 0; ; n++) {
          try {
            const ref = db.collection(root + c).doc(id);
            if (v === null) await ref.delete();
            else if (part) { try { await ref.update(part); } catch (e) { if (e && e.code === 'invalid_argument') await ref.set(v); else throw e; } }
            else await ref.set(v);
            break;
          } catch (e) {
            if (n < 9 && e && (e.code === 'unavailable' || e.code === 'resource_exhausted')) await wait(Math.min(15000, 700 * 1.6 ** n) + Math.random() * 700);
            else throw e;
          }
        }
      } finally { free(); }
    }
    if (pend[c][id] === tok) delete pend[c][id];
    if (mode === 'local') return keepLocal(c, id, v, part);
    if (v === null) delete base[c][id]; else base[c] = {...base[c], [id]: v};
    calc(c);
  }).catch(e => { broken = true; console.error('save failed', e && e.code); render(); });
}
const put = (c, id, v) => write(c, id, v);
const del = (c, id) => write(c, id, null);
const patch = (c, id, part) => write(c, id, merge(S[c][id] || {}, part), part);
const saveCfg = part => patch('state', 'settings', part);

let guest = false;
async function connect() {
  const use = n => window.claude && claude.use ? claude.use(n).catch(() => null) : Promise.resolve(null);
  const slow = setTimeout(() => { stale = true; render(); }, 10000);
  const [d, u] = await Promise.all([use('db'), use('user')]);
  const uid = d && u ? await u.id().catch(() => null) : null, may = uid && u.can ? await u.can('data.write').catch(() => null) : null;
  /* 다른 사람의 플래너를 링크로 연 사람은 계정에 저장할 수 없으니 자기 기기에 저장한다 */
  guest = !!d && (!uid || may === false);
  if (!d || !uid || guest) {
    clearTimeout(slow); stale = false; mode = 'local';
    Object.assign(base, openLocal()); COLS.forEach(c => { base[c] = base[c] || {}; calc(c); loaded[c] = 1; });
    opened(); adopt(); rollReps(); render(); return;
  }
  db = d; root = `data/users/${uid}/lists/`; mode = 'db'; opened();
  for (const c of COLS) db.collection(root + c).onSnapshot(s => {
    base[c] = Object.fromEntries(s.docs.map(x => [x.id, x.data()]));
    if (!s.metadata.fromCache) { loaded[c] = 1; if (COLS.every(k => loaded[k])) { clearTimeout(slow); if (stale !== null) { stale = null; setTimeout(rollReps, 50); } } }
    calc(c); if (c === 'state') adopt(); render();
  }, e => { clearTimeout(slow); broken = true; console.error('read failed', e && e.code); render(); });
}

/* ---------- 움직임 ---------- */
const calmQ = matchMedia('(prefers-reduced-motion:reduce)'), calm = () => calmQ.matches, EASE = 'cubic-bezier(.22,1,.36,1)';
const move = (el, frames, duration, o) => { try { return !calm() && el && el.animate ? el.animate(frames, {duration, easing: EASE, ...o}) : null; } catch { return null; } };
let after = []; const later = f => after.push(f);
const slide = (id, dir) => later(() => move($(id), [{opacity: 0, transform: `translateX(${dir * 34}px)`}, {opacity: 1, transform: 'none'}], 460));
/* 고른 항목을 따라 미끄러지는 배경 */
const thAt = new Map();
function thumbs(still) {
  document.querySelectorAll('nav,.seg,#cgrid').forEach((s, i) => {
    const on = s.querySelector('[aria-current],[aria-pressed=true]'), key = s.id || s.dataset.s || s.tagName; let u = s.querySelector('.th');
    if (!on) { if (u) u.remove(); thAt.delete(key); return; }
    if (!on.offsetWidth) return;
    const put = v => { u.style.transform = `translate(${v[0]}px,${v[1]}px)`; u.style.width = v[2] + 'px'; u.style.height = v[3] + 'px'; }, v = [on.offsetLeft, on.offsetTop, on.offsetWidth, on.offsetHeight], old = thAt.get(key);
    if (u && old && old.join() === v.join()) return;
    if (!u) { u = document.createElement('u'); u.className = 'th'; u.setAttribute('aria-hidden', 'true'); s.prepend(u); u.style.transition = 'none'; put(old || v); void u.offsetWidth; u.style.transition = ''; }
    if (still) u.style.transition = 'none';
    put(v); thAt.set(key, v);
    if (still) { void u.offsetWidth; u.style.transition = ''; }
  });
}

/* ---------- 점 숫자 ----------
   글자마다 점 17개를 두고, 숫자가 바뀌면 점들이 가장 가까운 새 자리로 미끄러진다.
   남는 점은 다른 점 뒤로 들어가 숨는다. 자리(칸)는 오른쪽부터 센다. */
const GLYPH = Object.fromEntries(Object.entries({
  0: '..#.. .#.#. #...# #...# #...# .#.#. ..#..', 1: '..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.', 2: '.###. #...# ....# ..##. .#... #.... #####',
  3: '.###. #...# ....# ..##. ....# #...# .###.', 4: '...#. ..##. .#.#. #..#. ##### ...#. ...#.', 5: '##### #.... ####. ....# ....# #...# .###.',
  6: '..##. .#... #.... ####. #...# #...# .###.', 7: '##### ....# ...#. ...#. ..#.. .#... .#...', 8: '.###. #...# #...# .###. #...# #...# .###.',
  9: '.###. #...# #...# .#### ....# ...#. .##..', ':': '. . # . # . .', '.': '. . . . . . #', '%': '##..# ##..# ...#. ..#.. .#... #..## #..##'
}).map(([k, v]) => { const rows = v.split(' '), p = []; rows.forEach((l, y) => [...l].forEach((c, x) => c === '#' && p.push([x, y]))); return [k, {w: rows[0].length, p}]; }));
const DOTS = 17, MS = 520;
class Dots {
  constructor(id, o) { this.el = $(id); this.cv = this.el.querySelector('canvas'); this.sr = this.el.querySelector('.sr'); this.o = o; this.sl = []; this.txt = ''; this.k = 0; this.raf = 0; new ResizeObserver(() => this.fit()).observe(this.el); }
  cols(t) { return [...t].reduce((a, c) => a + GLYPH[c].w + 1, -1); }
  reset(scatter) { this.sl = []; this.txt = ''; this.scat = scatter; this.v1 = null; }
  wave() { if (!calm() && this.W) { this.wv = performance.now(); this.wake(); } }
  set(t, label) {
    if (t === this.txt) return;
    if (!this.W) this.W = this.el.clientWidth;
    const now = performance.now(), n = t.length, fast = calm() || !this.W, scat = this.scat && !fast, grown = this.txt && this.cols(t) !== this.cols(this.txt);
    let x = 0, order = 0; const at = [...t].map(c => { const a = x; x += GLYPH[c].w + 1; return a; });
    for (let k = 0; k < Math.max(n, this.sl.length); k++) {
      const i = n - 1 - k, c = t[i];
      if (c === undefined) { this.sl[k].forEach(d => this.go(d, d.x1, d.y1, 0, now, 0, fast)); this.sl[k].gone = true; continue; }
      const g = GLYPH[c].p.map(([a, b]) => [a + at[i], b]), sl = this.sl[k], fresh = !sl || sl.gone;
      if (!fresh && sl.c === c && sl.at === at[i]) continue;
      const wait = fresh ? k * 45 : 60 * order++;
      if (fresh) { const a = Array.from({length: g.length < 5 ? g.length : DOTS}, (_, j) => { const p = g[j % g.length]; return {dup: j >= g.length, x0: p[0] + (scat ? (Math.random() - .5) * 30 : 0), y0: p[1] + (scat ? (Math.random() - .5) * 22 : 0), x1: p[0], y1: p[1], r0: 0, r1: 1, t: 0, d: 1}; }); a.forEach((d, j) => { if (scat) Object.assign(d, {r1: 1, t: now + 120 + Math.random() * 260, d: 1050}); else this.go(d, d.x1, d.y1, 1, now, wait + (j % g.length) * 14, fast); }); a.c = c; a.at = at[i]; this.sl[k] = a; continue; }
      const cur = sl.map(d => this.pos(d, now)), pairs = [], to = Array(sl.length).fill(null), used = new Set();
      cur.forEach((p, a) => g.forEach((q, b) => pairs.push([(p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2, a, b])));
      pairs.sort((a, b) => a[0] - b[0]);
      for (const [, a, b] of pairs) if (!to[a] && !used.has(b)) { to[a] = g[b]; used.add(b); sl[a].dup = false; }
      for (const [, a, b] of pairs) if (!to[a]) { to[a] = g[b]; sl[a].dup = true; }
      sl.forEach((d, a) => this.go(d, to[a][0], to[a][1], 1, now, wait + to[a][1] * 16, fast)); sl.c = c; sl.at = at[i];
    }
    this.txt = t; this.scat = 0; this.beat = now; if (this.sr) this.sr.textContent = label || t; this.size(grown && !fast ? now : 0); this.wake();
  }
  go(d, x, y, r, now, wait, fast) { const p = this.pos(d, now); Object.assign(d, {x0: p[0], y0: p[1], r0: p[2], x1: x, y1: y, r1: r, t: now + wait, d: fast ? 0 : MS}); }
  pos(d, now) { const q = d.d ? clamp((now - d.t) / d.d, 0, 1) : 1, e = q < .5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2; return [d.x0 + (d.x1 - d.x0) * e, d.y0 + (d.y1 - d.y0) * e, d.r0 + (d.r1 - d.r0) * e, q < 1, d.r0 && (d.x0 !== d.x1 || d.y0 !== d.y1) ? q : 0]; }
  size(now) {
    if (!this.W) return;
    const c = Math.max(this.cols(this.txt || this.o.base), this.cols(this.o.base)), k = Math.min(this.W / c, this.o.h() / 7), w = this.cols(this.txt || this.o.base) * k, x = this.o.at === 'l' ? 0 : this.o.at === 'r' ? this.W - w : (this.W - w) / 2, P = this.o.pad || 2;
    this.v0 = now && this.v1 ? this.view(now) : [k, x]; this.v1 = [k, x]; this.vt = now;
    const H = Math.ceil(7 * k), dpr = Math.min(3, devicePixelRatio || 1);
    if (this.H !== H || this.dpr !== dpr || this.cw !== this.W) { this.H = H; this.dpr = dpr; this.cw = this.W; const cs = this.cv.style; this.cv.width = Math.round((this.W + 2 * P) * dpr); this.cv.height = Math.round((H + 2 * P) * dpr); cs.width = this.W + 2 * P + 'px'; cs.height = H + 2 * P + 'px'; cs.margin = -P + 'px'; this.P = P; }
    if (this.k !== k * dpr) { this.k = k * dpr; this.dot(); }
  }
  view(now) { const q = this.vt ? clamp((now - this.vt) / MS, 0, 1) : 1, e = 1 - Math.pow(1 - q, 3); return this.v1.map((b, i) => this.v0[i] + (b - this.v0[i]) * e); }
  dot() { const r = this.k * .47, s = Math.ceil(this.k * 1.5) + 2, c = this.sp = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'), g = x.createRadialGradient(s / 2, s / 2 - r * .25, r * .2, s / 2, s / 2, r); g.addColorStop(0, '#fff'); g.addColorStop(.75, '#fdfafd'); g.addColorStop(1, '#efe6ef'); x.shadowColor = 'rgba(24,6,30,.38)'; x.shadowBlur = r * .4; x.shadowOffsetY = r * .1; x.fillStyle = g; x.beginPath(); x.arc(s / 2, s / 2, r, 0, 7); x.fill(); }
  fit() { const w = this.el.clientWidth; if (!w) { this.W = 0; return; } this.W = w; this.size(0); this.wake(); }
  wake() { if (!this.raf && this.W) this.raf = requestAnimationFrame(() => this.draw()); }
  draw() {
    this.raf = 0; if (!this.W || !this.sp || !this.v1) return;
    const now = performance.now(), x = this.cv.getContext('2d'), [k, ox] = this.view(now), f = k / this.v1[0], q = this.dpr, s = this.sp.width; let more = this.vt && now - this.vt < MS;
    x.clearRect(0, 0, this.cv.width, this.cv.height);
    const run = this.o.beat && T.from && !calm(), bt = clamp((now - this.beat) / 760, 0, 1), wv = this.wv ? now - this.wv : 1e9;
    if (run && bt < 1 || wv < 1700) more = true;
    for (const sl of this.sl) {
      x.globalAlpha = run && sl.c === ':' ? .35 + .65 * (1 - Math.pow(1 - bt, 2)) : 1;
      for (const d of sl) {
        const p = this.pos(d, now); more = more || p[3]; if (p[2] < .01 || (d.dup && !p[3])) continue;
        let z = s * f * p[2]; if (p[3] && p[4]) z *= 1 - .2 * Math.sin(Math.PI * p[4]);
        const w = (wv - (p[0] + p[1]) * 20) / 560; if (w > 0 && w < 1) z *= 1 - .42 * Math.sin(Math.PI * w);
        x.drawImage(this.sp, (ox + (p[0] + .5) * k + this.P) * q - z / 2, ((p[1] + .5) * k + this.P) * q - z / 2, z, z);
      }
    }
    x.globalAlpha = 1;
    if (more) this.wake(); else while (this.sl.length && this.sl[this.sl.length - 1].gone) this.sl.pop();
  }
}
/* 목표까지의 길: 점 하나가 2%, 네 등분 자리는 조금 크다 */
class Beads {
  constructor(id) { this.el = $(id); this.cv = this.el.querySelector('canvas'); this.f = 0; new ResizeObserver(() => { this.W = this.el.clientWidth; this.go(); }).observe(this.el); }
  set(f) { f = Math.min(1, f); if (Math.abs(f - this.f) < 1e-6) return; this.a = this.now === undefined ? 0 : this.now; this.f = f; this.t = performance.now(); this.go(); }
  reset() { this.now = 0; this.f = 0; }
  wave() { this.wv = performance.now(); this.go(); }
  go() { if (!this.raf && this.W) this.raf = requestAnimationFrame(() => this.draw()); }
  draw() {
    this.raf = 0; const now = performance.now(), far = Math.abs(this.f - (this.a || 0)) > .01, q = calm() || !this.t ? 1 : clamp((now - this.t) / (far ? 1300 : 700), 0, 1), v = this.now = (this.a || 0) + (this.f - (this.a || 0)) * (1 - Math.pow(1 - q, 3));
    const W = this.W, n = W < 560 ? 25 : 50, gapx = W / n, r = Math.min(gapx * .3, 7), H = Math.ceil(r * 3.4), dpr = Math.min(3, devicePixelRatio || 1), c = this.cv, w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.height = H + 'px'; }
    const x = c.getContext('2d'), wv = this.wv ? now - this.wv : 1e9; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H); x.fillStyle = '#fff';
    for (let i = 0; i < n; i++) {
      const cx = (i + .5) * gapx, quarter = Math.floor((i + 1) * 4 / n) > Math.floor(i * 4 / n), k = (wv - i * 22) / 520, R = r * (quarter ? 1.42 : 1) * (k > 0 && k < 1 && !calm() ? 1 + .35 * Math.sin(Math.PI * k) : 1), fl = clamp(v * n - i, 0, 1);
      x.globalAlpha = .24; x.beginPath(); x.arc(cx, H / 2, R, 0, 7); x.fill();
      if (fl > 0) { x.globalAlpha = 1; x.beginPath(); x.arc(cx, H / 2, R * Math.sqrt(fl), 0, 7); x.fill(); }
    }
    if (q < 1 || wv < 1900) this.go();
  }
}
let DN = null;

/* ---------- 알림줄과 되돌리기 ---------- */
let tt;
function toast(msg, label, fn) {
  const t = $('toast'), host = sheet.open ? sheet : document.body; if (t.parentNode !== host) host.append(t); clearTimeout(tt); if (t.getAnimations) t.getAnimations().forEach(a => a.id === 'out' && a.cancel());
  t.innerHTML = `<span>${esc(msg)}</span>${label ? `<button>${esc(label)}</button>` : ''}`; if (t.hidden) move(t, [{opacity: 0, transform: 'translate(-50%,22px)'}, {opacity: 1, transform: 'translate(-50%,0)'}], 380); t.hidden = false;
  if (label) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
  tt = setTimeout(() => { move(t, [{opacity: 1}, {opacity: 0, transform: 'translate(-50%,12px)'}], 200, {fill: 'forwards', id: 'out'}); tt = setTimeout(() => { t.hidden = true; if (t.getAnimations) t.getAnimations().forEach(a => a.cancel()); }, 190); }, label ? 7000 : 3500);
}
function fill(el, html) {
  if (el._h === html || hand && hand.up && el === hand.box) return; el._h = html;
  const f = el.contains(document.activeElement) && document.activeElement.dataset.k;
  const was = 'flip' in el.dataset && el._n && el.offsetParent && !calm() ? new Map([...el.querySelectorAll('[data-fk]')].slice(0, 60).map(x => [x.dataset.fk, x.getBoundingClientRect().top])) : null; el._n = 1;
  const sc = [...el.querySelectorAll('.scroll')].map(x => x.scrollLeft);
  el.innerHTML = html;
  el.querySelectorAll('.scroll').forEach((x, i) => x.scrollLeft = sc[i] || 0);
  if (f) { const n = el.querySelector(`[data-k="${CSS.escape(f)}"]`); if (n) n.focus({preventScroll: true}); }
  if (was) [...el.querySelectorAll('[data-fk]')].slice(0, 60).map(x => [x, was.get(x.dataset.fk), x.getBoundingClientRect().top]).forEach(([x, a, b]) => { if (a === undefined) move(x, [{opacity: 0, transform: 'translateY(12px)'}, {opacity: 1, transform: 'none'}], 420); else if (Math.abs(a - b) > 1) move(x, [{transform: `translateY(${a - b}px)`}, {transform: 'none'}], 480); });
}

/* ---------- 타이머 ---------- */
const EXAMS = [['국어', 80], ['수학', 100], ['영어', 70], ['한국사', 30], ['탐구', 30], ['학교 시험', 50]];
let T = {mode: 'up', phase: 'focus', segs: [], from: 0, len: 0, round: 0, subj: '', task: '', id: '', at: 0, ...(ls.get('timer') || {})};
const net = (n = Date.now()) => T.segs.reduce((a, x) => a + x.e - x.s, 0) + (T.from ? Math.max(0, n - T.from) : 0);
const live = () => !!(T.from || T.segs.length || T.used);
const sat = n => net(n) + (T.used || 0);
const phaseLen = () => T.mode === 'up' ? 0 : T.mode === 'exam' ? cfg().exam * 60 : (T.phase === 'break' ? (T.round && T.round % 4 === 0 ? cfg().long : cfg().brk) : cfg().focus) * 60;
function saveT() { T = {...T, at: Date.now()}; ls.set('timer', T); patch('state', 'timer', T); paintT(); ambient(); piano(); }
/* 재는 중에 앱을 다시 열면 전체 화면과 화면 켜 두기를 되살린다. 소리는 처음 손댈 때 켜진다 */
let backAt = false;
function reopen() { if (backAt || !begun || !T.from && !resting()) return; backAt = true; awake(true); if (!full && view === 'today' && !sheet.open) setFull(true); }
document.addEventListener('pointerdown', () => { hush(); if (T.from && (!ac || ac.state !== 'running')) { sound(); ambient(); piano(); } }, true);
function adopt() { const r = S.state.timer; if (r && r.at > T.at) { T = {...T, ...r}; ls.set('timer', T); paintT(); if (mode === 'db') setTimeout(reopen); } }

let ac;
function sound() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {} }
function ring() {
  if (!cfg().sound || !ac) return;
  try { [0, .35, .7, 1.4, 1.75, 2.1].forEach(t => { const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + t; o.frequency.value = 880; g.gain.setValueAtTime(.0001, s); g.gain.exponentialRampToValueAtTime(.4, s + .02); g.gain.exponentialRampToValueAtTime(.0001, s + .28); o.connect(g).connect(ac.destination); o.start(s); o.stop(s + .3); }); } catch {}
  try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch {}
}
let lock; async function awake(on) { try { if (on && !lock) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => lock = null; } else if (!on && lock) { lock.release(); lock = null; } } catch { lock = null; } }

function startT(task) {
  sound(); fin = null;
  if (task) {
    if (T.phase === 'break') clearT();
        if (live() && T.task !== task) switchT(task); else T = {...T, task, subj: S.tasks[task] && S.tasks[task].sj || T.subj};
  }
  if (T.from) return;
  if (!live()) T = {...T, id: nid(), len: phaseLen(), round: dayOf(T.at) === today() ? T.round : 0};
  T = {...T, from: Date.now(), since: Date.now(), rest: 0}; saveT(); awake(true); render();
}
/* 시계를 멈추지 않고 다른 할 일로 넘어간다. 지금까지의 시간은 앞의 할 일에 기록한다 */
function switchT(task, sj) {
  const now = Date.now(), x = {...T, segs: T.from ? [...T.segs, {s: T.from, e: now}] : T.segs}, ms = x.segs.reduce((a, g) => a + g.e - g.s, 0);
  if (ms >= 30000) { record(x); T = {...T, used: (T.used || 0) + ms, segs: [], from: T.from ? now : 0, id: nid()}; }
  T = {...T, task, subj: sj !== undefined ? sj : S.tasks[task] && S.tasks[task].sj || T.subj}; saveT(); render();
}
function pauseT() { if (!T.from) return; T = {...T, segs: [...T.segs, {s: T.from, e: Date.now()}], from: 0, hold: Date.now(), rest: 0}; saveT(); awake(false); render(); }
/* 브라우저 전체 화면. 브라우저는 누르는 동작이 있을 때만 허락하므로, 처음 누를 때 함께 켠다 */
const HOME = 'https://claude.ai/artifact/8KFCha2Pw2wua5zXsc7rxc';
let fsBy = '', fsAt = 0, fsTried = false;
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
function fsOn(by, ask) {
  const el = document.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen, no = () => { fsBy = ''; noFs(true); if (ask) fsHelp(); };
  if (APP || fsEl() || Date.now() - fsAt < 900) return;
  if (!f) return no();
  fsAt = Date.now(); fsBy = by;
  try { const p = f.call(el, {navigationUI: 'hide'}); if (p && p.then) p.then(null, no); else setTimeout(() => { if (!fsEl()) no(); }, 700); } catch { no(); }
}
function fsOff() { fsBy = ''; fsAt = 0; try { const p = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen(); if (p && p.catch) p.catch(() => {}); } catch {} }
function fsHelp() {
  const app = homeApp();
  open(`<h2>${app ? '홈 화면 앱에서는 막혀 있어요' : '여기서는 전체 화면이 막혀 있어요'}</h2><p>${app ? '아이패드는 홈 화면 아이콘으로 연 페이지에 전체 화면을 허락하지 않아요. 아이콘 대신 <b>사파리 앱을 직접 열고</b> 아래 주소를 붙여 넣은 뒤, 전체 화면 버튼을 눌러 보세요.' : '클로드 앱 안에서 보고 있거나, 이 브라우저가 전체 화면을 지원하지 않는 경우예요. 아이패드나 컴퓨터의 사파리·크롬에서 아래 주소를 열고 다시 눌러 주세요.'}</p><p class="soft">타이머는 여기서도 위쪽 막대와 색이 이어져 보이게 해 두었어요.</p><label class="f" for="hl">주소<input id="hl" readonly value="${SOLO ? location.href.split('#')[0] : HOME}"></label><div class="foot"><button type="button" class="btn main grow" data-a="copyurl">주소 복사</button><button type="button" class="btn bare" data-a="close">닫기</button></div>`, () => {});
}
const noFs = on => { document.documentElement.classList.toggle('nofs', on); ls.set('nofs', on ? 1 : 0); };
function fsSeen() { const on = !!fsEl(); document.documentElement.classList.toggle('fs', on); if (on) noFs(false); else fsBy = ''; $('fsb').innerHTML = `${ic(on ? 'min' : 'max')}<span>${on ? '전체 화면 끄기' : '전체 화면'}</span>`; thumbs(true); }
['fullscreenchange', 'webkitfullscreenchange'].forEach(n => document.addEventListener(n, fsSeen));
document.addEventListener('click', e => {
  if (fsTried || e.target.closest('input,textarea,select,label,[data-a=fs],[data-a=settings],dialog')) return;
  fsTried = true; if (cfg().fs) fsOn('app');
}, true);

/* 전체 화면: 타이머 카드 자리에서 펼쳐지고, 닫으면 그 자리로 돌아간다 */
let ft;
const box = () => { const b = $('timer').getBoundingClientRect(), W = innerWidth, H = innerHeight, ok = b.width && b.bottom > 0 && b.top < H; return ok ? `inset(${clamp(b.top, 0, H)}px ${clamp(W - b.right, 0, W)}px ${clamp(H - b.bottom, 0, H)}px ${clamp(b.left, 0, W)}px round 28px)` : `inset(${H * .4}px ${W * .4}px ${H * .4}px ${W * .4}px round 28px)`; };
function setFull(on) {
  if (on === full) return; full = on; clearTimeout(ft); clearTimeout(idle); seen = -1; cue = '';
  if (!on) { heard = false; piano(); fin = null; if (pane) { pane = ''; $('fpane').hidden = true; } $('full').classList.remove('calm'); }
  const f = $('full'), d = document; if (f.getAnimations) f.getAnimations().forEach(a => a.cancel());
  d.body.classList.toggle('full', on); d.querySelector('.app').inert = on;
  if (on) fsOn('timer'); else if (fsBy === 'timer') fsOff();
  if (on) {
    f.hidden = false; Flow.now(); DN.fdig.reset(1); DN.fsec.reset(1); DN.fpct.reset(1); DN.bead.reset(); renderFull(); paintT(); poke();
    move(f, [{clipPath: box(), opacity: 0}, {opacity: 1, offset: .3}, {clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1}], 760);
    ['.ftop', '.fmid', '.fbot'].forEach((q, i) => i !== 1 && move(f.querySelector(q), [{opacity: 0, transform: `translateY(${i ? 22 : -14}px)`}, {opacity: 1, transform: 'none'}], 620, {delay: 180 + i * 70, fill: 'backwards'}));
    const b = f.querySelector('.fbot .main'); if (b) b.focus({preventScroll: true});
  } else {
    const a = move(f, [{clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1}, {opacity: 1, offset: .55}, {clipPath: box(), opacity: 0}], 480, {fill: 'forwards'});
    ft = setTimeout(() => { f.hidden = true; if (a) a.cancel(); }, a ? 470 : 0);
    const b = $('ctl').querySelector('.main'); if (b) b.focus({preventScroll: true});
  }
}
const mBtn = `<button class="ico mb" data-a="music" aria-label="음악과 소리">${ic('note')}</button>`;
const restB = () => T.mode === 'up' ? `<button class="btn rs" data-a="rest" aria-label="${cfg().brk}분 쉬기">${ic('cup')}<span>쉬기</span></button>` : '';
const ctlHtml = () => T.phase === 'break' ? `<button class="btn main" data-a="skip" data-k="go">쉬기 끝내고 집중</button><button class="btn" data-a="stop">그만하기</button>`
  : T.from ? `<button class="btn main" data-a="pause" data-k="go">잠깐 멈춤</button><button class="btn" data-a="stop">끝내기</button><button class="btn" data-a="focus">크게</button>`
  : live() ? `<button class="btn main" data-a="start" data-k="go">이어서</button><button class="btn" data-a="stop">끝내기</button>`
  : `<button class="btn main" data-a="start" data-k="go">공부 시작</button>${mBtn}`;
const fctlHtml = () => {
  const more = T.mode !== 'up' && live() ? '<button class="btn" data-a="more">5분 더</button>' : '';
  if (fin) { const t = S.tasks[fin.task]; return `${t && !t.done ? '<button class="btn" data-a="findone">할 일 완료</button>' : ''}<button class="btn main" data-a="focus" data-k="go">닫기</button>${fin.back ? '<button class="btn" data-a="backt">이어서</button>' : ''}${fin.d ? `<button class="btn" data-a="ses" data-d="${fin.d}" data-id="${esc(fin.id)}"${fin.long ? ' data-long="1"' : ''}>시간 고치기</button>` : ''}`; }
  if (T.phase === 'break') return `<button class="btn main" data-a="skip" data-k="go">쉬기 끝내고 집중</button>${more}<button class="btn" data-a="stop">그만하기</button>`;
  if (resting()) return '<button class="btn main" data-a="start" data-k="go">쉬기 끝내고 집중</button><button class="btn" data-a="restm">5분 더</button><button class="btn" data-a="stop">끝내기</button>';
  if (!live()) return `<button class="btn main" data-a="start" data-k="go">${ic('play')}공부 시작</button><button class="btn" data-a="focus">닫기</button>`;
  return `<button class="ico" data-a="fopen" data-p="jot" aria-label="틀린 문제나 딴생각 적어 두기">${ic('pen')}</button><button class="btn main" data-a="${T.from ? 'pause' : 'start'}" data-k="go">${ic(T.from ? 'pause' : 'play')}${T.from ? '잠깐 멈춤' : '이어서'}</button>${more}${restB()}<button class="btn" data-a="stop">끝내기</button>`;
};
const nowName = () => { const t = S.tasks[T.task], s = subj(T.subj); return t ? t.t : s ? s.n : ''; };
/* 스톱워치에서 정한 만큼만 쉰다. 공부 시간은 멈춰 있고, 쉬는 시간만 거꾸로 센다 */
const resting = () => !T.from && T.rest > 0 && live();
function restT(min) { sound(); hush(); const now = Date.now(); T = {...T, segs: T.from ? [...T.segs, {s: T.from, e: now}] : T.segs, from: 0, hold: now, rest: (resting() ? T.rest : now) + min * 6e4}; saveT(); awake(true); setFull(true); poke(); render(); }
const badgeTxt = () => T.phase === 'break' || resting() ? '쉬는 시간' : T.from ? '재는 중' : live() ? '멈춤' : '준비';
const SKY = {dusk: ['노을', '#6a7b96,#4a2150 50%,#7e3c58'], sea: ['바다', '#4a86a6,#12263f 55%,#2a7f8e'], wood: ['숲', '#688468,#16302c 55%,#6d6a48'], night: ['밤', '#1e2232,#070709 60%']};
const AMB = {rain: '빗소리', wave: '파도', soft: '잔잔한 소음'};
function renderFull() {
  const f = $('full'), c = cfg(), rs = resting(), brk = T.phase === 'break' || rs, id = fin ? fin.task : T.task, t = S.tasks[id];
  f.dataset.sky = SKY[c.sky] ? c.sky : 'dusk';
  for (const [k, v] of [['brk2', brk], ['run', !!T.from || rs], ['hold', live() && !T.from && !fin && !rs], ['fin', !!fin], ['paned', ['pick', 'set', 'music'].includes(pane)]]) f.classList.toggle(k, v);
  const nm = fin ? (t ? t.t : (subj(fin.subj) || {}).n || '공부') : brk ? '쉬는 시간' : nowName() || (live() ? '과목 없이 공부 중' : '공부');
  fill($('fnow'), esc(nm)); $('fck').hidden = !t || t.done || brk || !!fin || !live(); $('fwhat').disabled = brk || !!fin && !fin.d;
  fill($('fctl'), fctlHtml()); $('fctl').hidden = pane === 'jot'; $('fjotf').hidden = pane !== 'jot';
  const P = $('fpane'); if (['pick', 'set', 'music'].includes(pane)) { { const typing = P.contains(document.activeElement) && document.activeElement.id === 'amq'; if (!typing) fill(P, pane === 'pick' ? pickHtml() : pane === 'music' ? musicHtml() : setHtml()); } }
}
const paneHd = t => `<div class="hd"><h2>${t}</h2><button class="ico" data-a="fopen" data-p="" aria-label="닫기">${ic('x')}</button></div>`;
function pickHtml() {
  const td = today(), rank = t => t.d === td || carried(t, td) ? 0 : t.d ? 1 : 2, now = fin ? {task: fin.task, subj: fin.subj} : T, l = all().filter(t => fin && t.id === fin.task || !t.done && (!t.d || t.d <= td)).sort((a, b) => rank(a) - rank(b) || order(a, b));
  return paneHd(fin ? '무엇을 공부했나요?' : '무엇을 할까요?') + `<div>${l.length ? l.map(t => { const sp = spent(t.id) / 60; return `<button class="pk" data-a="fpick" data-id="${esc(t.id)}" data-k="k${esc(t.id)}" aria-pressed="${now.task === t.id}"><i class="dot" style="${scol(t)}"></i><span class="grow"><b>${esc(t.t)}</b><small>${[t.sj && esc(sname(t)), sp >= 1 ? `${hm(sp)}${t.m ? ' / ' + hm(t.m) : ' 했어요'}` : t.m ? hm(t.m) : '', !t.d ? '날짜 없음' : isLate(t, td) ? '밀린 일' : t.due ? '마감 ' + dday(t.due) : ''].filter(Boolean).join(' · ')}</small></span></button>`; }).join('') : '<p style="color:rgba(255,255,255,.8)">오늘 남은 할 일이 없어요.</p>'}</div>
  <div><h3 style="margin-bottom:9px">${fin ? '과목만 정하기' : '할 일 없이 과목만'}</h3><div class="row wrapx">${cfg().subj.map(s => `<button class="chip" data-a="fsub" data-id="${esc(s.id)}" data-k="j${esc(s.id)}" aria-pressed="${!now.task && now.subj === s.id}"><i class="dot" style="--c:var(--c${s.c})"></i>${esc(s.n)}</button>`).join('')}</div></div>${live() ? '<p style="color:rgba(255,255,255,.76);font-size:14px">바꿔도 시계는 멈추지 않아요. 지금까지의 시간은 앞의 할 일에 기록돼요.</p>' : ''}`;
}
function setHtml() {
  const c = cfg();
  return paneHd('배경') + `<div><h3 style="margin-bottom:9px">배경</h3><div class="sw">${Object.entries(SKY).map(([k, [n, g]]) => `<button data-a="fset" data-n="sky" data-v="${k}" data-k="w${k}" aria-pressed="${c.sky === k}"><i style="background:linear-gradient(140deg,${g})"></i>${n}</button>`).join('')}</div></div>
  <div><h3 style="margin-bottom:9px">배경 흐름</h3><div class="row wrapx">${[[0, '멈춤'], [.5, '천천히'], [1, '보통'], [2, '빠르게']].map(([v, n]) => `<button class="chip" data-a="fset" data-n="flow" data-v="${v}" data-k="fl${v}" aria-pressed="${+c.flow === v}">${n}</button>`).join('')}</div>${calm() ? '<p style="color:rgba(255,255,255,.76);font-size:14px;margin-top:9px">기기 설정에서 "동작 줄이기"가 켜져 있어 배경이 멈춰 있어요.</p>' : ''}</div>
  <div><h3 style="margin-bottom:9px">5초 뒤 버튼 숨기기</h3><div class="row"><button class="chip" data-a="fset" data-n="hide" data-v="1" data-k="h1" aria-pressed="${!!c.hide}">켜기</button><button class="chip" data-a="fset" data-n="hide" data-v="" data-k="h0" aria-pressed="${!c.hide}">끄기</button></div></div>`;
}
let jotK = 'w';
function paintJot() { fill($('jk'), [['w', '틀린 문제'], ['m', '딴생각']].map(([v, l]) => `<button type="button" data-a="jk" data-v="${v}" aria-pressed="${jotK === v}">${l}</button>`).join('')); $('fjot').placeholder = jotK === 'w' ? '42쪽 7번' : '떠오른 생각을 적고 계속하기'; $('fjotl').textContent = jotK === 'w' ? '틀린 문제 적기' : '딴생각 메모'; thumbs(); }
const say = m => { cue = m; cueAt = Date.now(); };
function paintFull(t, pt, p, rest, n, len) {
  const tall = innerWidth / innerHeight < .85 && t.split(':').length === 3, rs = resting(), hold = live() && !T.from && !fin && !rs, brk = T.phase === 'break', c = cfg();
  $('fsec').hidden = !tall; DN.fdig.set(tall ? t.slice(0, -3) : t, t); if (tall) DN.fsec.set(t.slice(-2));
  DN.fpct.set(pt); DN.bead.set(p / 100); const pv = Math.min(1, p / 100).toFixed(3); if ($('full').style.getPropertyValue('--p') !== pv) $('full').style.setProperty('--p', pv);
  fill($('ftime'), ampm(Date.now()));
  /* 지나온 지점을 짧게 알려 준다 */
  const tk = S.tasks[T.task], key = Math.floor(p / 25), hr = Math.floor(n / 3600), sp = tk ? (spent(T.task) + net() / 1000) / 60 : 0, over = tk && tk.m ? sp >= tk.m : false, now = {key: Math.min(4, key), hr, over, id: T.id, g: c.goal, task: T.task, run: !!T.from && !brk};
  if (seen && seen !== -1 && now.run && seen.run) {
    if (now.key > seen.key && now.g === seen.g) { say(['', '목표의 4분의 1을 왔어요', '절반까지 왔어요', '4분의 3을 왔어요', '오늘 목표를 채웠어요'][now.key]); DN.fdig.wave(); DN.bead.wave(); if (now.key === 4) { DN.fpct.wave(); ring(); } }
    else if (now.hr > seen.hr && T.mode === 'up') { say(`${now.hr}시간째 집중하고 있어요`); DN.fdig.wave(); }
    else if (now.over && !seen.over && now.task === seen.task) say(`예상한 ${hm(tk.m)}이 지났어요`);
  }
  seen = now;
  const a = cue && Date.now() - cueAt < 9000 && !hold && !fin ? cue : fin ? `오늘 모두 ${hm(Math.floor(todaySec() / 60))} 공부했어요` : rest > 0 ? `목표까지 ${hm(rest)}` : `목표 ${hm(c.goal)}을 채웠어요`;
  const b = fin ? (rest > 0 ? `목표 ${hm(c.goal)}까지 ${hm(rest)} 남음` : `목표 ${hm(c.goal)} 달성`) : rs ? `${ampm(T.rest)}에 쉬는 시간이 끝나요` : hold ? `멈춘 지 ${hms(Math.max(0, Math.floor((Date.now() - (T.hold || T.at)) / 1000)))}` : !T.from ? `목표 ${hm(c.goal)}` : T.mode !== 'up' || brk ? `${ampm(Date.now() + Math.max(0, len - n) * 1000)}에 ${brk ? '쉬는 시간이' : T.mode === 'exam' ? '시험이' : '이번 집중이'} 끝나요` : rest > 0 ? `쉬지 않으면 ${ampm(Date.now() + rest * 6e4)}에 채워요` : rest === 0 ? '지금부터는 덤이에요' : `목표보다 ${hm(-rest)} 더 했어요`;
  fill($('fi1'), a); fill($('fi2'), b);
  const rd = T.mode === 'pomo' && !fin ? `<i class="rd" aria-hidden="true">${[0, 1, 2, 3].map(i => `<i class="${i < (T.round % 4 || (brk && T.round ? 4 : 0)) ? 'on' : ''}"></i>`).join('')}</i>` : '';
  const nx = brk ? S.tasks[T.task] && !S.tasks[T.task].done ? S.tasks[T.task] : all().filter(x => !x.done && x.d && x.d <= today()).sort(order)[0] : null;
  fill($('fsub'), rd + (rs ? `지금까지 ${hm(sat() / 6e4)} 공부했어요` : fin ? fin.long ? '3시간 넘게 이어졌어요. 실제 시간이 맞나요?' : fin.d && !fin.subj && !fin.task ? '이번에 공부한 시간 · 눌러서 과목 정하기' : '이번에 공부한 시간' : brk ? nx ? `다음은 ${esc(nx.t)}` : `${T.round}번째 집중을 마쳤어요` : tk ? tk.m ? `이 할 일 ${hm(Math.floor(sp))} / ${hm(tk.m)}` : `이 할 일 ${hm(Math.floor(sp))}` : '눌러서 할 일 고르기'));
}
/* 손대지 않으면 버튼을 숨긴다 */
function poke() {
  const f = $('full'); f.classList.remove('calm'); clearTimeout(idle);
  if (full && T.from && !pane && !fin && cfg().hide) idle = setTimeout(() => { if (sheet.open) return poke(); if (full && T.from && !pane) { f.classList.add('calm'); if (f.contains(document.activeElement)) document.activeElement.blur(); } }, 5000);
}
let pt0;
function setPane(p) {
  const P = $('fpane'), was = pane; if (p === was) p = ''; pane = p; if (was === 'music' && p !== 'music' && heard) { heard = false; piano(); } clearTimeout(pt0); const low = innerWidth < 900 && innerHeight > innerWidth, off = {opacity: 0, transform: low ? 'translateY(60px)' : 'translateX(60px)'};
  if (['pick', 'set', 'music'].includes(p)) { P._h = ''; P.hidden = false; renderFull(); P.scrollTop = 0; if (P.getAnimations) P.getAnimations().forEach(a => a.cancel()); move(P, [off, {opacity: 1, transform: 'none'}], 460); }
  else { if (!P.hidden) { const a = move(P, [{opacity: 1, transform: 'none'}, off], 220, {fill: 'forwards', easing: 'ease-in'}); pt0 = setTimeout(() => { P.hidden = true; if (a) a.cancel(); }, a ? 210 : 0); } renderFull(); }
  if (p === 'jot') { paintJot(); move($('fjotf'), [{opacity: 0, transform: 'translateY(10px)'}, {opacity: 1, transform: 'none'}], 320); $('fjot').focus(); }
  poke();
}
$('full').addEventListener('scroll', () => { $('full').scrollLeft = $('full').scrollTop = 0; });
/* 버튼이 숨어 있을 때 처음 누르면 버튼만 나타난다. 보이지 않는 버튼이 눌리지 않게 그 한 번은 삼킨다 */
let woke = false;
$('full').addEventListener('pointerdown', () => { woke = $('full').classList.contains('calm'); poke(); }, true);
$('full').addEventListener('click', e => { if (woke) { woke = false; e.stopPropagation(); e.preventDefault(); } }, true); $('full').addEventListener('pointermove', e => { if (e.pointerType === 'mouse') poke(); }); $('full').addEventListener('focusin', poke);
$('full').addEventListener('click', e => { if (pane && !e.target.closest('[data-a],.pane,form')) setPane(''); });
document.addEventListener('keydown', e => {
  if (!full || sheet.open) return; poke();
  if (e.key === 'Escape') { if (pane) setPane(''); else setFull(false); }
  else if (e.key === ' ' && !e.target.closest('input,button,textarea') && live() && T.phase !== 'break' && !fin) { e.preventDefault(); T.from ? pauseT() : startT(); }
});

/* ---------- 피아노 ---------- */
let pl = null, heard = false, conv = null, mErr = '', cached = {}, playing = '', plErr = false;
/* 늘 들어 있는 노래: 공개 주소에는 잠긴 파일로만 두고, 코드를 넣은 기기에서 풀어 쓴다 */
let fixed = {}, locked = false;
const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
async function openPack(code) {
  const r = await fetch('songs.locked.json'); if (!r.ok) throw {code: 'none'}; const p = await r.json();
  const k = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)), 'AES-GCM', false, ['decrypt']);
  let t; try { t = await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes(p.iv)}, k, bytes(p.data)); } catch { throw {code: 'bad'}; }
  fixed = Object.fromEntries(Object.entries(JSON.parse(new TextDecoder().decode(t))).map(([id, x]) => [id, {...x, fix: 1}])); locked = false; cached = {};
}
async function readyPack() { if (!SOLO) return; const c = ls.get('songcode'); try { if (c) await openPack(c); else locked = (await fetch('songs.locked.json')).ok; } catch (e) { locked = !!(e && e.code === 'bad'); } render(); }
const songs = () => Object.entries({...S.songs, ...fixed}).map(([id, x]) => ({id, ...x})).sort((a, b) => (b.fix || 0) - (a.fix || 0) || a.c - b.c);
/* 따로 고르지 않았으면, 노래가 있을 때 저절로 차례대로 반복한다 */
const pnoOf = () => { const p = cfg().pno; return p === null || p === undefined ? (songs().length ? 'mine' : '') : p; };
const songNotes = x => cached[x.id] || (cached[x.id] = {id: x.id, notes: Piano.unpack(x.n), dur: x.dur});
const loud = v => Math.pow(v / 100, 1.5) * 3;
function nextSong() {
  const c = cfg(), l = songs();
  if (pnoOf() !== 'mine' || !l.length) return {...Piano.compose(Math.floor(Math.random() * 4e9)), id: 'auto'};
  const at = l.findIndex(x => x.id === playing), x = c.song && playing !== c.song && l.find(x => x.id === c.song) || l[(at + 1) % l.length]; return songNotes(x);
}
/* 시계가 가거나 미리 듣는 동안에만 연주한다 */
function piano() {
  const c = cfg(), kind = pnoOf(), on = ac && kind && (T.from || heard) && !(kind === 'mine' && !songs().length);
  try { if (navigator.audioSession) navigator.audioSession.type = on || am ? 'playback' : 'ambient'; } catch {}
  if (!on) { if (pl) pl.pause(); return; }
  if (!pl) { pl = new Piano.Player(ac); pl.onsong = x => { const was = playing; playing = x ? x.id : ''; if (pnoOf() === 'mine' && cfg().song && playing !== cfg().song && was) saveCfg({song: playing}); render(); }; }
  if (pl.kind !== kind) { pl.kind = kind; pl.skip(); }
  pl.play(nextSong, loud(c.pvol)).then(() => { if (plErr) { plErr = false; render(); } }, () => { plErr = true; render(); });
}
const CONV = {decode: '이 파일은 열 수 없어요. 애플 뮤직에서 저장한 곡은 잠겨 있어서 안 되고, mp3·m4a·wav 파일은 됩니다.', short: '8초보다 긴 곡을 골라 주세요.', long: '10분보다 짧은 곡을 골라 주세요.', silent: '소리에서 음을 찾지 못했어요. 다른 파일로 해 보세요.', load: '피아노로 바꾸는 프로그램을 내려받지 못했어요. 인터넷 연결을 확인해 주세요.'};
async function convertFile(f) {
  if (conv) return; sound(); mErr = ''; const ctl = new AbortController(); conv = {t: f.name.replace(/\.[^.]+$/, '').slice(0, 60) || '내 노래', p: 0, m: '', ctl}; render();
  try {
    const r = await Piano.convert(ac, f, (p, m) => { conv.p = p; conv.m = m; const b = $('cbar'); if (b) { b.style.width = p * 100 + '%'; $('cmsg').textContent = `${m} · ${Math.round(p * 100)}%`; } else render(); }, ctl.signal);
    const id = nid(); put('songs', id, {t: conv.t, n: Piano.pack(r.notes), dur: Math.round(r.dur * 10) / 10, bpm: Math.round(r.bpm), c: Date.now()});
    conv = null; playing = ''; heard = !!full; saveCfg({pno: 'mine', song: id}); if (pl) pl.skip(); piano(); toast('피아노 곡으로 바꿨어요');
  } catch (e) { if (!(e && e.code === 'cancelled')) { mErr = CONV[e && e.code] || '바꾸는 중에 문제가 생겼어요. 다른 파일로 해 보거나 앱을 새로 열어 주세요.'; if (!(e && e.code)) console.error('convert', e); } conv = null; }
  render();
}
const amUrl = t => 'https://music.apple.com/kr/search?term=' + encodeURIComponent(t);
function musicHtml() {
  const c = {...cfg(), pno: pnoOf()}, l = songs(), row = (n, v, name) => `<button class="chip" data-a="mset" data-n="${n}" data-v="${v}" data-k="${n}${v}" aria-pressed="${c[n] === v}">${name}</button>`;
  return paneHd('음악과 소리') + `<section><h3>피아노</h3><div class="row wrapx">${row('pno', '', '끄기') + row('pno', 'auto', '잔잔한 자동 연주') + row('pno', 'mine', '내 노래')}${c.pno ? `<button class="ico" data-a="mnext" aria-label="다음 곡">${ic('next')}</button>` : ''}</div>
  ${c.pno ? `<label style="display:grid;font-size:15px">크기<input type="range" id="fpvol" min="5" max="100" value="${c.pvol}"></label>` : ''}${plErr ? '<p class="err">피아노 소리를 내려받지 못했어요. 인터넷 연결을 확인해 주세요.</p>' : c.pno === 'auto' ? '<p>그때그때 새로 지어지는 곡이라 같은 곡이 반복되지 않아요.</p>' : c.pno === 'mine' && !l.length ? '<p>아직 바꾼 노래가 없어요. 아래에서 음악 파일을 골라 주세요.</p>' : c.pno === 'mine' ? `<p>${l.length > 1 ? `노래 ${l.length}곡을 차례대로 계속 반복해요.` : '이 노래를 계속 반복해요.'} 타이머를 켜면 저절로 시작돼요.</p>` : ''}</section>${locked ? `<section><h3>내 노래 열기</h3><p>노래 코드를 받았다면 한 번만 넣으세요. 계속 열려 있어요. 코드가 없어도 잔잔한 자동 연주와 내 음악 파일은 쓸 수 있어요.</p><form id="packf" class="row"><label class="sr" for="pcode">노래 코드</label><input id="pcode" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="노래 코드"><button class="btn main">열기</button></form>${packErr ? `<p class="err">${esc(packErr)}</p>` : ''}</section>` : ''}
  <section><h3>내 노래를 피아노로 바꾸기</h3>${l.map(x => `<div class="sg"><button class="pk" data-a="msong" data-id="${esc(x.id)}" data-k="s${esc(x.id)}" aria-pressed="${c.pno === 'mine' && (playing === x.id || !playing && c.song === x.id)}"><span class="grow"><b>${esc(x.t)}</b><small>${Math.floor(x.dur / 60)}분 ${Math.round(x.dur % 60)}초</small></span></button>${x.fix ? '' : `<button class="ico" data-a="mdel" data-id="${esc(x.id)}" aria-label="${esc(x.t)} 지우기">${ic('x')}</button>`}</div>`).join('')}
  ${conv ? `<div style="display:grid;gap:8px"><b style="font-weight:500">${esc(conv.t)}</b><div class="bar"><i id="cbar" style="width:${conv.p * 100}%"></i></div><div class="row"><p class="grow" id="cmsg">${esc(conv.m)} · ${Math.round(conv.p * 100)}%</p><button class="btn sm" data-a="mstop">멈추기</button></div></div>` : `<label class="btn up">${ic('note')}음악 파일 고르기<input type="file" id="mfile" accept="audio/*,video/mp4,video/quicktime,.mp3,.m4a,.wav,.aac,.flac" aria-label="피아노로 바꿀 음악 파일"></label>`}
  ${mErr ? `<p class="err">${esc(mErr)}</p>` : ''}<p>멜로디와 코드를 알아듣고 느린 피아노로 다시 편곡해요. 소리가 담긴 화면 녹화도 골라 볼 수 있어요. 파일은 이 기기에서만 처리되고, 만들어진 악보만 저장돼요.</p></section>
  <section><h3>애플 뮤직에서 피아노 버전 듣기</h3><form id="amf" class="row"><label class="sr" for="amq">노래 제목</label><input id="amq" autocomplete="off" placeholder="노래 제목이나 가수" value="${esc(amText)}"><a class="btn main" id="amgo" target="_blank" rel="noopener" data-a="amopen" href="${esc(amUrl((amText || '잔잔한') + ' 피아노'))}">찾기</a></form>
  <div class="row wrapx">${['잔잔한 피아노', '공부 피아노', '이루마'].map(t => `<a class="chip" style="text-decoration:none" target="_blank" rel="noopener" data-a="amopen" href="${esc(amUrl(t))}">${t}</a>`).join('')}</div>
  ${(c.am || []).map((x, i) => `<div class="sg"><a class="pk" style="text-decoration:none" target="_blank" rel="noopener" data-a="amopen" href="${esc(x.u)}"><span class="grow"><b>${esc(x.t)}</b><small>애플 뮤직에서 열기</small></span></a><button class="ico" data-a="amdel" data-i="${i}" aria-label="${esc(x.t)} 지우기">${ic('x')}</button></div>`).join('')}
  <form id="amadd" class="row"><label class="sr" for="amu">애플 뮤직 링크</label><input id="amu" autocomplete="off" placeholder="공유 링크를 붙여 넣어 저장"><button class="btn">저장</button></form>
  <p>애플 뮤직 앱에서 재생돼요. 음악을 튼 뒤 여기로 돌아오면 타이머와 함께 들을 수 있어요.</p></section>
  <section><h3>배경 소리</h3><div class="row wrapx">${row('amb', '', '끄기') + Object.entries(AMB).map(([k, n]) => row('amb', k, n)).join('')}</div>${c.amb ? `<label style="display:grid;font-size:15px">크기<input type="range" id="fvol" min="5" max="100" value="${c.vol}"></label>` : ''}</section>
  <p style="font-size:13px">피아노 녹음: Salamander Grand Piano, Alexander Holm (CC BY 3.0). 음 알아듣기: Basic Pitch, Spotify (Apache 2.0).</p>`;
}
let amText = '', packErr = '';

/* ---------- 배경 소리: 잡음을 걸러서 만든다 ---------- */
let am = null; const bufs = {};
function noise(kind) {
  if (bufs[kind]) return bufs[kind];
  const R = ac.sampleRate, n = R * 9, x = R, b = ac.createBuffer(2, n, R);
  for (let ch = 0; ch < 2; ch++) {
    const a = new Float32Array(n + x), d = b.getChannelData(ch); let l = 0, p = [0, 0, 0];
    for (let i = 0; i < a.length; i++) { const w = Math.random() * 2 - 1; if (kind === 'brown') { l = (l + .02 * w) / 1.02; a[i] = l * 3.2; } else { p[0] = .997 * p[0] + .029591 * w; p[1] = .985 * p[1] + .032534 * w; p[2] = .95 * p[2] + .048056 * w; a[i] = (p[0] + p[1] + p[2] + w * .05) * 1.1; } }
    if (kind === 'drops') { a.fill(0); for (let k = 0; k < 1500; k++) { const at = Math.floor(Math.random() * (a.length - 2400)), g = Math.pow(Math.random(), 3) * .5, fr = 1400 + Math.random() * 3600; for (let i = 0; i < 1400; i++) a[at + i] += g * Math.exp(-i / 190) * Math.sin(6.2832 * fr * i / R); } }
    for (let i = 0; i < n; i++) d[i] = i < x ? a[i] * Math.sqrt(i / x) + a[n + i] * Math.sqrt(1 - i / x) : a[i];
  }
  return bufs[kind] = b;
}
function makeAmb(ctx, k, out) {
  const src = (n, g, ...f) => { const s = ctx.createBufferSource(), a = ctx.createGain(); s.buffer = noise(n); s.loop = true; a.gain.value = g; let c = s; for (const [t, hz] of f) { const q = ctx.createBiquadFilter(); q.type = t; q.frequency.value = hz; c.connect(q); c = q; } c.connect(a).connect(out); s.start(0, Math.random() * 6); return [s, a]; };
  const lfo = (a, hz, depth) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = hz; g.gain.value = depth; o.connect(g).connect(a.gain); o.start(); return o; };
  if (k === 'rain') return [src('pink', .55, ['highpass', 420], ['lowpass', 7000])[0], src('drops', .5, ['lowpass', 6000])[0], src('brown', .22, ['lowpass', 320])[0]];
  if (k === 'wave') { const a = src('brown', .5, ['lowpass', 620]), b = src('pink', .2, ['highpass', 500], ['lowpass', 4200]); return [a[0], b[0], lfo(a[1], .085, .3), lfo(b[1], .085, .17), lfo(b[1], .137, .04)]; }
  return [src('brown', .75, ['lowpass', 480])[0]];
}
function ambient() {
  const c = cfg(), k = ac && T.from && AMB[c.amb] ? c.amb : '';
  try {
    if (am && am.k !== k) { const o = am; am = null; o.g.gain.setTargetAtTime(0, ac.currentTime, .35); setTimeout(() => { o.n.forEach(x => x.stop()); o.g.disconnect(); }, 1800); }
    if (k && !am) { const g = ac.createGain(); g.gain.value = 0; g.connect(ac.destination); am = {k, g, n: makeAmb(ac, k, g)}; }
    if (am) am.g.gain.setTargetAtTime(Math.pow(c.vol / 100, 1.6), ac.currentTime, .6);
  } catch (e) { am = null; }
}

const clearT = (o = {}) => { T = {...T, segs: [], from: 0, used: 0, rest: 0, phase: 'focus', ...o}; saveT(); };

/* 자정(또는 정한 시각)을 넘긴 기록은 날짜별로 나눠 저장 */
function byDay(segs) {
  const by = {};
  for (let {s, e} of segs) while (s < e) {
    const d = dayOf(s), stop = Math.min(e, Math.max(dayAt(addD(d, 1)), s + 1000)), b = by[d] || (by[d] = {s, e: stop, sec: 0, l: []});
    b.l.push([Math.round(s / 1000), Math.round(stop / 1000)]); b.e = stop; b.sec += (stop - s) / 1000; s = stop;
  }
  return by;
}
/* 자정을 넘긴 기록은 날마다 한 조각씩 같은 이름으로 들어 있다 */
const piecesOf = (d, id) => [-3, -2, -1, 0, 1, 2, 3].map(n => addD(d, n)).filter(k => S.days[k] && S.days[k].s && S.days[k].s[id]).map(k => ({d: k, ...S.days[k].s[id]}));
const goalOf = d => d !== today() && S.days[d] && S.days[d].g || cfg().goal;
function keepGoals(old) { const a = addD(today(), -112); for (const d in S.days) if (d >= a && d < today() && !S.days[d].g) patch('days', d, {g: old}); }
/* 기록 하나를 새 시작과 길이로 다시 적는다 */
function rewrite(id, old, start, sec, x) {
  old.forEach(p => patch('days', p.d, {s: {[id]: null}})); const by = byDay([{s: start, e: start + sec * 1000}]);
  for (const d in by) patch('days', d, {g: goalOf(d), s: {[id]: {...x, s: by[d].s, e: by[d].e, sec: Math.round(by[d].sec)}}});
  if (fin && fin.id === id) fin = {...fin, sec, d: Object.keys(by)[0], task: x.task, subj: x.sj, long: false, back: null};
  return Object.keys(by);
}
function record(x) {
  const by = byDay(x.segs), t = S.tasks[x.task], sj = subj(x.subj);
  for (const d in by) patch('days', d, {g: goalOf(d), s: {[x.id]: {s: by[d].s, e: by[d].e, sec: Math.round(by[d].sec), sj: x.subj || '', sn: sj ? sj.n : '', task: x.task || '', t: t ? t.t : '', m: x.mode, ...(by[d].l.length > 1 ? {l: by[d].l.slice(0, 200)} : {})}}});
  return Object.keys(by);
}
/* 실수로 끝냈을 때: 방금 적은 기록을 거두고 그 시간부터 이어서 잰다 */
function backT() {
  const b = fin && fin.back; if (!b) return; b.ds.forEach(d => patch('days', d, {s: {[b.x.id]: null}}));
  fin = null; sound(); T = {...b.x, from: Date.now(), since: Date.now(), hold: 0, rest: 0}; saveT(); awake(true); poke(); render(); toast('이어서 재고 있어요');
}
/* 마친 자리의 요약을 돌려준다. 기록할 것이 없으면 null */
function stopT(quiet) {
  const now = Date.now(), x = {...T, segs: T.from ? [...T.segs, {s: T.from, e: now}] : T.segs}, ms = x.segs.reduce((a, g) => a + g.e - g.s, 0), used = T.used || 0, sec = (ms + used) / 1000;
  const brk = T.phase === 'break'; clearT(); awake(false);
  if (brk) { render(); return null; }
  if (sec < 30) { toast('30초가 안 되어 기록하지 않았어요'); render(); return null; }
  const ds = ms >= (used ? 1000 : 30000) ? record(x) : [], t = S.tasks[x.task], out = {sec, task: x.task, subj: x.subj, d: ds[0], id: x.id, end: now, long: ds.length && x.segs.some(g => g.e - g.s > 3 * 36e5), back: ds.length ? {x: {...x, from: 0}, ds} : null}; render();
  if (quiet) return out;
  if (out.long) ACT.ses({d: ds[0], id: x.id, long: 1});
  else if (t && !t.done) toast(`${hm(sec / 60)} 기록했어요`, '할 일 완료', () => isW(t) ? askW(x.task) : check(x.task, true));
  else toast(`${hm(sec / 60)} 기록했어요`);
  return out;
}
/* 쉬는 시간이 끝났는데 손대지 않으면 1분마다 다섯 번까지 다시 알린다 */
let nagT = 0; const hush = () => { if (nagT && !T.from && !resting() && T.phase !== 'break') awake(false); clearInterval(nagT); nagT = 0; };
function nag() { hush(); let n = 0; nagT = setInterval(() => { if (T.from || resting() || ++n > 5) return hush(); ring(); toast('쉬는 시간이 끝났어요. 다시 시작할까요?'); }, 6e4); }
let minute = -1, nudged = '';
/* 한 번만 낮고 짧게 울린다 */
function chime() { if (!cfg().sound || !ac) return; try { const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime; o.frequency.value = 523; v.gain.setValueAtTime(.0001, t); v.gain.exponentialRampToValueAtTime(.12, t + .03); v.gain.exponentialRampToValueAtTime(.0001, t + 1.1); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + 1.2); } catch {} }
function tick() {
  /* 재는 동안 다른 숫자들도 1분마다 함께 올라간다 */
  const mi = T.from && T.phase === 'focus' ? Math.floor(todaySec() / 60) : -1; if (mi !== minute) { const up = minute >= 0 && mi >= 0; minute = mi; if (up) render(); }
  if (resting() && Date.now() >= T.rest) {
    const late = Date.now() - T.rest; T = {...T, rest: 0}; saveT();
    if (cfg().auto && late < 4000) { ring(); startT(); toast('쉬는 시간이 끝나 다시 재기 시작했어요'); } else { if (late < 6e4) ring(); nag(); if (full) poke(); toast('쉬는 시간이 끝났어요', '이어서', () => startT()); render(); }
  }
  /* 오래 이어서 공부하면 쉬자고 부드럽게 알린다 */
  if (T.from && T.mode === 'up' && T.phase === 'focus' && cfg().nudge > 0) { const k = Math.floor((Date.now() - (T.since || T.from)) / (cfg().nudge * 6e4)), id = (T.since || T.from) + ':' + k; if (nudged !== id) { const first = nudged === ''; nudged = id; if (k > 0 && !first) { chime(); if (full) poke(); toast(`${hm(k * cfg().nudge)} 이어서 공부했어요. 잠깐 쉴까요?`, `${cfg().brk}분 쉬기`, () => restT(cfg().brk)); } } }
  let hit = '';
  while (T.from && T.len && sat() >= T.len * 1000) {
    const end = T.from + (T.len * 1000 - (T.used || 0) - T.segs.reduce((a, x) => a + x.e - x.s, 0));
    const x = {...T, segs: [...T.segs, {s: T.from, e: end}]};
    if (T.phase === 'break') { const go = cfg().auto && Date.now() - end < 4000; T = {...T, phase: 'focus', segs: [], from: go ? end : 0, used: 0, id: nid()}; T.len = phaseLen(); hit = go ? '쉬는 시간이 끝나 다음 집중을 시작했어요' : '쉬는 시간이 끝났어요'; if (!go) nag(); }
    else {
      const ds = record(x);
      if (T.mode === 'pomo') { T = {...T, phase: 'break', round: T.round + 1, segs: [], from: end, used: 0, id: nid()}; T.len = phaseLen(); hit = `집중 ${hm(x.len / 60)} 완료. 쉬는 시간이에요`; }
      else { if (full) fin = {sec: x.len, task: x.task, subj: x.subj, end, d: ds[0], id: x.id}; T = {...T, segs: [], from: 0, used: 0}; hit = '시험 시간이 끝났어요. 답안 표시를 멈추세요'; }
    }
    saveT();
  }
  if (hit) { if (full) poke(); ring(); if (!T.from && !nagT) awake(false); toast(hit); render(); }
  paintT();
}
/* 목표 달성률: 초 단위로 세고 소수점 4자리까지 (반올림하지 않음) */
const pctOf = (sec, goal) => (Math.floor(Math.floor(sec) * 1e6 / (goal * 60)) / 1e4).toFixed(4) + '%';
let full = false, fin = null, pane = '', cue = '', cueAt = 0, seen = -1, idle = 0;
const hms = (s, long) => { const h = Math.floor(s / 3600); return (h || long ? h + ':' : '') + pad(Math.floor(s % 3600 / 60)) + ':' + pad(s % 60); };
const ampm = ts => { const d = new Date(ts), h = d.getHours(); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(d.getMinutes())}`; };
function paintT() { Flow.wake();
  const n = sat() / 1000, down = T.mode !== 'up', len = live() ? T.len : phaseLen(), c = cfg();
  const s = Math.max(0, down ? Math.ceil(len - n) : Math.floor(n)), t = resting() ? hms(Math.max(0, Math.ceil((T.rest - Date.now()) / 1000))) : hms(s, !down);
  const sec = todaySec(), m = sec / 60, p = m / c.goal * 100, pt = pctOf(sec, c.goal), w = Math.min(100, p).toFixed(2) + '%', rest = c.goal - Math.floor(m), on = down ? Math.floor(n / len * 12) : Math.min(12, Math.floor(p / 100 * 12));
  if (DN) { DN.dig.set(t); DN.pct.set(pt); if (full) paintFull(fin ? hms(Math.floor(fin.sec), true) : t, pt, p, rest, n, len); }
  fill($('dash'), '<i class="on"></i>'.repeat(clamp(on, 0, 12)) + '<i></i>'.repeat(clamp(12 - on, 0, 12)));
  fill($('tsum'), `오늘 ${hm(Math.floor(m))} 공부했어요`);
  fill($('gtxt'), rest > 0 ? `목표 ${hm(c.goal)}까지 ${hm(rest)} 남음` : `목표 ${hm(c.goal)}을 채웠어요`);
  fill($('gbadge'), p >= 100 ? '달성' : p >= 50 ? '절반 넘음' : p > 0 ? '진행 중' : '시작 전');
  if ($('gbar').style.width !== w) $('gbar').style.width = w;
  const lt = live() && S.tasks[T.task]; if (lt) { const x = part(lt, T.task, true); document.querySelectorAll('.livep').forEach(e => { if (e.textContent !== x.txt) { e.textContent = x.txt; e.closest('.pg').querySelector('.pl i').style.width = x.p + '%'; } }); }
}

/* ---------- 기록 계산 ---------- */
const sessions = d => { const x = S.days[d] && S.days[d].s || {}; return Object.keys(x).filter(k => x[k]).map(k => ({id: k, ...x[k]})).sort((a, b) => a.s - b.s); };
/* 재고 있는 시간도 실제로 흐른 날에 넣는다: 자정을 넘기면 넘긴 뒤의 시간만 오늘 것이다 */
const dayAt = d => { const x = toD(d); x.setHours(cfg().dayStart, 0, 0, 0); return +x; };
function liveSec(d) {
  if (T.phase !== 'focus' || !(T.from || T.segs.length) || d > today()) return 0;
  const l = T.from ? [...T.segs, {s: T.from, e: Math.max(T.from, Date.now())}] : T.segs; if (d < dayOf(l[0].s)) return 0;
  const a = dayAt(d), b = dayAt(addD(d, 1)); return l.reduce((n, x) => n + Math.max(0, Math.min(x.e, b) - Math.max(x.s, a)), 0) / 1000;
}
const daySec = d => sessions(d).reduce((a, x) => a + x.sec, 0) + liveSec(d);
const todaySec = () => daySec(today());
/* 정한 순간까지만 센 하루 합계: 지난주 이맘때와 견줄 때 쓴다 */
const daySecBy = (d, ts) => sessions(d).reduce((a, x) => a + (x.e <= ts ? x.sec : x.s >= ts ? 0 : x.sec * (ts - x.s) / Math.max(1, x.e - x.s)), 0);
/* 10분을 한 칸으로 그린 하루. 멈춘 시간은 비우고, 언제 멈췄는지 모르는 예전 기록은 옅게 칠한다 */
function tenMin(d) {
  const a = dayAt(d), cell = Array.from({length: 144}, () => ({}));
  const lay = (x, l, dim) => l.forEach(([s, e]) => { for (let i = Math.max(0, Math.floor((s - a) / 6e5)); i < 144 && a + i * 6e5 < e; i++) { const k = (x.sj || '') + (dim ? '~' : ''), ms = Math.min(e, a + (i + 1) * 6e5) - Math.max(s, a + i * 6e5); cell[i][k] = (cell[i][k] || 0) + ms; } });
  sessions(d).forEach(x => x.l ? lay(x, x.l.map(v => [v[0] * 1000, v[1] * 1000])) : lay(x, [[x.s, x.e]], x.sec * 1000 < (x.e - x.s) * .9 - 6e4));
  if (liveSec(d)) lay({sj: T.subj}, [...T.segs.map(x => [x.s, x.e]), ...(T.from ? [[T.from, Date.now()]] : [])]);
  const top = cell.map(c => { const k = Object.keys(c).sort((x, y) => c[y] - c[x])[0]; return k !== undefined && c[k] >= 18e4 ? k : null; }), on = top.map((k, i) => k === null ? -1 : i).filter(i => i >= 0); if (!on.length) return '';
  let h0 = Math.floor(on[0] / 6), h1 = Math.floor(on[on.length - 1] / 6); while (h1 - h0 < 5) { if (h1 < 23) h1++; else h0--; }
  let o = ''; for (let r = h0; r <= h1; r++) { const hr = (r + cfg().dayStart) % 24; o += `<div><b>${hr}</b>${[0, 1, 2, 3, 4, 5].map(i => { const k = top[r * 6 + i]; return k === null ? '<i></i>' : `<i class="on${k.endsWith('~') ? ' dim' : ''}" style="${scol({sj: k.replace('~', '')})}"></i>`; }).join('')}</div>`; }
  return `<div class="ten" role="img" aria-label="10분 시간표. ${ampm(a + on[0] * 6e5)}부터 ${ampm(a + (on[on.length - 1] + 1) * 6e5)} 사이에 ${hm(daySec(d) / 60)} 공부했어요">${o}</div>`;
}
let spentC = null;
const spent = id => { if (!spentC || spentC.k !== S.days) { const o = {}; for (const d in S.days) for (const x of sessions(d)) if (x.task) o[x.task] = (o[x.task] || 0) + x.sec; spentC = {k: S.days, o}; } return spentC.o[id] || 0; };
const all = () => Object.entries(S.tasks).map(([id, t]) => ({id, ...t}));
/* 손으로 정한 자리는 그날에만 통한다. 새로 중요 표시한 일은 맨 위, 새로 적은 일은 맨 아래에 온다 */
const pos = t => Number.isFinite(t.p) && (t.pd === (t.d || '') || t.pd === today() && t.d && t.d < t.pd) ? t.p : null;
const tier = t => pos(t) !== null ? 1 : t.star ? 0 : 2;
const order = (a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || tier(a) - tier(b) || (pos(a) ?? 0) - (pos(b) ?? 0) || (a.o || 0) - (b.o || 0);
const part = (t, id, now) => { const sp = (spent(id) + (now ? net() / 1000 : 0)) / 60, p = t.m ? Math.min(100, Math.floor(sp / t.m * 100)) : 0; return {p: t.done ? 100 : p, txt: t.done ? '끝냄' : now ? (T.from ? '재는 중' : '멈춤') + (t.m ? ` · ${p}%` : '') : sp >= 1 ? (t.m ? `${p}% 했어요` : `${hm(sp)} 공부함`) : '시작 전'}; };
const sname = x => { const s = subj(x.sj); return s ? s.n : x.sn || '과목 없음'; };
const scol = x => { const s = subj(x.sj); return s ? `--c:var(--c${s.c})` : ''; };

/* ---------- 할 일 ---------- */
const nextRep = t => { const b = t.d && t.d > today() ? t.d : today(); let d = t.d || today(); do d = addD(d, t.rep === 'weekly' ? 7 : 1); while (d <= b || (t.rep === 'weekday' && [0, 6].includes(wday(d)))); return d; };
/* 틀린 문제: 1일, 3일, 7일 뒤에 다시 나온다. 세 번 이어서 맞히면 끝나고, 또 틀리면 처음부터 다시 센다 */
const GAP = [1, 3, 7], isW = t => Number.isFinite(t && t.w), later_ = (id, t) => { const r = id.split('~')[0]; Object.keys(S.tasks).filter(x => x !== id && x.startsWith(r + '~') && S.tasks[x].d > t.d && !S.tasks[x].done).forEach(x => del('tasks', x)); };
const addW = (text, sj) => { const v = text.trim(), s = cfg().subj.find(s => v.startsWith(s.n + ' ')), k = nid(); put('tasks', k, mk({t: (s ? v.slice(s.n.length + 1).trim() : v).slice(0, 200), sj: s ? s.id : sj || '', d: addD(today(), 1), m: 10, w: 0, wn: 1})); return k; };
function askW(id) { const t = S.tasks[id]; open(`<h2>다시 풀어 보니 어땠나요?</h2><p><b>${esc(t.t)}</b></p><p class="soft">${t.sj ? esc(sname(t)) + ' · ' : ''}지금까지 ${t.wn || 1}번 틀렸어요</p><div class="two"><button type="button" class="btn main" style="min-height:58px;border-radius:29px" data-a="wres" data-id="${esc(id)}" data-n="1">맞혔어요</button><button type="button" class="btn" style="min-height:58px;border-radius:29px" data-a="wres" data-id="${esc(id)}" data-n="0">또 틀렸어요</button></div><div class="foot"><button type="button" class="btn bare grow" data-a="close">아직 안 풀었어요</button></div>`, () => {}); }
function endW(id, good) {
  const t = S.tasks[id]; if (!t) return; const last = good && t.w >= GAP.length - 1, d = addD(today(), good ? GAP[Math.min(t.w + 1, 2)] : 1), k = id.split('~')[0] + '~' + d;
  put('tasks', id, {...t, done: Date.now(), ...(last ? {wd: 1} : {}), ...(good ? {} : {wn: (t.wn || 1) + 1})}); if (!last) put('tasks', k, mk({t: t.t, sj: t.sj, m: t.m, note: t.note, goal: t.goal, d, w: good ? t.w + 1 : 0, wn: (t.wn || 1) + (good ? 0 : 1)}));
  if (T.task === id && !live()) { T = {...T, task: ''}; saveT(); }
  toast(last ? '세 번 이어서 맞혔어요. 이제 확실히 알아요!' : good ? `좋아요. ${nice(d)}에 한 번 더 풀어요` : '괜찮아요. 내일 다시 풀어요', '되돌리기', () => { put('tasks', id, t); if (!last) del('tasks', k); });
}
let wAll = false;
function renderWrong() {
  const l = all().filter(isW), on = l.filter(t => !t.done).sort((a, b) => (b.wn || 1) - (a.wn || 1) || (a.d < b.d ? -1 : 1)), ok = l.filter(t => t.wd).length;
  $('wsum').textContent = on.length || ok ? `다시 풀 문제 ${on.length}개${ok ? ` · 확실히 아는 문제 ${ok}개` : ''}` : '적어 두면 1일, 3일, 7일 뒤에 다시 나와요';
  fill($('wl'), on.slice(0, wAll ? 999 : 6).map(t => `<button class="ses" data-a="task" data-id="${esc(t.id)}" data-k="w${esc(t.id)}"><span class="num soft">${t.d <= today() ? '오늘' : nice(t.d)}</span><span><span class="row"><i class="dot" style="${scol(t)}"></i>${esc(t.t)}</span></span><b class="num${(t.wn || 1) > 1 ? ' hotx' : ''}">${t.wn || 1}번</b></button>`).join('') + (on.length > 6 ? `<button class="btn sm" data-a="wall" style="margin-top:8px">${wAll ? '접기' : `${on.length - 6}개 더 보기`}</button>` : ''));
}
function check(id, on) {
  const t = S.tasks[id]; if (!t) return;
  if (isW(t) && !on) later_(id, t);
  if (t.rep) {
    const r = id.split('~')[0];
    if (on) { const d = nextRep(t), k = r + '~' + d; if (!S.tasks[k]) put('tasks', k, {...t, d, done: 0}); }
    else { const k = Object.keys(S.tasks).filter(x => x !== id && x.startsWith(r + '~') && S.tasks[x].d > t.d && !S.tasks[x].done); k.forEach(x => del('tasks', x)); }
  }
  put('tasks', id, {...t, done: on ? Date.now() : 0});
  if (on && T.task === id && !live()) { T = {...T, task: ''}; saveT(); }
}
const mk = o => ({t: '', sj: '', d: '', due: '', m: 0, done: 0, star: 0, goal: '', rep: '', note: '', o: Date.now(), ...o});
/* ---------- 끌어서 옮기기 ---------- */
/* 손가락은 길게 눌러야 들리고(그 전에 움직이면 스크롤), 마우스는 누른 채 움직이면 들린다 */
let hand = null, handClick = 0;
/* 보이는 순서대로 자리를 정한다. 앞뒤 자리 사이에 끼워 넣을 수 있으면 옮긴 것 하나만 적는다 */
function arrange_(ids, id, day, extra) {
  const at = x => { const t = S.tasks[x]; return t && Number.isFinite(t.p) && t.pd === day ? t.p : null; }, i = ids.indexOf(id), a = i > 0 ? at(ids[i - 1]) : null, b = i < ids.length - 1 ? at(ids[i + 1]) : null, rest = ids.filter(x => x !== id), known = rest.every((x, k) => at(x) !== null && (!k || at(x) > at(rest[k - 1])));
  const n = a !== null && b !== null ? (a + b) / 2 : a !== null ? a + 1 : b !== null ? b - 1 : 0;
  if (known && (a === null || b === null || b - a > 1e-6)) put('tasks', id, {...S.tasks[id], ...extra, p: n, pd: day});
  else ids.forEach((x, k) => put('tasks', x, {...S.tasks[x], ...(x === id ? extra : {}), p: k, pd: day}));
}
const listOf = (t, td = today()) => { const day = carried(t, td) ? td : t.d || ''; return {day, ids: all().filter(x => !x.done && (day ? x.d === day || day === td && carried(x, td) : !x.d)).sort(order).map(x => x.id)}; };
/* 끌지 않고 한 칸씩 옮기기: 할 일 창의 단추와 Alt+화살표 */
function nudge(id, n) { const t = S.tasks[id]; if (!t || t.done) return false; const {day, ids} = listOf(t), i = ids.indexOf(id), j = clamp(i + n, 0, ids.length - 1); if (i === j) return false; ids.splice(i, 1); ids.splice(j, 0, id); arrange_(ids, id, day, {}); return true; }
function moveTo(id, d) { const t = S.tasks[id]; if (!t || t.d === d) return; put('tasks', id, {...t, d}); toast(d ? `${nice(d)}로 옮겼어요` : '날짜 없는 일로 옮겼어요', '되돌리기', () => put('tasks', id, t)); }
const rows = z => [...z.querySelectorAll('.task')].filter(x => x !== hand.ghost);
function lift() {
  const H = hand, el = H.el, b = el.getBoundingClientRect(); H.up = true; H.dx = H.x0 - b.left; H.dy = H.y0 - b.top; H.home = {z: el.parentNode, next: el.nextSibling}; clearTimeout(H.t);
  const c = H.ghost = el.cloneNode(true); c.classList.add('ghost'); c.removeAttribute('data-fk'); c.setAttribute('aria-hidden', 'true'); c.querySelectorAll('[data-k]').forEach(x => x.removeAttribute('data-k')); c.style.width = b.width + 'px'; c.style.height = b.height + 'px'; H.box.append(c); el.classList.add('gap'); document.body.classList.add('dragging');
  try { navigator.vibrate && navigator.vibrate(12); } catch {} getSelection && getSelection().removeAllRanges(); H.raf = requestAnimationFrame(carry);
}
/* 움직인 자리에 맞춰 빈칸을 옮기고, 화면 끝에 닿으면 천천히 넘긴다 */
function carry() {
  const H = hand; if (!H || !H.up) return; H.raf = requestAnimationFrame(carry);
  const low = innerHeight - (innerWidth < 700 ? 104 : 24), edge = 74, v = H.y < edge ? H.y - edge : H.y > low - edge ? H.y - low + edge : 0; if (v) scrollBy(0, clamp(v * .22, -15, 15));
  const under = document.elementFromPoint(clamp(H.x, 1, innerWidth - 2), clamp(H.y, 1, innerHeight - 2)), day = under && under.closest('#strip [data-a=day],.cd[data-d]'), turn = under && under.closest('#strip [data-a=wk],#v-cal [data-a=cmon]');
  if (day !== H.day) { if (H.day) H.day.classList.remove('drop'); H.day = day; if (day) day.classList.add('drop'); }
  /* 날짜 위에서는 작아져 손가락 아래로 비켜, 어느 날에 놓이는지 보이게 한다 */
  const w = H.ghost.offsetWidth, mini = !!(day || turn); H.ghost.classList.toggle('mini', mini);
  H.ghost.style.transform = mini ? `translate(${clamp(H.x - w * .24, 8, innerWidth - w * .48 - 8)}px,${H.y + (H.mouse ? 26 : 40)}px) scale(.48)` : `translate(${H.x - H.dx}px,${H.y - H.dy}px)`;
  if (turn) { if (!H.turn) H.turn = Date.now(); else if (Date.now() - H.turn > 650) { H.turn = Date.now(); ACT[turn.dataset.a](turn.dataset); } } else H.turn = 0;
  if (day || turn) { if (H.el.parentNode !== H.home.z || H.el.nextSibling !== H.home.next) slip(() => H.home.z.insertBefore(H.el, H.home.next && H.home.next.parentNode === H.home.z ? H.home.next : null)); return; }
  const z = [...H.box.querySelectorAll('[data-z]')].filter(x => x.dataset.z !== 'late').find(x => { const b = x.getBoundingClientRect(); return H.x > b.left - 40 && H.x < b.right + 40 && H.y >= b.top - 12 && H.y <= b.bottom + 12; }); if (!z) return;
  const mid = H.y - H.dy + H.ghost.offsetHeight / 2, l = rows(z).filter(x => x !== H.el && !x.classList.contains('done')), zt = z.getBoundingClientRect().top - z.offsetTop, next = l.find(x => mid < zt + x.offsetTop + x.offsetHeight / 2) || rows(z).find(x => x !== H.el && x.classList.contains('done')) || null;
  if (H.el.parentNode === z && (H.el.nextElementSibling === next || !next && !H.el.nextElementSibling)) return;
  slip(() => z.insertBefore(H.el, next));
}
function slip(f) { const l = rows(hand.box).filter(x => x !== hand.el), was = l.map(x => x.getBoundingClientRect().top); f(); l.forEach((x, i) => { const d = was[i] - x.getBoundingClientRect().top; if (Math.abs(d) > 1) move(x, [{transform: `translateY(${d}px)`}, {transform: 'none'}], 240); }); }
function letGo(keep) {
  const H = hand; if (!H) return; clearTimeout(H.t); if (!H.up) { hand = null; return; }
  cancelAnimationFrame(H.raf); handClick = Date.now(); if (H.day) H.day.classList.remove('drop'); document.body.classList.remove('dragging'); const id = H.el.dataset.fk, z = H.el.parentNode, t = S.tasks[id];
  if (!keep || H.day || H.turn) H.home.z.insertBefore(H.el, H.home.next && H.home.next.parentNode === H.home.z ? H.home.next : null);
  const b = (keep && H.day || H.el).getBoundingClientRect(), a = move(H.ghost, [{transform: H.ghost.style.transform, opacity: 1}, keep && H.day ? {transform: `translate(${b.left + b.width / 2 - H.ghost.offsetWidth * .05}px,${b.top + b.height / 2}px) scale(.1)`, opacity: 0} : {transform: `translate(${b.left}px,${b.top}px)`, opacity: 1}], 190, {fill: 'forwards'}), end = () => { H.ghost.remove(); H.el.classList.remove('gap'); if (hand === H) hand = null; H.box._h = ''; render(); };
  if (keep && t) {
    if (H.day) moveTo(id, H.day.dataset.d);
    else if (!H.turn && (z !== H.home.z || H.el.nextSibling !== H.home.next)) {
      const day = z.dataset.d, d = z.dataset.z === 'none' ? '' : day === today() && carried(t, day) ? t.d : day, ids = rows(z).filter(x => !x.classList.contains('done')).map(x => x.dataset.fk).filter(x => S.tasks[x]);
      arrange_(ids, id, day, {d}); if (d !== t.d) toast(d ? `${nice(d)}로 옮겼어요` : '날짜 없는 일로 옮겼어요', '되돌리기', () => put('tasks', id, t));
    }
    ls.set('dragged', 1);
  }
  if (a) { a.onfinish = end; setTimeout(() => { if (H.ghost.isConnected) end(); }, 400); } else end();
}
for (const box of ['list', 'clist'].map($)) {
  box.addEventListener('pointerdown', e => {
    if (hand || e.button || !e.isPrimary) return; const el = e.target.closest('.task'); if (!el || el.classList.contains('done') || e.target.closest('.ck,[data-a=play]')) return;
    hand = {el, box, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, id: e.pointerId, mouse: e.pointerType === 'mouse'}; if (!hand.mouse) hand.t = setTimeout(() => { if (hand && !hand.up && hand.el.isConnected) lift(); else hand = null; }, 340);
  });
  /* 들고 있는 동안에는 화면이 따라 움직이지 않게 막는다 */
  box.addEventListener('touchmove', e => { if (hand && hand.up && e.cancelable) e.preventDefault(); }, {passive: false});
  box.addEventListener('contextmenu', e => { if (e.target.closest('.task') && hand && !hand.mouse) e.preventDefault(); });
  box.addEventListener('keydown', e => { if (!e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return; const b = e.target.closest('.task'); if (!b) return; e.preventDefault(); nudge(b.dataset.fk, e.key === 'ArrowUp' ? -1 : 1); });
}
document.addEventListener('pointermove', e => { const H = hand; if (!H || e.pointerId !== H.id) return; H.x = e.clientX; H.y = e.clientY; if (!H.up && Math.hypot(H.x - H.x0, H.y - H.y0) > (H.mouse ? 6 : 9)) { if (H.mouse && H.el.isConnected) lift(); else letGo(false); } });
document.addEventListener('pointerup', e => { if (hand && e.pointerId === hand.id) letGo(true); });
document.addEventListener('pointercancel', e => { if (hand && e.pointerId === hand.id) letGo(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && hand && hand.up) { e.preventDefault(); e.stopPropagation(); letGo(false); } }, true);
addEventListener('blur', () => letGo(false));
document.addEventListener('click', e => { if (Date.now() - handClick < 350 && e.target.closest('.task,#strip,.cd')) { e.preventDefault(); e.stopPropagation(); } handClick = 0; }, true);

/* 한 줄에서 날짜, 시간, 과목, 반복을 알아듣는다. 날짜 뒤에 '까지'가 붙으면 마감일이 된다 */
let plainAdd = false;
function parse(raw) {
  let d = '', due = '', m = 0, sj = '', rep = '', wq = false; const keep = [], td = today(); raw = raw.trim();
  const put_ = (x, till) => { if (till) due = x; else d = x; };
  const near = (mo, da) => { const y = +td.slice(0, 4); let s = `${y}-${pad(mo)}-${pad(da)}`; if (!isDay(s)) return ''; if (gap(td, s) < -180) s = `${y + 1}-${pad(mo)}-${pad(da)}`; return isDay(s) ? s : ''; };
  const W = raw.replace(/(\d{1,2})월\s*(\d{1,2})일/g, '$1월$2일').replace(/(이번|다음|다다음)\s*주/g, '$1주').replace(/(\d+)\s*일\s*(뒤|후)/g, '$1일뒤').replace(/내일\s*모레/g, '내일모레').split(/\s+/), wd = '일월화수목금토';
  if (!plainAdd) for (let i = 0; i < W.length; i++) {
    const w = W[i], nx = W[i + 1] || ''; let x, y;
    if (!i && /^(오답|틀린문제|틀림)$/.test(w) && W.length > 1) wq = true;
    else if (x = w.match(/^(오늘|내일|모레|내일모레|글피)(까지)?$/)) put_(addD(td, {오늘: 0, 내일: 1, 모레: 2, 내일모레: 2, 글피: 3}[x[1]]), x[2]);
    else if (x = w.match(/^(\d{1,3})일뒤(까지)?$/)) put_(addD(td, +x[1]), x[2]);
    else if ((x = w.match(/^(\d{1,2})월(\d{1,2})일(까지)?$/)) && (y = near(+x[1], +x[2]))) put_(y, x[3]);
    /* 3/4처럼 적은 것은 분수일 수도 있다: 멀리 있는 날이고 문장 가운데에 있으면 그대로 둔다 */
    else if ((x = w.match(/^(\d{1,2})\/(\d{1,2})(까지)?$/)) && (y = near(+x[1], +x[2])) && (x[3] || !/^(풀|정도|분량|만|남|읽|외우)/.test(nx) && (i === 0 || i === W.length - 1 || gap(td, y) <= 45))) put_(y, x[3]);
    else if ((x = w.match(/^(이번주|다음주|다다음주)$/)) && (y = nx.match(/^([일월화수목금토])요일(까지)?$/))) { put_(addD(monday(td), {이번주: 0, 다음주: 7, 다다음주: 14}[x[1]] + (wd.indexOf(y[1]) + 6) % 7), y[2]); i++; }
    else if (x = w.match(/^(다음주|다다음주)(까지)?$/)) put_(addD(td, x[1] === '다음주' ? 7 : 14), x[2]);
    else if (w === '매주' && (y = nx.match(/^([일월화수목금토])요일$/))) { rep = 'weekly'; d = addD(td, (wd.indexOf(y[1]) - wday(td) + 7) % 7); i++; }
    else if (/^(매일|평일|매주)$/.test(w) && W.length > 1) rep = {매일: 'daily', 평일: 'weekday', 매주: 'weekly'}[w];
    else if (x = w.match(/^([일월화수목금토])요일(까지)?$/)) put_(addD(td, (wd.indexOf(x[1]) - wday(td) + 7) % 7), x[2]);
    else if (/^\d{1,2}시$/.test(w) && /^\d{1,2}분$/.test(nx)) { keep.push(w, nx); i++; } /* 7시 30분은 걸리는 시간이 아니라 시각이다 */
    else if (x = w.match(/^(\d{1,2}(?:\.\d)?)시간(반|(\d{1,2})분)?(동안)?$/)) { m += Math.round(x[1] * 60) + (x[2] === '반' ? 30 : +(x[3] || 0)); if (!x[2] && nx === '반') { m += 30; i++; } }
    else if (x = w.match(/^(\d{1,3})분(간|동안)?$/)) m += +x[1];
    else keep.push(w);
  } else keep.push(raw);
  const s = cfg().subj.find(s => s.n === keep[0]); if (s) { sj = s.id; if (keep.length > 1) keep.shift(); }
  if (wq && !d) d = addD(td, 1);
  if (!d) d = due && due < sel ? due : sel; if (rep === 'weekday') while ([0, 6].includes(wday(d))) d = addD(d, 1);
  return {t: keep.join(' ') || raw, d, due, rep, m: clamp(m, 0, 1440) || (wq ? 10 : 0), sj, wq};
}

/* 마감이 남은 일은 밀린 것이 아니라 오늘 이어서 할 일이다 */
const carried = (t, td) => !t.done && t.d && t.d < td && t.due && t.due >= td, isLate = (t, td) => !t.done && t.d && t.d < td && !carried(t, td);
/* 못 끝낸 반복 할 일은 가장 가까운 차례로 옮긴다. 지나간 차례를 밀린 일로 쌓지 않는다 */
function rollReps() {
  const td = today(); if (!loaded.tasks) return;
  for (const t of all()) { if (!t.rep || t.done || !t.d || t.d >= td) continue; let d = td; while (d > t.d && !falls(t, d)) d = addD(d, -1); if (d > t.d) { if (all().some(x => x.id !== t.id && x.id.split('~')[0] === t.id.split('~')[0] && x.d === d)) del('tasks', t.id); else put('tasks', t.id, {...S.tasks[t.id], d}); } }
}
let lateOpen = false;
let sel = '', wk = '', last = '', lw = '', ld = '';
function taskRow(t) {
  const sp = spent(t.id) / 60, g = S.goals[t.goal], now = live() && T.task === t.id && T.phase === 'focus', bits = [];
  if (t.sj) bits.push(`<span><i class="dot" style="${scol(t)}"></i>${esc(sname(t))}</span>`);
  if (t.m || sp >= 1) bits.push(`<span class="num">${sp >= 1 ? `${hm(sp)}${t.m ? ' / ' + hm(t.m) : ''}` : hm(t.m)}</span>`);
  if (isW(t)) bits.push(`<span class="hotx">다시 풀기 ${t.w + 1}/3</span>`);
  if (t.due) bits.push(`<span${!t.done && t.due <= addD(today(), 1) ? ' class="hotx"' : ''}>마감 ${dday(t.due)}</span>`);
  if (g) bits.push(`<span>${esc(g.t)}</span>`);
  if (t.rep) bits.push(`<span>${{daily: '매일', weekday: '평일', weekly: '매주'}[t.rep] || ''}</span>`);
  if (isLate(t, today())) bits.push(`<span>${nice(t.d)}</span>`);
  const x = part(t, t.id, now), solo = !t.m && sp < 1 && !now || t.done;
  return `<div class="task${t.done ? ' done' : ''}${now ? ' on' : ''}" data-fk="${esc(t.id)}"><button class="ck" role="checkbox" aria-checked="${!!t.done}" aria-label="${esc(t.t)} 완료" data-a="check" data-id="${esc(t.id)}" data-k="c${esc(t.id)}">${ic('ok')}</button>
  <button class="tx${solo ? ' solo' : ''}" data-a="task" data-id="${esc(t.id)}" data-k="t${esc(t.id)}"><span><span class="t">${t.star ? '<span class="star">중요</span> ' : ''}${esc(t.t)}</span>${bits.length ? `<span class="mt">${bits.join('')}</span>` : ''}${t.note ? `<span class="nt">${esc(t.note)}</span>` : ''}</span>${solo ? '' : `<span class="pg${x.p || now ? '' : ' idle'}"><span><i class="dot" style="box-shadow:none;${now && T.from ? '--c:var(--hot)' : ''}"></i><span${now ? ' class="livep"' : ''}>${x.txt}</span></span><span class="pl"><i style="width:${x.p}%"></i></span></span>`}</button>
  ${t.done || now ? '' : `<button class="ico dk" data-a="play" data-id="${esc(t.id)}" data-k="p${esc(t.id)}" aria-label="${esc(t.t)} 타이머 시작">${ic('play')}</button>`}</div>`;
}
const stp = (icon, l, v) => `<div class="stp"><i>${ic(icon)}</i><span>${l}<b class="num">${v}</b></span></div>`;
const streak = () => { const td = today(); let n = 0; for (let d = daySec(td) ? td : addD(td, -1); daySec(d) > 0; d = addD(d, -1)) n++; return n; };
/* 세로 막대: 칸 높이가 하루 목표이고, 목표를 넘긴 날이 있으면 목표를 점선으로 긋는다 */
const tracks = (ds, val, name, cur, act, k, goal = 0) => { const v = ds.map(val), top = Math.max(1, goal, ...v); return `<div class="tracks">${goal && top > goal ? `<b style="bottom:calc(27px + (100% - 27px)*${(goal / top).toFixed(3)})"></b>` : ''}${ds.map((d, i) => `<button data-a="${act}" data-d="${d}" data-k="${k}${i}" aria-pressed="${d === cur}" aria-label="${md_(d)} ${WD[wday(d)]}요일 ${name(v[i])}" title="${nice(d)} ${name(v[i])}"><i><u style="height:${v[i] ? Math.max(7, v[i] / top * 100) : 0}%"></u></i><span>${d === today() ? '오늘' : +d.slice(8)}</span></button>`).join('')}</div>`; };
const parts = (ds, none) => { const sb = bySubj(ds), tot = sb.reduce((a, x) => a + x.sec, 0); return sb.length ? `<div class="parts" aria-hidden="true">${sb.map(x => `<i style="${scol(x)};flex:${x.sec} 1 0"></i>`).join('')}</div>${sb.map(x => `<div class="sb"><i class="dot" style="${scol(x)}"></i><span>${esc(x.n)}</span><span class="num">${hm(x.sec / 60)} <small>${Math.round(x.sec / tot * 100)}%</small></span></div>`).join('')}` : `<p class="soft">${none}</p>`; };
let um = 't', ud = '';
function renderUse() {
  const td = today(), ds = [6, 5, 4, 3, 2, 1, 0].map(i => addD(td, -i)), c = cfg(), sel = ds.includes(ud) ? ud : td, time = um === 't';
  const dn = {}; if (!time) for (const t of all()) if (t.done) { const d = dayOf(t.done); dn[d] = (dn[d] || 0) + 1; }
  const val = d => time ? daySec(d) / 60 : dn[d] || 0, name = v => time ? hm(v) : v + '개', sum = a => a.reduce((x, d) => x + val(d), 0), tot = sum(ds), dif = tot - (time ? sum(ds.slice(0, 6).map(d => addD(d, -7))) + daySecBy(addD(td, -7), Date.now() - 7 * 864e5) / 60 : 0);
  fill($('use'), `<div class="hd"><div><h2>최근 7일</h2><span class="soft">${time ? '공부한 시간' : '끝낸 할 일'}</span></div><div class="seg" data-s="um"><button data-a="um" data-v="t" data-k="ut" aria-pressed="${time}">시간</button><button data-a="um" data-v="d" data-k="ud" aria-pressed="${!time}">할 일</button></div></div>
  <p class="big">${time ? (tot / 60).toFixed(1) : tot}<small>${time ? '시간' : '개'}</small></p><p class="soft">${!time ? '완료 표시한 날 기준' : tot < 1 && Math.abs(dif) < 1 ? '타이머를 켜면 여기에 쌓여요' : Math.abs(dif) < 1 ? '그 전 7일과 같아요' : `그 전 7일보다 ${hm(Math.abs(dif))} ${dif > 0 ? '많아요' : '적어요'}`}</p>
  <div class="mid"><span class="lbl">${nice(sel)}</span><span class="hot num">${name(val(sel))}</span></div>${tracks(ds, val, name, sel, 'ud', 'u', time ? c.goal : 0)}${time ? `<p class="soft" style="margin-top:10px">${ds.some(d => val(d) > c.goal) ? '점선이' : '칸을 다 채우면'} 하루 목표 ${hm(c.goal)}</p>` : ''}
  <h3 style="margin:24px 0 12px">과목별</h3>${parts(ds, '과목을 고르고 타이머를 켜면 나뉘어 보여요.')}`);
}

function renderToday() {
  const c = cfg(), td = today(), ts = all(), run = !!T.from, brk = T.phase === 'break';
  const left0 = ts.filter(t => !t.done && t.d && t.d <= td).length;
  fill($('pills'), stp('chain', '연속', `${streak()}일`) + stp('list', '남은 일', `${left0}개`) + stp('watch', '이번 주', hm([0, 1, 2, 3, 4, 5, 6].reduce((a, i) => a + daySec(addD(monday(td), i)), 0) / 60))
    + `<div class="stp wide"><span><b>${md_(td)} ${WD[wday(td)]}요일</b>타이머 방식</span><div class="seg" data-s="modes">${[['up', '스톱워치'], ['pomo', '뽀모도로'], ['exam', '모의시험']].map(([m, l]) => `<button data-a="mode" data-m="${m}" data-k="m${m}" aria-pressed="${T.mode === m}"${live() && T.mode !== m ? ' disabled' : ''}>${l}</button>`).join('')}</div></div>`);
  $('timer').classList.toggle('brk', brk); $('timer').classList.toggle('red', !brk); $('timer').classList.toggle('run', run);
  const tk = S.tasks[T.task], nm = nowName();
  fill($('badge'), badgeTxt());
  fill($('now'), brk ? `<span>${T.round}번째 집중을 마쳤어요</span>` : tk ? `<span>${esc(tk.t)}</span><button data-a="untask">빼기</button>` : live() ? `<span>${esc(nm || '과목 없이 재는 중')}</span>` : T.mode === 'pomo' ? `<span>${c.focus}분 집중, ${c.brk}분 휴식${T.round && dayOf(T.at) === td ? ` · 오늘 ${T.round}번 마침` : ''}</span>` : T.mode === 'exam' ? `<span>${c.exam}분 시험</span>` : `<span>${nm ? esc(nm) : '과목을 고르고 시작하세요'}</span>`);
  fill($('ctl'), ctlHtml());
  $('jotf').hidden = !(live() && !brk);
  let o = '';
  if (!live() && T.mode === 'pomo') o += `<div class="scroll">${[[25, 5], [40, 10], [50, 10], [90, 20]].map(([f, b]) => `<button class="chip" data-a="pomo" data-f="${f}" data-b="${b}" data-k="f${f}" aria-pressed="${c.focus === f && c.brk === b}">${f}분 / ${b}분</button>`).join('')}</div>`;
  if (!live() && T.mode === 'exam') o += `<div class="scroll">${EXAMS.map(([n, m]) => `<button class="chip" data-a="exam" data-m="${m}" data-n="${n}" data-k="e${n}" aria-pressed="${c.exam === m && (T.exn || '') === n}">${n} ${m}분</button>`).join('')}<button class="chip" data-a="examx" aria-pressed="${T.exn === 'x'}">직접 정하기</button></div>`;
  if (!brk) o += `<div class="scroll">${c.subj.map(s => `<button class="chip" data-a="tsub" data-id="${esc(s.id)}" data-k="s${esc(s.id)}" aria-pressed="${s.id === T.subj}"><i class="dot" style="--c:var(--c${s.c})"></i>${esc(s.n)}</button>`).join('')}</div>`;
  fill($('opts'), o); $('tray').hidden = brk;

  const open = {}; ts.forEach(t => { if (!t.done && t.d) open[t.d] = (open[t.d] || 0) + 1; });
  const dues = new Set(Object.values(S.goals).map(g => g.due));
  fill($('strip'), `<button data-a="wk" data-n="-7" aria-label="이전 주">${ic('lt')}</button>` + [0, 1, 2, 3, 4, 5, 6].map(i => { const d = addD(wk, i); return `<button data-a="day" data-d="${d}" data-k="d${i}" class="${d === td ? 'td' : ''}" aria-pressed="${d === sel}" aria-label="${md_(d)} ${WD[wday(d)]}요일, 남은 일 ${open[d] || 0}개${dues.has(d) ? ', 기한 있음' : ''}"><span>${WD[wday(d)]}</span><b>${+d.slice(8)}</b><em>${dues.has(d) ? '기한' : open[d] ? open[d] + '개' : ''}</em></button>`; }).join('') + `<button data-a="wk" data-n="7" aria-label="다음 주">${ic('rt')}</button>`);
  const day = ts.filter(t => t.d === sel || sel === td && carried(t, td)).sort(order), gh = sel > td ? ts.filter(t => t.rep && !t.done && t.d !== sel && falls(t, sel)) : [], left = day.filter(t => !t.done), min = left.reduce((a, t) => a + Math.max(0, (t.m || 0) - spent(t.id) / 60), 0);
  $('tonow').hidden = sel === td; $('dayh').textContent = sel === td ? '오늘 할 일' : `${md_(sel)} ${WD[wday(sel)]}요일`;
  $('daysum').textContent = day.length ? (left.length ? `${day.length}개 중 ${left.length}개 남음${min >= 1 ? ' · ' + hm(min) : ''}` : '모두 끝냈어요') : '정해 둔 일이 없어요';
  const late = sel === td ? ts.filter(t => isLate(t, td)).sort((a, b) => a.d < b.d ? -1 : 1) : [], none = ts.filter(t => !t.d && !t.done).sort(order);
  const wait = !loaded.tasks && !day.length;
  const lo = lateOpen || late.length < 3;
  fill($('list'), (late.length ? `<div class="late"><button data-a="lateo" data-k="lo" aria-expanded="${lo}"${late.length < 3 ? ' disabled' : ''}><b>밀린 일 ${late.length}개</b>${late.length < 3 ? '' : `<span>${lo ? '접기' : '펼치기'}</span>`}</button><span class="row"><button class="btn sm" data-a="late">모두 오늘로</button><button class="btn sm" data-a="relate">AI로 다시 짜기</button></span></div>${lo ? `<div data-z="late">${late.map(taskRow).join('')}</div>` + (day.length ? '<div class="sub"><h3>오늘</h3></div>' : '') : ''}` : '')
    + `<div data-z="day" data-d="${sel}">` + (day.length ? day.map(taskRow).join('') : wait ? '<p class="empty">저장된 할 일을 불러오는 중이에요</p>' : late.length || gh.length ? '' : `<div class="empty"><p>${sel < td ? '이날은 할 일이 없었어요.' : '위에 한 줄로 적거나, 기한이 있는 일이면 클로드에게 나눠 달라고 하세요.'}</p>${sel < td ? '' : '<a class="btn" href="#plan">AI 계획 만들기</a>'}</div>`) + '</div>'
    + (sel === td && ls.get('wrap') !== td && (daySec(td) >= 60 || day.length) && (new Date().getHours() >= 20 || new Date().getHours() < c.dayStart || day.length && !left.length) ? `<button class="btn wrapb" data-a="wrap" data-d="${td}">하루 마무리하기</button>` : '')
    + (left.length > 1 && !ls.get('dragged') ? '<p class="soft tip">할 일을 길게 눌러 끌면 순서가 바뀌고, 위의 날짜에 놓으면 그날로 옮겨져요.</p>' : '')
    + (gh.length ? `<div class="sub"><h3>반복 예정</h3></div>${gh.map(t => `<p class="ghr"><i class="dot" style="${scol(t)}"></i>${esc(t.t)}</p>`).join('')}` : '')
    + (none.length ? `<div class="sub"><h3>날짜를 안 정한 일</h3></div><div data-z="none" data-d="">${none.map(taskRow).join('')}</div>` : ''));
  renderUse();
}

/* ---------- 달력 ---------- */
let cm = '';
const month = (m, n) => { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1); return ymd(d).slice(0, 7); };
function renderCal() {
  const c = cfg(), td = today(), h0 = monday(cm + '-01'), end = addD(month(cm, 1) + '-01', -1), n = Math.ceil((gap(h0, end) + 1) / 7) * 7, by = {}, reps = [], ts = all();
  ts.forEach(t => { if (t.d) (by[t.d] = by[t.d] || []).push(t); if (t.rep && t.d && !t.done) reps.push(t); });
  const goals = {}; for (const g of Object.values(S.goals)) (goals[g.due] = goals[g.due] || []).push(g);
  $('cmh').innerHTML = `${+cm.slice(5)}월 <span>${cm.slice(0, 4)}</span>`;
  let mSec = 0, mAll = 0, mDone = 0, o = '';
  for (let i = 0; i < n; i++) {
    const d = addD(h0, i), inn = d.slice(0, 7) === cm, l = (by[d] || []).sort(order), sec = daySec(d), gs = goals[d] || [], dn = l.filter(t => t.done).length;
    if (inn) { mSec += sec; mAll += l.length; mDone += dn; }
    const gh = d > td ? reps.filter(t => t.d !== d && falls(t, d)) : [], e = [...gs.map(g => `<span class="ce due">${esc(g.t)}</span>`), ...l.map(t => `<span class="ce${t.done ? ' ok' : ''}"><i class="dot" style="${scol(t)}"></i>${esc(t.t)}</span>`), ...gh.map(t => `<span class="ce gh"><i class="dot"></i>${esc(t.t)}</span>`)], max = e.length > 3 ? 2 : 3;
    o += `<button class="cd${inn ? '' : ' out'}${d === td ? ' td' : ''}" data-a="cday" data-d="${d}" data-k="q${d}" aria-pressed="${d === sel}" aria-label="${md_(d)} ${WD[wday(d)]}요일${gs.length ? ', 기한 ' + gs.map(g => esc(g.t)).join(', ') : ''}, 할 일 ${l.length}개 중 ${dn}개 완료, 공부 ${hm(sec / 60)}"><span class="cn"><b>${+d.slice(8)}</b>${sec >= 60 ? `<small class="num">${sec >= 3600 ? (sec / 3600).toFixed(1).replace('.0', '') + 'h' : Math.floor(sec / 60) + 'm'}</small>` : ''}</span>${e.slice(0, max).join('')}${e.length > max ? `<small class="cmore" style="padding-left:3px;font-size:13px">${e.length - max}개 더</small>` : ''}${sec >= 60 ? `<span class="cf"><i style="width:${Math.min(100, sec / 60 / c.goal * 100)}%"></i></span>` : ''}</button>`;
  }
  fill($('cgrid'), o);
  $('cms').textContent = `공부 ${hm(mSec / 60)} · ${mAll ? `할 일 ${mAll}개 중 ${mDone}개 완료` : '할 일 없음'}`;
  const l = (by[sel] || []).sort(order), gh = sel > td ? reps.filter(t => t.d !== sel && falls(t, sel)) : [], sec = daySec(sel);
  $('cdh').textContent = `${md_(sel)} ${WD[wday(sel)]}요일`; $('cds').textContent = `${sel === td ? '오늘' : sel > td ? `${gap(td, sel)}일 뒤` : `${gap(sel, td)}일 전`} · 공부 ${hm(sec / 60)}`;
  fill($('clist'), (S.days[sel] && S.days[sel].n ? `<p class="memo">${esc(S.days[sel].n)}</p>` : '') + (goals[sel] || []).map(g => { const id = Object.keys(S.goals).find(k => S.goals[k] === g); return `<div class="gl" data-fk="g${esc(id)}"><span class="dd">${dday(g.due)}</span><button class="grow" data-a="goal" data-id="${esc(id)}"><span class="t">${esc(g.t)}</span></button></div>`; }).join('') + `<div data-z="day" data-d="${sel}">${l.length ? l.map(taskRow).join('') : '<p class="empty">이날은 할 일이 없어요.</p>'}</div>` + (gh.length ? `<p class="soft" style="padding:12px 6px 0">반복 예정: ${gh.map(t => esc(t.t)).join(', ')}</p>` : ''));
}

/* 기록이 2주 넘게 쌓였는데 따로 저장한 적이 없으면 알려 준다 */
const needKeep = () => { if (!SOLO || !loaded.days) return false; const k = ls.get('kept'), d = Object.keys(S.days).filter(isDay).sort(); return d.length > 6 && gap(k || d[0], today()) >= 14; };
function renderTop() {
  const td = today(), gs = Object.entries(S.goals).filter(([, g]) => g.due >= td).sort((a, b) => a[1].due < b[1].due ? -1 : 1);
  fill($('dd'), gs.length ? gs.slice(0, 2).map(([id, g]) => `<button class="who" data-a="goal" data-id="${esc(id)}"><span><b>${esc(g.t)}</b><small>${md_(g.due)} ${WD[wday(g.due)]}요일</small></span><i>${dday(g.due)}</i></button>`).join('') : '<button class="who add" data-a="goal">D-day 추가</button>');
  $('n1').textContent = all().filter(t => !t.done && t.d && t.d <= td).length || ''; $('n2').textContent = gs.length || '';
  const n = broken ? mode === 'local' ? '이 기기에 저장할 자리가 없어요. 창을 닫지 말고, 설정에서 90일 지난 항목을 정리하거나 안 쓰는 노래를 지워 주세요. 자리가 나면 저절로 저장돼요.' : '저장이 되지 않고 있어요. 적은 내용을 복사해 둔 뒤 새로고침해 주세요.' : stale ? '저장된 기록에 아직 연결하지 못했어요. 연결되면 자동으로 채워집니다.' : needKeep() ? '기록이 이 기기에만 있어요. 한 번씩 파일로 저장해 두면 안전해요. (누르면 저장)' : SOLO && !APP && !ls.get('tip') ? '홈 화면에 추가하면 막대 없이 전체 화면으로 열려요. 사파리의 공유 버튼을 누르고 홈 화면에 추가를 골라 주세요. 기록은 추가한 앱에서 새로 쌓이니, 옮길 기록은 그 앱에서 가져와 주세요. (누르면 닫혀요)' : mode === 'local' && !SOLO ? guest ? '공유받은 플래너라서 내 기록은 이 기기에만 저장돼요.' : '지금은 이 기기에만 저장돼요. claude.ai에 로그인해서 열면 계정에 저장됩니다.' : '';
  $('note').textContent = n; $('note').hidden = !n;
  $('stat').textContent = broken ? '저장 안 됨' : mode === 'db' ? (loaded.state ? '계정에 저장 중' : '불러오는 중') : mode === 'local' ? '이 기기에만 저장' : '연결하는 중';
}

/* ---------- 클로드 호출 ---------- */
let sample = null, lim = null;
const pics = {p: [], a: []};
const useSample = (async () => { sample = window.claude && claude.use ? await claude.use('sample').catch(() => null) : null; lim = sample ? await sample.limits().catch(() => null) : null; renderUp(); return sample; })();
const WHY = {
  not_granted: '클로드 사용을 허용해야 쓸 수 있어요. 페이지를 새로 열면 다시 물어봅니다.', sampling_disabled: '이 계정에서는 클로드를 쓸 수 없어요.',
  rate_limited: '클로드 사용 한도에 닿았어요. 조금 뒤에 다시 시도해 주세요.', session_expired: '로그인이 풀렸어요. 다시 로그인해 주세요.',
  invalid_json: '답을 읽지 못했어요. 다시 시도해 주세요.', refused: '클로드가 답하기 어려운 내용이에요. 표현을 바꿔 보세요.',
  image_rejected: '사진을 읽지 못했어요. JPG나 PNG로 다시 골라 주세요.', images_unavailable: '이 화면에서는 사진을 보낼 수 없어요.', prompt_too_large: '내용이 너무 길어요. 나눠서 보내 주세요.', bad_key: 'API 키가 맞지 않아요. 설정에서 키를 다시 넣어 주세요.', no_model: '이 키로는 고른 모델을 쓸 수 없어요. 설정에서 다른 모델을 골라 주세요.', no_credit: '충전한 금액이 떨어졌어요. 클로드 콘솔에서 충전한 뒤 다시 시도해 주세요.', bad_request: '클로드가 요청을 받지 않았어요. 설정에서 다른 모델로 바꿔 보거나 콘솔의 충전 금액을 확인해 주세요.', offline: '인터넷에 연결되어 있지 않아요. 연결을 확인하고 다시 시도해 주세요.', empty_completion: '답이 비어 있어요. 다시 시도해 주세요.'
};
const why = e => WHY[e && e.code] || '클로드와 연결이 끊겼어요. 다시 시도해 주세요.';
const NOAI = '이 화면에서는 클로드에게 바로 물어볼 수 없어요. claude.ai에 로그인했는지 확인하고, 그래도 안 되면 클로드 앱에 직접 물어봐 주세요.';
/* 이 화면에서 클로드를 부를 수 없는 경우. 계획은 클로드 앱에서 받아 온다 */
const CANT = ['none', 'not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'];
/* 별도 주소의 앱: 본인 API 키가 있으면 직접 부른다. 키는 이 기기에만 두고 내보내기에도 넣지 않는다 */
const apiKey = () => SOLO ? ls.get('key') || '' : '';
const loadJs = (u, hash) => new Promise((y, n) => { if (document.querySelector(`script[data-u="${u}"]`)) return y(); const x = document.createElement('script'); x.src = u; x.dataset.u = u; if (hash) { x.integrity = hash; x.crossOrigin = 'anonymous'; } x.onload = () => y(); x.onerror = () => { x.remove(); n({code: 'offline'}); }; document.head.append(x); });
const spent$ = () => { const x = ls.get('spent'), m = today().slice(0, 7); return x && x.m === m ? x : {m, usd: 0}; };
async function getSample() {
  if (!SOLO) return useSample;
  const k = apiKey(), m = cfg().model; if (!k) { sample = null; lim = null; renderUp(); return null; }
  if (sample && sample.id === k + m) return sample;
  await loadJs('vendor/anthropic.js'); await loadJs('claude.js');
  const x = SoloClaude.sampler(k, m, usd => { const a = spent$(); ls.set('spent', {m: a.m, usd: a.usd + usd}); }); x.id = k + m; sample = x; lim = await x.limits(); renderUp(); return x;
}

/* 사진 고르기 */
function renderUp() {
  const im = lim && lim.images, btn = (w, cls, txt) => im ? `<label class="${cls} up">${ic('pic')}${txt}<input type="file" multiple accept="${esc(im.mediaTypes.join(','))}" data-up="${w}" aria-label="사진 추가"></label>` : '';
  const th = w => pics[w].length ? `<div class="files">${pics[w].map((f, i) => `<span><img src="${f.url}" alt="고른 사진 ${i + 1}"><button type="button" data-a="unpic" data-w="${w}" data-i="${i}" aria-label="사진 ${i + 1} 빼기">×</button></span>`).join('')}</div>` : '';
  fill($('pimgs'), `<div class="row wrapx">${btn('p', 'btn sm', '시험 범위표 사진 넣기')}${th('p')}</div>`); $('pimgs').hidden = !im;
  fill($('aup'), btn('a', 'ico', '')); fill($('aimgs'), th('a'));
}
document.addEventListener('change', e => { if (e.target.id === 'fvol') return saveCfg({vol: +e.target.value}); if (e.target.id === 'fpvol') return saveCfg({pvol: +e.target.value}); if (e.target.dataset.ng) { sheet.querySelectorAll(`[data-nt="${e.target.dataset.ng}"]`).forEach(x => { x.checked = e.target.checked; }); return countNew(); } if (sheet.contains(e.target) && ['t', 's', 'g'].includes(e.target.name) && $('nwgo')) return countNew(); if (e.target.id === 'ifile') { const f = e.target.files[0]; if (f) f.text().then(t => { if ($('it')) { $('it').value = t; $('ierr').hidden = true; } }); return; }
  if (e.target.id === 'mfile') { const f = e.target.files[0]; if (f) convertFile(f); return; }
  const w = e.target.dataset && e.target.dataset.up; if (!w) return;
  const max = Math.min(4, lim.images.maxCount);
  for (const f of e.target.files) if (pics[w].length < max) pics[w].push({f, url: URL.createObjectURL(f)}); else { toast(`사진은 ${max}장까지 넣을 수 있어요`); break; }
  renderUp();
});

/* ---------- AI 계획 ---------- */
let plan = null, pctl = null, liveT = null, perr = '';
const falls = (t, d) => t.d === d || (t.rep && t.d && t.d < d && (t.rep === 'daily' || (t.rep === 'weekday' ? ![0, 6].includes(wday(d)) : gap(t.d, d) % 7 === 0)));
const minsOn = (d, skip) => all().filter(t => !t.done && falls(t, d) && !(skip && skip.has(t.id))).reduce((a, t) => a + (t.m || 30), 0);
const cap = (d, skip) => { const c = cfg(); return c.off.includes(wday(d)) ? 0 : Math.max(0, ([0, 6].includes(wday(d)) ? c.availWe : c.availWd) - minsOn(d, skip)); };
function spanDays(due, kind) {
  const td = today(), end = kind === 'exam' ? addD(due, -1) : due, out = [];
  for (let d = td; d <= end && out.length < 1100; d = addD(d, 1)) out.push(d);
  return out;
}
function prompt(q, extra) {
  const c = cfg(), skip = new Set(q.redo ? q.redo.ids : []), ds = spanDays(q.due, q.kind), td = today();
  const rate = {easy: .65, mid: .85, hard: 1}[c.pace] || .85, now = new Date();
  const left = (d) => { let m = cap(d, skip); if (d === td) m = Math.min(m, Math.max(0, (24 + c.dayStart - now.getHours() - now.getMinutes() / 60) * 60 % 1440)); return Math.floor(m * rate / 5) * 5; };
  const table = ds.filter(d => !c.off.includes(wday(d))).map(d => `${d}(${WD[wday(d)]}) ${left(d)}분`).join('\n');
  return `너는 한국 학생의 공부 계획을 짜 주는 플래너다. 학생이 적은 할 일을 기한까지 매일 실행할 수 있는 투두 리스트로 나눈다.

[학생이 적은 내용]
${q.what || '(글 없음. 첨부 사진을 읽고 판단)'}

[조건]
- 오늘: ${td}(${WD[wday(td)]}), 기한: ${q.due}(${WD[wday(q.due)]}), ${q.kind === 'exam' ? '기한은 시험 당일이므로 전날까지 끝낸다' : '기한 당일까지 제출하는 일이며, 가능하면 하루 먼저 끝내고 마지막 날은 확인만 한다'}
- 아래 표의 날짜만 쓴다. 옆의 숫자는 그날 새로 넣을 수 있는 최대 분이다. 이미 있는 다른 할 일은 뺀 값이다.
${table || '(쓸 수 있는 날이 없음)'}
- 과목 이름은 다음 중에서만 고른다: ${c.subj.map(s => s.n).join(', ')}
${q.redo ? `\n[다시 나눌 할 일]\n아직 못 끝낸 일이다. 내용은 빠뜨리지 말고, 필요하면 합치거나 쪼개서 날짜를 다시 잡는다.\n${q.redo.ids.map(id => S.tasks[id]).filter(Boolean).map(t => `- ${t.t} (${sname(t)}, ${t.m || 30}분${t.note ? ', 메모: ' + t.note : ''})`).join('\n')}\n` : ''}
[계획 원칙]
- 할 일 하나는 20~90분 크기로, 끝났는지 바로 알 수 있게 쓴다. "수학 공부"가 아니라 "미적분 3단원 문제집 42~55쪽 풀고 채점"처럼 쓴다.
- 분량(쪽수, 단원, 개수)이 적혀 있으면 빠짐없이 날짜에 나눈다. 적혀 있지 않은 쪽수나 단원 이름은 지어내지 말고 "3단원 전반부"처럼 쓴다.
- 약하다고 한 부분은 앞쪽에 두고 두 번 이상 다룬다. 새로 배우는 일은 앞, 문제 풀이는 중간, 오답과 전 범위 점검은 끝에 둔다.
- 외울 것은 하루, 사흘, 일주일쯤 간격으로 짧게 다시 본다. 비슷한 과목만 몰리지 않게 섞는다.
- 하루 합계가 표의 분을 넘지 않게 한다. 시간이 모자라면 중요한 것부터 넣고 advice에 무엇을 줄였는지 적는다.
- 할 일 개수에는 제한이 없다. 기간이 길어도 묶거나 줄이지 말고 마지막 날까지 필요한 만큼 모두 쓴다. 다만 개수를 채우려고 억지로 쪼개지는 않는다.
${extra ? `\n[직전 계획]\n${extra.prev}\n\n[학생이 고쳐 달라고 한 점]\n${extra.fix}\n` : ''}
[출력]
JSON 객체 하나만 출력한다. 모두 한국어로 쓴다.
{"goal":"계획 이름 14자 이내","advice":"이 계획을 어떻게 짰고 무엇을 조심할지 두 문장 이내","assumed":"모호해서 네가 가정한 것 한 문장, 없으면 빈 문자열","tasks":[{"date":"YYYY-MM-DD","subject":"과목","title":"할 일","minutes":40}]}
tasks는 날짜순으로 쓴다.`;
}
/* 답이 길어 중간에 끊겨도 다 쓴 할 일은 건진다 */
function readPlan(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}'); try { const o = JSON.parse(text.slice(a, b + 1)); if (Array.isArray(o.tasks)) return {...o, whole: true}; } catch {}
  const get = k => { const m = text.match(new RegExp(`"${k}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`)); try { return m ? JSON.parse(m[1]) : ''; } catch { return ''; } };
  const tasks = []; for (const m of text.matchAll(/\{[^{}]*"title"(?:[^{}"]|"(?:[^"\\]|\\.)*")*\}/g)) try { tasks.push(JSON.parse(m[0])); } catch {}
  return {goal: get('goal'), advice: get('advice'), assumed: get('assumed'), tasks, whole: false};
}
const planErr = q => !isDay(q.due) ? '기한을 정해 주세요.' : !q.what && !q.redo && !pics.p.length ? '해야 할 것을 적어 주세요.'
  : !spanDays(q.due, q.kind).length ? (q.kind === 'exam' && q.due === today() ? '시험이 오늘이에요. 종류를 과제로 바꾸면 오늘 할 일로 나눌 수 있어요.' : '기한이 이미 지났어요. 날짜를 확인해 주세요.')
  : !spanDays(q.due, q.kind).some(d => !cfg().off.includes(wday(d))) ? '기한까지 모두 쉬는 요일이에요. 쉬는 요일을 줄여 주세요.' : '';
const contTxt = out => out.length ? `\n\n[이미 쓴 할 일 ${out.length}개]\n${out.map(x => `${x.d} ${x.t}`).join('\n')}\n\n답이 길어 여기서 끊겼다. 위 할 일은 다시 쓰지 말고, ${out[out.length - 1].d}의 남은 할 일부터 마지막 날까지 이어서 쓴다. 출력 형식은 같고 goal, advice, assumed는 빈 문자열로 둔다. 더 쓸 것이 없으면 tasks를 빈 배열로 둔다.` : '';
const readDay = v => { const x = String(v || '').match(/(?:(\d{4})\s*[-./년]\s*)?(\d{1,2})\s*[-./월]\s*(\d{1,2})/); if (!x) return ''; const y = x[1] || today().slice(0, 4); let d = `${y}-${pad(x[2])}-${pad(x[3])}`; if (!x[1] && isDay(d) && gap(today(), d) < -180) d = `${+y + 1}${d.slice(4)}`; return isDay(d) ? d : ''; };
function takeTasks(tasks, out, q) {
  const ok = spanDays(q.due, q.kind), had = new Set(out.map(x => x.d + x.t)), c = cfg(), end = ok[ok.length - 1], sum = {}; out.forEach(x => { sum[x.d] = (sum[x.d] || 0) + x.m; });
  const free = ok.filter(d => !c.off.includes(wday(d))), days = free.length ? free : ok, stray = [];
  const add = (x, d, moved) => { const t = String(x.title).slice(0, 200), s = c.subj.find(s => s.n === x.subject), m = clamp(toMin(x.minutes) || 30, 5, 600); if (had.has(d + t)) return; had.add(d + t); sum[d] = (sum[d] || 0) + m; if (moved) out.moved = (out.moved || 0) + 1; out.push({t, d, m, sj: s ? s.id : '', on: true}); };
  for (const x of tasks) { if (!x || !x.title) continue; const d = readDay(x.date); if (d && d >= ok[0] && d <= end) add(x, d); else stray.push(x); }
  /* 쓸 수 없는 날짜에 적힌 일은 한 날에 몰지 않고, 가장 여유 있는 날에 앞에서부터 넣는다 */
  for (const x of stray) { const room = d => cap(d, null) - (sum[d] || 0), m = toMin(x.minutes) || 30; add(x, days.find(d => room(d) >= m) || days.slice().sort((a, b) => room(b) - room(a))[0], true); }
}
const asPlan = (q, head, out, cut) => ({q, goal: String(head.goal || '').slice(0, 40) || '공부 계획', advice: String(head.advice || ''), assumed: String(head.assumed || ''), cut, moved: out.moved || 0, ts: out.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0)});
async function makePlan(q, extra, more) {
  perr = planErr(q); if (perr) return renderPlan();
  if (SOLO && !apiKey()) return askSheet({q, extra: extra || null, more: more || null});
  const out = more ? more.ts.slice() : [], had = out.length; let head = more ? {goal: more.goal, advice: more.advice, assumed: more.assumed} : null, cut = '', hand = false;
  liveT = out.map(x => x.t); pctl = new AbortController(); const mine = pctl; renderPlan(); $('pout').scrollIntoView({block: 'nearest'});
  try {
    if (!await getSample()) throw {code: 'none'};
    const im = pics.p.map(x => x.f), re = /"title"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
    /* 한 번에 다 못 쓰면 끊긴 곳부터 이어서 받는다. 새로 늘지 않으면 멈춘다 */
    for (let turn = 0; ; turn++) {
      const before = out.map(x => x.t);
      const r = await sample(prompt(q, extra) + contTxt(out), {signal: mine.signal, cache: false, ...(im.length ? {images: im} : {}),
        onText: ({text}) => { if (pctl !== mine) return; liveT = before.concat([...text.matchAll(re)].map(x => { try { return JSON.parse(`"${x[1]}"`); } catch { return x[1]; } })); renderPlan(); }});
      const o = readPlan(r.text), n0 = out.length; if (!head) head = o; takeTasks(o.tasks, out, q);
      if ((o.whole && !r.truncated) || (out.length === n0 && turn)) break;
      if (out.length === n0) throw {code: 'invalid_json'};
      if (turn >= 39) { cut = '아주 긴 계획이라 여기까지 먼저 보여 드려요.'; break; }
    }
    if (!out.length) throw {code: 'invalid_json'};
  } catch (e) { if (pctl === mine) { const stop = e && e.code === 'cancelled', m = stop ? '멈춘 곳까지만 썼어요.' : e && e.code === 'none' ? NOAI : why(e); hand = !SOLO && !!e && CANT.includes(e.code) && out.length === had; if (out.length) cut = hand ? more.cut || '' : m; else if (!stop && !hand) perr = m; } }
  if (pctl === mine) { liveT = null; pctl = null; if (out.length && head) plan = asPlan(q, head, out, cut); }
  draft(); renderPlan(); if (hand) askSheet({q, extra: extra || null, more: more || null});
}
/* 키가 없을 때: 클로드 앱에 요청을 붙여 넣고, 받은 답을 다시 가져온다 */
const askTxt = a => prompt(a.q, a.extra) + contTxt(a.more ? a.more.ts : []) + '\n\n답은 설명 없이 JSON만 코드 블록 하나에 담아 준다.';
function askSheet(a, sent) {
  ls.set('ask', a); renderPlan();
  open(`<h2>클로드에서 계획 받기</h2><p>무료 클로드 계정이면 돼요. 받은 계획은 이 플래너에 바로 들어와요.</p><ol class="steps"><li>아래 버튼을 누르면 요청이 복사되고 클로드가 열려요.</li><li>클로드 대화창에 붙여 넣고 보내요.${pics.p.length ? ' 고른 사진도 함께 올려 주세요.' : ''}</li><li>받은 답을 복사하고 여기로 돌아와 "받은 답 붙여넣기"를 눌러요.</li></ol>
  <a class="btn main" id="askgo" href="https://claude.ai/new" target="_blank" rel="noopener" data-a="askcopy">요청 복사하고 클로드 열기</a>
  <button type="button" class="btn" id="askin" data-a="askpaste">받은 답 붙여넣기</button>
  <label class="f" for="ans">버튼이 안 되면 여기에 직접 붙여 넣기<textarea id="ans" name="x" rows="3" placeholder="클로드가 준 답"></textarea></label><p class="err" id="aerr2" role="alert" hidden></p>
  <div class="foot"><button class="btn grow">계획 불러오기</button><button type="button" class="btn bare" data-a="close">닫기</button></div>
  <p class="soft">계정이 없다면 클로드를 열었을 때 무료로 만들 수 있어요. 클로드는 만 18세부터 쓸 수 있어요.</p>${SOLO ? '<div><button type="button" class="btn sm" data-a="key">API 키로 바로 받기 (유료)</button></div>' : ''}`, f => takeAnswer(String(f.get('x'))));
  if (sent) askSent();
}
/* 요청을 보낸 뒤에는 답을 붙여 넣는 단추가 눈에 띄게 한다 */
function askSent() { if (!$('askin')) return; $('askgo').classList.remove('main'); $('askin').classList.add('main'); $('askgo').textContent = '요청 다시 복사하기'; }
function takeAnswer(text) {
  const a = ls.get('ask'), bad = m => { $('aerr2').textContent = m; $('aerr2').hidden = false; return false; };
  if (!a) return true; if (!text.trim()) return bad('클로드의 답을 붙여 넣어 주세요.');
  if (text.includes('[학생이 적은 내용]')) return bad('클로드에게 보낸 요청이 붙여졌어요. 클로드가 준 답을 복사해 주세요.');
  const o = readPlan(text), out = a.more ? a.more.ts.slice() : [], n = out.length; takeTasks(o.tasks, out, a.q);
  if (out.length === n) return bad(o.whole && n ? '더 쓸 할 일이 없대요. 지금 계획을 그대로 쓰면 돼요.' : '답에서 할 일을 찾지 못했어요. 코드 블록 전체를 복사했는지 확인해 주세요.');
  plan = asPlan(a.q, a.more || o, out, o.whole ? '' : '답이 중간에 끊겼어요.'); perr = ''; ls.set('ask', null); draft(); renderPlan(); later(() => $('pout').scrollIntoView({block: 'start'})); render(); return true;
}
function planQ() { return {what: $('what').value.trim(), due: $('due').value, kind: $('kind').value}; }
function redo(ids, due, goal) {
  const q = {what: '못 끝낸 할 일을 남은 날에 다시 나눠 주세요.', due, kind: 'submit', redo: {ids, goal: goal || ''}};
  location.hash = '#plan'; makePlan(q);
}
function acceptPlan() {
  if (!plan) return;
  const p = plan, use = p.ts.filter(x => x.on && x.t.trim()); if (!use.length) return toast('추가할 할 일을 하나 이상 골라 주세요');
  const old = p.q.redo ? p.q.redo.ids.filter(id => S.tasks[id]).map(id => [id, S.tasks[id]]) : [], made = [];
  let g = p.q.redo ? p.q.redo.goal : nid(), newG = !p.q.redo;
  if (newG) put('goals', g, {t: p.goal, due: p.q.due, kind: p.q.kind, src: p.q.what.slice(0, 4000), c: Date.now()});
  old.forEach(([id]) => del('tasks', id));
  use.forEach((x, i) => { const id = nid() + i; made.push(id); put('tasks', id, mk({t: x.t.trim(), d: x.d, m: x.m, sj: x.sj, goal: g, o: Date.now() + i})); });
  plan = null; if (newG) { $('what').value = ''; pics.p = []; renderUp(); } draft();
  sel = today(); wk = monday(sel); location.hash = '#today'; render();
  toast(`할 일 ${made.length}개를 넣었어요`, '되돌리기', () => { made.forEach(id => del('tasks', id)); old.forEach(([id, t]) => put('tasks', id, t)); if (newG) del('goals', g); plan = p; if (newG) $('what').value = p.q.what; draft(); location.hash = '#plan'; render(); });
}
/* 클로드 없이 계획을 옮긴다: 하루씩 미루거나, 남은 날에 고르게 나눈다 */
function movePlan(id, how) {
  const p = S.goals[id], td = today(), off = cfg().off, l = all().filter(t => t.goal === id && !t.done && !t.rep && t.d).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.o || 0) - (b.o || 0)), was = l.map(t => [t.id, S.tasks[t.id]]); if (!l.length) return toast('옮길 할 일이 없어요');
  const next = d => { let n = 0; do d = addD(d, 1); while (off.includes(wday(d)) && ++n < 7); return d; }, to = {};
  if (how === 'day') l.forEach(t => { to[t.id] = t.d < td ? td : next(t.d); });
  else {
    const mine = new Set(l.map(t => t.id)), days = spanDays(p.due, p.kind).filter(d => !off.includes(wday(d))); if (!days.length) return toast('기한까지 남은 날이 없어요');
    const w = days.map(d => Math.max(1, cap(d, mine))), all_ = w.reduce((a, b) => a + b, 0), tot = l.reduce((a, t) => a + (t.m || 30), 0); let i = 0, used = 0, line = w[0] / all_ * tot;
    l.forEach(t => { const m = t.m || 30; while (i < days.length - 1 && used + m / 2 > line) { i++; line += w[i] / all_ * tot; } to[t.id] = days[i]; used += m; });
  }
  l.forEach(t => put('tasks', t.id, {...S.tasks[t.id], d: to[t.id]})); const over = l.filter(t => to[t.id] > p.due || p.kind === 'exam' && to[t.id] === p.due).length;
  toast(how === 'day' ? `${l.length}개를 하루씩 미뤘어요${over ? `. ${over}개는 기한을 넘겨요` : ''}` : `${l.length}개를 남은 날에 고르게 나눴어요`, '되돌리기', () => was.forEach(([k, t]) => put('tasks', k, t)));
}
const opt = (v, cur, l) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`;
const HOURS = [30, 60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480, 540, 600, 720];
function renderPlan() {
  const c = cfg(), td = today();
  { $('free').hidden = !SOLO || !!apiKey(); const w = !apiKey() && !plan && ls.get('ask'); fill($('pwait'), w ? '<button type="button" class="btn" data-a="askback">클로드에게 받은 답 붙여넣기</button>' : ''); $('pwait').hidden = !w; }
  $('perr').textContent = perr; $('perr').hidden = !perr; $('pgo').disabled = !!liveT;
  $('due').min = td;
  fill($('duec'), [['3일 뒤', 3], ['1주 뒤', 7], ['2주 뒤', 14], ['한 달 뒤', 30]].map(([l, n]) => `<button type="button" class="chip" data-a="due" data-d="${addD(td, n)}" data-k="q${n}" aria-pressed="${$('due').value === addD(td, n)}">${l}</button>`).join(''));
  for (const [id, v] of [['awd', c.availWd], ['awe', c.availWe]]) if (document.activeElement !== $(id)) fill($(id), (HOURS.includes(v) ? HOURS : [...HOURS, v].sort((a, b) => a - b)).map(h => opt(h, v, hm(h))).join(''));
  fill($('offd'), [1, 2, 3, 4, 5, 6, 0].map(i => `<button type="button" data-a="off" data-i="${i}" data-k="o${i}" aria-pressed="${c.off.includes(i)}" aria-label="${WD[i]}요일 쉬기">${WD[i]}</button>`).join(''));
  $('pace').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === c.pace));
  const o = $('pout'); o.hidden = !liveT && !plan;
  if (liveT) { if (!$('pn')) { o._h = ''; fill(o, `<div class="mesh red run"><span class="m" aria-hidden="true"><canvas data-flow="red"></canvas></span><div class="row"><span class="lbl" id="pl"></span><button class="btn sm end" data-a="pstop">멈추기</button></div><p class="big" style="margin:16px 0"><span id="pn">0</span><small>개</small></p><ul class="live" id="pls"></ul></div>`); Flow.scan(); }
    $('pl').textContent = liveT.length ? '클로드가 할 일을 쓰는 중' : '클로드가 계획을 생각하는 중'; $('pn').textContent = liveT.length;
    fill($('pls'), liveT.length ? liveT.slice(-6).map(t => `<li>${esc(t)}</li>`).join('') : '<li>길면 1분쯤 걸려요. 처음이면 클로드 사용을 허용할지 물어봅니다.</li>'); }
  else if (plan) {
    const skip = new Set(plan.q.redo ? plan.q.redo.ids : []), n = plan.ts.filter(x => x.on).length; let d = '';
    fill(o, `<section class="panel lft" style="gap:14px"><div class="row"><div class="grow"><h2>${esc(plan.goal)}</h2><p class="soft">기한 ${nice(plan.q.due)}</p></div><span class="hot" style="font-weight:600">${dday(plan.q.due)}</span></div>${plan.advice ? `<p>${esc(plan.advice)}</p>` : ''}${plan.assumed ? `<p class="soft">이렇게 가정했어요: ${esc(plan.assumed)}</p>` : ''}${plan.cut ? `<div class="row wrapx"><p class="err grow" style="flex-basis:200px">${esc(plan.cut)} ${nice(plan.ts[plan.ts.length - 1].d)}까지 ${plan.ts.length}개예요.</p><button class="btn sm" data-a="pmore">이어서 쓰기</button></div>` : ''}${plan.moved ? `<p class="soft">날짜가 지났거나 기한을 벗어난 ${plan.moved}개는 여유 있는 날로 옮겼어요. 날짜를 눌러 바꿀 수 있어요.</p>` : ''}
    <div>${plan.ts.map((x, i) => { let h = ''; if (x.d !== d) { d = x.d; const s = plan.ts.filter(y => y.d === d && y.on).reduce((a, y) => a + y.m, 0), cp = cap(d, skip); h = `<div class="pd"><span>${nice(d)}</span><small class="${s > cp ? 'over' : ''}">${hm(s)}${s > cp ? (cp ? ` · 가능한 ${hm(cp)}보다 많아요` : ' · 비는 시간이 없는 날') : ''}</small></div>`; }
      const s = subj(x.sj); return h + `<div class="pi${x.on ? '' : ' no'}"><input type="checkbox" data-pi="${i}" data-f="on" data-k="x${i}" ${x.on ? 'checked' : ''} aria-label="넣기"><textarea rows="1" data-pi="${i}" data-f="t" data-k="y${i}" aria-label="할 일">${esc(x.t)}</textarea><span class="mm"><input inputmode="numeric" data-pi="${i}" data-f="m" data-k="z${i}" value="${x.m}" aria-label="분"><span>분</span></span><small class="soft"><label class="pday"><input type="date" data-pi="${i}" data-f="d" data-k="v${i}" value="${x.d}" min="${td}" aria-label="할 날짜">${nice(x.d)}</label>${s ? `<i class="dot" style="--c:var(--c${s.c})"></i>${esc(s.n)}` : ''}</small></div>`; }).join('')}<div style="margin-top:10px"><button class="btn sm" data-a="padd">할 일 추가</button></div></div>
    <div class="row pbar"><button class="btn main grow" style="min-height:52px;border-radius:26px" data-a="accept">할 일에 ${n}개 넣기</button><button class="btn bare" data-a="pdrop">버리기</button></div>
    <form id="fixf" style="display:grid;gap:8px"><div class="scroll">${['하루 분량을 줄여 줘', '앞쪽에 더 몰아 줘', '복습을 더 넣어 줘', '더 잘게 쪼개 줘'].map(t => `<button type="button" class="chip" data-a="fix" data-t="${t}">${t}</button>`).join('')}</div><div class="row"><label class="sr" for="fix">고칠 점</label><input id="fix" autocomplete="off" placeholder="고칠 점을 적어 주세요"><button class="btn main">다시 짜기</button></div></form></section>`);
    grow(o);
  }
  renderGoals();
}
function renderGoals() {
  const td = today();
  const gs = Object.entries(S.goals).sort((a, b) => (a[1].due < td) - (b[1].due < td) || (a[1].due < b[1].due ? -1 : 1)), ts = all();
  fill($('goals'), gs.length ? gs.map(([id, g]) => { const x = ts.filter(t => t.goal === id), dn = x.filter(t => t.done).length, p = x.length ? dn / x.length : 0;
    return `<div class="gl" data-fk="${esc(id)}"><span class="dd${g.due < td ? ' past' : ''}">${dday(g.due)}</span><button class="grow" data-a="goal" data-id="${esc(id)}" data-k="g${esc(id)}"><span class="t">${esc(g.t)}</span><br><span class="soft">${md_(g.due)} ${WD[wday(g.due)]}요일${x.length ? ` · ${x.length}개 중 ${dn}개 완료` : ''}</span>${x.length ? `<span class="pl" style="display:block;margin-top:7px"><i style="width:${p * 100}%"></i></span>` : ''}</button>${x.length > dn && g.due >= td ? `<button class="btn sm" style="background:#fff" data-a="regoal" data-id="${esc(id)}">다시 짜기</button>` : ''}</div>`; }).join('')
    : '<p class="empty">시험이나 제출일을 넣으면 오른쪽 위에 D-day가 떠요. AI 계획을 만들면 자동으로 생깁니다.</p>');
}
const grow = el => el.querySelectorAll('.pi textarea').forEach(t => { t.style.height = 'auto'; if (t.scrollHeight) t.style.height = t.scrollHeight + 3 + 'px'; });
document.addEventListener('input', e => {
  const x = e.target, i = x.dataset.pi;
  if (i !== undefined && plan) {
    const r = plan.ts[i]; if (x.dataset.f === 'on') { r.on = x.checked; renderPlan(); } else if (x.dataset.f === 'd') { if (isDay(x.value)) { r.d = x.value; plan.ts.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0); renderPlan(); } } else if (x.dataset.f === 'm') r.m = clamp(toMin(x.value) || 0, 0, 600); else { r.t = x.value; grow($('pout')); }
  }
  if (x.id === 'q') { x.style.height = 'auto'; x.style.height = x.scrollHeight + 3 + 'px'; }
  if (x.id === 'add') hint();
  if (x.id === 'due') renderPlan();
  if (x.id === 'fpvol') { if (pl) pl.volume(loud(+x.value)); return; }
  if (x.id === 'amq') { amText = x.value; $('amgo').href = amUrl((x.value.trim() || '잔잔한') + ' 피아노'); return; }
  if (x.id === 'fvol') { if (am) am.g.gain.setTargetAtTime(Math.pow(x.value / 100, 1.6), ac.currentTime, .05); return; }
  draft();
});
document.addEventListener('focusout', e => { if (e.target.id === 'amq') setTimeout(render, 200); if (e.target.dataset && e.target.dataset.f === 'm') { $('pout')._h = ''; setTimeout(renderPlan); } });
function hint() { const v = $('add').value.trim(), e = $('addh'); if (!v) { e.hidden = true; plainAdd = false; return; } const p = parse(v), read = p.t !== v || p.sj; e.innerHTML = `<span>${esc([p.wq && '틀린 문제', nice(p.d), p.rep && {daily: '매일', weekday: '평일', weekly: '매주'}[p.rep], p.due && '마감 ' + nice(p.due), p.sj && subj(p.sj).n, p.t, p.m && hm(p.m)].filter(Boolean).join(' · '))}</span>${plainAdd || read ? `<button type="button" data-a="plain">${plainAdd ? '알아서 읽기' : '적은 그대로 넣기'}</button>` : ''}`; e.hidden = false; }

/* ---------- 기록 화면 ---------- */
function bySubj(ds) { const o = {}; const add = (x, sec) => { const k = sname(x); (o[k] = o[k] || {n: k, sj: x.sj, sec: 0}).sec += sec; }; ds.forEach(d => { sessions(d).forEach(x => add(x, x.sec)); const l = liveSec(d); if (l >= 1) add({sj: T.subj}, l); }); return Object.values(o).sort((a, b) => b.sec - a.sec); }
let sp = 'w';
function renderLog() {
  const c = cfg(), td = today(), ds = [0, 1, 2, 3, 4, 5, 6].map(i => addD(lw, i)), tm = monday(td), cur = [0, 1, 2, 3, 4, 5, 6].map(i => addD(tm, i)), prev = cur.map(d => addD(d, -7));
  const sum = a => a.reduce((x, d) => x + daySec(d), 0) / 60, val = d => daySec(d) / 60;
  const w = all().filter(t => t.d >= tm && t.d <= td), dn = w.filter(t => t.done).length, k = gap(tm, td) + 1, dif = sum(cur) - sum(prev.slice(0, k - 1)) - daySecBy(prev[k - 1], Date.now() - 7 * 864e5) / 60;
  fill($('kpi'), stp('watch', '오늘', hm(sum([td]))) + stp('bars', '이번 주', hm(sum(cur))) + stp('chain', '연속', `${streak()}일`) + stp('ok', '이번 주 할 일', w.length ? `${Math.round(dn / w.length * 100)}%` : '없음'));
  $('wkh').textContent = lw === tm ? '이번 주' : `${md_(lw)}~${md_(ds[6])}`;
  $('wks').textContent = lw !== tm ? `모두 ${hm(sum(ds))}` : Math.abs(dif) < 1 ? '지난주 이맘때와 같아요' : `지난주 이맘때보다 ${hm(Math.abs(dif))} ${dif > 0 ? '많아요' : '적어요'}`;
  const bs = bySubj([ld]);
  fill($('week'), `<div class="row" style="justify-content:space-between;margin:4px 0 14px"><span class="lbl">${nice(ld)}${bs.length ? ' · ' + bs.slice(0, 2).map(x => esc(x.n)).join(', ') : ''}</span><span class="hot num">${hm(val(ld))}</span></div>${tracks(ds, val, hm, ld, 'ld', 'b', c.goal)}<p class="soft" style="margin-top:10px">${ds.some(d => val(d) > c.goal) ? '점선이' : '칸을 다 채우면'} 하루 목표 ${hm(c.goal)}</p>
  <details><summary>표로 보기</summary><table>${ds.map(d => `<tr><th>${md_(d)} ${WD[wday(d)]}</th><td class="num">${hm(val(d))}</td></tr>`).join('')}</table></details>`);
  const mo = ld.slice(0, 7), dn_ = Object.keys(S.days).filter(isDay), span = sp === 'm' ? dn_.filter(d => d.slice(0, 7) === mo) : sp === 'a' ? dn_ : ds, tot = span.reduce((a, d) => a + daySec(d), 0) / 60;
  if (sp !== 'w' && td.slice(0, 7) === mo && !span.includes(td)) span.push(td);
  fill($('subseg'), [['w', '이 주'], ['m', '이 달'], ['a', '모두']].map(([v, l]) => `<button data-a="sp" data-v="${v}" data-k="sp${v}" aria-pressed="${sp === v}">${l}</button>`).join(''));
  $('subsum').textContent = `${sp === 'm' ? +mo.slice(5) + '월' : sp === 'a' ? `공부한 날 ${span.filter(d => daySec(d) > 0).length}일` : '7일'} · 모두 ${hm(tot)}`;
  fill($('subs'), parts(span, '이 기간에는 기록이 없어요. 타이머를 켜면 과목별로 쌓입니다.'));
  { const memo = S.days[ld] && S.days[ld].n, ten = tenMin(ld); fill($('ten'), `${memo ? `<p class="memo">${esc(memo)}</p>` : ''}${ten}${ld <= td && (ten || memo) ? `<button class="btn sm" data-a="wrap" data-d="${ld}" style="margin:10px 0 4px">${memo ? '한마디 고치기' : ld === td ? '하루 마무리' : '한마디 남기기'}</button>` : ''}`); }
  renderWrong();
  $('sesh').textContent = `${nice(ld)} 기록`; const ss = sessions(ld);
  fill($('sess'), ss.length ? ss.map(x => `<button class="ses" data-a="ses" data-d="${ld}" data-id="${esc(x.id)}" data-k="${esc(x.id)}"><span class="num soft">${clock(x.s)}~${clock(x.e)}</span><span><span class="row"><i class="dot" style="${scol(x)}"></i>${esc(sname(x))}</span>${x.t ? `<small>${esc(x.t)}</small>` : ''}</span><b class="num">${hm(x.sec / 60)}</b></button>`).join('') : '<p class="empty">기록이 없어요. 타이머를 깜빡했다면 직접 추가할 수 있어요.</p>');
  const h0 = addD(tm, -15 * 7), lv = (m, g) => m <= 0 ? 0 : clamp(Math.floor(m / g * 4 + 1e-6), 1, 4); /* 가장 진한 칸은 그날 목표를 다 채운 날뿐이다 */ let n = 0, cells = '';
  for (let i = 0; i < 112; i++) { const d = addD(h0, i), m = daySec(d) / 60; if (m) n++; cells += d > td ? '<i style="visibility:hidden"></i>' : `<i style="background:var(--h${lv(m, goalOf(d))})" title="${md_(d)} ${hm(m)}"></i>`; }
  fill($('heat'), `<div class="heat" role="img" aria-label="최근 16주 동안 ${n}일 공부했어요">${cells}</div><p class="key">${n}일 공부 <span class="end">없음</span>${[0, 1, 2, 3, 4].map(i => `<i style="background:var(--h${i})"></i>`).join('')}<span>목표 달성</span></p>`);
  renderRev();
}
let revT = null, revE = '';
function renderRev() {
  { const no = SOLO && !apiKey(); $('rev').hidden = no; if (no) return; }
  const r = S.state.review;
  fill($('rev'), `<div class="row wrapx"><h2>클로드의 한 주 피드백</h2><button class="btn sm end" data-a="review" data-k="rv" ${revT !== null ? 'disabled' : ''}>${r ? '다시 받기' : '피드백 받기'}</button></div>${revE ? `<p class="err">${esc(revE)}</p>` : ''}${revT !== null ? `<div class="rv">${revT ? md(revT) : '기록을 읽고 있어요'}</div>` : r ? `<div class="rv">${md(r.text)}</div><small>${nice(dayOf(r.at))}에 받음</small>` : '<p class="soft">최근 2주 공부 기록과 할 일을 보고, 잘된 점과 다음 주에 바꿀 점을 짚어 줍니다.</p>'}`);
}
function facts(n) {
  const td = today(), out = [];
  for (let i = n - 1; i >= 0; i--) { const d = addD(td, -i), t = all().filter(t => t.d === d); out.push(`${d}(${WD[wday(d)]}) 공부 ${hm(daySec(d) / 60)}${bySubj([d]).map(x => `, ${x.n} ${hm(x.sec / 60)}`).join('')}${t.length ? `, 할 일 ${t.filter(x => x.done).length}/${t.length}` : ''}`); }
  return out.join('\n');
}
const goalsTxt = () => Object.values(S.goals).filter(g => g.due >= today()).sort((a, b) => a.due < b.due ? -1 : 1).slice(0, 12).map(g => `${g.t} ${g.due} (${dday(g.due)})`).join(', ') || '없음';
async function review() {
  revT = ''; revE = ''; renderRev();
  try {
    if (!await getSample()) throw {code: 'none'};
    const est = all().filter(t => t.done && t.m && spent(t.id) > 60).slice(-15).map(t => `${t.t}: 예상 ${t.m}분, 실제 ${Math.round(spent(t.id) / 60)}분`).join('\n');
    const {text} = await sample(`한국 학생의 공부 기록을 보고 한 주 피드백을 써 줘. 한국어 해요체로, 400자 안팎. 숫자를 근거로 잘된 점 1가지, 문제 1~2가지, 다음 주에 바로 할 수 있는 행동 2~3가지를 써. 기록에 없는 일은 추측하지 말고, 기록이 적으면 적다고 말해. 과한 칭찬은 하지 마.\n\n하루 목표: ${hm(cfg().goal)}\n다가오는 기한: ${goalsTxt()}\n지난 2주(마지막 줄이 오늘, 오늘은 아직 진행 중):\n${facts(14)}\n${est ? '예상과 실제 시간:\n' + est : ''}`, {cache: false, onText: ({text}) => { revT = text; renderRev(); }});
    patch('state', 'review', {text, at: Date.now()});
  } catch (e) { revE = e && e.code === 'none' ? NOAI : why(e); }
  revT = null; renderRev();
}

/* ---------- 질문 ---------- */
let kt = null;
function katexLoad() {
  if (kt) return; kt = 1;
  const u = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.', l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = u + 'css'; l.crossOrigin = 'anonymous'; l.integrity = 'sha384-n8MVd4RsNIU0tAv4ct0nTaAbDJwPJzDEaqSD1odI+WdtXRGWt2kTvGFasHpSy3SV'; document.head.append(l);
  loadJs(u + 'js', 'sha384-XjKyOOlGwcjNTAIQHIpgOno0Hl1YQqzUOEleOLALmuqehneUG+vnGctmUb0ZY0l8').then(() => { $('chat')._h = ''; renderAsk(); }, () => { kt = null; });
}
const tex = (a, big, src) => { if (window.katex) try { return `<span class="${big ? 'mx' : ''}" ${big ? 'style="display:block"' : ''}>${katex.renderToString(a, {displayMode: big, throwOnError: false, trust: false})}</span>`; } catch {} return esc(src); };
function md(src) {
  const hold = [], keep = h => '\u0001' + (hold.push(h) - 1) + '\u0001';
  let s = String(src).replace(/\u0001/g, '');
  s = s.replace(/```[^\n]*\n([\s\S]*?)(```|$)/g, (_, c) => '\n' + keep(`<pre>${esc(c)}</pre>`) + '\n');
  s = s.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (m, a, b) => keep(tex(a || b, true, m)));
  s = s.replace(/\\\(([\s\S]+?)\\\)|\$([^\s$](?:[^$\n]*[^\s$])?)\$/g, (m, a, b) => keep(tex(a || b, false, m)));
  s = esc(s).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  const out = []; let list = '', rows = [];
  const shut = () => { if (list) { out.push(`</${list}>`); list = ''; } if (rows.length) { out.push(`<div class="tw"><table>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`); rows = []; } };
  for (const l of s.split('\n')) {
    let m;
    if (/^\s*\|.*\|\s*$/.test(l)) { if (list) shut(); if (!/^[\s|:-]+$/.test(l)) rows.push(l.trim().slice(1, -1).split('|').map(x => x.trim())); }
    else if (m = l.match(/^\s*[-*•]\s+(.*)/)) { if (list !== 'ul') { shut(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${m[1]}</li>`); }
    else if (m = l.match(/^\s*(\d+)[.)]\s+(.*)/)) { if (list !== 'ol') { shut(); out.push(`<ol start="${m[1]}">`); list = 'ol'; } out.push(`<li>${m[2]}</li>`); }
    else if (!l.trim()) { if (list === 'ul') shut(); if (rows.length) shut(); }
    else { shut(); if (m = l.match(/^#{1,6}\s+(.*)/)) out.push(`<h4>${m[1]}</h4>`); else if (/^\s*-{3,}\s*$/.test(l)) continue; else if (/^\s*\u0001\d+\u0001\s*$/.test(l)) out.push(`<div>${l.trim()}</div>`); else out.push(`<p>${l}</p>`); }
  }
  shut();
  return out.join('').replace(/\u0001(\d+)\u0001/g, (_, i) => hold[i]);
}
let chat = [], ans = null, actl = null, aerr = '';
function renderAsk() {
  if (SOLO) { const no = !apiKey(); $('askcard').hidden = !no; $('chat').hidden = $('askf').hidden = no; if (no) return; }
  katexLoad();
  const ts = ans ? chat : (S.state.chat && S.state.chat.turns) || []; if (!ans) chat = ts;
  $('how').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === cfg().how));
  fill($('chat'), (ts.length || ans ? ts.map(t => t.r === 'user' ? `<div class="me">${esc(t.c)}${t.p ? `<br><small>사진 ${t.p}장</small>` : ''}</div>` : `<div class="cl">${md(t.c)}</div>`).join('') : `<div style="display:grid;gap:6px;padding-top:4px"><h2>막히는 게 있으면 물어보세요</h2><p class="soft">클로드는 내 할 일과 기한, 공부 시간을 알고 답해요. "내일 영어 단어 30분 추가해 줘"처럼 말하면 할 일에도 넣어 줍니다.</p></div><div class="sug">${['이차함수 최댓값 구하는 법을 예제로 알려 줘', '오늘 할 일 중에 뭐부터 하면 좋을까?', '집중이 안 될 때 바로 해 볼 수 있는 방법 알려 줘'].map(t => `<button class="chip" data-a="sug" data-t="${t}">${t}</button>`).join('')}</div>`)
    + (ans ? `<div class="cl">${ans.t ? md(ans.t) : '<p class="soft">생각하고 있어요</p>'}</div><div><button class="btn sm" data-a="astop">멈추기</button></div>` : '') + (aerr ? `<p class="err">${esc(aerr)}</p>` : ''));
}
async function askQ(text) {
  const im = pics.a.map(x => x.f); if (ans || (!text && !im.length)) return;
  text = text || '이 사진의 문제를 봐 줘.'; aerr = ''; chat = [...chat, {r: 'user', c: text.slice(0, 8000), ...(im.length ? {p: im.length} : {})}];
  $('q').value = ''; $('q').style.height = ''; pics.a = []; renderUp(); draft();
  ans = {t: ''}; actl = new AbortController(); renderAsk(); const bottom = () => { const n = $('chat').lastElementChild; if (n && innerHeight + scrollY > document.body.scrollHeight - 260) scrollTo(0, document.body.scrollHeight); }; scrollTo(0, document.body.scrollHeight);
  const td = today(), open = all().filter(t => !t.done && t.d && t.d <= addD(td, 7)).sort((a, b) => a.d < b.d ? -1 : 1).slice(0, 400);
  const rules = `너는 한국 학생의 공부 앱 안에 있는 공부 도우미다. 한국어 해요체로, 학생 눈높이에서 짧고 정확하게 답한다. 수식은 인라인이면 \\( \\), 따로 쓰면 $$ $$ 안에 LaTeX로 쓴다. 이모지는 쓰지 않는다.
${cfg().how === 'hint' ? '문제 풀이를 물으면 답을 바로 주지 말고, 막힌 지점을 짚는 힌트와 다음에 해 볼 한 단계를 먼저 준다. 학생이 풀이나 답을 달라고 하면 그때 전체 풀이를 보여 준다.' : '문제 풀이를 물으면 단계별 전체 풀이와 답을 보여 주고, 마지막에 핵심 개념을 한 줄로 정리한다.'}
계산은 검산하고, 확실하지 않으면 그렇다고 말한다. 학생이 할 일을 넣어 달라고 할 때만 add_tasks를 쓴다.
[학생 상황] 오늘 ${td}(${WD[wday(td)]}). 오늘 공부 ${hm(todaySec() / 60)}, 하루 목표 ${hm(cfg().goal)}. 과목: ${cfg().subj.map(s => s.n).join(', ')}. 기한: ${goalsTxt()}.
[밀린 일과 앞으로 7일 할 일]\n${open.map(t => `${t.d} ${sname(t)} ${t.t}${t.m ? ` ${t.m}분` : ''}`).join('\n') || '없음'}`;
  const tools = [{name: 'add_tasks', description: '학생의 할 일 목록에 새 할 일을 넣는다. 넣은 개수를 돌려준다. 학생이 추가해 달라고 했을 때만 쓴다.',
    inputSchema: {type: 'object', properties: {tasks: {type: 'array', items: {type: 'object', properties: {title: {type: 'string'}, date: {type: 'string', description: 'YYYY-MM-DD'}, minutes: {type: 'number'}, subject: {type: 'string'}}, required: ['title', 'date']}}}, required: ['tasks']},
    execute({tasks}) {
      const ids = (Array.isArray(tasks) ? tasks : []).filter(x => x && x.title).map((x, i) => { const id = nid() + i, s = cfg().subj.find(s => s.n === x.subject); put('tasks', id, mk({t: String(x.title).slice(0, 200), d: isDay(x.date) ? x.date : td, m: clamp(Math.round(+x.minutes) || 0, 0, 600), sj: s ? s.id : '', o: Date.now() + i})); return id; });
      if (!ids.length) throw new Error('넣을 할 일이 없음');
      toast(`할 일 ${ids.length}개를 넣었어요`, '되돌리기', () => ids.forEach(id => del('tasks', id))); return `${ids.length}개 추가함`;
    }}];
  const keepA = t => { if (t) chat = [...chat, {r: 'assistant', c: t.slice(0, 12000)}]; };
  try {
    if (!await getSample()) throw {code: 'none'};
    const turns = chat.slice(-20); while (turns.length && turns[0].r !== 'user') turns.shift();
    const r = await sample([{role: 'user', content: rules}, ...turns.map(t => ({role: t.r, content: t.c + (t.p && t !== turns[turns.length - 1] ? ' (사진 첨부했음)' : '')}))], {cache: false, signal: actl.signal, ...(im.length ? {images: im} : {}), ...(lim && lim.tools ? {tools} : {}), onText: ({text}) => { ans = {t: text}; renderAsk(); bottom(); }});
    keepA(r.text); if (r.truncated) aerr = '답이 길어서 중간에 끊겼어요. 이어서 써 달라고 해 보세요.';
  } catch (e) { keepA(e && e.text); if (!(e && e.code === 'cancelled')) aerr = e && e.code === 'none' ? NOAI : why(e); }
  let n = 0; const save = []; for (const t of chat.slice().reverse()) { n += t.c.length; if (n > 45000 || save.length >= 40) break; save.unshift(t); }
  put('state', 'chat', {turns: save, at: Date.now()}); ans = null; actl = null; renderAsk();
}

/* ---------- 창(시트) ---------- */
const sheet = $('sheet');
const subjOpts = v => opt('', v, '과목 없음') + cfg().subj.map(s => opt(s.id, v, s.n)).join('');
let st;
let dirty = false, from = null;
function shut() { if (!sheet.open) return; clearTimeout(st); if (calm()) return sheet.close(); sheet.classList.add('out'); st = setTimeout(() => { sheet.classList.remove('out'); sheet.close(); }, 180); }
function open(html, save) {
  clearTimeout(st); sheet.classList.remove('out'); document.body.append($('toast')); dirty = false;
  if (!sheet.open) { const a = document.activeElement; from = a && a !== document.body ? {el: a, k: a.dataset.k, id: a.id} : null; }
  sheet.innerHTML = `<form>${html}</form>`; sheet.setAttribute('aria-label', (sheet.querySelector('h2') || {}).textContent || '창');
  /* 닫히는 중에 한 번 더 눌러도 두 번 저장되지 않는다 */
  sheet.querySelector('form').onsubmit = e => { e.preventDefault(); if (sheet.classList.contains('out') || !sheet.open) return; if (save(new FormData(e.target)) !== false) shut(); };
  if (!sheet.open) sheet.showModal ? sheet.showModal() : sheet.setAttribute('open', ''); sheet.scrollTop = 0;
}
sheet.addEventListener('close', () => { document.body.append($('toast')); const f = from; from = null; if (!f) return; const el = f.el.isConnected ? f.el : f.k ? document.querySelector(`[data-k="${CSS.escape(f.k)}"]`) : null; if (el && el.offsetParent) el.focus({preventScroll: true}); });
sheet.addEventListener('input', e => { if (!e.target.readOnly) dirty = true; });
/* 바깥을 눌러 닫을 때, 고친 것이 있으면 버리지 않고 알려 준다 */
sheet.addEventListener('click', e => { if (e.target !== sheet) return; if (!dirty) return shut(); move(sheet.firstElementChild, [{transform: 'none'}, {transform: 'translateX(-7px)'}, {transform: 'translateX(7px)'}, {transform: 'none'}], 260); toast('고친 내용이 있어요. 저장하거나 닫기를 눌러 주세요'); });
sheet.addEventListener('cancel', e => { if (e.target !== sheet) return; e.preventDefault(); shut(); });
const foot = (extra = '') => `<div class="foot"><button class="btn main grow">저장</button>${extra}<button type="button" class="btn bare" data-a="close">닫기</button></div>`;

/* ---------- 가져오기 ---------- */
/* 새 계획만 골라 더하고, 이미 있는 할 일과 공부 시간, 설정은 건드리지 않는다 */
let inPack = null, inNew = null;
const recs = (o, c) => Object.entries(o[c] && typeof o[c] === 'object' ? o[c] : {}).filter(([id, v]) => v && typeof v === 'object' && /^[\w.~:@+-]{1,150}$/.test(id));
const stem = id => id.split('~')[0]; /* 반복 할 일은 날짜만 다른 같은 할 일이다 */
function findNew(o) {
  const G = Object.fromEntries(recs(o, 'goals').filter(([, g]) => typeof g.t === 'string' && isDay(g.due))), T0 = recs(o, 'tasks'), mine = new Set(Object.keys(S.tasks).map(stem)), key = t => t.d + '|' + t.t.trim(), same = new Set(all().map(key)), seen = new Set(ls.get('seen') || []), by = new Map(), back = []; let dup = 0;
  for (const [id, v] of T0) {
    if (typeof v.t !== 'string' || !v.t.trim() || v.done) continue;
    const goal = G[v.goal] || S.goals[v.goal] ? v.goal : '', t = mk({...v, t: v.t.slice(0, 200), sj: String(v.sj || ''), d: isDay(v.d) ? v.d : '', due: isDay(v.due) ? v.due : '', m: clamp(Math.round(+v.m) || 0, 0, 720), star: v.star ? 1 : 0, rep: ['daily', 'weekday', 'weekly'].includes(v.rep) ? v.rep : '', note: String(v.note || ''), o: +v.o || Date.now(), done: 0, goal});
    if (mine.has(stem(id)) || same.has(key(t))) { dup++; continue; }
    if (seen.has(id)) { back.push([id, t]); continue; }
    if (!by.has(goal)) by.set(goal, []); by.get(goal).push([id, t]);
  }
  const used = new Set(T0.map(([, v]) => v.goal)), date = (a, b) => (a[1].d || '9') < (b[1].d || '9') ? -1 : (a[1].d || '9') > (b[1].d || '9') ? 1 : a[1].o - b[1].o;
  for (const id of Object.keys(G)) if (!S.goals[id] && !used.has(id)) by.set(id, []);
  const gs = [...by].map(([id, ts]) => ({id, t: id ? (S.goals[id] || G[id]).t : '따로 적은 할 일', due: id ? (S.goals[id] || G[id]).due : '', has: !!(id && S.goals[id]), ts: ts.sort(date), on: 1})).sort((a, b) => !a.id - !b.id || (a.due < b.due ? -1 : 1));
  if (back.length) gs.push({id: '~', t: '전에 빼거나 지운 할 일', due: '', ts: back.sort(date), on: 0});
  return {G, gs, dup, subs: o.state && o.state.settings && Array.isArray(o.state.settings.subj) ? o.state.settings.subj.filter(x => x && x.id && typeof x.n === 'string' && x.n.trim()) : [], songs: recs(o, 'songs').filter(([id, x]) => typeof x.n === 'string' && !S.songs[id] && !fixed[id])};
}
function pickNew(o) {
  const n = findNew(o), any = n.gs.some(g => g.on), only = !any && n.songs.length && !recs(o, 'tasks').length, sn = id => (n.subs.find(x => x.id === id) || subj(id) || {}).n || '', span = ts => { const d = ts.map(x => x[1].d).filter(Boolean); return d.length ? (d[0] === d[d.length - 1] ? nice(d[0]) : `${nice(d[0])} ~ ${nice(d[d.length - 1])}`) : ''; };
  inPack = o; inNew = n;
  const box = (g, i) => { const info = [g.ts.length ? `할 일 ${g.ts.length}개` : '기한만 있어요', span(g.ts), g.due ? `기한 ${md_(g.due)}` : '', g.has ? '이미 있는 계획에 더해요' : ''].filter(Boolean).join(' · ');
    return `<div class="nw"><input type="checkbox" data-ng="${i}" ${g.ts.length ? '' : 'name="g" value="' + esc(g.id) + '"'} ${g.on ? 'checked' : ''} aria-label="${esc(g.t)} 모두 고르기">${g.ts.length ? `<details><summary><span><b>${esc(g.t)}</b><small>${esc(info)}</small></span></summary>${g.ts.map(([id, t]) => `<label><input type="checkbox" name="t" value="${esc(id)}" data-nt="${i}" ${g.on ? 'checked' : ''}><span>${esc(t.t)}<small>${esc([t.d ? nice(t.d) : '날짜 없음', sn(t.sj), t.m ? hm(t.m) : ''].filter(Boolean).join(' · '))}</small></span></label>`).join('')}</details>` : `<p><b>${esc(g.t)}</b><small>${esc(info)}</small></p>`}</div>`; };
  open(`<h2>${any ? '새 계획 고르기' : only ? '새 노래 가져오기' : '새로운 계획이 없어요'}</h2><p>${any ? '고른 것만 더해요. 지금 있는 할 일, 공부 시간, 설정은 그대로 둬요.' : only ? '고른 노래만 더하고 나머지는 그대로 둬요.' : '가져온 할 일은 모두 이미 있거나, 끝났거나, 전에 뺀 것이에요. 아무것도 바꾸지 않았어요.'}${any && n.dup ? ` 이미 있는 할 일 ${n.dup}개는 뺐어요.` : ''}</p>
    ${n.gs.length ? `<div>${n.gs.map(box).join('')}</div>` : ''}
    ${n.songs.length ? `<div>${n.songs.map(([id, x]) => `<div class="nw"><input type="checkbox" name="s" value="${esc(id)}" ${only ? 'checked' : ''} aria-label="노래 ${esc(x.t)}"><p><b>${esc(x.t || '노래')}</b><small>피아노 노래</small></p></div>`).join('')}</div>` : ''}
    <details class="soft"><summary>공부 시간과 설정까지 전부 옮기기</summary><p style="margin:0 0 12px">새 기기로 옮길 때 쓰세요. 공부 시간, 목표, 설정, 노래까지 모두 가져오고, 같은 항목은 가져온 내용으로 바뀌어요.</p><button type="button" class="btn sm" data-a="inall">전부 옮기기</button></details>
    <div class="foot">${n.gs.length || n.songs.length ? '<button class="btn main grow" id="nwgo">넣기</button>' : ''}<button type="button" class="btn bare" data-a="close">닫기</button></div>`, f => takeNew(new Set(f.getAll('t')), new Set(f.getAll('g')), new Set(f.getAll('s'))));
  sheet.querySelectorAll('.nw details').forEach(d => { if (d.querySelectorAll('label').length <= 5 && n.gs.length < 3 && d.parentNode.firstElementChild.checked) d.open = true; });
  countNew();
}
function countNew() {
  sheet.querySelectorAll('[data-ng]').forEach(g => { const c = [...sheet.querySelectorAll(`[data-nt="${g.dataset.ng}"]`)]; if (!c.length) return; const k = c.filter(x => x.checked).length; g.checked = k === c.length; g.indeterminate = k > 0 && k < c.length; });
  const b = $('nwgo'); if (!b) return; const k = sheet.querySelectorAll('[name=t]:checked').length, e = sheet.querySelectorAll('[name=g]:checked,[name=s]:checked').length; b.disabled = !(k + e); b.textContent = k ? `할 일 ${k}개 넣기` : e ? '넣기' : '넣을 것을 골라 주세요';
}
function takeNew(ts, gs, ss) {
  const n = inNew; if (!n) return; const pick = n.gs.flatMap(g => g.ts).filter(([id]) => ts.has(id)), songs = n.songs.filter(([id]) => ss.has(id)), add = [], to = {}, old = cfg().subj, seen = ls.get('seen') || [];
  const sj = id => { if (!id) return ''; if (id in to) return to[id]; const x = n.subs.find(s => s.id === id); if (!x) return to[id] = subj(id) ? id : ''; const has = old.find(s => s.n.trim() === x.n.trim()); if (has) return to[id] = has.id; const k = subj(id) ? nid() : String(id); add.push({id: k, n: x.n.trim().slice(0, 30), c: clamp(+x.c || 1, 1, 8)}); return to[id] = k; };
  const goals = [...new Set([...gs, ...pick.map(([, t]) => t.goal)])].filter(id => id && !S.goals[id] && n.G[id]);
  goals.forEach(id => put('goals', id, n.G[id])); pick.forEach(([id, t]) => put('tasks', id, {...t, sj: sj(t.sj)})); songs.forEach(([id, x]) => put('songs', id, x)); if (add.length) saveCfg({subj: [...old, ...add]});
  ls.set('seen', [...new Set([...seen, ...n.gs.flatMap(g => g.ts.map(x => x[0]))])].slice(-8000)); inPack = inNew = null; render();
  toast(pick.length ? `새 할 일 ${pick.length}개를 넣었어요` : '가져왔어요', '되돌리기', () => { pick.forEach(([id]) => del('tasks', id)); goals.forEach(id => del('goals', id)); songs.forEach(([id]) => del('songs', id)); if (add.length) saveCfg({subj: cfg().subj.filter(s => !add.some(a => a.id === s.id))}); ls.set('seen', seen); render(); });
}
function takeAll(o) {
  const was = []; for (const c of COLS) for (const [id, v] of recs(o, c)) { if ((c === 'state' && id === 'timer') || (c === 'days' && !isDay(id))) continue; was.push([c, id, S[c][id] || null]); if (c === 'days' || c === 'state') patch(c, id, v); else put(c, id, v); }
  inPack = inNew = null; sel = today(); shut(); render(); toast(`${was.length}개 항목을 가져왔어요`, '되돌리기', () => { was.forEach(([c, id, v]) => write(c, id, v)); render(); });
}

/* 끝낸 뒤에 무엇을 공부했는지 정한다 */
function tagFin(task, sj) { const t = S.tasks[task], b = subj(sj); piecesOf(fin.d, fin.id).forEach(p => patch('days', p.d, {s: {[fin.id]: {task: task || '', t: t ? t.t : '', sj: sj || '', sn: b ? b.n : ''}}})); if (fin.back) fin.back.x = {...fin.back.x, task: task || '', subj: sj || ''}; fin = {...fin, task: task || '', subj: sj || ''}; render(); }
/* 시간과 분 두 칸 */
const hmBox = (l, id, m, ph = '') => `<div class="f" role="group" aria-label="${l}"><span class="fl">${l}</span><div class="row hmb"><input id="${id}h" name="h" inputmode="numeric" maxlength="9" value="${m >= 60 ? Math.floor(m / 60) : ''}" placeholder="0" aria-label="시간"><span>시간</span><input id="${id}m" name="m" inputmode="numeric" maxlength="9" value="${m ? m % 60 : ''}" placeholder="${ph || 0}" aria-label="분"><span>분</span></div></div>`;
const toMin = v => { v = String(v == null ? '' : v).trim(); let x; if (/^\d+(\.\d+)?$/.test(v)) return Math.round(+v); if (x = v.match(/^(\d+):(\d{1,2})$/)) return x[1] * 60 + +x[2]; x = v.match(/^(?:(\d+(?:\.\d+)?)\s*시간)?\s*(반)?\s*(?:(\d+)\s*분)?$/); return x && v ? Math.round((x[1] || 0) * 60) + (x[2] ? 30 : 0) + +(x[3] || 0) : NaN; };
const formMin = f => { const h = String(f.get('h') || '').trim(), m = String(f.get('m') || '').trim(); return /시간|:/.test(m) ? toMin(m) : /시간|:/.test(h) ? toMin(h) : (h ? +h : 0) * 60 + (m ? toMin(m) : 0); };
/* 이 시간이 말이 되는지 살핀다. 고칠 말이 있으면 돌려준다 */
function badSes(id, start, sec) {
  if (!(sec >= 60)) return '공부한 시간을 적어 주세요.'; if (sec > 86400) return '24시간보다 길 수는 없어요.'; if (!(start > 0)) return '날짜와 시작 시각을 적어 주세요.';
  const e = start + sec * 1000; if (start > Date.now()) return '아직 오지 않은 시각이에요.'; if (e > Date.now() + 6e4) return `지금은 ${ampm(Date.now())}이에요. ${ampm(start)}에 시작했다면 ${hm(Math.floor((Date.now() - start) / 6e4))}까지 적을 수 있어요.`; return '';
}
const clash = (id, start, sec) => { const e = start + sec * 1000; for (const d of [addD(dayOf(start), -1), dayOf(start), addD(dayOf(start), 1)]) for (const x of sessions(d)) if (x.id !== id && x.s < e - 6e4 && x.e > start + 6e4) return x; return null; };

const ACT = {
  askcopy: () => { const a = ls.get('ask'); setTimeout(askSent, 300); if (a) navigator.clipboard.writeText(askTxt(a)).then(() => toast('요청을 복사했어요. 클로드에 붙여 넣어 주세요'), () => toast('복사하지 못했어요. 다시 눌러 주세요')); },
  askpaste: async () => { let t = ''; try { t = await navigator.clipboard.readText(); } catch { $('ans').focus(); return toast('칸을 길게 눌러 붙여 넣어 주세요'); } $('ans').value = t; if (takeAnswer(t)) shut(); },
  askhint: () => { navigator.clipboard.writeText('나는 한국 학생이야. 지금부터 보내는 문제는 답을 바로 알려 주지 말고 힌트부터 하나씩 줘. 내가 풀이를 적으면 어디서 틀렸는지 짚어 주고, "풀이까지"라고 하면 그때 전체 풀이를 단계별로 설명해 줘.').then(() => toast('복사했어요. 클로드에 붙여 넣고 문제를 보내 주세요'), () => {}); },
  askback: () => { const a = ls.get('ask'); if (a) askSheet(a, true); },
  key: () => {
    const has = apiKey(), c = cfg(), M = [['claude-opus-5-6', 'Opus 5.6 (가장 똑똑함)'], ['claude-sonnet-5-6', 'Sonnet 5.6 (절반 가격)'], ['claude-haiku-5-5', 'Haiku 5.5 (가장 저렴)']];
    open(`<h2>클로드 API 키</h2><p>키를 넣으면 이 앱에서 바로 계획을 짜고 질문할 수 있어요. 클로드 구독과는 별개로, 쓴 만큼 요금이 나와요.</p><ol class="steps"><li><a href="https://platform.claude.com/keys/api-keys" target="_blank" rel="noopener">클로드 콘솔</a>에 가입하고 금액을 충전해요.</li><li>콘솔에서 월 사용 한도를 낮게 정해 두면 안심이에요.</li><li>새 키를 만들어 아래에 붙여 넣어요.</li></ol>
    <label class="f" for="kk">API 키<input id="kk" name="k" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${has ? '저장된 키가 있어요' : 'sk-ant-…'}"></label><label class="f" for="km">모델<select id="km" name="m">${M.map(([v, l]) => opt(v, c.model, l)).join('')}</select></label>
    <p class="err" id="kerr" hidden></p><p class="soft">키는 이 기기에만 저장되고 클로드로만 전송돼요. 다른 사람과 함께 쓰는 기기에는 넣지 마세요.${spent$().usd ? ` 이번 달에 쓴 금액은 약 $${spent$().usd.toFixed(2)}예요.` : ''}</p>${has ? '<div><button type="button" class="btn sm" data-a="keydel">키 지우기</button></div>' : ''}${foot()}`,
    f => { const k = String(f.get('k')).trim() || has, m = f.get('m'), say = t => { $('kerr').textContent = t; $('kerr').hidden = false; }; if (!k) { say('키를 붙여 넣어 주세요.'); return false; }
      const b = sheet.querySelector('.foot .main'); b.disabled = true; b.textContent = '확인하는 중';
      (async () => { let e = ''; try { await loadJs('vendor/anthropic.js'); await loadJs('claude.js'); e = await SoloClaude.check(k, m); } catch (x) { e = 'offline'; }
        if (e) { if ($('kerr')) { b.disabled = false; b.textContent = '저장'; say(why({code: e})); } return; }
        ls.set('key', k); sample = null; saveCfg({model: m}); shut(); toast('클로드를 연결했어요'); later(() => getSample().catch(() => {})); render(); })();
      return false; });
  },
  keydel: () => { ls.set('key', null); sample = null; lim = null; renderUp(); shut(); render(); toast('이 기기에서 키를 지웠어요'); },
  close: () => shut(),
  fs: () => { fsTried = true; fsEl() ? fsOff() : fsOn('app', true); },
  wrap: ({d}) => {
    const td = today(), now = d === td, to = addD(td, 1), day = all().filter(t => t.d === d), un = now ? day.filter(t => !t.done && !t.rep).sort(order) : [], dn = day.filter(t => t.done).length, sec = daySec(d), gl = goalOf(d), memo = S.days[d] && S.days[d].n || '';
    open(`<h2>${now ? '오늘 하루 마무리' : `${nice(d)} 돌아보기`}</h2><div class="wst"><span><b>${hm(Math.floor(sec / 60))}</b>공부</span><span><b>${Math.floor(sec / 60 / gl * 100)}%</b>목표 ${hm(gl)}</span><span><b>${dn}/${day.length}</b>끝낸 일</span></div>${tenMin(d)}
    ${un.length ? `<fieldset class="f"><legend>내일로 넘길 일</legend><div>${un.map(t => `<label class="wmv"><input type="checkbox" name="mv" value="${esc(t.id)}" checked><span>${esc(t.t)}</span></label>`).join('')}</div></fieldset>` : ''}
    <label class="f" for="wn">${now ? '오늘의 한마디' : '한마디'}<textarea id="wn" name="n" rows="2" maxlength="300" placeholder="잘한 점이나 내일의 나에게 할 말">${esc(memo)}</textarea></label>${foot().replace('저장', now ? '마무리' : '저장')}`,
    f => { const ids = f.getAll('mv').filter(id => S.tasks[id]), was = ids.map(id => [id, S.tasks[id]]), n = f.get('n').trim(); ids.forEach(id => put('tasks', id, {...S.tasks[id], d: to})); if (n !== memo) patch('days', d, {n}); if (now) ls.set('wrap', td); render();
      const next = all().filter(t => t.d === to && !t.done || ids.includes(t.id)), seen_ = new Set(next.map(t => t.id)), m = next.reduce((a, t) => a + (t.m || 0), 0);
      toast(now ? `수고했어요. 내일은 ${seen_.size ? m ? `${seen_.size}개, ${hm(m)}이에요` : `${seen_.size}개예요` : '아직 비어 있어요'}` : '남겨 두었어요', was.length ? '되돌리기' : '', () => was.forEach(([id, t]) => put('tasks', id, t))); });
  },
  copyurl: async () => { try { await navigator.clipboard.writeText($('hl').value); toast('주소를 복사했어요'); } catch { $('hl').focus(); $('hl').select(); toast('주소를 길게 눌러 복사해 주세요'); } },
  um: ({v}) => { um = v; render(); }, ud: ({d}) => { ud = d; render(); },
  mode: ({m}) => { if (live()) return; clearT({mode: m, round: 0, len: 0}); render(); },
  start: () => { startT(); setFull(true); poke(); }, pause: pauseT,
  stop: () => { const o = stopT(full); if (full && o) { fin = o; if (pane) setPane(''); renderFull(); paintT(); poke(); DN.fdig.wave(); DN.bead.wave(); } else setFull(false); },
  more: () => { T = {...T, len: T.len + 300}; saveT(); toast('5분 늘렸어요', '되돌리기', () => { if (live() && T.len > 300) { T = {...T, len: T.len - 300}; saveT(); } }); },
  backt: backT,
  rest: () => restT(cfg().brk),
  restm: () => { restT(5); toast('5분 더 쉬어요'); },
  fopen: ({p}) => setPane(p),
  fpick: ({id}) => { if (fin) tagFin(id, S.tasks[id] && S.tasks[id].sj || fin.subj); else if (!live()) { T = {...T, task: id, subj: S.tasks[id] && S.tasks[id].sj || T.subj}; saveT(); render(); } else if (T.task !== id) switchT(id); setPane(''); },
  fsub: ({id}) => { if (fin) tagFin('', id); else if (live()) switchT('', id); else { T = {...T, task: '', subj: id}; saveT(); render(); } setPane(''); },
  fdone: () => { const id = T.task, t = S.tasks[id]; if (!t) return; if (isW(t)) { switchT(''); if (pane !== 'pick') setPane('pick'); return askW(id); } switchT(''); check(id, true); if (pane !== 'pick') setPane('pick'); toast(`${t.t.length > 16 ? t.t.slice(0, 16) + '…' : t.t} 완료`, '되돌리기', () => check(id, false)); },
  findone: () => { if (isW(S.tasks[fin.task])) return askW(fin.task); check(fin.task, true); render(); },
  music: () => { sound(); setFull(true); if (pane !== 'music') setPane('music'); },
  mset: ({n, v}) => { sound(); if (n === 'pno') { heard = !!v; playing = ''; } saveCfg({[n]: v}); ambient(); piano(); render(); },
  msong: ({id}) => { sound(); heard = true; playing = ''; saveCfg({pno: 'mine', song: id}); if (pl) { pl.kind = 'mine'; pl.skip(); } piano(); },
  mnext: () => { sound(); heard = true; if (pl) { const l = songs(); if (pnoOf() === 'mine' && l.length > 1) { const k = l.findIndex(x => x.id === playing); saveCfg({song: l[(k + 1) % l.length].id}); } pl.skip(); } piano(); },
  mdel: ({id}) => { const x = S.songs[id]; del('songs', id); if (playing === id && pl) { playing = ''; pl.skip(); } later(piano); toast('곡을 지웠어요', '되돌리기', () => put('songs', id, x)); },
  mstop: () => conv && conv.ctl.abort(),
  amopen: () => { if (pnoOf() || heard) { heard = false; saveCfg({pno: ''}); piano(); toast('애플 뮤직과 겹치지 않게 이 앱의 피아노를 껐어요'); } },
  amdel: ({i}) => { const a = cfg().am, x = a[+i]; saveCfg({am: a.filter((_, k) => k !== +i)}); toast('링크를 지웠어요', '되돌리기', () => saveCfg({am: [...cfg().am, x]})); },
  fset: ({n, v}) => { saveCfg({[n]: n === 'hide' ? !!v : n === 'flow' ? +v : v}); Flow.wake(); },
  skip: () => { clearT(); startT(); setFull(true); },
  focus: () => setFull(!full),
  goalset: () => { const g = cfg().goal; open(`<h2>오늘 목표 시간</h2><p class="soft">매일 이 시간을 100%로 두고 달성률을 계산해요.</p><div class="two"><label class="f" for="gh">시간<input id="gh" name="h" inputmode="numeric" value="${Math.floor(g / 60)}"></label><label class="f" for="gm">분<input id="gm" name="m" inputmode="numeric" value="${g % 60}"></label></div><div class="row wrapx">${[60, 120, 180, 240, 300, 360, 480, 600].map(m => `<button type="button" class="chip" data-a="gpre" data-m="${m}">${hm(m)}</button>`).join('')}</div><p class="err" id="gerr" hidden>5분에서 24시간 사이로 정해 주세요.</p>${foot()}`,
    f => { const m = (parseInt(f.get('h')) || 0) * 60 + (parseInt(f.get('m')) || 0); if (m < 5 || m > 1440) { $('gerr').hidden = false; return false; } if (m !== g) keepGoals(g); saveCfg({goal: m}); }); },
  gpre: ({m}) => { dirty = true; $('gh').value = Math.floor(m / 60); $('gm').value = m % 60; },
  cday: ({d}) => { const o = d.slice(0, 7); sel = d; wk = monday(d); if (o !== cm) { slide('cgrid', o > cm ? 1 : -1); cm = o; thAt.delete('cgrid'); } render(); },
  cmon: ({n}) => { cm = month(cm, +n); const td = today(); sel = td.slice(0, 7) === cm ? td : cm + '-01'; wk = monday(sel); thAt.delete('cgrid'); slide('cgrid', +n); render(); },
  cnow: () => ACT.cday({d: today()}),
  tsub: ({id}) => { if (live() && T.subj && T.subj !== id && net() >= 30000) return switchT('', id); T = {...T, subj: T.subj === id && !live() ? '' : id}; if (S.tasks[T.task] && S.tasks[T.task].sj && S.tasks[T.task].sj !== T.subj) T = {...T, task: ''}; saveT(); render(); },
  untask: () => { T = {...T, task: ''}; saveT(); render(); },
  pomo: ({f, b}) => { saveCfg({focus: +f, brk: +b, long: f >= 50 ? 20 : 15}); },
  exam: ({m, n}) => { const s = cfg().subj.find(s => s.n === n); saveCfg({exam: +m}); T = {...T, exn: n, subj: s ? s.id : T.subj}; saveT(); render(); },
  examx: () => open(`<h2>시험 시간</h2><label class="f" for="xm">몇 분인가요?<input id="xm" name="m" inputmode="numeric" value="${cfg().exam}"></label>${foot()}`, f => { saveCfg({exam: clamp(parseInt(f.get('m')) || 50, 1, 600)}); T = {...T, exn: 'x'}; saveT(); render(); }),
  wk: ({n}) => { wk = addD(wk, +n); slide('strip', Math.sign(n)); render(); },
  day: ({d}) => { sel = d; hint(); render(); },
  tonow: () => { sel = today(); wk = monday(sel); hint(); render(); },
  plain: () => { plainAdd = !plainAdd; hint(); $('add').focus({preventScroll: true}); },
  lateo: () => { lateOpen = !lateOpen; render(); },
  wres: ({id, n}) => { shut(); endW(id, n === '1'); },
  wall: () => { wAll = !wAll; render(); },
  jk: ({v}) => { jotK = v; paintJot(); $('fjot').focus(); },
  check: ({id}) => { const t = S.tasks[id]; if (!t) return; if (isW(t) && !t.done) return askW(id); check(id, !t.done); if (!t.done) toast('완료했어요', '되돌리기', () => check(id, false)); },
  play: ({id}) => { if (T.phase === 'break') clearT(); startT(id); setFull(true); },
  late: () => { const o = all().filter(t => isLate(t, today())).map(t => [t.id, S.tasks[t.id]]); o.forEach(([id, t]) => put('tasks', id, {...t, d: today()})); toast(`${o.length}개를 오늘로 옮겼어요`, '되돌리기', () => o.forEach(([id, t]) => put('tasks', id, t))); },
  relate: () => { const l = all().filter(t => !t.rep && isLate(t, today())); if (!l.length) return toast('반복하는 일만 밀려 있어요. 오늘로 옮겨 주세요'); const ds = l.map(t => S.goals[t.goal] ? S.goals[t.goal].due : '').filter(d => d > today()).sort(), g = new Set(l.map(t => t.goal)); redo(l.map(t => t.id), ds[0] || addD(today(), 6), g.size === 1 ? l[0].goal : ''); },
  task({id}) {
    const t = S.tasks[id]; if (!t) return;
    open(`<h2>할 일 고치기</h2><label class="f" for="et">내용<input id="et" name="t" value="${esc(t.t)}" required maxlength="200"></label>
    <div class="two"><label class="f" for="es">과목<select id="es" name="sj">${subjOpts(t.sj)}</select></label>${hmBox('예상 시간', 'em', t.m || 0)}</div>
    <div class="two"><label class="f" for="ed">할 날짜<input type="date" id="ed" name="d" value="${esc(t.d)}"></label><label class="f" for="eu">마감일<input type="date" id="eu" name="due" value="${esc(t.due)}"></label></div>
    <div class="row wrapx"><button type="button" class="chip" data-a="setd" data-n="0">오늘</button><button type="button" class="chip" data-a="setd" data-n="1">내일로</button><button type="button" class="chip" data-a="setd" data-n="7">다음 주로</button>${t.done ? '' : `<span class="row end"><button type="button" class="chip" data-a="mv" data-id="${esc(id)}" data-n="-1">위로</button><button type="button" class="chip" data-a="mv" data-id="${esc(id)}" data-n="1">아래로</button></span>`}</div>
    <div class="two"><label class="f" for="er">반복<select id="er" name="rep">${[['', '안 함'], ['daily', '매일'], ['weekday', '평일'], ['weekly', '매주']].map(([v, l]) => opt(v, t.rep, l)).join('')}</select></label><label class="f" for="ei">중요도<select id="ei" name="star">${opt(0, t.star || 0, '보통') + opt(1, t.star || 0, '중요')}</select></label></div>
    <label class="f" for="en">메모<textarea id="en" name="note" rows="2" maxlength="2000">${esc(t.note)}</textarea></label>
    <div class="row wrapx"><button type="button" class="btn sm" data-a="rev" data-id="${esc(id)}">1·3·7일 뒤 복습 잡기</button><button type="button" class="btn sm" data-a="deltask" data-id="${esc(id)}">삭제</button></div>${foot()}`,
    f => { const v = Object.fromEntries(f); put('tasks', id, {...S.tasks[id], t: v.t.trim() || t.t, sj: v.sj, m: clamp(formMin(f) || 0, 0, 1440), d: isDay(v.d) ? v.d : '', due: isDay(v.due) ? v.due : '', rep: v.rep, star: +v.star, note: v.note}); });
  },
  mv: ({id, n}) => toast(nudge(id, +n) ? +n < 0 ? '한 칸 위로 옮겼어요' : '한 칸 아래로 옮겼어요' : +n < 0 ? '이미 맨 위예요' : '이미 맨 아래예요'),
  setd: ({n}) => { dirty = true; $('ed').value = addD(today(), +n); },
  rev: ({id}) => { const t = S.tasks[id], b = t.d && t.d > today() ? t.d : today(), ids = [1, 3, 7].map((n, i) => { const k = nid() + i; put('tasks', k, mk({t: `복습: ${t.t.replace(/^복습: /, '')}`, sj: t.sj, goal: t.goal, d: addD(b, n), m: Math.max(10, Math.round((t.m || 30) * .4 / 5) * 5), o: Date.now() + i})); return k; }); shut(); toast('복습 3번을 잡았어요', '되돌리기', () => ids.forEach(k => del('tasks', k))); },
  deltask: ({id}) => { const t = S.tasks[id]; del('tasks', id); if (T.task === id) ACT.untask(); shut(); toast('할 일을 지웠어요', '되돌리기', () => put('tasks', id, t)); },
  goal({id}) {
    const g = S.goals[id] || {t: '', due: '', kind: 'exam'}, n = id ? all().filter(t => t.goal === id).length : 0, un = id ? all().filter(t => t.goal === id && !t.done && t.d).length : 0;
    open(`<h2>${id ? '기한 고치기' : 'D-day 추가'}</h2><label class="f" for="gt">이름<input id="gt" name="t" value="${esc(g.t)}" required maxlength="40" placeholder="기말고사"></label><label class="f" for="gd">날짜<input type="date" id="gd" name="due" value="${esc(g.due)}" required></label>${un ? `<div class="f"><span class="fl">남은 할 일 ${un}개 옮기기</span><div class="row wrapx"><button type="button" class="btn sm" data-a="pmove" data-w="day" data-id="${esc(id)}">하루씩 미루기</button><button type="button" class="btn sm" data-a="pmove" data-w="even" data-id="${esc(id)}">남은 날에 고르게 나누기</button></div></div>` : ''}${id ? `<div><button type="button" class="btn sm" data-a="delgoal" data-id="${esc(id)}">${n ? '이름만 지우고 할 일은 남기기' : '삭제'}</button>${n ? ` <button type="button" class="btn sm" data-a="delgoal" data-id="${esc(id)}" data-w="1" style="margin-top:8px">남은 할 일까지 삭제</button>` : ''}</div>` : ''}${foot()}`,
    f => { const due = f.get('due'); if (!isDay(due)) { toast('날짜를 골라 주세요'); return false; } put('goals', id || nid(), {...g, t: f.get('t').trim() || 'D-day', due, c: g.c || Date.now()}); });
  },
  delgoal: ({id, w}) => { const g = S.goals[id], ts = w ? all().filter(t => t.goal === id && !t.done).map(t => [t.id, S.tasks[t.id]]) : []; del('goals', id); ts.forEach(([k]) => del('tasks', k)); shut(); toast('지웠어요', '되돌리기', () => { put('goals', id, g); ts.forEach(([k, t]) => put('tasks', k, t)); }); },
  regoal: ({id}) => redo(all().filter(t => t.goal === id && !t.done && !t.rep).map(t => t.id), S.goals[id].kind === 'exam' && S.goals[id].due > today() ? addD(S.goals[id].due, -1) : S.goals[id].due, id),
  due: ({d}) => { $('due').value = d; draft(); renderPlan(); },
  off: ({i}) => { const o = cfg().off; saveCfg({off: o.includes(+i) ? o.filter(x => x !== +i) : [...o, +i]}); },
  pace: ({v}) => saveCfg({pace: v}),
  pstop: () => { if (pctl) pctl.abort(); },
  pmore: () => plan && makePlan(plan.q, null, plan),
  accept: acceptPlan,
  padd: () => { if (!plan) return; const l = plan.ts[plan.ts.length - 1]; plan.ts.push({t: '', d: l ? l.d : today(), m: 30, sj: l ? l.sj : '', on: true}); renderPlan(); draft(); const e = $('pout').querySelector(`[data-k="y${plan.ts.length - 1}"]`); if (e) e.focus(); },
  pmove: ({id, w}) => { shut(); movePlan(id, w); },
  pdrop: () => { const p = plan; plan = null; draft(); renderPlan(); toast('계획을 버렸어요', '되돌리기', () => { plan = p; draft(); renderPlan(); }); },
  fix: ({t}) => fixPlan(t),
  unpic: ({w, i}) => { pics[w].splice(+i, 1); renderUp(); },
  lw: ({n}) => { slide('week', +n); later(() => rise($('week'))); lw = addD(lw, n * 7); ld = lw <= today() && addD(lw, 6) >= today() ? today() : lw; render(); },
  ld: ({d}) => { ld = d; render(); },
  sp: ({v}) => { sp = v; render(); },
  ses({d, id, long}) {
    const old = piecesOf(d, id); if (!old.length) return; const x = old[0], last = old[old.length - 1], sec = old.reduce((a, p) => a + p.sec, 0), m0 = Math.max(1, Math.round(sec / 60)), t0 = `${pad(new Date(x.s).getHours())}:${pad(new Date(x.s).getMinutes())}`, d0 = ymd(new Date(x.s)); let ok = '';
    open(`<h2>${long ? '실제로 얼마나 공부했나요?' : '기록 고치기'}</h2><p class="soft">${long ? `타이머가 ${nice(old[0].d)} ${clock(x.s)}부터 ${old.length > 1 ? nice(last.d) + ' ' : ''}${clock(last.e)}까지 ${hm(m0)} 동안 켜져 있었어요. 깜빡 잊었다면 실제 시간으로 바꿔 주세요.` : `${nice(old[0].d)} ${clock(x.s)}~${old.length > 1 ? nice(last.d) + ' ' : ''}${clock(last.e)}${x.t ? ' · ' + esc(x.t) : ''}`}</p>
    ${hmBox('공부한 시간', 'sm', m0)}${long ? `<div class="row wrapx">${[30, 60, 90, 120, 180].map(m => `<button type="button" class="chip" data-a="hmset" data-m="${m}">${hm(m)}</button>`).join('')}</div>` : ''}
    <div class="two"><label class="f" for="sd">날짜<input type="date" id="sd" name="d" value="${d0}" max="${ymd(new Date())}" required></label><label class="f" for="st">시작 시각<input type="time" id="st" name="at" value="${t0}" required></label></div>
    <div class="two"><label class="f" for="ss">과목<select id="ss" name="sj">${subjOpts(x.sj)}</select></label><label class="f" for="sx">무엇을 했나요?<input id="sx" name="t" value="${esc(x.t || '')}" maxlength="200"></label></div><p class="err" id="serr" role="alert" hidden></p>
    <div><button type="button" class="btn sm" data-a="delses" data-d="${d}" data-id="${esc(id)}">기록 삭제</button></div>${foot(long ? '<button type="button" class="btn" data-a="close">그대로 두기</button>' : '').replace(long ? '<button type="button" class="btn bare" data-a="close">닫기</button>' : '~', '')}`,
    f => { const m = formMin(f), b = subj(f.get('sj')), t = f.get('t').trim(), same = f.get('d') === d0 && f.get('at') === t0, meta = {...x, sj: b ? b.id : '', sn: b ? b.n : x.sj && !f.get('sj') ? '' : x.sn || '', t, task: t === (x.t || '') ? x.task || '' : ''}; delete meta.d; delete meta.l;
      if (same && m === m0) { old.forEach(p => patch('days', p.d, {s: {[id]: {sj: meta.sj, sn: meta.sn, t: meta.t, task: meta.task}}})); if (fin && fin.id === id) fin = {...fin, subj: meta.sj, task: meta.task, long: false}; return render(); }
      const [h, mi] = String(f.get('at')).split(':').map(Number), at = isDay(f.get('d')) ? toD(f.get('d')) : null; if (at) at.setHours(h, mi, same ? new Date(x.s).getSeconds() : 0, 0);
      const no = badSes(id, at ? +at : 0, m * 60), c = no ? null : clash(id, +at, m * 60), key = [+at, m].join(); if (no || c && ok !== key) { ok = no ? '' : key; $('serr').textContent = no || `${clock(c.s)}~${clock(c.e)} 기록과 겹쳐요. 그래도 저장하려면 저장을 한 번 더 눌러 주세요.`; $('serr').hidden = false; return false; }
      const was = old.map(p => { const {d, ...v} = p; return [d, v]; }), made = rewrite(id, old, +at, m * 60, meta); if (!full) { ld = made[0]; lw = monday(ld); } render();
      toast('기록을 고쳤어요', '되돌리기', () => { made.forEach(k => patch('days', k, {s: {[id]: null}})); was.forEach(([k, v]) => patch('days', k, {s: {[id]: v}})); if (fin && fin.id === id) fin = {...fin, sec}; }); });
  },
  hmset: ({m}) => { $('smh').value = Math.floor(m / 60) || ''; $('smm').value = m % 60; },
  delses: ({d, id}) => { const old = piecesOf(d, id).map(({d, ...v}) => [d, v]); old.forEach(([k]) => patch('days', k, {s: {[id]: null}})); if (fin && fin.id === id) setFull(false); shut(); toast('기록을 지웠어요', '되돌리기', () => old.forEach(([k, v]) => patch('days', k, {s: {[id]: v}}))); },
  addses: () => { let ok = ''; open(`<h2>공부 기록 추가</h2><div class="two"><label class="f" for="ad">날짜<input type="date" id="ad" name="d" value="${ld}" max="${ymd(new Date())}" required></label><label class="f" for="ah">시작 시각<input type="time" id="ah" name="at" value="${ld === today() ? `${pad(Math.max(0, new Date().getHours() - 1))}:00` : '19:00'}" required></label></div>${hmBox('공부한 시간', 'am', 0, 50)}<div class="two"><label class="f" for="as">과목<select id="as" name="sj">${subjOpts('')}</select></label><label class="f" for="at">무엇을 했나요?<input id="at" name="t" maxlength="200"></label></div><p class="err" id="serr" role="alert" hidden></p>${foot()}`,
    f => { const m = formMin(f), s = subj(f.get('sj')), at = isDay(f.get('d')) ? toD(f.get('d')) : null, [h, mi] = String(f.get('at') || '19:00').split(':').map(Number); if (at) at.setHours(h, mi, 0, 0);
      const no = badSes('', at ? +at : 0, m * 60), c = no ? null : clash('', +at, m * 60), key = [+at, m].join(); if (no || c && ok !== key) { ok = no ? '' : key; $('serr').textContent = no || `${clock(c.s)}~${clock(c.e)} 기록과 겹쳐요. 그래도 저장하려면 저장을 한 번 더 눌러 주세요.`; $('serr').hidden = false; return false; }
      const id = nid(), ds = rewrite(id, [], +at, m * 60, {sj: s ? s.id : '', sn: s ? s.n : '', task: '', t: f.get('t').trim(), m: 'hand'}); ld = ds[0]; lw = monday(ld); render(); toast(`${hm(m)} 기록했어요`, '되돌리기', () => ds.forEach(d => patch('days', d, {s: {[id]: null}}))); }); },
  async copyday() {
    const dn = all().filter(t => t.d === ld && t.done), txt = `${md_(ld)} ${WD[wday(ld)]}요일 공부 기록\n총 ${hm(daySec(ld) / 60)}\n${bySubj([ld]).map(x => `${x.n} ${hm(x.sec / 60)}`).join('\n')}${dn.length ? '\n\n끝낸 일\n' + dn.map(t => '- ' + t.t).join('\n') : ''}`;
    try { await navigator.clipboard.writeText(txt); toast('기록을 복사했어요'); } catch { open(`<h2>기록 복사</h2><textarea rows="10" readonly aria-label="기록">${esc(txt)}</textarea><button type="button" class="btn" data-a="close">닫기</button>`, () => {}); sheet.querySelector('textarea').select(); }
  },
  review,
  how: ({v}) => saveCfg({how: v}),
  sug: ({t}) => askQ(t),
  astop: () => actl && actl.abort(),
  newchat: () => { if (ans || !chat.length) return; const o = S.state.chat; put('state', 'chat', {turns: [], at: Date.now()}); aerr = ''; renderAsk(); toast('새 대화를 시작해요', '되돌리기', () => { put('state', 'chat', o); renderAsk(); }); },
  settings() {
    if (!loaded.state) return toast('저장된 설정을 불러온 뒤에 열 수 있어요');
    const c = cfg(), old = all().filter(t => t.done && t.d && t.d < addD(today(), -90)).length;
    const row = s => `<div class="sj" data-id="${esc(s.id)}" data-c="${s.c}"><button type="button" class="ico" data-a="col" aria-label="색 바꾸기"><i class="dot" style="--c:var(--c${s.c})"></i></button><input value="${esc(s.n)}" maxlength="12" aria-label="과목 이름"><button type="button" class="ico" data-a="rmsub" aria-label="과목 빼기">${ic('x')}</button></div>`;
    ACT.addsub = () => { const n = $('sjl').children.length; $('sjl').insertAdjacentHTML('beforeend', row({id: nid(), n: '', c: n % 8 + 1})); $('sjl').lastElementChild.querySelector('input').focus(); };
    open(`<h2>설정</h2><div class="two"><label class="f" for="cg">하루 목표<select id="cg" name="goal">${(HOURS.includes(c.goal) ? HOURS : [...HOURS, c.goal]).map(h => opt(h, c.goal, hm(h))).join('')}</select></label><label class="f" for="cs">하루가 바뀌는 시각<select id="cs" name="dayStart">${[0, 2, 3, 4, 5, 6].map(h => opt(h, c.dayStart, h ? `새벽 ${h}시` : '자정')).join('')}</select></label></div>
    <fieldset class="f"><legend>뽀모도로(분)</legend><div class="row"><label class="f grow" for="c1">집중<input id="c1" name="focus" inputmode="numeric" value="${c.focus}"></label><label class="f grow" for="c2">휴식<input id="c2" name="brk" inputmode="numeric" value="${c.brk}"></label><label class="f grow" for="c3">긴 휴식<input id="c3" name="long" inputmode="numeric" value="${c.long}"></label></div></fieldset>
    <label class="f" for="cq">끝날 때 알림음<select id="cq" name="sound">${opt(1, c.sound ? 1 : 0, '켜기') + opt(0, c.sound ? 1 : 0, '끄기')}</select></label>
    <label class="f" for="cn">오래 공부하면 쉬자고 알리기<select id="cn" name="nudge">${[[0, '끄기'], [25, '25분마다'], [50, '50분마다'], [90, '90분마다']].map(([v, l]) => opt(v, c.nudge, l)).join('')}</select></label>
    <label class="f" for="ca">쉬는 시간이 끝나면<select id="ca" name="auto">${opt(0, c.auto ? 1 : 0, '알려 주고 기다리기') + opt(1, c.auto ? 1 : 0, '바로 다음 집중 시작')}</select></label>
    <label class="f" for="cf">처음 누를 때 전체 화면으로<select id="cf" name="fs">${opt(1, c.fs ? 1 : 0, '켜기') + opt(0, c.fs ? 1 : 0, '끄기')}</select></label>
    <fieldset class="f"><legend>과목</legend><div id="sjl">${c.subj.map(row).join('')}</div><div><button type="button" class="btn sm" data-a="addsub">과목 추가</button></div></fieldset>
    ${SOLO ? `<div class="f"><span style="font-weight:600">클로드 연결</span><div class="row wrapx"><button type="button" class="btn sm" data-a="key">${apiKey() ? 'API 키 연결됨' : 'API 키 넣기'}</button></div></div>` : ''}
    <div class="f"><span style="font-weight:600">계획과 기록 옮기기</span><div class="row wrapx"><button type="button" class="btn sm" data-a="outp">내보내기</button><button type="button" class="btn sm" data-a="inp">가져오기</button>${mode === 'local' && (ls.get('bak') || []).length ? '<button type="button" class="btn sm" data-a="bak">자동 백업</button>' : ''}</div></div>
    ${old ? `<div><button type="button" class="btn sm" data-a="tidy">90일 지난 완료 항목 ${old}개 정리</button></div>` : ''}<p class="soft">${mode === 'db' ? '내 claude.ai 계정에 저장되고, 나만 볼 수 있어요.' : '이 기기의 브라우저에만 저장돼요.'}</p>${foot()}`,
    f => { const v = Object.fromEntries(f), i = (k, a, b) => clamp(parseInt(v[k]) || BASE[k], a, b); if (+v.goal !== c.goal) keepGoals(c.goal); saveCfg({goal: +v.goal, dayStart: +v.dayStart, focus: i('focus', 1, 180), brk: i('brk', 1, 60), long: i('long', 1, 90), sound: v.sound === '1', auto: v.auto === '1', nudge: +v.nudge, fs: v.fs === '1', subj: [...$('sjl').children].map(r => ({id: r.dataset.id, n: r.querySelector('input').value.trim(), c: +r.dataset.c})).filter(s => s.n)}); sel = today(); wk = monday(sel); render(); });
  },
  col: (_, el) => { dirty = true; const r = el.closest('.sj'), c = r.dataset.c % 8 + 1; r.dataset.c = c; el.firstElementChild.style.setProperty('--c', `var(--c${c})`); },
  rmsub: (_, el) => (dirty = true, el.closest('.sj').remove()),
  outp: async () => {
    const o = {}; for (const c of COLS) { o[c] = {...S[c]}; } delete o.state.timer; const txt = 'STUDY1' + JSON.stringify(o);
    open(`<h2>기록 내보내기</h2><p>아래 글자를 복사해서 다른 플래너의 가져오기에 붙여 넣으세요. 가져올 때 새 계획만 고르거나 전부 옮길 수 있어요.</p><textarea id="ot" rows="5" readonly aria-label="내보낸 기록">${esc(txt)}</textarea><div class="foot">${SOLO ? '<button type="button" class="btn main grow" data-a="outf">파일로 저장</button><button type="button" class="btn" data-a="outc">복사</button>' : '<button type="button" class="btn main grow" data-a="outc">복사</button>'}<button type="button" class="btn bare" data-a="close">닫기</button></div>`, () => {});
  },
  outf: async () => { const f = new File([$('ot').value], `공부기록 ${today()}.txt`, {type: 'text/plain'});
    try { if (navigator.canShare && navigator.canShare({files: [f]})) await navigator.share({files: [f]}); else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); } ls.set('kept', today()); toast('기록을 파일로 저장했어요'); } catch (e) { if (e && e.name !== 'AbortError') toast('파일로 저장하지 못했어요. 복사를 눌러 주세요'); } },
  outc: async () => { try { await navigator.clipboard.writeText($('ot').value); toast('기록을 복사했어요'); } catch { $('ot').focus(); $('ot').select(); toast('선택된 글자를 직접 복사해 주세요'); } },
  inp: () => open(`<h2>가져오기</h2><p>내보내기에서 복사한 글자를 붙여 넣거나 받은 파일을 골라 주세요. 다음 화면에서 새 계획만 골라 넣을 수 있어요.</p><label class="btn up">파일에서 고르기<input type="file" id="ifile" accept=".txt,.json,text/plain,application/json" aria-label="가져올 파일"></label><textarea id="it" name="x" rows="5" aria-label="가져올 기록"></textarea><p class="err" id="ierr" hidden>내보내기에서 복사한 글자가 아니에요. 처음부터 끝까지 복사했는지 확인해 주세요.</p>${foot().replace('저장', '다음')}`, f => {
    let o; try { const x = String(f.get('x')).trim(); if (!x.startsWith('STUDY1')) throw 0; o = JSON.parse(x.slice(6)); if (!o || typeof o !== 'object') throw 0; } catch { $('ierr').hidden = false; return false; }
    pickNew(o); return false;
  }),
  inall: () => { if (inPack) takeAll(inPack); },
  bak: () => { const l = ls.get('bak') || [];
    open(`<h2>자동 백업</h2><p>날마다 처음 열 때 그때까지의 기록을 이 기기에 남겨요. 되돌리면 지금 기록 전체가 그날 기록으로 바뀌어요.</p>${l.map((b, i) => { const n = Object.values(b.data.tasks || {}), m = Math.round(Object.values(b.data.days || {}).reduce((a, d) => a + Object.values(d.s || {}).reduce((x, s) => x + (s.sec || 0), 0), 0) / 60); return `<div class="row"><div class="grow"><b>${nice(b.d)}</b><br><small class="soft">할 일 ${n.length}개 · 공부 ${hm(m)}</small></div><button type="button" class="btn sm" data-a="bakgo" data-n="${i}">이때로 되돌리기</button></div>`; }).join('')}<div class="foot"><button type="button" class="btn bare grow" data-a="close">닫기</button></div>`, () => {}); },
  bakgo: ({n}) => { const b = (ls.get('bak') || [])[n]; if (!b) return; const was = JSON.parse(JSON.stringify(base)), go = d => { owed.clear(); COLS.forEach(k => { base[k] = d[k] || {}; pend[k] = {}; }); if (T.from || T.segs.length) base.state = {...base.state, timer: T}; ls.set('data', base); COLS.forEach(calc); render(); }; go(b.data); shut(); toast(`${nice(b.d)} 기록으로 되돌렸어요`, '취소', () => go(was)); },
  tidy: () => { const o = all().filter(t => t.done && t.d && t.d < addD(today(), -90)).map(t => [t.id, S.tasks[t.id]]); o.forEach(([id]) => del('tasks', id)); shut(); toast(`${o.length}개를 정리했어요. 공부 시간은 그대로예요`, '되돌리기', () => o.forEach(([id, t]) => put('tasks', id, t))); }
};
function fixPlan(fix) { if (!plan || !fix) return; const p = plan; makePlan(p.q, {fix, prev: JSON.stringify(p.ts.filter(x => x.on).map(x => ({date: x.d, subject: (subj(x.sj) || {}).n || '', title: x.t, minutes: x.m})))}); }

document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && ACT[b.dataset.a]) ACT[b.dataset.a](b.dataset, b); });
/* 보고 있는 메뉴를 한 번 더 누르면 오늘로 돌아가 맨 위를 보인다 */
document.querySelectorAll('nav a').forEach(a => a.addEventListener('click', () => { if (a.hash !== '#' + view && !(view === 'today' && !location.hash && a.hash === '#today')) return; if (view === 'today') ACT.tonow(); if (view === 'cal') ACT.cnow(); scrollTo({top: 0, behavior: calm() ? 'auto' : 'smooth'}); }));
document.addEventListener('submit', e => {
  e.preventDefault(); const id = e.target.id;
  if (id === 'addf' || id === 'addcf') { const box = $(id === 'addf' ? 'add' : 'addc'), v = box.value.trim(); if (!v) return box.focus(); const p = parse(v), k = nid(); put('tasks', k, mk({t: p.t.slice(0, 200), d: p.d, m: p.m, sj: p.sj, due: p.due, rep: p.rep, ...(p.wq ? {w: 0, wn: 1} : {})})); box.value = ''; plainAdd = false; hint(); draft(); box.focus({preventScroll: true}); toast(`${nice(p.d)} 할 일에 넣었어요${p.due ? ` · 마감 ${nice(p.due)}` : ''}`, '되돌리기', () => del('tasks', k)); }
  if (id === 'jotf' || id === 'fjotf') { const box = $(id === 'jotf' ? 'jot' : 'fjot'), v = box.value.trim(); if (!v) return; if (id === 'fjotf' && jotK === 'w') { const k = addW(v, S.tasks[T.task] && S.tasks[T.task].sj || T.subj); box.value = ''; draft(); box.focus(); return toast('적었어요. 내일 다시 나와요', '되돌리기', () => del('tasks', k)); } if (id === 'fjotf') setPane(''); put('tasks', nid(), mk({t: v.slice(0, 200)})); box.value = ''; draft(); toast('날짜 없는 할 일에 적어 뒀어요'); }
  if (id === 'wf') { const v = $('wadd').value.trim(); if (!v) return; const k = addW(v, ''); $('wadd').value = ''; $('wadd').focus(); render(); toast('적었어요. 내일 다시 나와요', '되돌리기', () => del('tasks', k)); }
  if (id === 'planf') makePlan(planQ());
  if (id === 'fixf') fixPlan($('fix').value.trim());
  if (id === 'amf') $('amgo').click();
  if (id === 'packf') { const v = $('pcode').value.trim().toLowerCase(); if (!v) return; sound(); openPack(v).then(() => { ls.set('songcode', v); packErr = ''; heard = !!full; playing = ''; saveCfg({pno: 'mine', song: ''}); if (pl) pl.skip(); piano(); render(); toast('내 노래를 열었어요'); }, x => { packErr = x && x.code === 'bad' ? '코드가 맞지 않아요. 처음부터 끝까지 복사했는지 확인해 주세요.' : '노래를 내려받지 못했어요. 인터넷 연결을 확인해 주세요.'; render(); }); }
  if (id === 'amadd') {
    const m = $('amu').value.match(/https:\/\/(?:geo\.)?(?:music|embed\.music)\.apple\.com\/[^\s"'<>]+/); if (!m) return toast('music.apple.com으로 시작하는 공유 링크를 붙여 넣어 주세요');
    let t = '애플 뮤직 곡'; try { const p = new URL(m[0]).pathname.split('/').map(decodeURIComponent), k = p.findIndex(x => ['album', 'song', 'playlist', 'station', 'artist'].includes(x)); if (k >= 0 && p[k + 1] && !/^(pl\.|\d)/.test(p[k + 1])) t = p[k + 1].replace(/-/g, ' '); } catch {}
    $('amu').value = ''; saveCfg({am: [...(cfg().am || []), {t: t.slice(0, 60), u: m[0].slice(0, 500)}].slice(-20)}); toast('저장했어요');
  }
  if (id === 'askf') askQ($('q').value.trim());
});
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover)').matches) { e.preventDefault(); askQ($('q').value.trim()); } });
$('awd').addEventListener('change', e => saveCfg({availWd: +e.target.value})); $('awe').addEventListener('change', e => saveCfg({availWe: +e.target.value}));

/* 별도 주소: 키가 없을 때 질문 화면에 보일 안내 */
function solo() {
  if (!apiKey()) { const e = document.querySelector('.help'); e.querySelector('p').textContent = '무료 클로드 앱에서 힌트부터 물어보는 방법을 알려 드려요.'; e.querySelector('.tag').hidden = true; }
  $('v-ask').insertAdjacentHTML('afterbegin', `<section class="panel fromc" id="askcard"><h2>질문은 두 가지 방법으로 할 수 있어요</h2><ol><li>클로드 앱에서 물어봐요. 무료 계정이면 되고, 문제 사진도 올릴 수 있어요. 버튼을 누르면 힌트부터 알려 달라는 말이 복사돼요.</li><li>API 키를 넣으면 이 앱에서 바로 물어볼 수 있어요. 쓴 만큼 요금이 나와요.</li></ol><div class="row wrapx"><a class="btn main" href="https://claude.ai/new" target="_blank" rel="noopener" data-a="askhint">말 복사하고 클로드 열기</a><button class="btn" data-a="key">API 키 넣기</button></div></section>`);
}

/* ---------- 화면 전환과 초안 보관 ---------- */
const VIEWS = ['today', 'plan', 'cal', 'log', 'ask']; let view = 'today', rt, begun = false;
const HEAD = {today: ['오늘의', '공부', '오늘'], plan: ['AI', '계획', 'AI 계획'], cal: ['한 달', '달력', '달력'], log: ['공부', '기록', '기록'], ask: ['클로드', '질문', '질문']};
const rise = el => el.querySelectorAll('.tracks button>i>u').forEach((u, i) => { u.style.transformOrigin = 'bottom'; move(u, [{transform: 'scaleY(0)'}, {transform: 'none'}], 700, {delay: 120 + i * 45, fill: 'backwards'}); });
function show(next, dir) {
  if (next === 'today' && view !== 'today') { sel = today(); wk = monday(sel); }
  view = next; VIEWS.forEach(v => $('v-' + v).hidden = v !== view);
  $('h1').innerHTML = `${HEAD[view][0]} <span>${HEAD[view][1]}</span>`; $('crumb').textContent = '공부 플래너 / ' + HEAD[view][2];
  if (apiKey() && (view === 'ask' || view === 'plan')) getSample().catch(() => {});
  scrollTo(0, 0); draw(); if (view === 'plan') grow($('pout'));
  if (!dir) return;
  const v = $('v-' + view); move($('h1'), [{opacity: 0, transform: `translateX(${dir * 30}px)`}, {opacity: 1, transform: 'none'}], 520);
  [...v.querySelectorAll('.stp,.mesh,.panel,.dk,#askf')].slice(0, 12).forEach((x, i) => move(x, [{opacity: 0, transform: `translate(${dir * 18}px,14px) scale(.985)`}, {opacity: 1, transform: 'none'}], 560, {delay: i * 38, fill: 'backwards'}));
  rise(v);
}
function route() {
  const h = location.hash.slice(1), next = VIEWS.includes(h) ? h : 'today', dir = VIEWS.indexOf(next) >= VIEWS.indexOf(view) ? 1 : -1, old = $('v-' + view);
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + next ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); thumbs(!begun);
  clearTimeout(rt); if (full) setFull(false); if (sheet.open) { clearTimeout(st); sheet.classList.remove('out'); sheet.close(); }
  if (!begun || calm() || next === view) { show(next, 0); begun = true; return; }
  const out = [old, $('h1')].map(x => move(x, [{opacity: 1}, {opacity: 0, transform: `translateX(${dir * -16}px)`}], 140, {fill: 'forwards', easing: 'ease-in'}));
  rt = setTimeout(() => { out.forEach(a => a && a.cancel()); show(next, dir); }, 130);
}
const FIELDS = ['add', 'addc', 'jot', 'fjot', 'what', 'due', 'kind', 'q'];
const state = () => ({f: Object.fromEntries(FIELDS.filter(i => $(i)).map(i => [i, $(i).value])), plan});
const draft = () => ls.set('draft', state());
let queued = false;
function render() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; draw(); }); }
function draw() {
  const td = today();
  if (td !== last) { if (last) { rollReps(); lateOpen = false; } if (!last || view !== 'cal' || sel === last) { sel = td; wk = monday(td); } if (!last || ld === last) { ld = td; lw = monday(td); } if (!cm) cm = td.slice(0, 7); last = td; }
  renderTop(); paintT();
  if (view === 'today') renderToday(); if (view === 'plan') renderPlan(); if (view === 'cal') renderCal(); if (view === 'log') renderLog(); if (view === 'ask') renderAsk();
  if (full) renderFull();
  thumbs(); const q = after; after = []; q.forEach(f => f());
}
function boot(d) {
  d = d && d.f ? d : ls.get('draft') || {};
  if (d.f) FIELDS.forEach(i => { if ($(i) && d.f[i] && !$(i).value || i === 'kind' && d.f[i]) $(i).value = d.f[i]; });
  if (d.plan && Array.isArray(d.plan.ts)) plan = d.plan;
  const tall = () => innerWidth / innerHeight < .85;
  DN = {dig: new Dots('dig', {base: '0:00:00', at: 'l', beat: 1, h: () => 120}), pct: new Dots('gpct', {base: '00.0000%', at: 'l', h: () => 60}),
    fdig: new Dots('fdig', {base: '0:00', beat: 1, pad: 70, h: () => innerHeight * (tall() ? .25 : .36)}), fsec: new Dots('fsec', {base: '00', at: 'r', pad: 70, h: () => DN.fdig.v1 ? DN.fdig.v1[0] * 7 : 100}),
    fpct: new Dots('fpct', {base: '00.0000%', at: 'l', h: () => 76}), bead: new Beads('fbead')};
  { const g = document.createElement('canvas'), x = g.getContext('2d'); g.width = g.height = 180; const d = x.createImageData(180, 180); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() < .5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = Math.random() * 15; } x.putImageData(d, 0, 0); $('grain').style.background = `url(${g.toDataURL()}) 0 0/90px`; }
  draw(); route(); hint();
  addEventListener('hashchange', route);
  setInterval(() => { tick(); if (today() !== last) render(); }, 100);
  addEventListener('resize', () => thumbs(true)); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => thumbs(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); if (T.from) awake(true); if (ac && ac.state !== 'running') ac.resume().catch(() => {}); render(); } });
  connect(); setTimeout(reopen, 60);
}
if (SOLO) solo();
/* 배경은 늘 흐른다. 멈추면 느려지고, 쉬는 시간에는 색이 바뀐다 */
Flow.start({full: () => full, hidden: () => $('full').hidden, still: calm, speed: () => { const v = +cfg().flow; return v >= 0 ? v : 1; }, sky: () => ({name: cfg().sky, rest: T.phase === 'break' || resting(), p: Math.min(1, todaySec() / 60 / cfg().goal), pace: full && live() && !T.from && !resting() ? .45 : 1})});
calmQ.addEventListener && calmQ.addEventListener('change', Flow.wake);
const hot = window.claude && claude.hot;
if (hot && hot.snapshot) hot.snapshot(state);
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
if (ls.get('nofs')) document.documentElement.classList.add('nofs');
if (APP) {
  $('fsb').hidden = true; document.documentElement.classList.add('solo'); document.documentElement.classList.remove('nofs');
  document.querySelector('meta[name=viewport]').content = 'width=device-width,initial-scale=1,viewport-fit=cover';
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
readyPack();
if (SOLO) { $('note').addEventListener('click', () => { if (broken) return; if (needKeep()) { ls.set('kept', addD(today(), -11)); ACT.outp(); } else ls.set('tip', 1); render(); }); }
if (SOLO && navigator.serviceWorker) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {}); let told = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || told) return; told = true; const say_ = () => { if (full || sheet.open || T.from) return setTimeout(say_, 20000); toast('새 버전이 준비됐어요', '지금 바꾸기', () => location.reload()); }; say_(); }); }
}
