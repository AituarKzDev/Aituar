// Готовые блоки: показатели, таблицы, графики, боковые панели.
import { h, icon, put, btn, chip, local } from './dom.js';
import { open, create } from './shell.js';
import { S } from './api.js';
import { can } from '../core/rights.js';
import { KINDS, opt } from '../core/schema.js';
import { fmt, money, qty, short, fdate, fdt, rnd, cmp } from '../core/util.js';

/** Значение по типу: m — деньги, n — количество, i — целое, p — проценты, d — дата. */
export const val = (t, v, unit) => {
  if (v == null || v === '') return '';
  const s = t === 'm' ? money(v) : t === 'n' ? qty(v) : t === 'i' ? fmt(v) : t === 'p' ? fmt(v, 1) + '\u00a0%' : t === 'd' ? fdate(v) : t === 'dt' ? fdt(v) : String(v);
  return unit ? s + '\u00a0' + unit : s;
};
const big = (t, v, unit) => t === 'm' ? (Math.abs(v) < 1e6 ? fmt(v) + '\u00a0₸' : short(v)) : t === 'n' ? fmt(v, Math.abs(v) >= 1000 ? 0 : 1) + (unit ? '\u00a0' + unit : '') : val(t, v, unit);
export const stateChip = ([kind, v]) => { const x = opt(KINDS[kind].fields[KINDS[kind].stateField], v); return x ? chip(x[1], x[2] || '') : null; };

export function tiles(items, title) {
  return h('section.tiles-wrap', title && h('h3', title), h('div.tiles', { style: { '--n': items.length > 6 ? Math.ceil(items.length / 2) : items.length } }, items.map(x => h(x.open ? 'button' : 'div', { type: x.open ? 'button' : null, class: 'tile ' + (x.tone || ''), title: x.t === 'm' ? money(x.v) : null, onclick: x.open ? () => open(x.open) : null },
    h('span.t-label', x.label), h('span.t-val', big(x.t, x.v, x.unit)), x.pct != null && h('span.t-bar', h('i', { style: { width: Math.min(100, Math.max(0, x.pct)) + '%' } })), (x.sub || x.delta != null) && h('span.t-sub', x.delta != null && h('b', { class: x.delta >= 0 ? 'up' : 'dn' }, (x.delta >= 0 ? '▲ ' : '▼ ') + fmt(Math.abs(x.delta), 0) + ' % '), x.sub || 'к прошлому периоду'))))); }

const NUMS = 'mnip';
/** Таблица отчёта. Деньги показаны целыми тенге (точная сумма — в подсказке); exact — с тиынами, для сверок и проводок.
 *  Щелчок по заголовку сортирует (третий возвращает исходный порядок). tree — строки с вложенностью: группы сворачиваются. onrow — своё действие по строке, onsort — сортирует сам источник. */
