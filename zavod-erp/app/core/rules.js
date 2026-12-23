// Пересчёт документов: суммы, поддоны, НДС, нормы сырья. Одни и те же правила
// работают в форме (сразу при вводе) и на сервере (окончательно при записи).
import { r2, r3, rnd, sum, today, addHours, addMonths, monthOf, monthEnd, monthDays } from './util.js';
import { KINDS } from './schema.js';
import { MM, budgetLines, monthsOfPlan, total, nextYear } from './budget.js';
import { payRates, payTax, HELD, OVER, parseMarks, tally, planOf, bornOf } from './pay.js';

/** Ставка НДС на дату: 16 % с 1 января 2026 года, до этого 12 %. */
export const vatOn = (org, date) => org?.vat === false ? 0 : (date || today()) >= '2026-01-01' ? 16 : 12;
export const vatPart = (total, vat) => vat ? r2(total * vat / (100 + vat)) : 0;

/** Действующий прайс-лист на дату. ctx.prices — прайсы, новые первыми. */
export function priceDoc(ctx, date = today()) {
  return ctx.prices?.find(x => !x._del && x.date <= date) || null;
}
export function tierOf(pl, vol) { return !pl ? 0 : pl.m3 && vol >= pl.m3 ? 3 : pl.m2 && vol >= pl.m2 ? 2 : pl.m1 && vol >= pl.m1 ? 1 : 0; }
export function listPrice(ctx, itemId, vol = 0, date, disc = 0) {
  const pl = priceDoc(ctx, date), line = pl?.lines?.find(x => x.item === itemId);
  let v = null;
  if (line) for (let k = tierOf(pl, vol); k >= 0 && v == null; k--) v = line['p' + k] ?? null;
  if (v == null) v = ctx.get('item', itemId)?.price ?? 0;
  return r2(v * (1 - (disc || 0) / 100));
}
export const isM3 = it => it?.type === 'product';
export const palletsFor = (it, q) => isM3(it) && it.n > 0 ? Math.ceil(q / it.n - 1e-6) : 0;

function sell(o, ctx, disc) {
  const lines = o.lines || [];
  let vol = 0, pal = 0, weight = 0;
  for (const x of lines) { const it = ctx.get('item', x.item); if (isM3(it)) vol += Number(x.qty) || 0; }
  vol = r3(vol);
  for (const x of lines) {
    const it = ctx.get('item', x.item);
    x.unit = it?.unit || '';
    x.qty = r3(x.qty);
    x.pal = isM3(it) ? palletsFor(it, x.qty) : null;
    if (o.byList && it) x.price = listPrice(ctx, x.item, vol, o.date, disc);
    x.sum = r2(x.qty * (x.price || 0));
    pal += x.pal || 0;
    weight += x.qty * (it?.weight || 0);
  }
  o.vol = vol; o.goods = r2(sum(lines, x => x.sum));
  return { pal, weight };
}
function finish(o, ctx, pal, weight) {
  const deliv = o.how === 'deliv' || o.how == null ? r2(o.deliv) : 0;
  if (o.how === 'self') o.deliv = 0;
  o.pal = pal;
  o.total = r2(o.goods + deliv);
  o.vatSum = vatPart(o.total, o.vat);
  o.palSum = o.withPal ? r2(pal * (o.palPrice || 0)) : 0;
  o.pay = r2(o.total + o.palSum);
  if (weight != null) o.weight = Math.round(weight + pal * (ctx.get('item', ctx.org?.pal)?.weight || 0));
}
function buy(o, ctx, list = o.lines || []) {
  for (const x of list) {
    x.unit = ctx.get('item', x.item)?.unit || '';
    x.qty = r3(x.qty);
    if (x.sum == null) x.sum = r2(x.qty * (x.price || 0));
    else x.sum = r2(x.sum);
    if (x.price == null && x.qty) x.price = r2(x.sum / x.qty);
  }
  return r2(sum(list, x => x.sum));
}
const units = (list, ctx) => { for (const x of list || []) { x.unit = ctx.get('item', x.item)?.unit || ''; x.qty = r3(x.qty); } };
function massifs(o, ctx) {
  const k = ctx.org?.mas || 0;
  for (const x of o.lines || []) x.qty = r3((x.mas || 0) * k);
  o.mas = sum(o.lines || [], x => x.mas); o.vol = r3(sum(o.lines || [], x => x.qty));
}

