// QR-код без библиотек: байтовый режим, коррекция M, версии 1–6 (до 106 знаков латиницей).
const EC = [null, [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]]; // байт коррекции на блок, блоков, байт данных в блоке
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
/** Байты коррекции: остаток от деления на порождающий многочлен. */
function check(data, n) {
  let g = [1]; for (let i = 0; i < n; i++) { const r = new Array(g.length + 1).fill(0); g.forEach((c, j) => { r[j] ^= c; r[j + 1] ^= mul(c, EXP[i]); }); g = r; }
  const r = [...data, ...new Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const c = r[i]; if (c) for (let j = 0; j < g.length; j++) r[i + j] ^= mul(g[j], c); }
  return r.slice(data.length);
}
const MASK = [(i, j) => (i + j) % 2 === 0, i => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0, (i, j) => ((i >> 1) + Math.floor(j / 3)) % 2 === 0, (i, j) => (i * j) % 2 + (i * j) % 3 === 0, (i, j) => ((i * j) % 2 + (i * j) % 3) % 2 === 0, (i, j) => ((i * j) % 3 + (i + j) % 2) % 2 === 0];
/** Сведения о формате: уровень M (00) и номер маски с кодом БЧХ. */
const format = mask => { let d = mask << 10; for (let i = 14; i >= 10; i--) if (d >> i & 1) d ^= 0x537 << (i - 10); return (mask << 10 | d) ^ 0x5412; };
/** Чем ровнее рисунок, тем легче его прочитать: считаем штраф за сплошные полосы, квадраты и перекос. */
function penalty(m) {
  const N = m.length; let p = 0, dark = 0;
  for (const at of [(i, j) => m[i][j], (i, j) => m[j][i]]) for (let i = 0; i < N; i++) { let run = 1; for (let j = 1; j <= N; j++) if (j < N && at(i, j) === at(i, j - 1)) run++; else { if (run >= 5) p += run - 2; run = 1; } for (let j = 0; j + 10 < N; j++) { const s = Array.from({ length: 11 }, (_, k) => +at(i, j + k)).join(''); if (s === '10111010000' || s === '00001011101') p += 40; } }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { if (m[i][j]) dark++; if (i && j && m[i][j] === m[i - 1][j] && m[i][j] === m[i][j - 1] && m[i][j] === m[i - 1][j - 1]) p += 3; }
  return p + Math.floor(Math.abs(dark * 100 / N / N - 50) / 5) * 10;
}
/** Матрица из true и false; null — текст не помещается. */
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)], v = EC.findIndex((x, i) => i && bytes.length <= x[1] * x[2] - 2); if (v < 1) return null;
  const [en, blocks, size] = EC[v], total = blocks * size, bits = [], push = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); };
  push(4, 4); push(bytes.length, 8); for (const b of bytes) push(b, 8); push(0, Math.min(4, total * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let p = 236; data.length < total; p ^= 253) data.push(p);
  const D = Array.from({ length: blocks }, (_, i) => data.slice(i * size, (i + 1) * size)), E = D.map(d => check(d, en)), out = [];
  for (let i = 0; i < size; i++) for (const d of D) out.push(d[i]); for (let i = 0; i < en; i++) for (const e of E) out.push(e[i]);
  const N = 17 + 4 * v, base = Array.from({ length: N }, () => new Array(N).fill(null));
  for (const [r, c] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let i = -1; i < 8; i++) for (let j = -1; j < 8; j++) { const y = r + i, x = c + j; if (y >= 0 && x >= 0 && y < N && x < N) base[y][x] = i >= 0 && i < 7 && j >= 0 && j < 7 && (i % 6 === 0 || j % 6 === 0 || (i > 1 && i < 5 && j > 1 && j < 5)); }
  if (v > 1) for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) base[N - 7 + i][N - 7 + j] = Math.max(Math.abs(i), Math.abs(j)) !== 1;
  for (let i = 8; i < N - 8; i++) base[6][i] = base[i][6] = i % 2 === 0;
  const draw = k => {
    const m = base.map(r => r.slice()), f = format(k);
    for (let i = 0; i < 15; i++) { const on = (f >> i & 1) === 1; m[i < 6 ? i : i < 8 ? i + 1 : N - 15 + i][8] = on; m[8][i < 8 ? N - 1 - i : i < 9 ? 7 : 14 - i] = on; }
    m[N - 8][8] = true; let n = 0, up = true;
    for (let c = N - 1; c > 0; c -= 2) { if (c === 6) c--; for (let s = 0; s < N; s++) { const r = up ? N - 1 - s : s; for (const x of [c, c - 1]) if (m[r][x] === null) { m[r][x] = ((out[n >> 3] >> (7 - n % 8) & 1) === 1) !== MASK[k](r, x); n++; } } up = !up; }
    return m;
  };
  let best = null, low = Infinity; for (let k = 0; k < 8; k++) { const m = draw(k), p = penalty(m); if (p < low) { low = p; best = m; } } return best;
}