export function tableBlock(b, { max = 200, exact, onrow, onsort } = {}) {
  let lim = max, by = null, rows = b.rows; const shut = new Set(), wrap = h('section.block'), cash = v => exact ? money(v, false) : fmt(v), show = (t, v) => t === 'm' && v != null && v !== '' ? cash(v) : val(t, v);
  const can = onsort || (!b.tree && b.rows.length > 2 && !b.rows.some(r => r._bold || r._head)), stateName = v => Array.isArray(v) ? opt(KINDS[v[0]].fields[KINDS[v[0]].stateField], v[1])?.[1] : v, act = r => onrow ? () => onrow(r) : r._open ? () => open(r._open) : null;
  const sortBy = c => {
    if (onsort) return onsort(c); const first = NUMS.includes(c.t) || c.t === 'd' ? -1 : 1; by = by?.n !== c.name ? { n: c.name, d: first } : by.d === first ? { n: c.name, d: -first } : null; const none = v => v == null || v === '';
    rows = !by ? b.rows : [...b.rows].sort((x, y) => { const p = stateName(x[by.n]), q = stateName(y[by.n]); return none(p) || none(q) ? (none(p) ? 1 : 0) - (none(q) ? 1 : 0) : by.d * cmp(p, q); }); draw();
  };
  const head = c => { const on = onsort ? b.sort && c.sort === b.sort.by && b.sort.dir : by?.n === c.name && by.d, num = NUMS.includes(c.t) ? 'r' : ''; return h('th', { class: num, 'aria-sort': on ? (on > 0 ? 'ascending' : 'descending') : null }, can && (!onsort || c.sort) ? h('button.srt', { type: 'button', class: on ? 'on' : '', title: 'Сортировать', onclick: () => sortBy(c) }, c.label, h('i', { 'aria-hidden': 'true' }, on ? (on > 0 ? '▲' : '▼') : '')) : c.label); };
  const line = (r, i) => { const run = act(r), group = b.tree && (rows[i + 1]?._lvl || 0) > (r._lvl || 0); return h('tr', { class: (r._bold ? 'bold ' : '') + (r._tone ? 'row-' + r._tone : '') + (run ? ' go' : ''), tabindex: run ? 0 : null, onclick: run ? () => { if (!String(getSelection())) run(); } : null, onkeydown: run ? e => { if (e.key === 'Enter' && e.target.tagName === 'TR') run(); } : null }, b.cols.map((c, k) => h('td', { class: (NUMS.includes(c.t) ? 'r ' : '') + (k === 0 ? 'key ' : '') + (k === 0 && b.tree ? 'lv' + (r._lvl || 0) + ' ' : '') + (r[c.name] == null || r[c.name] === '' || r[c.name] === 0 ? 'nil' : ''), title: c.t === 'm' && !exact && r[c.name] ? money(r[c.name]) : null, data: { l: c.label } }, k === 0 && group && h('button.tw', { type: 'button', 'aria-expanded': shut.has(r) ? 'false' : 'true', 'aria-label': shut.has(r) ? 'Развернуть' : 'Свернуть', onclick: e => { e.stopPropagation(); shut.has(r) ? shut.delete(r) : shut.add(r); draw(); } }, icon('down')), r[c.name] === 0 && NUMS.includes(c.t) ? '—' : Array.isArray(r[c.name]) ? stateChip(r[c.name]) : show(c.t, r[c.name])))); };
  const seen = () => { if (!b.tree || !shut.size) return rows.map((r, i) => [r, i]); let hide = null; const out = []; rows.forEach((r, i) => { if (hide != null && (r._lvl || 0) > hide) return; hide = shut.has(r) ? r._lvl || 0 : null; out.push([r, i]); }); return out; };
  const draw = () => { const list = seen(), tops = b.tree && b.rows.filter((r, i) => (b.rows[i + 1]?._lvl || 0) > (r._lvl || 0)); put(wrap, b.title && h('h3', b.title, b.rows.length > 0 && b.cols.some(c => c.t === 'm') && h('small', 'суммы в тенге'), tops?.length > 1 && h('button.link', { type: 'button', onclick: () => { if (shut.size) shut.clear(); else tops.forEach(r => shut.add(r)); draw(); } }, shut.size ? 'Развернуть всё' : 'Свернуть всё')), b.note && h('p.hint', b.note), !b.rows.length ? h('p.none', 'Нет данных за этот период') : h('div.scroll', h('table.grid' + (b.rows.some(act) ? '.click' : ''), h('thead', h('tr', b.cols.map(head))), h('tbody', list.slice(0, lim).map(([r, i]) => line(r, i))), b.sums && b.rows.length > 1 && h('tfoot', h('tr', b.cols.map((c, i) => h('td', { class: NUMS.includes(c.t) ? 'r' : '', data: { l: c.label } }, b.sums[c.name] != null ? show(c.t, b.sums[c.name]) : i === 0 ? 'Итого' : '')))))), list.length > lim && btn(`Показать все (${fmt(list.length)})`, () => { lim = 5000; draw(); })); };
  draw(); return wrap;
}
export function block(b, o = {}) { return b.type === 'kpi' ? tiles(b.items, b.title) : b.type === 'table' ? tableBlock(b, o) : b.type === 'chart' ? chart(b) : h('div.text-act', h('p.text', b.text), b.act && can(S.user, b.act.create, 'w') && btn(b.act.label, () => create(b.act.create, { preset: b.act.values }), { cls: 'main', ic: 'plus' })); }

/** Боковая панель карточки. */
export function panelBlock(b) {
  return h('section', { class: 'pan ' + (b.tone || '') }, h('header', h('h3', b.title), b.open && h('button.link', { type: 'button', onclick: () => open(b.open) }, b.openLabel || 'Открыть')),
    b.rows && h('dl', b.rows.map(r => h('div', { class: r.tone ? 't-' + r.tone : '' }, h('dt', r.label), h('dd', val(r.t, r.v))))),
    b.bars && b.bars.map(x => h('div.prog', h('div', h('span', x.label), h('b', fmt(x.pct, 0) + ' %')), h('span.t-bar', h('i', { style: { width: Math.min(100, x.pct) + '%' }, class: x.pct >= 100 ? 'ok' : '' })), x.text && h('small', x.text))),
    b.links && h('ul', b.links.map(l => h('li', h('button', { type: 'button', onclick: () => open({ kind: l.kind, id: l.id }) }, h('span', l.text, l.sub && h('small', l.sub)), l.state && stateChip(l.state))))), b.note && h('p.hint', b.note));
}