/** Рецептура изделия: своя или первая подходящая по плотности. */
export function recipeOf(ctx, it) {
  if (!it) return null;
  return ctx.get('recipe', it.recipe) || (ctx.recipes || []).find(x => !x.off && !x._del && x.dens === it.dens) || null;
}
/** Потребность в сырье на объём. what: 'material' — в смесь, 'pack' — упаковка. */
export function needFor(ctx, lines, what = 'material', field = 'qty') {
  const need = new Map();
  for (const x of lines || []) {
    const rc = recipeOf(ctx, ctx.get('item', x.item));
    for (const l of rc?.lines || []) {
      if ((ctx.get('item', l.item)?.type === 'pack') !== (what === 'pack')) continue;
      need.set(l.item, (need.get(l.item) || 0) + (Number(x[field]) || 0) * (l.qty || 0));
    }
  }
  for (const [k, v] of need) need.set(k, r3(v));
  return need;
}
function syncMats(rows, need, ctx, norm = 'norm') {
  const seen = new Set(), out = [];
  for (const x of rows || []) {
    const was = x[norm], now = need.get(x.item) ?? 0;
    const auto = x.fact == null || (was != null && x.fact === was);
    if (auto && !now) continue;
    seen.add(x.item);
    out.push({ ...x, [norm]: now, fact: auto ? now : r3(x.fact) });
  }
  for (const [item, q] of need) if (!seen.has(item) && q) out.push({ item, [norm]: q, fact: q });
  for (const x of out) { x.unit = ctx.get('item', x.item)?.unit || ''; x.diff = r3((x.fact || 0) - (x[norm] || 0)); }
  return out;
}

