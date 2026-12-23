// Партии. Каждый выпуск — отдельная партия. Блоки уезжают по очереди выпуска (раньше сделали — раньше отгрузили),
// если кладовщик сам не указал партию. Отсюда видно, какой смены и автоклава блоки у клиента и какая проба к ним относится.
import { r3, cmp, diffDays } from './util.js';

const EPS = 0.0005;
/** Книга партий: lots — все партии, by — из каких партий собран каждый расход ('вид:id' → [{item, lot, q}]). */
export function lotBook(eng) {
  return eng.memo('lots', () => {
    const lots = new Map(), queue = new Map(), by = new Map(), sold = new Map();
    const line = (item, wh) => { const k = item + '|' + wh; let a = queue.get(k); if (!a) queue.set(k, a = []); return a; };
    const lotAt = (e, item) => { const k = `${e.kind}:${e.id}|${item}`; let x = lots.get(k); if (!x) lots.set(k, x = { key: k, kind: e.kind, id: e.id, date: e.date, item, q: 0, left: 0, gone: [] }); return x; };
    /** На склад: партия встаёт в очередь по дате выпуска, даже если вернулась от клиента или переехала. */
    const put = (lot, wh, n) => { const a = line(lot.item, wh); let i = a.length; while (i > 0 && a[i - 1].lot.date > lot.date) i--; if (i > 0 && a[i - 1].lot === lot) a[i - 1].n = r3(a[i - 1].n + n); else a.splice(i, 0, { lot, n }); };
    const take = (item, wh, n, want) => {
      const a = line(item, wh), out = [], from = i => { const z = a[i], m = Math.min(z.n, n); z.n = r3(z.n - m); n = r3(n - m); out.push({ lot: z.lot, q: r3(m) }); if (z.n <= EPS) a.splice(i, 1); };
      if (want) for (let i = 0; i < a.length && n > EPS;) if (a[i].lot.kind === 'output' && a[i].lot.id === want) from(i); else i++;
      while (n > EPS && a.length) from(0);
      if (n > EPS) out.push({ lot: null, q: n }); return out;      // склад ушёл в минус — партия неизвестна
    };
    for (const e of eng.ledger.ensure().entries) {
      if (!e.q) continue; const inn = e.dr === '1320', out = e.cr === '1320'; if (!inn && !out) continue;
      if (inn && out) { for (const x of take(e.b.item, e.b.wh, e.q)) if (x.lot) put(x.lot, e.a.wh, x.q); continue; }
      if (out) {
        const doc = e.kind + ':' + e.id, got = take(e.b.item, e.b.wh, e.q, e.b.lot).map(x => ({ item: e.b.item, ...x, doc, date: e.date })); let z = by.get(doc); if (!z) by.set(doc, z = []); z.push(...got);
        for (const x of got) if (x.lot) { x.lot.left = r3(x.lot.left - x.q); x.lot.gone.push({ kind: e.kind, id: e.id, date: e.date, q: x.q }); }
        if (e.kind === 'shipment') { const k = e.b.partner + '|' + e.b.item; let s = sold.get(k); if (!s) sold.set(k, s = []); s.push(...got); }
        continue;
      }
      let n = e.q;
      if (e.kind === 'return') {      // вернулось — ложится обратно в свои партии: по отгрузке из документа или по последним отгрузкам клиента
        const o = eng.get('return', e.id), src = [...(o?.shipment ? (by.get('shipment:' + o.shipment) || []).filter(x => x.item === e.a.item) : sold.get(e.a.partner + '|' + e.a.item) || [])].reverse();
        for (const x of src) { const m = Math.min(r3(x.q - (x.back || 0)), n); if (m <= EPS || !x.lot) continue; x.back = r3((x.back || 0) + m); n = r3(n - m); x.lot.left = r3(x.lot.left + m); x.lot.gone.push({ kind: 'return', id: e.id, date: e.date, q: -m }); put(x.lot, e.a.wh, m); if (n <= EPS) break; }
        if (n <= EPS) continue;
      }
      const x = lotAt(e, e.a.item); x.q = r3(x.q + n); x.left = r3(x.left + n); put(x, e.a.wh, n);
    }
    return { lots, by };
  });
}
/** Пробы по продукции, по дате: все, годные отдельно и свои у каждого выпуска. */
const labs = eng => eng.memo('labs', () => {
  const m = new Map(), pair = new Map(); for (const x of eng.list('item')) if (x.pair && !pair.has(x.pair)) pair.set(x.pair, x.id);
  for (const l of eng.list('lab')) { const a = m.get(l.item); if (a) a.all.push(l); else m.set(l.item, { all: [l], own: new Map() }); }
  for (const a of m.values()) { a.all.sort((x, y) => cmp(x.date, y.date) || cmp(x.no, y.no)); a.ok = a.all.filter(l => l.res === 'ok'); for (const l of a.all) if (l.output) { const o = a.own.get(l.output); if (o) o.push(l); else a.own.set(l.output, [l]); } }
  return { m, pair };
});
/** Сколько проб не позже даты: список стоит по датам, поэтому ищем делением пополам — партий за годы тысячи. */
const upto = (a, d) => { let i = 0, j = a.length; while (i < j) { const k = (i + j) >> 1; if (a[k].date <= d) i = k + 1; else j = k; } return i; };
/** Ближайшая по дате проба, но не позже till; до и после одинаково близко — берём ту, что позже. */
const near = (a, date, till) => {
  const i = upto(a, date < till ? date : till), was = a[i - 1] || null, next = date < till && a[i] && a[i].date <= till ? a[upto(a, a[i].date) - 1] : null;
  return was && next ? (diffDays(date, next.date) <= diffDays(was.date, date) ? next : was) : was || next;
};
/** Проба партии: своя, а если эту партию не испытывали — ближайшая по дате годная проба той же продукции. */
export function testOf(eng, item, out, date, till = '9999') {
  const { m, pair } = labs(eng), L = m.get(item) || m.get(pair.get(item)), own = out && L?.own.get(out);
  return own ? { lab: own.filter(l => l.res === 'ok').at(-1) || own.at(-1), own: true } : { lab: L ? near(L.ok, date, till) : null, own: false };
}
/** Состав отгрузки (или рекламации по ней): партии, смена, автоклав, мастер, проба. */
export function lotsFor(eng, kind, id) {
  const o = eng.get(kind, id); if (!o) return []; const ship = kind === 'shipment' ? o : eng.get('shipment', o.shipment); if (!ship) return [];
  const m = new Map(); for (const x of lotBook(eng).by.get('shipment:' + ship.id) || []) { if (kind === 'claim' && o.item && x.item !== o.item) continue; const k = x.item + '|' + (x.lot?.key || ''), y = m.get(k); if (y) y.q = r3(y.q + x.q); else m.set(k, { item: x.item, lot: x.lot, q: x.q }); }
  return [...m.values()].map(x => ({ ...x, ...traceOf(eng, x.lot, ship.date, x.item) }));
}
export function traceOf(eng, lot, till, item = lot?.item) {
  const out = lot?.kind === 'output' ? eng.get('output', lot.id) : null, load = eng.get('load', out?.load), batch = eng.get('batch', load?.batch);
  return { out, load, batch, ...testOf(eng, item, out?.id, lot?.date || till, till) };
}
/** Как назвать партию человеку. */
export const lotName = (eng, lot) => { if (!lot) return 'партия неизвестна'; const o = eng.get(lot.kind, lot.id); return lot.kind === 'output' ? o?.no || 'выпуск' : lot.kind === 'opening' ? 'остаток на начало учёта' : lot.kind === 'return' ? `возврат ${o?.no || ''}` : `излишки ${o?.no || ''}`; };