// ————— графики —————
const NS = 'http://www.w3.org/2000/svg';
const sv = (t, a, ...k) => { const e = document.createElementNS(NS, t); for (const [x, v] of Object.entries(a || {})) if (v != null) e.setAttribute(x, v); e.append(...k.filter(Boolean)); return e; };
const nice = v => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };
/** Столбик-блок с чуть смягчённым концом. up — растёт вверх от нуля. */
const barPath = (x, y, w, hh, up) => { const r = Math.min(1, w / 2, hh); return hh < 0.5 ? '' : up ? `M${x} ${y + hh}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + hh}Z` : `M${x} ${y}V${y + hh - r}Q${x} ${y + hh} ${x + r} ${y + hh}H${x + w - r}Q${x + w} ${y + hh} ${x + w} ${y + hh - r}V${y}Z`; };
let tip;
export function chart(b) {
  const box = h('div.plot'), tbl = h('div', { hidden: true }), sw = h('button.link', { type: 'button', onclick: () => { tbl.hidden = !tbl.hidden; box.hidden = !tbl.hidden; sw.textContent = tbl.hidden ? 'Цифрами' : 'Графиком'; if (!tbl.hidden) put(tbl, tableBlock({ cols: [{ name: 'x', label: '', t: 's' }, ...all.map((s, i) => ({ name: 's' + i, label: s.name, t: b.fmt || 'n' }))], rows: b.x.map((x, k) => ({ x, ...Object.fromEntries(all.map((s, i) => ['s' + i, s.data[k]])) })) })); } }, 'Цифрами');
  const all = [...b.series, ...(b.ref ? [b.ref] : [])], color = (i, k) => b.tone ? `var(--s-${Array.isArray(b.tone) ? b.tone[k] : b.tone})` : `var(--c${i + 1})`;
  const wrap = h('section.block.chart', h('header', h('h3', b.title), sw), all.length > 1 && h('div.legend', b.series.map((s, i) => h('span', h('i', { style: { background: color(i, 0) } }), s.name)), b.ref && h('span', h('i.dash'), b.ref.name)), box, tbl);
  if (!b.x.length || !all.some(s => s.data.some(v => v))) { sw.remove(); put(box, h('p.none', 'Пока нечего показать')); return wrap; }
  const kind = b.kind || (b.x.length > 40 ? 'line' : 'bars'), F = v => val(b.fmt || 'n', v);
  if (kind === 'rows') { // рейтинг: длинные названия читаются только в строку
    const d = b.series[0].data, max = Math.max(...d.map(v => Math.abs(v || 0)));
    put(box, h('ol.rank', b.x.map((x, k) => h(b.open?.[k] ? 'li.go' : 'li', { title: `${x}: ${F(d[k] || 0)}`, onclick: b.open?.[k] ? () => open(b.open[k]) : null }, h('span', x), h('i', { 'aria-hidden': 'true' }, h('b', { class: d[k] < 0 ? 'neg' : '', style: { width: Math.max(0.4, Math.abs(d[k] || 0) / max * 100) + '%' } })), h('em', b.fmt === 'm' ? short(d[k] || 0) : F(d[k] || 0)))))); return wrap;
  }
  const draw = () => {
    const W = Math.round(box.clientWidth); if (W < 60) return; const n = b.x.length, H = W < 480 ? 200 : 230, stack = kind === 'stack';
    let top = b.zoom ? -Infinity : 0, low = b.zoom ? Infinity : 0; for (let k = 0; k < n; k++) { if (stack) top = Math.max(top, b.series.reduce((a, s) => a + Math.max(0, s.data[k] || 0), 0)); for (const s of stack ? (b.ref ? [b.ref] : []) : all) { const v = s.data[k]; if (b.zoom && v == null) continue; top = Math.max(top, v || 0); low = Math.min(low, v || 0); } }
    const step = nice((top - low) / 4 || 1), dec = [0, 1, 2, 3].find(d => Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-9) ?? 3, f = v => b.fmt === 'm' ? short(v, false) : fmt(v, dec, dec), y1 = Math.ceil(top / step - 1e-9) * step || step, y0 = Math.floor(low / step + 1e-9) * step, ticks = []; for (let v = y0; v <= y1 + step / 2; v += step) ticks.push(rnd(v, 3));
    const L = Math.max(...ticks.map(t => f(t).length)) * 6.6 + 12, R = 6, T = 8, B = 24, w = (W - L - R) / n, Y = v => T + (H - T - B) * (1 - (v - y0) / (y1 - y0)), X = k => L + w * (k + 0.5);
    const g = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': b.title });
    for (const t of ticks) { g.append(sv('line', { x1: L, x2: W - R, y1: Y(t), y2: Y(t), class: Math.abs(t) < 1e-9 || (b.zoom && t === ticks[0]) ? 'zero' : 'gridl' })); const tx = sv('text', { x: L - 8, y: Y(t) + 4, 'text-anchor': 'end' }); tx.textContent = f(t); g.append(tx); }
    const every = Math.ceil(n * (Math.max(...b.x.map(x => String(x).length)) * 6.4 + 14) / (W - L - R));
    b.x.forEach((x, k) => { if (k % every) return; const t = sv('text', { x: X(k), y: H - 6, 'text-anchor': 'middle' }); t.textContent = String(x); g.append(t); });
    if (kind === 'line') b.series.forEach((s, i) => { g.append(sv('path', { d: s.data.map((v, k) => b.zoom && v == null ? '' : (!k || (b.zoom && s.data.slice(0, k).every(x => x == null)) ? 'M' : 'L') + X(k).toFixed(1) + ' ' + Y(v || 0).toFixed(1)).join(''), class: 'ln', style: `stroke:${color(i, 0)}` })); });
    else if (stack) b.x.forEach((_, k) => { let base = 0; const bw = Math.min(24, w * 0.66), live = b.series.map((s, i) => [i, s.data[k] || 0]).filter(x => x[1] > 0); live.forEach(([i, v], j) => { const a = Y(base + v), z = Y(base), last = j === live.length - 1, hh = Math.max(0, z - a - (last ? 0 : 2)); g.append(last ? sv('path', { d: barPath(X(k) - bw / 2, a, bw, hh, true), style: `fill:${color(i, k)}` }) : sv('rect', { x: X(k) - bw / 2, y: a + 2, width: bw, height: Math.max(0, hh), style: `fill:${color(i, k)}` })); base += v; }); });
    else b.x.forEach((_, k) => { const m = b.series.length, bw = Math.max(1.5, Math.min(24, (w * 0.74 - 2 * (m - 1)) / m)), full = bw * m + 2 * (m - 1); b.series.forEach((s, i) => { const v = s.data[k] || 0; if (v) g.append(sv('path', { d: barPath(X(k) - full / 2 + i * (bw + 2), v > 0 ? Y(v) : Y(0), bw, Math.abs(Y(v) - Y(0)), v > 0), style: `fill:${color(i, k)}` })); }); });
    if (b.ref) g.append(sv('path', { d: b.ref.data.map((v, k) => `M${(X(k) - w / 2 + 1).toFixed(1)} ${Y(v || 0).toFixed(1)}h${Math.max(1, w - 2).toFixed(1)}`).join(''), class: 'refl' }));
    const cross = sv('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' }), hot = sv('g', {}); g.append(cross, hot);
    if (kind === 'line') b.series.forEach((s, i) => hot.append(sv('circle', { r: 4.5, class: 'pt', style: `fill:${color(i, 0)}`, visibility: 'hidden' })));
    const hover = e => {
      const r = g.getBoundingClientRect(), k = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) * W / r.width - L) / w))); cross.setAttribute('x1', X(k)); cross.setAttribute('x2', X(k)); cross.setAttribute('visibility', 'visible'); if (kind === 'line') [...hot.children].forEach((c, i) => { c.setAttribute('cx', X(k)); c.setAttribute('cy', Y(b.series[i].data[k] || 0)); c.setAttribute('visibility', 'visible'); });
      tip ??= h('div.tip'); if (!tip.isConnected) document.body.append(tip); put(tip, h('b', String(b.x[k])), all.map((s, i) => h('div', h('i', { style: { background: i < b.series.length ? color(i, k) : 'var(--ink3)' } }), h('span', s.name), h('b', F(s.data[k] || 0))))); tip.hidden = false;
      const tw = tip.offsetWidth, px = r.left + X(k) * r.width / W; tip.style.left = Math.max(8, Math.min(innerWidth - tw - 8, px + 14 + tw > innerWidth ? px - tw - 14 : px + 14)) + 'px'; tip.style.top = Math.max(8, r.top + 6) + 'px';
    };
    const leave = () => { if (tip) tip.hidden = true; cross.setAttribute('visibility', 'hidden'); for (const c of hot.children) c.setAttribute('visibility', 'hidden'); };
    g.addEventListener('pointermove', hover); g.addEventListener('pointerdown', hover); g.addEventListener('pointerleave', leave); put(box, g);
  };
  let was = 0; new ResizeObserver(() => { const w = Math.round(box.clientWidth); if (w && w !== was) { was = w; draw(); } }).observe(box); return wrap;
}

/** Поддоны в кузове: каждый квадратик — один поддон. Сразу видно, полная ли машина. */
export function pallets(n, cap) {
  const full = Math.max(cap || 0, n), shown = Math.min(full, 60); return h('span.pallets', { role: 'img', 'aria-label': `Поддонов: ${n}${cap ? ' из ' + cap : ''}` }, Array.from({ length: shown }, (_, i) => h('i', { class: i < n ? (cap && i >= cap ? 'over' : 'on') : '' })));
}
