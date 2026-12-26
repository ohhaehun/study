'use strict';
/* 피아노: 녹음된 음으로 연주하고, 음악 파일을 피아노 편곡으로 바꾸고, 잔잔한 곡을 스스로 짓는다 */
(root => {
  const NOTES = [33, 36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84, 87, 90, 93, 96], NAME = m => ['C', '', '', 'Ds', '', '', 'Fs', '', '', 'A'][m % 12] + (Math.floor(m / 12) - 1);
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  let bank = null;
  const load = ctx => bank || (bank = Promise.all(NOTES.map(async m => { const r = await fetch(`piano/${NAME(m)}.mp3`); if (!r.ok) throw new Error('sample'); const b = await r.arrayBuffer(); return [m, await new Promise((y, n) => { const p = ctx.decodeAudioData(b, y, n); if (p && p.catch) p.catch(n); })]; })).then(a => new Map(a)).catch(e => { bank = null; throw e; }));

  /* 방의 울림 */
  function room(ctx) {
    const n = Math.floor(ctx.sampleRate * 2.8), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += (Math.random() * 2 - 1 - l) * (.5 - .38 * t); d[i] = l * Math.pow(1 - t, 3.2) * (i < 400 ? i / 400 : 1); } }
    const c = ctx.createConvolver(); c.buffer = b; return c;
  }
  function strike(ctx, map, out, at, m, dur, v) {
    let k = NOTES[0]; for (const x of NOTES) if (Math.abs(x - m) < Math.abs(k - m)) k = x;
    const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(); s.buffer = map.get(k); s.playbackRate.value = Math.pow(2, (m - k) / 12);
    f.type = 'lowpass'; f.frequency.value = 700 + 5200 * v * v + m * 14; f.Q.value = .2;
    const end = at + dur + .35; g.gain.setValueAtTime(Math.pow(v, 1.5) * 1.5, at); g.gain.setTargetAtTime(0, end, .32);
    let tail = f; if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp((m - 62) / 70, -.4, .4); f.connect(p); tail = p; }
    s.connect(f); tail.connect(g); g.connect(out); s.start(at); s.stop(end + 2);
  }

  /* 곡을 이어서 연주한다. next()가 다음 곡 {notes, dur, id}를 준다 */
  class Player {
    constructor(ctx, dest) { this.ctx = ctx; this.vol = ctx.createGain(); this.vol.gain.value = 0; const dry = ctx.createGain(), wet = ctx.createGain(), r = room(ctx); this.in = ctx.createGain(); dry.gain.value = .82; wet.gain.value = .3; this.in.connect(dry); this.in.connect(r); r.connect(wet); dry.connect(this.vol); wet.connect(this.vol); const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -12; lim.ratio.value = 8; lim.attack.value = .004; lim.release.value = .2; this.vol.connect(lim); lim.connect(dest || ctx.destination); }
    async play(next, vol) {
      this.next = next; this.level = vol; this.want = true; const map = this.map = await load(this.ctx); if (!this.want || this.map !== map) return;
      if (!this.song) this.begin(); else if (!this.timer) this.origin = this.ctx.currentTime + .25 - this.at;
      this.vol.gain.cancelScheduledValues(0); this.vol.gain.setTargetAtTime(vol, this.ctx.currentTime, .5);
      if (!this.timer) { this.timer = setInterval(() => this.pump(), 400); this.pump(); }
    }
    begin() { const s = this.next && this.next(); this.song = s || null; this.i = 0; this.at = 0; this.origin = this.ctx.currentTime + .5; if (this.onsong) this.onsong(s); }
    pump() {
      if (!this.song) return; const now = this.ctx.currentTime, n = this.song.notes, till = now + 2.4; this.at = now - this.origin;
      while (this.i < n.length && this.origin + n[this.i][0] < till) { const [t, m, d, v] = n[this.i++], at = this.origin + t; if (at > now - .05) strike(this.ctx, this.map, this.in, Math.max(now, at), m, d, v); }
      if (this.at > this.song.dur) this.begin();
    }
    volume(v) { this.level = v; if (this.timer) this.vol.gain.setTargetAtTime(v, this.ctx.currentTime, .08); }
    skip() { if (this.timer) this.begin(); else this.song = null; }
    pause() { this.want = false; if (!this.timer) return; clearInterval(this.timer); this.timer = 0; this.at = Math.max(0, this.ctx.currentTime - this.origin); if (this.song) { const n = this.song.notes; this.i = n.findIndex(x => x[0] >= this.at); if (this.i < 0) this.i = n.length; } this.vol.gain.cancelScheduledValues(0); this.vol.gain.setTargetAtTime(0, this.ctx.currentTime, .25); }
  }

  /* 스스로 짓는 잔잔한 곡: 펼친 화음 위에 짧은 동기를 되풀이하며 조금씩 바꾼다 */
  function compose(seed) {
    let s = seed >>> 0 || 1; const R = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }, pick = a => a[Math.floor(R() * a.length)];
    const key = pick([0, 2, 3, 5, 7, 9, 10]), SC = [0, 2, 4, 5, 7, 9, 11], deg = d => key + SC[(d % 7 + 7) % 7] + 12 * Math.floor(d / 7), bpm = 62 + R() * 12, b = 60 / bpm;
    const P = pick([[0, 4, 5, 3], [5, 3, 0, 4], [3, 4, 2, 5], [0, 2, 3, 3], [0, 5, 3, 4], [3, 0, 4, 5]]), Q = pick([[3, 4, 5, 5], [5, 4, 3, 4], [1, 4, 0, 5], [3, 2, 1, 4]]);
    const rh = () => pick([[0, 1.5, 2, 3], [0, 1, 2], [0, .5, 1, 2.5], [0, 2, 3], [0, 1.5, 3]]), mot = [rh(), rh()].map(r => r.map(t => [t, Math.floor(R() * 5) - 2])), lh = pick([[0, 4, 7, 8, 9, 8, 7, 4], [0, 4, 7, 9, 11, 9, 7, 4], [0, 4, 8, 9, 11, 9, 8, 4]]);
    const out = []; let bar = 0, cur = 0;
    const hum = () => (R() - .5) * .022, put = (t, m, d, v) => out.push([Math.max(0, t + hum()), m, d, clamp(v + (R() - .5) * .05, .2, .72)]);
    const left = (d, soft, half) => { const T = bar * 4 * b; const sh = 36 + deg(d) > 47 ? -12 : 0; lh.forEach((x, i) => { if (half && i % 2) return; const m = 36 + deg(d + x) + sh; put(T + i * b / 2, m, i === 0 ? 3.6 * b : 1.6 * b, (i === 0 ? .4 : .28 + (i % 4 === 0 ? .03 : 0)) * soft); }); };
    const right = (d, m, vary, up, third) => { const T = bar * 4 * b; m.forEach(([t, o], i) => { const strong = t % 2 === 0; let g = cur + o + (vary && i === m.length - 1 ? (R() < .5 ? 1 : -1) : 0); if (strong) { const c = [0, 2, 4].map(x => d + x); let best = 99, h = g; for (let q = g - 3; q <= g + 3; q++) if (c.some(x => ((x - q) % 7 + 7) % 7 === 0) && Math.abs(q - g) < best) { best = Math.abs(q - g); h = q; } g = h; } while (deg(g) + 72 > 84) g -= 7; while (deg(g) + 72 < 67) g += 7; cur = clamp(g, -3, 7); const nx = i + 1 < m.length ? m[i + 1][0] : 4, len = (nx - t) * b, v = .5 + (i === 0 ? .06 : 0); put(T + t * b, deg(g) + 72 + (up ? 12 : 0) - (up && deg(g) > 7 ? 12 : 0), len * 1.05, v); if (third && strong) put(T + t * b, deg(g - 2) + 72, len, v * .6); }); };
    const part = (chords, f) => { for (let k = 0; k < 8; k++) { const d = chords[k % 4]; left(d, 1, false); f(d, k); bar++; } };
    for (let k = 0; k < 2; k++) { left(P[k % 4], .85, k === 0); bar++; }
    part(P, (d, k) => right(d, k === 7 ? [[0, 0]] : mot[k % 2], k > 3)); part(P, (d, k) => right(d, k === 7 ? [[0, 0], [2, 1]] : mot[k % 2], k % 4 === 3, false, true));
    part(Q, (d, k) => right(d, k % 2 ? [[0, 1], [2, -1]] : mot[1], true, k > 3)); part(P, (d, k) => right(d, k === 7 ? [[0, 0]] : mot[k % 2], k > 3, false, k > 3));
    const T = bar * 4 * b; [[0, 0], [.35, 4], [.8, 7], [1.3, 9], [1.9, 14]].forEach(([t, x]) => { let m = 36 + deg(x); out.push([T + t * b * 1.4, m, 5, .34]); });
    out.sort((x, y) => x[0] - y[0]); return {notes: out, dur: T + 8 * b + 2};
  }

  /* ---------- 음악 파일을 피아노로 ---------- */
  const TF = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@3.21.0/dist/tf.es2017.min.js';
  let model = null;
  const script = u => new Promise((y, n) => { const s = document.createElement('script'); s.src = u; s.integrity = 'sha384-MswDqq9Mj5WGeJwUX+q839g4bhoqUCUN035LlMprYUDBBNlorT+rPMmQduskraao'; s.crossOrigin = 'anonymous'; s.onload = y; s.onerror = () => n({code: 'load'}); document.head.append(s); });
  async function ready() {
    if (!root.tf) await script(TF);
    if (!model) model = (async () => { await tf.ready(); const j = await (await fetch('piano/model.json')).json(), b = atob(j.weights), w = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) w[i] = b.charCodeAt(i); return tf.loadGraphModel({load: async () => ({modelTopology: j.modelTopology, format: j.format, weightSpecs: j.weightSpecs, weightData: w.buffer})}); })().catch(e => { model = null; throw e; });
    return model;
  }
  async function mono(ctx, file) {
    const raw = await file.arrayBuffer(); let a;
    try { a = await new Promise((y, n) => { const p = ctx.decodeAudioData(raw, y, n); if (p && p.catch) p.catch(n); }); } catch { throw {code: 'decode'}; }
    if (a.duration < 8) throw {code: 'short'}; if (a.duration > 600) throw {code: 'long'};
    const run = async r => { const O = root.OfflineAudioContext || root.webkitOfflineAudioContext, o = new O(1, Math.ceil(a.duration * r), r), s = o.createBufferSource(), f = o.createBiquadFilter(); s.buffer = a; f.type = 'lowpass'; f.frequency.value = 9800; s.connect(f); f.connect(o.destination); s.start(); return (await new Promise((y, n) => { o.oncomplete = e => y(e.renderedBuffer); const p = o.startRendering(); if (p && p.then) p.then(y, n); })).getChannelData(0); };
    let x; try { x = await run(22050); } catch { const y = await run(44100); x = new Float32Array(y.length >> 1); for (let i = 0; i < x.length; i++) x[i] = y[2 * i]; }
    let top = 0; for (let i = 0; i < x.length; i++) top = Math.max(top, Math.abs(x[i])); if (top < .01) throw {code: 'silent'}; const g = .9 / top; for (let i = 0; i < x.length; i++) x[i] *= g;
    return x;
  }
  async function convert(ctx, file, tell, signal) {
    const stop = () => { if (signal && signal.aborted) throw {code: 'cancelled'}; };
    tell(0, '파일을 여는 중'); const x = await mono(ctx, file); stop();
    tell(.03, '음을 알아듣는 모델을 준비하는 중'); let net; try { net = await ready(); } catch { throw {code: 'load'}; } stop();
    const L = 43844, OV = 7680, H = L - OV, F = [], O = [], total = Math.ceil((x.length + OV / 2) / H);
    for (let k = 0, s = -OV / 2; s < x.length; s += H, k++) {
      const y = new Float32Array(L); for (let i = 0; i < L; i++) { const q = s + i; if (q >= 0 && q < x.length) y[i] = x[q]; }
      const o = tf.tidy(() => net.execute(tf.tensor(y, [1, L, 1]), ['Identity_1', 'Identity_2'])), f = await o[0].data(), e = await o[1].data(), n = o[0].shape[1]; o.forEach(t => t.dispose());
      for (let t = 15; t < n - 15; t++) { F.push(f.slice(t * 88, t * 88 + 88)); O.push(e.slice(t * 88, t * 88 + 88)); }
      tell(.05 + .9 * (k + 1) / total, '노래를 듣고 음을 옮겨 적는 중'); await new Promise(r => setTimeout(r)); stop();
    }
    tell(.97, '잔잔하게 편곡하는 중'); await new Promise(r => setTimeout(r)); const r = root.Arrange.arrange(F, O); if (r.notes.length < 20) throw {code: 'silent'}; return r;
  }
  /* 저장용: 음마다 시작·높이·길이·세기를 36진수로 */
  const pack = n => n.map(([t, m, d, v]) => [Math.round(t * 100), m, Math.round(d * 100), Math.round(v * 100)].map(x => x.toString(36)).join('.')).join(' ');
  const unpack = s => String(s || '').split(' ').map(x => { const [t, m, d, v] = x.split('.').map(y => parseInt(y, 36)); return [t / 100, m, d / 100, v / 100]; }).filter(x => x.every(Number.isFinite) && x[1] >= 21 && x[1] <= 108);
  root.Piano = {Player, compose, convert, pack, unpack, load};
})(self);
