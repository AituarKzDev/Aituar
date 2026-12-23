// Учёт: проведённые документы превращаются в проводки (дебет — кредит).
// Проводки не хранятся в базе — они всегда пересчитываются из документов по порядку дат,
// поэтому исправление задним числом сразу меняет остатки, долги, себестоимость и прибыль.
import { r2, r3, cmp, today, monthOf, monthStart, monthEnd, addMonths, monthDays, addDays } from './util.js';
import { KINDS, ACC, itemAcc, DEPTS } from './schema.js';
import { recipeOf, needFor } from './rules.js';
import { HELD, OVER, taxName } from './pay.js';

// Порядок внутри одного дня: сначала приход, потом расход.
const RANK = { opening: 0, receipt: 10, advrep: 12, return: 20, palret: 21, batch: 40, output: 50, repair: 55, transfer: 58, writeoff: 60, shipment: 70, inventory: 80 };
const rank = k => RANK[k] ?? 30;
const EPS = 0.0005;

export class Ledger {
  constructor(eng) { this.eng = eng; this.reset(); }

  reset() {
    this.entries = [];           // все проводки по порядку
    this.bal = new Map();        // 'счёт|аналитика' → [сумма, количество]
    this.stock = new Map();      // товар → {q, v, w: Map(склад → кол-во), last}
    this.neg = [];               // случаи, когда склад уходил в минус: {k, date, kind, id, item, wh, left}
    this.wip = { q: 0, v: 0 };   // незавершённое: залито, но ещё не выпущено
    this.snaps = new Map();      // начало месяца → снимок остатков
    this.docE = new Map();       // 'вид:id' → [с, по) номера проводок
    this.byPartner = new Map();  // клиент → номера проводок по счёту 1210
    this.dirty = '0000-00-00';   // пересчитать начиная с этой даты
    this.asOf = null;
  }
  touch(date) { if (date && (!this.dirty || date < this.dirty)) this.dirty = date; }

  // ————— снимки остатков на начало месяца —————
  _snap() {
    const stock = new Map();
    for (const [k, s] of this.stock) stock.set(k, { q: s.q, v: s.v, last: s.last, w: new Map(s.w) });
    const bal = new Map(); for (const [k, v] of this.bal) bal.set(k, [v[0], v[1]]);
    return { n: this.entries.length, m: this.neg.length, bal, stock, wip: { ...this.wip } };
  }
  _restore(s) {
    this.entries.length = s.n;
    this.bal = new Map(); for (const [k, v] of s.bal) this.bal.set(k, [v[0], v[1]]);
    this.stock = new Map(); for (const [k, x] of s.stock) this.stock.set(k, { q: x.q, v: x.v, last: x.last, w: new Map(x.w) });
    this.neg.length = s.m; this.wip = { ...s.wip };
    for (const [k, r] of this.docE) if (r[0] >= s.n) this.docE.delete(k);
    for (const [k, a] of this.byPartner) { while (a.length && a[a.length - 1] >= s.n) a.pop(); if (!a.length) this.byPartner.delete(k); }
  }

  /** Привести учёт в порядок. Дёшево, если ничего не менялось. */
  ensure() {
    const t = today();
    if (this.asOf && this.asOf !== t) this.touch(monthStart(this.asOf < t ? this.asOf : t));
    if (!this.dirty) return this;
    const months = this.eng.postedMonths();       // Map(месяц → документы)
    let from = monthOf(this.dirty);
    // ближайший снимок не позже грязной даты
    let start = null;
    for (const m of this.snaps.keys()) if (m <= from && (!start || m > start)) start = m;
    if (start) { this._restore(this.snaps.get(start)); for (const m of [...this.snaps.keys()]) if (m > start) this.snaps.delete(m); }
    else { const d = this.docE; this.reset(); d.clear(); }
    const keys = [...months.keys()].filter(k => months.get(k).size).sort(); this.first = keys[0] || null;
    const cur = monthOf(t), last = keys.length ? (keys[keys.length - 1] > cur ? keys[keys.length - 1] : cur) : null;
    let m = start || keys[0] || null;
    for (; m && last && m <= last; m = addMonths(m, 1)) {
      if (!this.snaps.has(m)) this.snaps.set(m, this._snap());
      const docs = [...(months.get(m)?.values() || [])].sort((a, b) => a.o.date < b.o.date ? -1 : a.o.date > b.o.date ? 1 : rank(a.kind) - rank(b.kind) || (a.o._at < b.o._at ? -1 : a.o._at > b.o._at ? 1 : a.o.id < b.o.id ? -1 : 1));
      for (const { kind, o } of docs) this._post(kind, o);
      if (m <= cur) this._closeMonth(m, m === cur ? t : monthEnd(m), m < cur);
    }
    this.dirty = null; this.asOf = t;
    return this;
  }