const CALC = {
  deal(o, ctx) { sell(o, ctx, ctx.get('partner', o.partner)?.disc); o.total = r2(o.goods + r2(o.deliv)); delete o.goods; },
  order(o, ctx) { const x = sell(o, ctx, ctx.get('partner', o.partner)?.disc); finish(o, ctx, x.pal); },
  shipment(o, ctx) { const x = sell(o, ctx, 0); finish(o, ctx, x.pal, x.weight); if (!o.carrier) o.trip = null; o.trip = o.trip ? r2(o.trip) : null; if (!o.trip) o.tripVat = false; },
  return(o, ctx) { sell(o, ctx, 0); o.total = o.goods; o.vatSum = vatPart(o.total, o.vat); delete o.goods; },
  palret(o) { o.total = r2(((o.got || 0) + (o.bad || 0)) * (o.price || 0)); },
  recipe(o, ctx) { for (const x of o.lines || []) { x.unit = ctx.get('item', x.item)?.unit || ''; x.qty = rnd(x.qty, 5); } },
  purchase(o, ctx) { o.total = buy(o, ctx); },
  receipt(o, ctx) { o.total = r2(buy(o, ctx) + sum(o.serv || [], x => x.sum)); o.vatSum = vatPart(o.total, o.vat); },
  transfer(o, ctx) { units(o.lines, ctx); },
  writeoff(o, ctx) { units(o.lines, ctx); },
  repair(o, ctx) { units(o.lines, ctx); },
  inventory(o, ctx) { for (const x of o.lines || []) { x.unit = ctx.get('item', x.item)?.unit || ''; x.diff = x.fact == null ? null : r3(x.fact - (x.book || 0)); } },
  opening(o, ctx) { for (const x of o.stock || []) { x.unit = ctx.get('item', x.item)?.unit || ''; x.qty = r3(x.qty); x.sum = r2(x.qty * (x.cost || 0)); } },
  plan: massifs,
  load(o, ctx) { massifs(o, ctx); if (o.start && o.eq && !o.end) o.end = addHours(o.start, ctx.get('equipment', o.eq)?.hours || 12); },
  batch(o, ctx) { massifs(o, ctx); o.mats = syncMats(o.mats, needFor(ctx, o.lines, 'material'), ctx); },
  output(o, ctx) {
    let pal = 0;
    for (const x of o.lines || []) {
      const it = ctx.get('item', x.item);
      x.q1 = r3(x.q1); x.q2 = r3(x.q2); x.bad = r3(x.bad);
      if (x.pal == null) x.pal = palletsFor(it, x.q1);
      pal += x.pal || 0;
    }
    const L = o.lines || [];
    o.vol = r3(sum(L, x => x.q1)); o.vol2 = r3(sum(L, x => x.q2)); o.bad = r3(sum(L, x => x.bad)); o.pal = pal;
    const need = needFor(ctx, L.map(x => ({ item: x.item, qty: (x.q1 || 0) + (x.q2 || 0) })), 'pack');
    o.mats = syncMats(o.mats, need, ctx, '_norm').map(({ diff, ...x }) => x);
  },
  meter(o) { for (const x of o.lines || []) if (x.now != null && x.prev != null) x.used = r3(x.now - x.prev); },
  payin(o, ctx) { for (const x of o.lines || []) x.sum = r2(x.sum); o.acc = ctx.get('article', o.article)?.acc || null; if (o.acc !== '1250') o.employee = null; },
  claim(o) { if (!['disc', 'money'].includes(o.solve)) o.sum = null; },
  offset(o) { const disc = o.type === 'disc'; o.vatSum = disc ? vatPart(r2(o.sum), o.vat || 0) : null; if (!disc) o.item = o.esf = null; },
  advrep(o, ctx) { for (const x of o.lines || []) { x.sum = r2(x.sum); if (x.item && x.article) x.article = null; if (!x.item) x.qty = null; } o.total = r2(sum(o.lines || [], x => x.sum)); },
  employee(o) { if (!o.born && o.iin) o.born = bornOf(o.iin); },
  payout(o, ctx) {
    o.acc = ctx.get('article', o.article)?.acc || null; if (o.acc !== '3190') o.tax = null; if (o.acc !== '3350' || o.employee) o.staff = [];
    if (o.staff?.some(x => x.sum)) o.sum = r2(sum(o.staff, x => x.sum));
  },
  salary(o, ctx) {
    const L = o.lines || [], law = o.mode !== 'flat', R = law && payRates(ctx.org, o.date);
    for (const x of L) {
      x.gross = r2((x.base || 0) + (x.bonus || 0) + (x.vac || 0) + (x.sick || 0));
      const t = law ? payTax(x.gross, ctx.get('employee', x.employee) || {}, R, x) : {}; if (!law) x.own = false;
      if (!x.own) for (const k of HELD) x[k] = t[k] ?? null; for (const k of [...OVER, 'inc', 'soc', 'ded']) x[k] = t[k] ?? null;
      x.sum = r2(x.gross - sum(HELD, k => x[k]) - (x.hold || 0));
    }
    o.total = r2(sum(L, x => x.gross)); o.held = r2(sum(L, x => sum(HELD, k => x[k]))); o.hold = r2(sum(L, x => x.hold)); o.pay = r2(o.total - o.held - o.hold);
    o.taxSum = law ? r2(sum(L, x => sum(OVER, k => x[k]))) : r2(o.total * (o.tax || 0) / 100); o.cost = r2(o.total + o.taxSum);
  },
  tabel(o, ctx) {
    const m = monthOf(o.date || today()), n = monthDays(m), L = o.lines || [];
    for (const x of L) { const marks = parseMarks(x.m, n); x.m = marks.join(','); Object.assign(x, tally(marks, planOf(ctx.get('employee', x.employee), m, ctx.org))); }
    o.people = L.filter(x => x.employee).length; o.days = sum(L, x => x.days); o.hours = r2(sum(L, x => x.hours));
  },
  budget(o, ctx) {
    const L = budgetLines(ctx.list('article')), known = new Set(L.filter(x => !x.calc).map(x => x.key)); o.rows = (o.rows || []).filter(x => known.has(x.key) && MM.some(m => x[m]));
    const y = total(monthsOfPlan(o, L), L); Object.assign(o, { vol: y.vol, rev: r2(y.rev + sum(L, x => x.plus ? y[x.key] : 0)), exp: y.exp, net: y.net });
  },
};
export function calc(kind, o, ctx) { CALC[kind]?.(o, ctx); return o; }

