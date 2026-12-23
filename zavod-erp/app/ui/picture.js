// Картинка в карточке: логотип, подпись, печать. Большое фото уменьшаем прямо в браузере, у подписи и печати убираем бумагу и поля.
import { h, icon, put, btn, spinner, oops } from './dom.js';
import { pickFile } from './xlsx.js';
import { UserError } from '../core/util.js';

const MAX = 690000; // столько знаков принимает программа: около 500 КБ
const open = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new UserError('Не получилось открыть картинку. Нужен файл PNG, JPG или SVG.')); i.src = src; });
const sheet = (w, hh) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hh)); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; return [c, x]; };

/**
 * Бумага становится прозрачной, чернила остаются своего цвета. Тень на фото выравниваем: лист делим на клетки и в каждой
 * ищем, насколько светлая там бумага. Если фон уже прозрачный, ничего не трогаем.
 */
function paperOff(x, W, H) {
  const im = x.getImageData(0, 0, W, H), d = im.data; let holes = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 200) holes++; if (holes > W * H * .05) return;
  const N = Math.max(12, Math.round(Math.max(W, H) / 18)), gw = Math.ceil(W / N), gh = Math.ceil(H / N), g = new Float32Array(gw * gh), lum = i => d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11;
  for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
    const bins = new Uint32Array(256); let n = 0; for (let y = cy * N; y < Math.min(H, cy * N + N); y += 2) for (let px = cx * N; px < Math.min(W, cx * N + N); px += 2) { bins[lum((y * W + px) * 4) | 0]++; n++; }
    let k = 255, seen = 0; while (k > 0 && (seen += bins[k]) < n * .25) k--; g[cy * gw + cx] = k;
  }
  const light = Math.max(40, [...g].sort((a, b) => b - a)[Math.floor(g.length * .15)]); for (let i = 0; i < g.length; i++) if (g[i] < light * .55) g[i] = light; // сплошное пятно краски — не бумага
  const at = (cx, cy) => g[Math.min(gh - 1, Math.max(0, cy)) * gw + Math.min(gw - 1, Math.max(0, cx))];
  for (let y = 0; y < H; y++) {
    const fy = y / N - .5, y0 = Math.floor(fy), ky = fy - y0;
    for (let px = 0; px < W; px++) {
      const fx = px / N - .5, x0 = Math.floor(fx), kx = fx - x0, paper = (at(x0, y0) * (1 - kx) + at(x0 + 1, y0) * kx) * (1 - ky) + (at(x0, y0 + 1) * (1 - kx) + at(x0 + 1, y0 + 1) * kx) * ky;
      const i = (y * W + px) * 4, r = Math.min(1, d[i] / paper), gr = Math.min(1, d[i + 1] / paper), b = Math.min(1, d[i + 2] / paper), a = 1 - Math.min(r, gr, b);
      if (a < .16) { d[i + 3] = 0; continue; } const ink = c => Math.max(0, Math.min(255, 255 * (1 - (1 - c) / a) + .5)) | 0, full = Math.min(1, (a - .16) / .44);
      // у густой линии цвет берём как есть, у бледного края — цвет чернил без примеси бумаги
      const solid = a > .6; d[i] = solid ? r * 255 : ink(r) * .5 + r * 127; d[i + 1] = solid ? gr * 255 : ink(gr) * .5 + gr * 127; d[i + 2] = solid ? b * 255 : ink(b) * .5 + b * 127; d[i + 3] = full * 255;
    }
  }
  x.putImageData(im, 0, 0);
}
/** Где на листе что-то есть: пустые поля вокруг подписи не нужны. */
function bounds(x, W, H) {
  const d = x.getImageData(0, 0, W, H).data, rows = new Uint32Array(H), cols = new Uint32Array(W); for (let y = 0; y < H; y++) for (let px = 0; px < W; px++) if (d[(y * W + px) * 4 + 3] > 90) { rows[y]++; cols[px]++; }
  const edge = (a, n) => { let s = 0; while (s < a.length && a[s] < n) s++; let e = a.length - 1; while (e > s && a[e] < n) e--; return [s, e]; }, [t, b] = edge(rows, 3), [l, r] = edge(cols, 3);
  if (b - t < 8 || r - l < 8) throw new UserError('На картинке ничего не видно. Сфотографируйте подпись или печать ближе, на белой бумаге.');
  const p = 5; return [Math.max(0, l - p), Math.max(0, t - p), Math.min(W, r + p) - Math.max(0, l - p), Math.min(H, b + p) - Math.max(0, t - p)];
}
/** Файл с компьютера → картинка нужного размера. F.w, F.h — предел в точках, F.clear — убрать бумагу. */
export async function shrink(file, F) {
  const url = URL.createObjectURL(file);
  try {
    const im = await open(url), svg = /svg/.test(file.type) || /\.svg$/i.test(file.name || ''), W0 = im.naturalWidth || F.w, H0 = im.naturalHeight || F.h; let src = im, box = [0, 0, W0, H0];
    if (F.clear) { const k = Math.min(1, 1500 / Math.max(W0, H0)), [c, x] = sheet(W0 * k, H0 * k); x.drawImage(im, 0, 0, c.width, c.height); paperOff(x, c.width, c.height); box = bounds(x, c.width, c.height); src = c; }
    let k = Math.min(F.w / box[2], F.h / box[3], svg ? 99 : 1);
    for (let i = 0; i < 6; i++, k *= .75) { const [c, x] = sheet(box[2] * k, box[3] * k); x.drawImage(src, ...box, 0, 0, c.width, c.height); const v = c.toDataURL('image/png'); if (v.length <= MAX) return v; }
    throw new UserError('Картинка слишком большая. Сохраните её поменьше и повторите.');
  } finally { URL.revokeObjectURL(url); }
}

export function pictureEditor(F, o, fire) {
  let val = o.value || null; const box = h('div.pic');
  const take = async () => { const f = await pickFile('image/png,image/jpeg,image/webp,image/svg+xml'); if (!f) return; put(box, spinner()); try { const v = await shrink(f, F); val = v; draw(); fire(v); } catch (e) { draw(); oops(e); } };
  const draw = () => put(box, val && h('span.pic-in', h('img', { src: val, alt: F.label })), h('div.row', btn(val ? 'Заменить' : 'Загрузить', take, { ic: 'upload', cls: 'small', id: o.id, 'aria-label': `${F.label}: ${val ? 'заменить' : 'загрузить'} картинку` }), val && btn('Убрать', () => { val = null; draw(); fire(null); }, { ic: 'x', cls: 'small ghost' }))); draw();
  return { el: box, input: box, focus: () => box.querySelector('button')?.focus(), set(v) { if ((v || null) !== val) { val = v || null; draw(); } } };
}