  _post(kind, o) {
    const n = this.entries.length;
    this.cur = { kind, id: o.id, date: o.date };
    POST[kind]?.(o, this, this.eng);
    if (this.entries.length > n) this.docE.set(kind + ':' + o.id, [n, this.entries.length]);
  }

  /** Проводка. a — аналитика дебета, b — аналитика кредита (если отличается). */
  add(dr, cr, v, a = {}, b = a, q = 0) {
    v = r2(v);
    if (!v && !q) return;
    const e = { date: this.cur.date, kind: this.cur.kind, id: this.cur.id, dr, cr, v, q: q ? r3(q) : 0, a, b };
    const i = this.entries.push(e) - 1;
    this._bal(dr, a, v, e.q); this._bal(cr, b, -v, -e.q);
    if (dr === '1210') this._idx(a.partner, i);
    if (cr === '1210' && (dr !== '1210' || a.partner !== b.partner)) this._idx(b.partner, i);
  }
  _idx(p, i) { const a = this.byPartner.get(p); if (a) a.push(i); else this.byPartner.set(p, [i]); }
  _bal(acc, an, v, q) {
    const dims = ACC[acc].dims;
    let k = acc; for (const d of dims) k += '|' + (an[d] || '');
    const x = this.bal.get(k);
    if (x) { x[0] = r2(x[0] + v); x[1] = r3(x[1] + q); } else this.bal.set(k, [r2(v), r3(q)]);
  }

  // ————— склад по средней себестоимости —————
  _st(item) { let s = this.stock.get(item); if (!s) { s = { q: 0, v: 0, last: 0, w: new Map() }; this.stock.set(item, s); } return s; }
  avg(item) {
    const s = this.stock.get(item);
    if (s && s.q > EPS && s.v > 0) return s.v / s.q;
    return s?.last || 0;
  }
  receive(item, wh, q, v) {
    const s = this._st(item);
    s.q = r3(s.q + q); s.v = r2(s.v + v); s.w.set(wh, r3((s.w.get(wh) || 0) + q));
    if (q > EPS && v > 0) s.last = v / q;
  }
  /** Списать со склада; вернёт себестоимость списанного. */
  issue(item, wh, q) {
    const s = this._st(item);
    let v = Math.abs(s.q - q) < EPS && s.v > 0 ? s.v : r2(this.avg(item) * q);
    s.q = r3(s.q - q); s.v = r2(s.v - v); s.w.set(wh, r3((s.w.get(wh) || 0) - q));
    if (s.w.get(wh) < -EPS) this.neg.push({ k: `${this.cur.kind}:${this.cur.id}|${item}|${wh}`, ...this.cur, item, wh, left: s.w.get(wh), need: q });
    return v;
  }
  qtyOn(item, wh) { const s = this.stock.get(item); return s ? (wh ? s.w.get(wh) || 0 : s.q) : 0; }

  /** Нормативная себестоимость 1 м³: сырьё по средней цене + передел + упаковка. */
  normCost(itemId) {
    const it = this.eng.get('item', itemId), rc = recipeOf(this.eng, it);
    if (!rc) return { total: 0, mat: 0, conv: 0, pack: 0 };
    let mat = 0, pack = 0;
    for (const l of rc.lines || []) {
      const x = this.eng.get('item', l.item);
      const c = (this.avg(l.item) || r2((x?.price || 0) / (1 + this.eng.vatNow() / 100))) * (l.qty || 0);
      if (x?.type === 'pack') pack += c; else mat += c;
    }
    return { mat, pack, conv: rc.conv || 0, total: mat + pack + (rc.conv || 0) };
  }

