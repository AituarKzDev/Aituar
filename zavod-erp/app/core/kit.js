// Кирпичики отчётов: параметры, показатели, таблицы, графики, периоды.
import { r2, r3, sum, cmp, today, addDays, diffDays, monthOf, monthStart, monthEnd, quarterStart, addMonths, weekStart, fday, fmonthSh } from './util.js';

export const P = {
  period: (def = 'month') => ({ name: 'period', t: 'period', def }),
  partner: { name: 'partner', label: 'Клиент', t: 'r', ref: 'partner' },
  item: { name: 'item', label: 'Номенклатура', t: 'r', ref: 'item' },
  wh: { name: 'wh', label: 'Склад', t: 'r', ref: 'warehouse' },
  manager: { name: 'manager', label: 'Менеджер', t: 'r', ref: 'user' },
  group: (opts, def) => ({ name: 'group', label: 'Группировать', t: 'e', opts, def }),
};
export const col = (name, label, t, o) => ({ name, label, t, ...o });
export const C = { s: (n, l, o) => col(n, l, 's', o), m: (n, l, o) => col(n, l, 'm', o), n: (n, l, o) => col(n, l, 'n', o), i: (n, l, o) => col(n, l, 'i', o), p: (n, l, o) => col(n, l, 'p', o), d: (n, l, o) => col(n, l, 'd', o) };
export const kpi = (label, v, t = 'm', o = {}) => ({ label, v, t, ...o });
export const table = (title, cols, rows, o = {}) => ({ type: 'table', title, cols, rows, ...o });
export const sumRow = (rows, keys) => Object.fromEntries(keys.map(k => [k, r2(sum(rows, x => x[k]))]));
/** Месяцы периода, начиная с первого, где есть хоть какое-то движение: пустые колонки только мешают. */
export const monthsOf = (e, pr) => { const x = [], f = e.ledger.entries.reduce((a, r) => r.kind !== 'opening' && r.date >= pr.from && r.date <= pr.to && r.date < a ? r.date : a, today()), first = f < pr.from ? pr.from : f; for (let m = monthOf(first > pr.to ? pr.to : first); m <= monthOf(pr.to); m = addMonths(m, 1)) x.push(m); return x; };
export const chart = (title, x, series, o = {}) => ({ type: 'chart', title, x, series, ...o });

/** Границы периода из параметров. */
export function period(p, def = 'month') {
  const t = today();
  if (p.from && p.to) return { from: p.from, to: p.to };
  const d = p.period || def;
  if (d === 'month') return { from: monthStart(t), to: t };
  if (d === 'prev') { const m = addMonths(monthOf(t), -1); return { from: m + '-01', to: monthEnd(m + '-01') }; }
  if (d === 'week') return { from: weekStart(t), to: t };
  if (d === 'pweek') return { from: addDays(weekStart(t), -7), to: addDays(weekStart(t), -1) };
  if (d === 'quarter') return { from: quarterStart(t), to: t };
  if (d === 'pquarter') { const q = addDays(quarterStart(t), -1); return { from: quarterStart(q), to: q }; }
  if (d === 'year') return { from: t.slice(0, 4) + '-01-01', to: t };
  if (d === '30') return { from: addDays(t, -29), to: t };
  if (d === '90') return { from: addDays(t, -89), to: t };
  if (d === 'all') return { from: '2000-01-01', to: '2100-01-01' };
  return { from: monthStart(t), to: t };
}
export const inP = (e, pr) => e.date >= pr.from && e.date <= pr.to;
/** Ось: по дням, если период короткий, иначе по месяцам. */
export function axis(pr) {
  const days = diffDays(pr.from, pr.to) + 1;
  if (days <= 62) { const x = []; for (let d = pr.from; d <= pr.to; d = addDays(d, 1)) x.push(d); return { keys: x, label: fday, key: d => d, unit: 'day' }; }
  const x = []; for (let m = monthOf(pr.from); m <= monthOf(pr.to); m = addMonths(m, 1)) x.push(m); return { keys: x, label: fmonthSh, key: d => monthOf(d), unit: 'month' };
}
export const series = (ax, name, map) => ({ name, data: ax.keys.map(k => r2(map.get(k) || 0)) });
export const acc = (m, k, v) => m.set(k, r2((m.get(k) || 0) + v));
export const accq = (m, k, v) => m.set(k, r3((m.get(k) || 0) + v));
export const openLink = (kind, id) => ({ kind, id });
export const name = (e, k, id) => e.name(k, id) || '—';
/** Головная компания группы: у самостоятельного клиента — он сам. */
export function headOf(e, id) { let p = e.get('partner', id); for (let n = 0; n < 5 && p?.head && p.head !== p.id; n++) { const h = e.get('partner', p.head); if (!h || h._del || h.id === id) break; p = h; } return p?.id || id; }
/** Все компании группы, куда входит этот клиент. */
export const groupOf = (e, id) => { const h = headOf(e, id); return new Set([h, id, ...e.list('partner', p => p.head && headOf(e, p.id) === h).map(p => p.id)]); };
/** Менеджер продажи: из заказа, а если заказа нет — из карточки клиента. */
export const mgrOf = (e, o) => e.get('order', o.order)?.manager || e.get('partner', o.partner)?.manager || null;
/** Начисленный и не уплаченный налог по периодам. Платежи закрывают старые периоды первыми; input — счёт, который его уменьшает; only — отбор по виду налога. */
export function taxDue(e, tax, input, per, planned = 0, only = null) {
  const m = new Map(), put = (d, v) => m.set(per(d), (m.get(per(d)) || 0) + v), r = []; let paid = planned, carry = 0;
  for (const x of e.ledger.entries) {
    if (x.cr === tax && (!only || only(x.b))) put(x.date, x.v); if (x.dr === tax && (!only || only(x.a))) { if (x.cr === '1030' || x.cr === '1010') paid += x.v; else put(x.date, -x.v); }
    if (input && x.dr === input) put(x.date, -x.v); if (input && x.cr === input) put(x.date, x.v);
  }
  for (const [k, v] of [...m].sort((a, b) => cmp(a[0], b[0]))) { let d = v + carry; carry = 0; if (d < 0) { carry = d; continue; } const z = Math.min(d, paid); paid -= z; d = r2(d - z); if (d >= 1) r.push({ k, left: d }); }
  return r;
}
