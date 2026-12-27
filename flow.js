/* 흐르는 배경. 색을 아주 작은 그림에 계산해 크게 늘려 보여 준다: 물감처럼 섞이고, 화면 전체를 다시 그리지 않아 가볍다 */
(root => {
'use strict';
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), N = 96;
/* 가운데(0)에서 가장자리(1)까지의 색과 진하기 */
const ramp = st => { const a = new Float32Array((N + 2) * 4); for (let i = 0; i <= N; i++) { const p = i / N; let k = 1; while (k < st.length - 1 && st[k][0] < p) k++; const [p0, c0, a0] = st[k - 1], [p1, c1, a1] = st[k], f = Math.min(1, Math.max(0, (p - p0) / (p1 - p0 || 1))), A = a0 + (a1 - a0) * f; for (let c = 0; c < 3; c++) a[i * 4 + c] = c0[c] * a0 * (1 - f) + c1[c] * a1 * f; a[i * 4 + 3] = A; } return a; };
const soft = (c, k = 1) => [[0, c, k], [.18, c, .86 * k], [.36, c, .62 * k], [.56, c, .34 * k], [.76, c, .12 * k], [1, c, 0]];
const plain = (h, k = 1) => [[0, hex(h), k], [1, hex(h), 0]];
/* 카드: 바탕색 [각도, [위치, 색]...] 과 색 덩어리 [색, 가로, 세로, 가로 반지름, 세로 반지름] (카드 크기에 대한 비율) */
const CARD = {
  red: {deg: 115, base: [[0, '#f03a32'], [.75, '#e23619'], [1, '#e23619']], blobs: [[[[0, hex('#1c0807'), 1], [.18, hex('#1c0807'), 1], [.58, [82, 16, 15], .88], [1, [82, 16, 15], 0]], .7, .13, .52, .75], [plain('#f9a04f'), .16, 1.06, .5, .56], [plain('#f58442', .95), .68, 1.04, .46, .42]]},
  green: {deg: 120, base: [[0, '#5db33a'], [.6, '#237a58'], [1, '#237a58']], blobs: [[plain('#5fe09a'), .52, .03, .48, .49], [[[0, hex('#1b5a62'), 1], [.45, hex('#1b5a62'), .85], [1, hex('#1b5a62'), 0]], .76, .68, .52, .46], [plain('#7fe01f'), -.02, .84, .42, .56], [plain('#6fd814'), .99, -.01, .31, .43]]}
};
/* 전체 화면: 바탕 세 색, 덩어리 다섯 색, 목표에 가까워질수록 올라오는 빛 */
const SKY = {
  dusk: ['#5b4c6e', '#41375a', '#4a4664', [104, 122, 150], [128, 88, 118], [70, 33, 78], [126, 60, 88], [58, 74, 118], [206, 104, 92]],
  sea: ['#275273', '#183654', '#1c4359', [74, 134, 166], [40, 98, 134], [12, 32, 62], [58, 82, 146], [32, 108, 126], [58, 152, 160]],
  wood: ['#3e5b4e', '#23403b', '#2b4a45', [104, 132, 104], [66, 104, 82], [15, 40, 38], [112, 108, 70], [38, 88, 86], [170, 140, 74]],
  night: ['#101016', '#09090c', '#0c0c12', [30, 34, 50], [36, 26, 40], [5, 5, 9], [34, 22, 34], [20, 28, 46], [92, 48, 44]],
  rest: ['#3f7180', '#234a5e', '#2d5a63', [98, 146, 158], [52, 116, 108], [20, 58, 80], [64, 96, 140], [36, 96, 104], [90, 150, 150]]
};
const flat = n => [...SKY[n].flatMap(c => typeof c === 'string' ? hex(c) : c)];
const all = new Map(), {sin, sqrt, min, max, round} = Math;
let opt = null, raf = 0, last = 0, t = 0, rate = 0, tone = null, glow = 0, up = 0;

function skyLook(aw, ah) {
  const c = i => tone.slice(i * 3, i * 3 + 3), w = c(8);
  return {deg: 140, base: [[0, c(0)], [.55, c(1)], [1, c(2)]], blobs: [[c(3), .1, .02], [c(4), .08, ah - .04], [c(5), aw / 2 + .02, ah * .42], [c(6), aw - .02, .14], [c(7), aw - .14, ah + .02]].map(([k, x, y]) => [ramp(soft(k)), x, y, .5, .5])
    .concat([[ramp([[0, w, .95 * glow], [.24, w, .78 * glow], [.46, w, .5 * glow], [.7, w, .2 * glow], [1, w, 0]]), aw / 2, ah + .12 + (1 - up) * .34, aw / 2 + .2, .5, 1]])};
}
const ready = {}, cardLook = n => ready[n] || (ready[n] = {deg: CARD[n].deg, base: CARD[n].base.map(([p, h]) => [p, hex(h)]), blobs: CARD[n].blobs.map(b => [ramp(b[0]), ...b.slice(1)])});
function draw(o) {
  const {cv, name} = o, sky = name === 'sky'; if (!o.w || !o.h) { o.w = cv.clientWidth; o.h = cv.clientHeight; } const bw = o.w, bh = o.h; if (!bw || !bh) return;
  const m = max(bw, bh), aw = bw / m, ah = bh / m, long = sky ? 72 : 48, W = max(8, round(long * aw)), H = max(8, round(long * ah));
  if (cv.width !== W || cv.height !== H || !o.im) { cv.width = W; cv.height = H; o.x = cv.getContext('2d', {alpha: false, willReadFrequently: true}); o.im = o.x.createImageData(W, H); }
  const L = sky ? skyLook(aw, ah) : cardLook(name), kx = sky ? 1 : aw, ky = sky ? 1 : ah, go = sky ? .13 : .1, wa = sky ? .115 : .085, d = o.im.data, q = L.deg * Math.PI / 180, gx = sin(q), gy = -Math.cos(q), gl = Math.abs(aw * gx) + Math.abs(ah * gy);
  const B = ramp(L.base.map(([p, c]) => [p, c, 1])), T = t + (sky ? 0 : name === 'red' ? 40 : 90);
  /* 덩어리마다 빠르기와 방향이 달라 같은 모양이 되풀이되지 않는다 */
  const b = L.blobs.map(([r, x, y, rx, ry, calm], i) => { const f = calm ? .35 : 1; return [r, x * kx + f * go * (sin(T * (.17 + i * .023) + i * 2.1) + .45 * sin(T * (.31 - i * .019) + i)), y * ky + f * go * (sin(T * (.14 + i * .027) + i * 1.3 + 1) + .45 * sin(T * (.27 + i * .013) + i * 2.7)), 1 / (rx * kx * (1 + .1 * sin(T * .19 + i * 1.7))), 1 / (ry * ky * (1 + .1 * sin(T * .16 + i * 2.3 + 1)))]; }), n = b.length;
  const cx = new Float32Array(W), sx = new Float32Array(W); for (let i = 0; i < W; i++) { cx[i] = (i + .5) / W * aw; sx[i] = 1.4 * sin(cx[i] * 3.1 - T * .21); }
  let k = 0;
  for (let j = 0; j < H; j++) { const Y0 = (j + .5) / H * ah, sy = 1.3 * sin(Y0 * 3.7 + T * .24); for (let i = 0; i < W; i++, k += 4) {
    const X0 = cx[i], a = wa * sin(Y0 * 4.3 + T * .33 + sx[i]), c = wa * sin(X0 * 3.9 - T * .29 + sy), X = X0 + a + wa * .5 * sin((Y0 + c) * 8.1 - T * .41), Y = Y0 + c + wa * .5 * sin((X0 + a) * 7.3 + T * .37);
    let g = max(0, min(1, ((X - aw / 2) * gx + (Y - ah / 2) * gy) / gl + .5)) * N, u = g | 0, f = g - u, s = u * 4, R = B[s] + (B[s + 4] - B[s]) * f * (u < N), G = B[s + 1] + (B[s + 5] - B[s + 1]) * f * (u < N), U = B[s + 2] + (B[s + 6] - B[s + 2]) * f * (u < N);
    for (let e = 0; e < n; e++) { const z = b[e], dx = (X - z[1]) * z[3], dy = (Y - z[2]) * z[4], r = dx * dx + dy * dy; if (r >= 1) continue; const P = z[0]; g = sqrt(r) * N; u = g | 0; f = g - u; s = u * 4; const A = 1 - (P[s + 3] + (P[s + 7] - P[s + 3]) * f); R = R * A + P[s] + (P[s + 4] - P[s]) * f; G = G * A + P[s + 1] + (P[s + 5] - P[s + 1]) * f; U = U * A + P[s + 2] + (P[s + 6] - P[s + 2]) * f; }
    d[k] = R + .5; d[k + 1] = G + .5; d[k + 2] = U + .5; d[k + 3] = 255;
  } }
  o.x.putImageData(o.im, 0, 0);
}
const shown = o => o.name === 'sky' ? !opt.hidden() : o.on && !opt.full();
/* 목표 색과 빠르기로 천천히 다가간다. 아직 가는 중이면 참 */
function ease(dt, now) {
  const s = opt.sky(), to = flat(s.rest ? 'rest' : SKY[s.name] ? s.name : 'dusk'), g = s.rest ? 0 : .25 + s.p * .7, k = now ? 1 : 1 - Math.exp(-dt * 1.7); let far = 0;
  if (!tone) tone = to; else for (let i = 0; i < to.length; i++) { const x = to[i] - tone[i]; far = max(far, Math.abs(x)); tone[i] += x * k; }
  far = max(far, Math.abs(g - glow) * 100, Math.abs(s.p - up) * 100); glow += (g - glow) * k; up += (s.p - up) * k;
  const v = opt.still() ? 0 : opt.speed() * s.pace; rate += (v - rate) * (now ? 1 : 1 - Math.exp(-dt * 1.3)); if (!v && rate < .004) rate = 0;
  return far > .6 || rate > 0 || v > 0;
}
function loop(now) {
  raf = 0; const gone = now - last; if (gone < (rate < .7 ? 46 : 30)) { /* 천천히 흐를 때는 덜 자주 그려 배터리를 아낀다 */ raf = requestAnimationFrame(loop); return; }
  last = now; for (const cv of all.keys()) if (!cv.isConnected) { all.delete(cv); eye && eye.unobserve(cv); size && size.unobserve(cv); }
  const see = [...all.values()].filter(shown); if (!see.length) return;
  const dt = min(.1, gone / 1000), go = ease(dt); t += dt * rate; see.forEach(draw);
  if (go) raf = requestAnimationFrame(loop);
}
const wake = () => { if (opt && !raf) raf = requestAnimationFrame(loop); };
const eye = root.IntersectionObserver ? new IntersectionObserver(l => { l.forEach(e => { const o = all.get(e.target); if (o) o.on = e.isIntersecting; }); wake(); }) : null;
const size = root.ResizeObserver ? new ResizeObserver(l => { l.forEach(e => { const o = all.get(e.target); if (!o) return; o.w = e.contentRect.width; o.h = e.contentRect.height; if (shown(o)) draw(o); }); wake(); }) : null;
root.Flow = {
  start(o) { opt = o; ease(0, true); this.scan(); },
  scan() { if (!opt) return; document.querySelectorAll('canvas[data-flow]').forEach(cv => { if (all.has(cv)) return; const o = {cv, name: cv.dataset.flow, on: !eye}; all.set(cv, o); draw(o); if (eye) eye.observe(cv); if (size) size.observe(cv); }); wake(); },
  /* 화면이 막 열릴 때 첫 장면을 바로 그린다 */
  now() { if (!opt) return; for (const o of all.values()) if (shown(o)) draw(o); wake(); },
  wake, get t() { return t; }, set t(v) { t = v; }, get rate() { return rate; }
};
})(self);