  /** Закрытие месяца: основные средства, износ, зачёт НДС и отклонения себестоимости. В текущем месяце — износ по сегодня. */
  _closeMonth(m, date, full) {
    this.cur = { kind: 'close', id: m, date };
    const part = full ? 1 : Number(date.slice(8, 10)) / monthDays(m);
    const n = this.entries.length, op = this.eng.openingDate();
    const before = op && (m < monthOf(op) || (m === monthOf(op) && op.slice(8) > '01'));   // до начала учёта износ не считаем
    for (const a of this.eng.all('asset')) {
      if (a._del || !a.cost || (a.off && op && a.off <= op)) continue;
      const rest = () => r2(a.cost - this.assetWorn(a.id));
      this._assetIn(a, m, date, op);
      if (a.off && a.off <= date) {      // выбыло: остаток стоимости — в потери, сам объект уходит с учёта
        if (monthOf(a.off) !== m || !this.assetCost(a.id)) continue;
        if (rest() > 0) this.add('7470', '2420', rest(), { asset: a.id, text: 'Списание остатка стоимости' });
        this.add('2420', '2410', a.cost, { asset: a.id, text: 'Выбытие' });
        continue;
      }
      if (before || !a.months || monthOf(a.start) >= m) continue;     // износ — со следующего месяца
      const v = Math.min(rest(), r2(a.cost / a.months * part));
      if (v > 0) this.add(deptAcc(a.dept), '2420', v, { asset: a.id, text: 'Износ' });
    }
    // Квартал закончился: НДС поставщиков уменьшает наш НДС к уплате
    if (full && Number(m.slice(5)) % 3 === 0) {
      const v = Math.min(-(this.bal.get('3130')?.[0] || 0), this.bal.get('1420')?.[0] || 0);
      if (v > 0) this.add('3130', '1420', v, { text: `Зачёт НДС за ${Number(m.slice(5)) / 3} квартал` });
    }
    if (full) {
      let v = 0; for (const [k, x] of this.bal) if (k.startsWith('8110|')) v += x[0];
      const diff = r2(v - this.wip.v);
      if (Math.abs(diff) >= 0.01) this.add('7011', '8110', diff, { text: 'Отклонение факта от нормы' });
    }
    if (this.entries.length > n) this.docE.set('close:' + m, [n, this.entries.length]);
  }
  assetWorn(id) { const x = this.bal.get('2420|' + id); return x ? -x[0] : 0; }
  assetCost(id) { const x = this.bal.get('2410|' + id); return x ? x[0] : 0; }
  /** Объект появляется в учёте: куплен — цена переходит с покупки на карточку; был до первого документа — это начальный остаток. */
  _assetIn(a, m, date, op) {
    const own = { asset: a.id, text: 'Ввод в работу' }, old = !op && m === this.first && monthOf(a.start) < m;
    if (!old && !(monthOf(a.start) === m && a.start <= date && (!op || a.start > op))) return;
    const from = old ? '5510' : '2410', w = Math.min(a.worn || 0, a.cost);
    this.add('2410', from, r2(a.cost - w), own, { asset: null, text: 'Ввод в работу' });
    if (w) this.add('2410', '2420', w, own);
  }

  // ————— чтение —————
  entriesOf(kind, id) { this.ensure(); const r = this.docE.get(kind + ':' + id); return r ? this.entries.slice(r[0], r[1]) : []; }
  /** Сальдо счёта (дебет +, кредит −) по условию на аналитику. */
  balance(acc, an = {}) {
    this.ensure();
    const dims = ACC[acc].dims; let v = 0, q = 0;
    for (const [k, x] of this.bal) {
      if (!k.startsWith(acc)) continue;
      const p = k.split('|');
      if (p[0] !== acc) continue;
      if (dims.every((d, i) => an[d] === undefined || an[d] === p[i + 1])) { v += x[0]; q += x[1]; }
    }
    return { v: r2(v), q: r3(q) };
  }
  /** Сальдо по одной аналитике: Map(значение → {v, q}). */
  balBy(acc, dim) {
    this.ensure();
    const i = ACC[acc].dims.indexOf(dim) + 1, out = new Map();
    for (const [k, x] of this.bal) {
      if (!k.startsWith(acc + '|')) continue;
      const key = k.split('|')[i], y = out.get(key);
      if (y) { y.v = r2(y.v + x[0]); y.q = r3(y.q + x[1]); } else out.set(key, { v: x[0], q: x[1] });
    }
    return out;
  }
}

export const deptAcc = d => DEPTS.find(x => x[0] === d)?.[3] || '8110';

function moneyAcc(eng, id) { return eng.get('account', id)?.type === 'cash' ? '1010' : '1030'; }
const net = (sum, vat) => vat ? r2(sum - r2(sum * vat / (100 + vat))) : r2(sum);

