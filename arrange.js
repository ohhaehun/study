'use strict';
/* 음 추정 결과(시간 x 건반 88개)를 잔잔한 피아노 편곡으로 바꾼다. 화면이나 소리 장치를 쓰지 않는 순수 계산. */
(root => {
  const FPS = 22050 / 256, LO = 21, clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const MAJ = [0, 2, 4, 5, 7, 9, 11], KP = [[6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]];

  /* 박자: 소리가 새로 나는 순간들의 간격에서 빠르기를 찾고, 동적 계획법으로 박 위치를 잇는다 */
  function beats(O, ask) {
    const n = O.length, e = new Float32Array(n);
    for (let t = 1; t < n; t++) { let s = 0; for (let p = 0; p < 88; p++) s += Math.max(0, O[t][p] - O[t - 1][p]); e[t] = s; }
    const m = e.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(e.reduce((a, b) => a + (b - m) ** 2, 0) / n) || 1, x = e.map(v => Math.max(0, (v - m * .5) / sd));
    const ac = lag => { const l = Math.round(lag); let s = 0; for (let t = l; t < n; t++) s += x[t] * Math.max(x[t - l], x[t - l - 1] || 0, x[t - l + 1] || 0); return s / (n - l); };
    const mem = {}, A = L => { const k = Math.round(L); return mem[k] === undefined ? mem[k] = ac(k) : mem[k]; };
    let lo = 0, cnt = 0; for (let L = 14; L < 260; L += 3) { lo += A(L); cnt++; } lo /= cnt; const up = L => Math.max(A(L), A(L - 1), A(L + 1)) / lo - 1;
    const fam = b => { const L = FPS * 60 / b, w = Math.exp(-.5 * (Math.log2(b / 84) / .8) ** 2), base = up(L) + .8 * up(L * 2) + .5 * up(L * 3) + .6 * up(L * 4), two = .7 * up(L / 2) + .35 * up(L * 1.5), three = .55 * up(L / 3) + .4 * up(L * 2 / 3) + .3 * up(L * 4 / 3); return [(base + Math.max(two, three)) * (w + .15), three - two]; };
    let best = [-9, 80, 0]; for (let b = 48; b <= 168; b += .5) { const [v, t] = fam(b); if (v > best[0]) best = [v, b, t]; }
    if (ask) { best = [-9, ask, 0]; for (let b = ask - 2; b <= ask + 2; b += .5) { const [v, t] = fam(b); if (v > best[0]) best = [v, b, t]; } }
    const P = FPS * 60 / best[1], C = new Float32Array(n), B = new Int32Array(n).fill(-1);
    for (let t = 0; t < n; t++) { let v = 0, k = -1; for (let q = Math.max(0, Math.round(t - 1.8 * P)); q <= t - .55 * P; q++) { const c = C[q] - 14 * Math.log((t - q) / P) ** 2; if (c > v) { v = c; k = q; } } C[t] = x[t] + v; B[t] = k; }
    let t = n - 1; for (let q = Math.max(0, n - Math.round(P * 1.5)); q < n; q++) if (C[q] > C[t]) t = q;
    const out = []; while (t >= 0) { out.unshift(t); t = B[t]; }
    while (out[0] - P > -P * .4) out.unshift(Math.round(out[0] - P)); while (out[out.length - 1] < n) out.push(Math.round(out[out.length - 1] + P));
    return {bt: out, bpm: best[1], triple: best[2], fit: best[0]};
  }

  /* 조성과 코드: 박마다 모은 12음 세기를 장·단 3화음과 견주고, 자주 바뀌지 않게 잇는다 */
  function harmony(F, bt) {
    const N = bt.length - 1, ch = [], all = new Float32Array(12);
    for (let i = 0; i < N; i++) {
      const c = new Float32Array(12), a = Math.max(0, bt[i]), b = Math.min(F.length, bt[i + 1]);
      for (let t = a; t < b; t++) for (let p = 7; p < 60; p++) { const v = F[t][p]; if (v > .18) c[(p + LO) % 12] += v * (p + LO < 52 ? 1.5 : p + LO < 70 ? 1 : .45); }
      const s = Math.hypot(...c) || 1; for (let k = 0; k < 12; k++) { c[k] /= s; all[k] += c[k]; } ch.push(c);
    }
    const kf = (c, k) => { let a = -1e9; for (let m = 0; m < 2; m++) { let s = 0; const t = m ? (k + 9) % 12 : k; for (let i = 0; i < 12; i++) s += c[(t + i) % 12] * (KP[m][i] - 3.4); a = Math.max(a, s); } return a; };
    /* 조성: 온음계마다 점수를 매기고, 여러 마디에 걸쳐 뚜렷할 때만 바뀐 것으로 본다 */
    let K = Array.from({length: 12}, (_, k) => kf(ch[0], k)); const kb = []; for (let i = 1; i < N; i++) { const top = Math.max(...K), at = K.indexOf(top), n = [], b = []; for (let k = 0; k < 12; k++) { const stay = K[k] >= top - 16; n[k] = (stay ? K[k] : top - 16) + kf(ch[i], k); b[k] = stay ? k : at; } K = n; kb.push(b); }
    let kk = K.indexOf(Math.max(...K)); const keys = [kk]; for (let i = kb.length - 1; i >= 0; i--) { kk = kb[i][kk]; keys.unshift(kk); }
    const scales = keys.map(k => MAJ.map(x => (x + k) % 12)), tonic = keys[keys.length - 1];
    const S = 24, sc = (c, s, scale) => { const r = s % 12, th = (r + (s < 12 ? 4 : 3)) % 12, f = (r + 7) % 12; let off = 0; for (let k = 0; k < 12; k++) if (k !== r && k !== th && k !== f) off += c[k]; return c[r] * 1.15 + c[th] + c[f] * .9 - off * .42 + ([r, th, f].every(x => scale.includes(x)) ? .22 : 0); };
    /* 네 박의 첫 자리: 코드가 바뀌기 쉬운 자리를 고른다 */
    const run = off => { let D = Array.from({length: S}, (_, s) => sc(ch[0], s, scales[0])), bk = []; for (let i = 1; i < N; i++) { const top = Math.max(...D), at = D.indexOf(top), j = ((i - off) % 4 + 4) % 4, cost = j === 0 ? .35 : j === 2 ? .8 : 1.7, nD = [], b = []; for (let s = 0; s < S; s++) { const stay = D[s] >= top - cost; nD[s] = (stay ? D[s] : top - cost) + sc(ch[i], s, scales[i]); b[s] = stay ? s : at; } D = nD; bk.push(b); } const v = Math.max(...D); let s = D.indexOf(v); const path = [s]; for (let i = bk.length - 1; i >= 0; i--) { s = bk[i][s]; path.unshift(s); } return [v, path]; };
    let bs = [-1e9]; for (let o = 0; o < 4; o++) { const [v, p] = run(o); if (v > bs[0]) bs = [v, p, o]; }
    return {fit: bs[0] / N, chords: bs[1], off: bs[2], scales, keys, tonic};
  }

  /* 멜로디: 가장 또렷한 높은 음의 길을 따라간다. 옥타브 배음은 낮춰 본다 */
  function melody(F, O, scaleAt) {
    const n = F.length, a = 57 - LO, b = 86 - LO, K = b - a + 1, R = K, bk = [], sal = (t, k) => { const p = k + a, m = p + LO, v = F[t][p]; if (v < .1) return 0; const w = Math.exp(-.5 * ((m - 71) / 9) ** 2) * .55 + .45, h = Math.max(F[t][p - 12] || 0, (F[t][p - 19] || 0) * .8), up = Math.max(F[t][p + 3] || 0, F[t][p + 4] || 0, F[t][p + 5] || 0, F[t][p + 7] || 0); return (v + .35 * O[t][p]) * w * (h > v ? .72 : 1) * (up > v * .9 ? .86 : 1) * (scaleAt(t).includes(m % 12) ? 1 : .8); };
    let D = new Float32Array(K + 1); const rest = .27;
    for (let t = 0; t < n; t++) {
      const N = new Float32Array(K + 1), back = new Int8Array(K + 1); let top = -1e9, at = 0; for (let k = 0; k <= K; k++) if (D[k] > top) { top = D[k]; at = k; }
      for (let k = 0; k <= K; k++) { let v = D[k], f = k; if (k < R) { for (let d = -12; d <= 12; d++) { const q = k + d; if (d && q >= 0 && q < K) { const c = D[q] - 1.1 - Math.abs(d) * .07; if (c > v) { v = c; f = q; } } } if (D[R] - .7 > v) { v = D[R] - .7; f = R; } } else if (top - .7 > v) { v = top - .7; f = at; } N[k] = v + (k < R ? sal(t, k) : rest); back[k] = f; }
      D = N; bk.push(back);
    }
    let k = D.indexOf(Math.max(...D)); const path = new Int8Array(n); for (let t = n - 1; t >= 0; t--) { path[t] = k; k = bk[t][k]; }
    const peak = (p, i, j) => { let v = 0; for (let t = i; t < j; t++) v = Math.max(v, F[t][p]); return v; };
    const out = []; let s = 0; const end = t => { const q = path[s]; if (q < R && t - s >= 6) { let v = 0; for (let i = s; i < t; i++) v += F[i][q + a]; v /= t - s; let o = 0; for (let i = Math.max(0, s - 3); i < Math.min(t, s + 6); i++) o = Math.max(o, O[i][q + a]); if (!(o < .27 && v < .57) && !(t - s < 11 && v < .56)) out.push({s, e: t, m: q + a + LO, v}); } s = t; };
    for (let t = 1; t < n; t++) { const p = path[t] + a; if (path[t] !== path[t - 1]) end(t); else if (path[t] < R && t - s > 9 && O[t][p] > .42 && O[t][p] >= (O[t - 1][p] || 0) && O[t][p] > ((O[t + 1] || O[t])[p] || 0) && O[t][p] - Math.min(O[t - 4][p], O[t - 5][p]) > .28 && Math.min(F[t - 1][p], F[t - 2][p], F[t - 3][p], F[t - 4][p]) < .74 * peak(p, s, t)) end(t); }
    end(n); return out;
  }

  const near = (pc, at) => { let m = at + ((pc - at) % 12 + 12) % 12; return m - at > 6 ? m - 12 : m; };
  /* 편곡: 왼손은 펼친 화음, 오른손은 박에 맞춘 멜로디. 조금 느리고 여리게 */
  /* voice: 목소리만 도드라지게 한 소리의 추정 결과가 따로 있으면 멜로디는 거기서 찾는다 */
  function arrange(F, O, voice) {
    let pick = null; const b0_ = beats(O);
    for (const k of [1, 1.5, 2 / 3, 2, .5]) { const q = b0_.bpm * k; if (q < 50 || q > 172) continue; const b = k === 1 ? b0_ : beats(O, q), h = harmony(F, b.bt), v = h.fit * 2 + b.fit / Math.abs(b0_.fit || 1); if (!pick || v > pick.v + .03) pick = {v, b, h}; }
    const {bt, bpm} = pick.b, H = pick.h, tri = pick.b.triple > 0, beatAt = f => { let i = 0, j = bt.length - 2; while (i < j) { const m = (i + j + 1) >> 1; if (bt[m] <= f) i = m; else j = m - 1; } return i; }, scaleAt = f => H.scales[Math.min(beatAt(f), H.scales.length - 1)], mel = voice ? melody(voice.F, voice.O, scaleAt) : melody(F, O, scaleAt), half = bpm > 104, beat = 60 / bpm, stretch = clamp(half ? 1.1 : bpm > 84 ? 1.16 : 1.08, 1, 1.25);
    const N = bt.length - 1, pos = f => { let i = 0, j = N; while (i < j) { const m = (i + j + 1) >> 1; if (bt[m] <= f) i = m; else j = m - 1; } i = Math.min(i, N - 1); return i + (f - bt[i]) / (bt[i + 1] - bt[i]); };
    const triad = s => { const r = s % 12; return [r, (r + (s < 12 ? 4 : 3)) % 12, (r + 7) % 12]; }, grid = tri ? 3 : half ? 2 : 4, T = b => b * beat * stretch, notes = [], slots = new Map();
    for (const x of mel) {
      const p = pos(x.s - 1), a = Math.round(p * grid) / grid, b = Math.max(a + 1 / grid, Math.round(pos(x.e) * grid) / grid), ch = triad(H.chords[clamp(Math.floor(a), 0, N - 1)]);
      const scale = scaleAt(x.s); let m = x.m; if (!scale.includes(m % 12) && !ch.includes(m % 12) && x.v < .45) m = [1, -1].map(d => m + d).find(q => scale.includes((q + 12) % 12)) || m;
      const o = slots.get(a); if (!o || x.v * (x.e - x.s) > o.w) slots.set(a, {a, b, m, w: x.v * (x.e - x.s), v: x.v});
    }
    const R = [...slots.values()].sort((x, y) => x.a - y.a), mid = R.map(x => x.m).sort((x, y) => x - y)[R.length >> 1] || 70; if (mid < 68) R.forEach(x => { x.m += 12; });
    const first = R.length ? R[0].a : 0;
    R.forEach((x, i) => { const nx = R[i + 1]; if (nx && x.b > nx.a) x.b = nx.a; if (nx && nx.a - x.b <= .5) x.b = nx.a; const long = x.b - x.a, strong = Number.isInteger(x.a), v = clamp(.44 + x.v * .22 + (strong ? .04 : 0) + (x.m > 76 ? -.03 : 0), .4, .68);
      notes.push([T(x.a), x.m, T(long) * 1.02, v]);
      if (strong && long >= (half ? 2 : 1)) { const c = triad(H.chords[clamp(Math.floor(x.a), 0, N - 1)]), h = [3, 4, 5, 7, 8, 9].map(d => x.m - d).find(q => c.includes((q + 120) % 12) && q > 57); if (h) notes.push([T(x.a) + .012, h, T(long), v * .62]); } });
    /* 코드가 이어지는 구간마다 왼손 */
    let lowAt = 41; const step = tri ? 1 / 3 : half ? 1 : .5, start = Math.max(0, Math.min(Math.floor(first) - ((Math.floor(first) - H.off) % 4 + 4) % 4, N));
    for (let i = start; i < N;) {
      let j = i + 1; while (j < N && H.chords[j] === H.chords[i] && ((j - H.off) % 4 + 4) % 4 !== 0) j++;
      const [r, t3, f5] = triad(H.chords[i]); let b0 = near(r, lowAt); if (b0 > 48) b0 -= 12; if (b0 < 34) b0 += 12; lowAt = clamp(b0, 38, 44);
      const five = b0 + 7, oct = b0 + 12, ten = b0 + 12 + ((t3 - r + 12) % 12), top = b0 + 19, pat = tri ? [b0, five, oct, ten, oct, five] : [b0, five, oct, ten, top, ten, oct, five], P = pat.length, len = j - i, cnt = Math.max(1, Math.round(len / step));
      for (let k = 0; k < cnt; k++) { const at = i + k * step, q = pat[k % P]; if (q >= 67) continue; const hold = Math.min(j - at, k % P === 0 ? 4 : tri ? 1 : 2); notes.push([T(at), q, T(hold), k % P === 0 ? .42 : tri ? (k % 3 ? .26 : .31) : .29 + (k % 2 ? 0 : .03)]); }
      i = j;
    }
    /* 마지막은 으뜸화음으로 가만히 닫는다 */
    const endAt = T(Math.max(...R.map(x => x.b), start + 4)) + .2, last = triad(H.chords[N - 1]); const body = notes.filter(x => x[0] < endAt - .15); [near(last[0], 38), near(last[2], 50), near(last[0], 60), near(last[1], 64)].forEach((m, k) => body.push([endAt + k * .09, m, 4, .36]));
    const t0 = Math.min(...body.map(x => x[0])); body.forEach(x => { x[0] = Math.max(0, x[0] - t0); }); body.sort((x, y) => x[0] - y[0]);
    return {notes: body, dur: endAt - t0 + 4.5, bpm, tri, key: H.tonic, debug: {bt, H, mel, R}};
  }
  const api = {arrange, FPS}; if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Arrange = api;
})(typeof self !== 'undefined' ? self : this);