/** Человек поменял ячейку таблицы — подтягиваем связанные. */
export function cellChange(kind, table, row, name, o, ctx) {
  const it = ctx.get('item', row.item);
  const selling = ['deal', 'order', 'shipment', 'return'].includes(kind) && table === 'lines';
  const buying = ['purchase', 'receipt'].includes(kind) && table === 'lines';
  if (selling) {
    if (name === 'item') { row.lot = null; row.unit = it?.unit; if (!o.byList) row.price = listPrice(ctx, row.item, o.vol, o.date, 0); if (isM3(it) && row.pal && !row.qty) row.qty = r3(row.pal * (it.n || 0)); }
    if (name === 'pal') row.qty = it?.n ? r3((row.pal || 0) * it.n) : row.qty;
    if (name === 'price' && o.byList) o.byList = false;
  }
  if (buying) {
    if (name === 'item') { row.unit = it?.unit; if (row.price == null && it?.price) row.price = it.price; row.sum = r2((row.qty || 0) * (row.price || 0)); }
    if (name === 'qty' || name === 'price') row.sum = r2((row.qty || 0) * (row.price || 0));
    if (name === 'sum' && row.qty) row.price = r2((row.sum || 0) / row.qty);
  }
  // налог вписали руками — программа его больше не пересчитывает; стёрли — считает снова
  if (kind === 'salary' && table === 'lines' && HELD.includes(name)) row.own = row[name] != null;
  if (kind === 'output' && table === 'lines') {
    if (name === 'pal' && it?.n) row.q1 = r3((row.pal || 0) * it.n);
    if (name === 'q1') row.pal = palletsFor(it, row.q1 || 0);
  }
}

/** Значения по умолчанию для нового объекта. */
export function defaults(kind, ctx, user) {
  const K = KINDS[kind], o = {}, org = ctx.org || {};
  for (const [k, F] of Object.entries(K.fields)) {
    let v = F.def;
    if (v === undefined) continue;
    if (F.t === 'd' && v === 'today') v = today();
    else if (F.t === 'd' && v === 'monthEnd') v = monthEnd(today());
    else if (F.t === 'd' && v === 'month') { const t = today(); v = monthEnd(Number(t.slice(8)) < 20 ? addMonths(monthOf(t), -1) : t); }
    else if (F.t === 'd' && /^\+\d+$/.test(v)) { const d = new Date(); const t = today().split('-').map(Number); d.setFullYear(t[0], t[1] - 1, t[2] + Number(v)); v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    else if (v === 'nextYear') v = nextYear();
    else if (v === 'me') v = user?.id || null;
    else if (v === 'vat') v = vatOn(org, o.date);
    else if (v === 'tax') v = org.tax ?? 0;
    else if (v === 'palPrice') v = org.palPrice ?? 0;
    else if (F.t === 'r' && ['fg', 'raw', 'acc'].includes(v)) v = org[v] || null;
    else if (v === 'payin') v = ctx.article?.('1210') || null;
    else if (v === 'payout') v = ctx.article?.('3310') || null;
    if (v != null) o[k] = v;
  }
  for (const t of Object.keys(K.tables)) o[t] = [];
  return o;
}