// Себестоимость и выручка строк отгрузки
function sellLines(o, L, eng, sign) {
  const base = { partner: o.partner, contract: o.contract || null, order: o.order || null };
  const mgr = eng.get('order', o.order)?.manager || eng.get('partner', o.partner)?.manager || null;
  let left = r2(o.total) - vatOf(o), sales = [];
  const vatRate = o.vat || 0;
  for (const x of o.lines || []) {
    const it = eng.get('item', x.item), acc = itemAcc(it), an = { ...base, item: x.item, wh: o.wh, mgr, ...(x.lot ? { lot: x.lot } : {}) };
    sales.push([an, x.sum, it?.type === 'product' ? x.qty : 0, acc, x]);
  }
  if (o.deliv) sales.push([{ ...base, item: 'deliv', mgr }, o.deliv, 0, null, null]);
  sales.forEach(([an, s, q, acc, x], i) => {
    const v = i === sales.length - 1 ? r2(left) : net(s, vatRate);   // копейки округления — в последнюю строку
    left = r2(left - v);
    if (sign > 0) L.add('1210', '6010', v, an, an, q); else L.add('6020', '1210', v, an, an, q);
    if (acc && x) {
      if (sign > 0) L.add('7010', acc, L.issue(x.item, o.wh, x.qty), an, an, x.qty);
      else { const c = r2(L.avg(x.item) * x.qty); L.receive(x.item, o.wh, x.qty, c); L.add(acc, '7010', c, an, an, x.qty); }
    }
  });
  const vat = vatOf(o);
  if (vat) sign > 0 ? L.add('1210', '3130', vat, { ...base, text: 'НДС' }) : L.add('3130', '1210', vat, { ...base, text: 'НДС' });
}
const vatOf = o => r2(o.vatSum || 0);

/** Статья для рейсов наёмных машин: «Доставка покупателям», а если её убрали — первая из расходов на продажу. */
const tripArticle = eng => { const a = eng.get('article', 'ar-delivery'); return a && !a._del && a.acc === '7110' ? a.id : eng.list('article', x => x.acc === '7110' && !x.off).sort((x, y) => /достав|перевоз/i.test(y.name) - /достав|перевоз/i.test(x.name))[0]?.id || null; };

const POST = {
  opening(o, L, eng) {
    const eq = (acc, v, a, q = 0) => v >= 0 ? L.add(acc, '5510', v, a, a, q) : L.add('5510', acc, -v, a, a, q);
    for (const x of o.stock || []) {
      const acc = itemAcc(eng.get('item', x.item)); if (!acc) continue;
      L.receive(x.item, x.wh, x.qty, x.sum || 0); L.add(acc, '5510', x.sum || 0, { item: x.item, wh: x.wh }, undefined, x.qty);
    }
    for (const x of o.money || []) eq(moneyAcc(eng, x.account), x.sum || 0, { account: x.account });
    const byDue = list => [...(list || [])].sort((a, b) => cmp(a.due || o.date, b.due || o.date));      // старые долги гасятся первыми
    for (const x of byDue(o.clients)) { const a = { partner: x.partner, contract: x.contract || null, order: null }; if (x.debt) eq('1210', x.debt, x.due ? { ...a, due: x.due } : a); if (x.adv) eq('1210', -x.adv, a); }
    for (const x of byDue(o.suppliers)) { const a = { partner: x.partner, contract: x.contract || null }; if (x.debt) eq('3310', -x.debt, x.due ? { ...a, due: x.due } : a); if (x.adv) eq('3310', x.adv, a); }
    for (const x of o.pallets || []) {
      const p = { partner: x.partner }, c = r2(x.qty * (L.avg(eng.org?.pal) || r2((eng.get('item', eng.org?.pal)?.price || 0))));
      L.add('1351', '5510', c, p, p, x.qty);
      if (x.price) L.add('5510', '3390', r2(x.qty * x.price), p, p, x.qty);
    }
    for (const x of o.staff || []) eq('3350', -(x.sum || 0), { employee: x.employee });
    for (const x of o.other || []) eq(x.acc, ACC[x.acc]?.side === 'a' ? x.sum || 0 : -(x.sum || 0), { partner: x.partner || null, article: null, text: x.text });
    // основные средства, введённые до начала учёта
    if (o.date === eng.openingDate() && eng.isFirstOpening(o)) for (const a of eng.all('asset')) if (!a._del && a.start <= o.date && !(a.off && a.off <= o.date)) {
      L.add('2410', '5510', a.cost || 0, { asset: a.id }); if (a.worn) L.add('5510', '2420', a.worn, { asset: a.id });
    }
  },
  receipt(o, L, eng) {
    const p = { partner: o.partner, contract: o.contract || null };
    const add = (o.serv || []).filter(x => x.add), direct = (o.serv || []).filter(x => !x.add);
    let extra = r2(add.reduce((s, x) => s + net(x.sum || 0, o.vat), 0));
    const lines = o.lines || [], base = lines.reduce((s, x) => s + (x.sum || 0), 0);
    let left = r2(r2(o.total) - vatOf(o));
    const parts = lines.length + direct.length + (add.length && !lines.length ? add.length : 0);
    let k = 0;
    const take = v => { k++; const r = k === parts ? left : v; left = r2(left - r); return r; };
    let restExtra = extra;
    lines.forEach((x, i) => {
      const it = eng.get('item', x.item), acc = itemAcc(it) || '1310', share = i === lines.length - 1 ? restExtra : r2(base ? extra * (x.sum || 0) / base : 0);
      restExtra = r2(restExtra - share);
      const v = take(r2(net(x.sum || 0, o.vat) + share));
      L.receive(x.item, o.wh, x.qty, v);
      L.add(acc, '3310', v, { ...p, item: x.item, wh: o.wh }, undefined, x.qty);
    });
    for (const x of lines.length ? direct : [...direct, ...add]) {
      const ar = eng.get('article', x.article);
      L.add(ar?.acc || '7210', '3310', take(net(x.sum || 0, o.vat)), { ...p, article: x.article, text: x.text });
    }
    if (vatOf(o)) L.add('1420', '3310', vatOf(o), { ...p, text: 'НДС' });
  },
  shipment(o, L, eng) {
    sellLines(o, L, eng, 1);
    if (o.pal && eng.org?.pal) {
      const wh = eng.org.raw || o.wh, v = L.issue(eng.org.pal, wh, o.pal);
      const a = { partner: o.partner, contract: o.contract || null, order: o.order || null, item: eng.org.pal, wh };
      if (o.withPal) { L.add('1351', '1310', v, a, a, o.pal); if (o.palSum) L.add('1210', '3390', o.palSum, a, a, o.pal); }
      else L.add('7110', '1310', v, { ...a, text: 'Поддоны без возврата' }, undefined, o.pal);
    }
    if (o.trip && o.carrier) {      // наёмная машина: расход на доставку и долг перевозчику
      const p = { partner: o.carrier, contract: null }, vat = o.tripVat && o.vat ? r2(o.trip * o.vat / (100 + o.vat)) : 0;
      L.add('7110', '3310', r2(o.trip - vat), { ...p, article: tripArticle(eng), text: 'Рейс перевозчика' }, p); if (vat) L.add('1420', '3310', vat, { ...p, text: 'НДС' }, p);
    }
  },
  return(o, L, eng) { sellLines(o, L, eng, -1); },
  palret(o, L, eng) {
    const p = { partner: o.partner, order: o.order || null, contract: eng.get('order', o.order)?.contract || null };
    const at = L.bal.get('1351|' + o.partner) || [0, 0], c1 = at[1] > 0 ? at[0] / at[1] : L.avg(eng.org?.pal);
    const pal = eng.org?.pal, cost = q => r2(c1 * q);
    if (o.got) { const v = cost(o.got); if (pal) L.receive(pal, o.wh, o.got, v); L.add('1310', '1351', v, { ...p, item: pal, wh: o.wh }, undefined, o.got); }
    if (o.bad) L.add('7470', '1351', cost(o.bad), { ...p, text: 'Ломаные поддоны' }, undefined, o.bad);
    const back = (o.got || 0) + (o.bad || 0);
    if (back && o.price) L.add('3390', '1210', r2(back * o.price), p, p, back);
    if (o.lost) { L.add('7470', '1351', cost(o.lost), { ...p, text: 'Невозвратные поддоны' }, undefined, o.lost); if (o.price) L.add('3390', '6280', r2(o.lost * o.price), { ...p, text: 'Залог за невозвратные поддоны' }, undefined, o.lost); }
  },
  transfer(o, L, eng) {
    for (const x of o.lines || []) {
      const acc = itemAcc(eng.get('item', x.item)); if (!acc) continue;
      const v = L.issue(x.item, o.wh, x.qty); L.receive(x.item, o.wh2, x.qty, v);
      L.add(acc, acc, v, { item: x.item, wh: o.wh2 }, { item: x.item, wh: o.wh }, x.qty);
    }
  },
  writeoff(o, L, eng) {
    const ar = eng.get('article', o.article);
    for (const x of o.lines || []) {
      const acc = itemAcc(eng.get('item', x.item)); if (!acc) continue;
      L.add(ar?.acc || '7470', acc, L.issue(x.item, o.wh, x.qty), { item: x.item, wh: o.wh, article: o.article, text: x.why || o.note }, undefined, x.qty);
    }
  },
  inventory(o, L, eng) {
    for (const x of o.lines || []) {
      const acc = itemAcc(eng.get('item', x.item)); if (!acc || !x.diff) continue;
      const a = { item: x.item, wh: o.wh, text: x.diff > 0 ? 'Излишки' : 'Недостача' };
      if (x.diff > 0) { const v = r2((L.avg(x.item) || 0) * x.diff); L.receive(x.item, o.wh, x.diff, v); L.add(acc, '6280', v, a, a, x.diff); }
      else L.add('7470', acc, L.issue(x.item, o.wh, -x.diff), a, a, -x.diff);
    }
  },
  batch(o, L, eng) {
    for (const x of o.mats || []) if (x.fact) L.add('8110', '1310', L.issue(x.item, o.wh, x.fact), { item: x.item, wh: o.wh, text: 'Сырьё' }, undefined, x.fact);
    for (const x of o.lines || []) { const c = x.cost ?? L.normCost(x.item).mat; L.wip.q = r3(L.wip.q + x.qty); L.wip.v = r2(L.wip.v + c * x.qty); }
  },
  output(o, L, eng) {
    for (const x of o.mats || []) if (x.fact) L.add('8110', '1310', L.issue(x.item, eng.org?.raw || o.wh, x.fact), { item: x.item, wh: eng.org?.raw || o.wh, text: 'Упаковка' }, undefined, x.fact);
    for (const x of o.lines || []) {
      const it = eng.get('item', x.item), c = x.cost ?? L.normCost(x.item).total, all = r3((x.q1 || 0) + (x.q2 || 0) + (x.bad || 0));
      const w = L.wip.q > EPS ? Math.min(L.wip.v, L.wip.v / L.wip.q * all) : 0;
      L.wip.q = Math.max(0, r3(L.wip.q - all)); L.wip.v = L.wip.q <= EPS ? 0 : r2(L.wip.v - w);
      const put = (item, q, note) => { if (!q) return; const v = r2(c * q); L.receive(item, o.wh, q, v); L.add('1320', '8110', v, { item, wh: o.wh, text: note }, undefined, q); };
      put(x.item, x.q1, 'I сорт'); put(it?.pair || x.item, x.q2, 'II сорт');
    }
  },
  repair(o, L, eng) {
    for (const x of o.lines || []) L.add('8110', itemAcc(eng.get('item', x.item)) || '1310', L.issue(x.item, o.wh || eng.org?.raw, x.qty), { item: x.item, wh: o.wh || eng.org?.raw, text: 'Ремонт' }, undefined, x.qty);
  },
  payin(o, L, eng) {
    const acc = moneyAcc(eng, o.account), ar = eng.get('article', o.article), cr = ar?.acc || '1210';
    const p = { account: o.account, article: o.article, partner: o.partner || null };
    if (cr !== '1210') return L.add(acc, cr, o.sum, { ...p, contract: o.contract || null, employee: o.employee || null });
    let left = r2(o.sum);
    for (const x of o.lines || []) {
      const v = Math.min(left, x.sum || 0); if (v <= 0) continue; left = r2(left - v);
      L.add(acc, '1210', v, { ...p, order: x.order || null, contract: x.contract || eng.get('order', x.order)?.contract || o.contract || null });
    }
    if (left > 0) L.add(acc, '1210', left, { ...p, order: (o.lines || []).length ? null : o.order || null, contract: o.contract || eng.get('order', o.order)?.contract || null });
  },
  payout(o, L, eng) {
    const ar = eng.get('article', o.article), a = { account: o.account, article: o.article, partner: o.partner || null, contract: o.contract || null, order: null, employee: o.employee || null, asset: null, tax: o.tax || null, text: o.purpose };
    if (ar?.acc === '3350' && o.staff?.length) for (const x of o.staff) L.add('3350', moneyAcc(eng, o.account), x.sum, { ...a, employee: x.employee });
    else L.add(ar?.acc || '7210', moneyAcc(eng, o.account), o.sum, a);
  },
  advrep(o, L, eng) {
    const who = { employee: o.employee };
    for (const x of o.lines || []) {
      const p = { partner: x.partner || null, contract: null, article: x.article || null, text: x.text || x.doc || null };
      if (x.item) { const wh = o.wh || eng.org?.raw; L.receive(x.item, wh, x.qty, x.sum); L.add(itemAcc(eng.get('item', x.item)) || '1310', '1250', x.sum, { ...p, item: x.item, wh }, who, x.qty); }
      else L.add(eng.get('article', x.article)?.acc || '7210', '1250', x.sum, { ...p, account: null, order: null, employee: null, asset: null, tax: null }, who);
    }
  },
  cashmove(o, L, eng) { L.add(moneyAcc(eng, o.to), moneyAcc(eng, o.from), o.sum, { account: o.to }, { account: o.from }); },
  offset(o, L, eng) {
    const con = (c, ord) => c || eng.get('order', ord)?.contract || null;
    const a = { partner: o.partner, contract: con(o.contract, o.order), order: o.order || null };
    if (o.type === 'move') L.add('1210', '1210', o.sum, a, { partner: o.partner2 || o.partner, contract: con(o.contract2, o.order2), order: o.order2 || null });
    else if (o.type === 'mutual') L.add('3310', '1210', o.sum, { partner: o.partner2 || o.partner, contract: o.contract2 || null }, a);
    else if (o.type === 'barter') L.add('1340', '1210', o.sum, { ...a, text: o.what });
    else if (o.type === 'bad') L.add('7470', '1210', o.sum, { ...a, text: 'Безнадёжный долг' });
    else if (o.type === 'disc') {      // скидка после отгрузки уменьшает выручку, НДС и долг
      const an = { ...a, item: o.item || 'disc', mgr: eng.get('order', o.order)?.manager || eng.get('partner', o.partner)?.manager || null };
      L.add('6020', '1210', r2(o.sum - vatOf(o)), an); if (vatOf(o)) L.add('3130', '1210', vatOf(o), { ...a, text: 'НДС' });
    }
  },
  salary(o, L, eng) {
    const flat = o.mode === 'flat', gross = x => x.gross ?? r2((x.base || 0) + (x.bonus || 0)), all = (o.lines || []).reduce((s, x) => s + gross(x), 0), over = new Map(); let taxLeft = r2(o.taxSum || 0);
    (o.lines || []).forEach((x, i) => {
      const em = eng.get('employee', x.employee), acc = deptAcc(em?.dept), v = gross(x), a = { employee: x.employee, text: 'Зарплата' };
      L.add(acc, '3350', v, a);
      if (x.hold) L.add('3350', '3190', x.hold, { ...a, tax: flat ? null : 'hold', text: 'Удержания' });
      if (flat) { const t = i === o.lines.length - 1 ? taxLeft : r2(all ? (o.taxSum || 0) * v / all : 0); taxLeft = r2(taxLeft - t); L.add(acc, '3190', t, { ...a, text: 'Налоги с зарплаты' }); return; }
      for (const k of HELD) L.add('3350', '3190', x[k] || 0, { ...a, tax: k, text: taxName(k) });
      for (const k of OVER) if (x[k]) over.set(acc + k, r2((over.get(acc + k) || 0) + x[k]));
    });
    for (const [k, v] of over) L.add(k.slice(0, 4), '3190', v, { tax: k.slice(4), text: taxName(k.slice(4)) });
  },
};

/** Взаиморасчёты с клиентом: старые отгрузки гасятся первыми (по каждому договору отдельно). */
export function settle(L, eng, partner, asOf = '9999-12-31') {
  L.ensure();
  const groups = new Map();
  const pt = eng.get('partner', partner);
  for (const i of L.byPartner.get(partner) || []) {
    const e = L.entries[i]; if (e.date > asOf) continue;
    const push = (an, v) => { const k = an.contract || ''; let g = groups.get(k); if (!g) groups.set(k, g = { contract: k || null, lots: [], credit: 0 }); if (v > 0) { const last = g.lots[g.lots.length - 1]; if (last && last.kind === e.kind && last.id === e.id && last.till === an.due) { last.v = r2(last.v + v); last.left = last.v; } else g.lots.push({ date: e.date, kind: e.kind, id: e.id, order: an.order || null, till: an.due, v, left: v }); } else g.credit = r2(g.credit - v); };
    if (e.dr === '1210' && e.a.partner === partner) push(e.a, e.v);
    if (e.cr === '1210' && e.b.partner === partner) push(e.b, -e.v);
  }
  const res = { debt: 0, over: 0, adv: 0, net: 0, lots: [], oldest: null, groups: [] };
  // оплата без договора закрывает долги по любым договорам, начиная со старых
  const free = groups.get(''); let common = 0;
  if (free) { common = free.credit; free.credit = 0; for (const l of free.lots) { const x = Math.min(l.left, common); l.left = r2(l.left - x); common = r2(common - x); } }
  for (const g of groups.values()) for (const l of g.lots) { const x = Math.min(l.left, g.credit); l.left = r2(l.left - x); g.credit = r2(g.credit - x); if (!g.credit) break; }
  const open = [...groups.values()].flatMap(g => g.lots.filter(l => l.left > 0.004).map(l => ({ ...l, contract: g.contract }))).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  for (const l of open) { if (common <= 0) break; const x = Math.min(l.left, common); l.left = r2(l.left - x); common = r2(common - x); }
  for (const l of open) {
    if (l.left <= 0.004) continue;
    const c = eng.get('contract', l.contract), t = c || pt || {}, days = t.terms === 'defer' ? t.days || 0 : 0;
    l.due = l.till || addDays(l.date, days);
    res.lots.push(l); res.debt = r2(res.debt + l.left);
    const lim = asOf < '9999' ? asOf : today();
    if (l.due < lim && l.left >= 1) { res.over = r2(res.over + l.left); if (!res.oldest || l.due < res.oldest) res.oldest = l.due; }
  }
  for (const g of groups.values()) res.adv = r2(res.adv + g.credit);
  res.adv = r2(res.adv + common); res.net = r2(res.debt - res.adv);
  for (const g of groups.values()) res.groups.push({ contract: g.contract, debt: r2(res.lots.filter(l => (l.contract || null) === g.contract).reduce((s, l) => s + l.left, 0)), adv: g.contract ? g.credit : common });
  return res;
}

/** Наши долги поставщикам: платежи гасят сначала старые накладные. Поставщик → { lots, debt, over, oldest, adv }. */
export function owes(L, eng) {
  L.ensure();
  const all = new Map(), t = today(), of = id => { let x = all.get(id); if (!x) all.set(id, x = { lots: [], debt: 0, over: 0, oldest: null, adv: 0 }); return x; };
  for (const e of L.entries) {
    if (e.cr === '3310' && e.b.partner) {
      const x = of(e.b.partner), z = x.lots[x.lots.length - 1];
      if (e.v < 0) x.adv = r2(x.adv - e.v); else if (z && z.kind === e.kind && z.id === e.id && z.till === e.b.due) z.left = r2(z.left + e.v); else x.lots.push({ kind: e.kind, id: e.id, date: e.date, till: e.b.due, left: e.v });
    }
    if (e.dr === '3310' && e.a.partner) { const x = of(e.a.partner); x.adv = r2(x.adv + e.v); }
  }
  for (const [id, x] of all) {
    const p = eng.get('partner', id);
    for (const l of x.lots) {
      const z = Math.min(l.left, Math.max(0, x.adv)); l.left = r2(l.left - z); x.adv = r2(x.adv - z);
      const trip = l.kind === 'shipment', d = trip ? null : eng.get(l.kind, l.id), c = eng.get('contract', d?.contract) || p || {}; /* в отгрузке договор клиента, а рейс оплачиваем по условиям перевозчика */ l.due = l.till || d?.due || addDays(l.date, c.terms === 'defer' ? c.days || 0 : 0);
    }
    x.lots = x.lots.filter(l => l.left > 0.004);
    for (const l of x.lots) { x.debt = r2(x.debt + l.left); if (l.due < t && l.left >= 1) { x.over = r2(x.over + l.left); if (!x.oldest || l.due < x.oldest) x.oldest = l.due; } }
  }
  return all;
}
