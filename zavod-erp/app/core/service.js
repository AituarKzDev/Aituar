// Единая точка входа: всё, что умеет программа, с проверкой прав.
// Сервер вызывает эти функции по сети, демо — прямо в браузере.
import { today, nowISO, addDays, r2, r3, fail, clone, cmp, norm, digits, fdate, fdt, money, qty, fmt, sum, phoneKey, monthEnd, monthOf, monthDays, fmonth, cap, uid, iikOk } from './util.js';
import { KINDS, DOCS, CATS, LOOKUPS, ACC, CLAIMS, SHIFTS, titleOf, docTitle, optLabel, itemAcc } from './schema.js';
import { calc, defaults, vatOn, listPrice, needFor, isM3, palletsFor } from './rules.js';
import { can, sees, closed, canReport, isBoss, baseOf, ownOnly, BYMANAGER, ROLES } from './rights.js';
import { ROLE_API } from './roles.js';
import { TAXES, taxName, taxTill, payRates, yearBefore, staffPay, staffDue, fillTabel, avgDay, normOf, workDays, parseMarks } from './pay.js';
import { fillBudget } from './budget.js';
import { runCube, cubeVals, cubeDocs, tidy, menuOf, allowed, SAMPLES } from './cube.js';
import { actsFor } from './acts.js';
import { REPORTS } from './reports.js';
import { Work } from './work.js';
import { importRows, IMPORTS } from './import.js';
import { TALK_API, EVENTS, tell, bosses, talkCount } from './talk.js';
import { merge, MERGE, dupeCards } from './merge.js';
import { dupGroups } from './check.js';
import { lotBook, lotsFor, lotName } from './lots.js';
import { claimCost, claimOpen } from './reports-ops.js';
import { KNP } from './bankfile.js';
import { messagesFor, canWrite } from './messages.js';

const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const need = (user, kind, op = 'r') => { if (!has(KINDS, kind)) fail('Неизвестный вид данных'); if (!can(user, kind, op)) fail(op === 'r' ? 'Нет доступа к этому разделу' : 'Недостаточно прав. Обратитесь к администратору.', { code: 'rights' }); };

export class Service {
  constructor(eng, host = {}) { this.eng = eng; this.host = host; this.work = new Work(eng, this); }

  call(method, params, user) {
    if (!has(API, method)) fail('Неизвестная команда');
    const f = API[method];
    if (!user) fail('Войдите в программу', { code: 'auth' });
    const p = params || {}; for (const [k, id] of [[p.kind, p.id], [p.kind, p.obj?.id], [p.kind, p.copy], [p.base?.kind, p.base?.id]]) if (id && has(KINDS, k) && closed(user, k, this.eng.get(k, id), this.eng)) fail(k === 'payout' ? 'Выплаты сотрудникам видят директор и бухгалтерия' : 'Этот клиент закреплён за другим менеджером', { code: 'rights' });
    return f.call(this, p, user);
  }

  // ————— подготовка данных для показа —————
  mask(kind, o, user) {
    const K = KINDS[kind], c = clone(o);
    for (const [k, F] of Object.entries(K.fields)) if (F.mask && !sees(user, F.mask)) delete c[k];
    for (const [t, T] of Object.entries(K.tables)) for (const [k, F] of Object.entries(T.cols)) if (F.mask && !sees(user, F.mask)) for (const x of c[t] || []) delete x[k];
    return c;
  }
  refName(kind, id) {
    const o = this.eng.get(kind, id); if (!o) return '';
    const K = KINDS[kind];
    return K.type === 'doc' && !K.title ? `${o.no} от ${fdate(o.date)}` : titleOf(kind, o);
  }
  names(kind, list) {
    const K = KINDS[kind], n = {};
    const put = (F, v) => { if (F.t === 'r' && v && !LOOKUPS.includes(F.ref)) n[F.ref + ':' + v] ??= this.refName(F.ref, v); };
    for (const o of list) {
      for (const [k, F] of Object.entries(K.fields)) put(F, o[k]);
      for (const [t, T] of Object.entries(K.tables)) if (o[t]) for (const [k, F] of Object.entries(T.cols)) if (F.t === 'r') for (const x of o[t]) put(F, x[k]);
    }
    return n;
  }
  pack(kind, o, user, extra) {
    return { obj: this.mask(kind, o, user), names: this.names(kind, [o]), panel: o.rev ? this.panel(kind, o, user) : null, talk: o.rev ? talkCount(this.eng, kind, o.id, user) : null, acts: actsFor(kind, o, user), can: { w: can(user, kind, 'w'), p: can(user, kind, 'p'), d: can(user, kind, 'd') }, refill: Object.keys(REFILL[kind] || {}), ...extra };
  }
  vcol(kind, name, o) { return VCOL[kind]?.[name]?.(o, this.eng); }
  text(kind, o) {
    TXT ??= new WeakMap();
    let t = TXT.get(o); if (t) return t;
    const K = KINDS[kind], p = [o.no];
    for (const [k, F] of Object.entries(K.fields)) if (o[k] && !F.mask) { if (F.t === 's' || F.t === 'tx') p.push(o[k]); else if (F.t === 'ph') p.push(digits(o[k]), phoneKey(o[k]), o[k]); }
    for (const x of this.eng.extra(kind)) if (typeof o[x.key] === 'string') p.push(o[x.key]);
    t = norm(p.filter(Boolean).join(' ')); TXT.set(o, t); return t;
  }
  match(kind, o, tokens) {
    let t = this.text(kind, o);
    if (o.partner) { const p = this.eng.get('partner', o.partner); if (p) t += ' ' + this.text('partner', p); }
    return tokens.every(x => t.includes(x));
  }

  /** Выполнить действие с документом из другой операции (права проверяет тот, кто зовёт). */
  act(kind, id, name, args, user) { return ACT[kind][name](this.eng.get(kind, id), args || {}, this.eng, user, this); }

  /** Боковая панель карточки: самое важное вокруг документа. */
  panel(kind, o, user) { return PANEL[kind]?.(o, this.eng, user, this) || []; }

  // ————— новый документ и «создать на основании» —————
  make(kind, { base, copy, preset } = {}, user) {
    const eng = this.eng, o = defaults(kind, eng, user);
    if (kind === 'load' && !copy) freeEq(o, eng);
    if (copy) {
      const src = eng.get(kind, copy); if (!src) fail('Запись не найдена');
      const d = defaults(kind, eng, user), K = KINDS[kind], c = clone(src);
      for (const k of ['id', 'rev', '_at', '_by', '_upd', '_updBy', '_del', 'posted', 'no', 'allow', 'allowBy', 'deal', 'log']) delete c[k];
      if (K.type === 'cat' && c.name) c.name += ' (копия)';
      if (kind === 'user') c.login = ''; if (kind === 'payin' || kind === 'payout') c.doc = null;
      if (K.stateField) c[K.stateField] = d[K.stateField];
      for (const [k, F] of Object.entries(K.fields)) if (F.t === 'd' && d[k]) c[k] = d[k]; else if (F.t === 'dt') c[k] = null;
      for (const t of ['lines']) if (['batch', 'output'].includes(kind)) for (const x of c[t]) delete x.cost;
      Object.assign(o, c); if (kind === 'load') freeEq(o, eng);
    } else if (base) {
      need(user, base.kind); const b = eng.get(base.kind, base.id); if (!b) fail('Основание не найдено');
      const f = FROM[base.kind + '>' + kind]; if (f) f(o, b, eng, this); else if (KINDS[kind].fields[base.kind]) o[base.kind] = b.id;
      if (kind === 'payout') payHints(o, eng);
    }
    if (preset) { for (const [k, v] of Object.entries(preset)) if (KINDS[kind].fields[k] || KINDS[kind].tables[k]) o[k] = clone(v); if (preset.partner) REFILL[kind]?.partner?.(o, eng, this); if (preset.order) REFILL[kind]?.order?.(o, eng, this); }
    return calc(kind, o, eng);
  }
}
let TXT = null;

// ————— вычисляемые колонки списков —————
const VCOL = {
  partner: { debt: (o, e) => e.settle(o.id).debt, over: (o, e) => e.settle(o.id).over, adv: (o, e) => e.settle(o.id).adv },
  contract: { bal: (o, e) => { const s = e.settle(o.partner).groups.find(g => g.contract === o.id); return s ? r2(s.debt - s.adv) : o.side === 'buy' ? e.ledger.balance('3310', { partner: o.partner, contract: o.id }).v : 0; } },
  item: { have: (o, e) => e.stockNow().get(o.id)?.have || 0, free: (o, e) => e.stockNow().get(o.id)?.free || 0, avg: (o, e) => r2(e.ledger.ensure().avg(o.id)) },
  equipment: { next: (o, e) => nextService(o, e) },
  employee: { due: (o, e) => r2(-(e.memo('due', () => e.ledger.balBy('3350', 'employee')).get(o.id)?.v || 0)), adv: (o, e) => advOf(e, o.id) },
  account: { bal: (o, e) => e.memo('money', () => { const m = e.ledger.balBy('1030', 'account'); for (const [k, v] of e.ledger.balBy('1010', 'account')) m.set(k, v); return m; }).get(o.id)?.v || 0 },
  asset: { left: (o, e) => { const L = e.ledger.ensure(); return o.off && o.off <= today() ? 0 : r2((L.assetCost(o.id) || (o.cost || 0) - (o.worn || 0)) - L.assetWorn(o.id)); } },
  order: { ship: (o, e) => e.shipped(o.id).pct, paid: (o, e) => o.pay ? Math.min(100, Math.round((e.paid(o.partner).get(o.id) || 0) / Math.max(o.pay, e.shipped(o.id).sum) * 1000) / 10) : 0, left: (o, e) => ['work', 'approve'].includes(o.state) ? e.shipped(o.id).left : 0 },
  purchase: { got: (o, e) => { const need = sum(o.lines, x => x.qty); let got = 0; for (const r of e.linked('purchase', o.id, 'receipt')) if (r.posted) got += sum(r.lines, x => x.qty); return need ? Math.min(100, Math.round(got / need * 100)) : 0; } },
  plan: { fact: (o, e) => r3(sum(e.list('output', x => x.posted && x.date === o.date), x => x.vol)) },
};
/** Сколько денег у сотрудника под отчётом. */
export const advOf = (e, id) => e.memo('adv', () => e.ledger.balBy('1250', 'employee')).get(id)?.v || 0;
export function nextService(eq, e) {
  if (!eq.every) return null;
  let last = null; for (const r of e.linked('equipment', eq.id, 'repair')) if (r.posted && r.type === 'to' && (!last || r.date > last)) last = r.date;
  return addDays(last || String(eq._at || today()).slice(0, 10), eq.every);
}

// ————— «создать на основании» —————
const remaining = (o, eng, withPlan = true) => {
  const sh = eng.shipped(o.id), left = new Map(sh.qty);
  if (withPlan) for (const s of eng.linked('order', o.id, 'shipment')) if (!s.posted && s.state !== 'cancel') for (const l of s.lines) left.set(l.item, r3((left.get(l.item) || 0) + l.qty));
  return o.lines.map(l => { const d = Math.min(l.qty, left.get(l.item) || 0); left.set(l.item, r3((left.get(l.item) || 0) - d)); return { item: l.item, qty: r3(l.qty - d), price: l.price }; }).filter(l => l.qty > 0.0005);
};
export { remaining };
const orderToShip = (o, b, eng) => { Object.assign(o, { order: b.id, partner: b.partner, contract: b.contract, how: b.how, object: b.object, vat: b.vat, withPal: b.withPal, palPrice: b.palPrice, lines: remaining(b, eng), note: b.note }); delivShare(o, b, eng); };
/** Доставка по заказу делится между машинами по объёму; последняя машина добирает остаток до копейки. */
const delivShare = (o, b, eng) => {
  if (o.how !== 'deliv') { o.deliv = 0; return; }
  if (!b.deliv || !b.vol) return;
  const other = eng.linked('order', b.id, 'shipment').filter(x => x.id !== o.id && x.state !== 'cancel'), left = remaining(b, eng, false), was = new Map();
  for (const x of other) if (!x.posted) for (const l of x.lines) was.set(l.item, (was.get(l.item) || 0) + l.qty);
  if (o.id && eng.get('shipment', o.id)?.posted) for (const l of eng.get('shipment', o.id).lines) was.set(l.item, (was.get(l.item) || 0) - l.qty);
  const mine = new Map(); for (const l of o.lines) mine.set(l.item, (mine.get(l.item) || 0) + (l.qty || 0));
  const final = left.every(l => (mine.get(l.item) || 0) + (was.get(l.item) || 0) + 0.0005 >= l.qty), v = sum(o.lines, l => isM3(eng.get('item', l.item)) ? l.qty : 0);
  o.deliv = final ? Math.max(0, r2(b.deliv - sum(other, x => x.deliv))) : r2(b.deliv * Math.min(1, v / b.vol));
};
const partnerTerms = (o, eng, side = 'sale') => { const c = eng.linked('partner', o.partner, 'contract').filter(x => !x.closed && x.side === side); o.contract = c.length === 1 ? c[0].id : null; };
const outLines = (b, eng) => b.lines.map(l => { const it = eng.get('item', l.item), pal = Math.floor(l.qty / (it?.n || 1) + 1e-6); return { item: l.item, pal, q1: r3(it?.n ? pal * it.n : l.qty), q2: 0, bad: 0 }; });
/** Единственный товар документа (услуги не в счёт). */
const oneItem = (b, eng) => { const s = new Set(b.lines.map(l => l.item).filter(i => ['product', 'goods'].includes(eng.get('item', i)?.type))); return s.size === 1 ? [...s][0] : null; };
/** Наёмная машина: подставить перевозчика и цену рейса из карточки. */
const hire = (o, eng) => { const v = eng.get('vehicle', o.vehicle), on = o.how === 'deliv' && v && !v.own && v.carrier; Object.assign(o, on ? { carrier: v.carrier, trip: v.rate || null, tripVat: !!(v.rate && v.rateVat) } : { carrier: null, trip: null, tripVat: false }); };
const FROM = {
  'deal>order'(o, b, eng) { Object.assign(o, { deal: b.id, partner: b.partner, object: b.object, manager: b.manager || o.manager, deliv: b.deliv, how: b.deliv || b.object ? 'deliv' : 'self', byList: b.byList, note: b.note, lines: b.lines.map(({ item, qty, price }) => ({ item, qty, price })) }); if (b.expect && b.expect >= today()) o.ship = b.expect; if (o.partner) partnerTerms(o, eng); },
  'deal>task'(o, b, eng) { Object.assign(o, { deal: b.id, partner: b.partner, title: 'Связаться: ' + (eng.name('partner', b.partner) || b.contact || b.phone || ''), due: b.next || today() }); },
  'order>shipment': orderToShip,
  'order>payin'(o, b, eng) { Object.assign(o, { partner: b.partner, contract: b.contract, order: b.id, sum: r2(Math.max(0, b.pay - (eng.paid(b.partner).get(b.id) || 0))), purpose: `Оплата по заказу ${b.no} от ${fdate(b.date)}` }); },
  'order>task'(o, b, eng) { Object.assign(o, { order: b.id, partner: b.partner, title: `Заказ ${b.no}: ` }); },
  'order>return'(o, b, eng) { Object.assign(o, { order: b.id, partner: b.partner, contract: b.contract, vat: b.vat, lines: [...eng.shipped(b.id).qty].map(([item, qty]) => ({ item, qty, price: b.lines.find(l => l.item === item)?.price })) }); },
  'order>order'(o, b) { Object.assign(o, { partner: b.partner, contract: b.contract, how: b.how, object: b.object, deliv: b.deliv, byList: b.byList, withPal: b.withPal, lines: b.lines.map(({ item, qty, price }) => ({ item, qty, price })) }); },
  'shipment>return'(o, b) { Object.assign(o, { shipment: b.id, order: b.order, partner: b.partner, contract: b.contract, wh: b.wh, vat: b.vat, lines: b.lines.map(({ item, qty, price }) => ({ item, qty, price })) }); },
  'shipment>palret'(o, b, eng) { Object.assign(o, { partner: b.partner, order: b.order, got: b.pal, price: b.palPrice || eng.org?.palPrice || 0 }); },
  'shipment>payin'(o, b) { Object.assign(o, { partner: b.partner, contract: b.contract, order: b.order, sum: b.pay, purpose: `Оплата за отгрузку ${b.no} от ${fdate(b.date)}` }); },
  'partner>deal'(o, b) { Object.assign(o, { partner: b.id, phone: b.phone, contact: b.contacts?.[0]?.name || null, source: 'repeat' }); },
  'partner>order'(o, b, eng) { o.partner = b.id; REFILL.order.partner(o, eng); },
  'partner>payin'(o, b, eng) { o.partner = b.id; partnerTerms(o, eng); o.sum = Math.max(0, eng.settle(b.id).net) || null; },
  'partner>receipt'(o, b, eng) { o.partner = b.id; partnerTerms(o, eng, 'buy'); },
  'partner>purchase'(o, b, eng) { o.partner = b.id; partnerTerms(o, eng, 'buy'); },
  'partner>payout'(o, b, eng) { o.partner = b.id; partnerTerms(o, eng, 'buy'); o.sum = Math.max(0, -eng.ledger.balance('3310', { partner: b.id }).v) || null; },
  'partner>contract'(o, b) { Object.assign(o, { partner: b.id, side: b.role === 'supplier' ? 'buy' : 'sale', terms: b.terms, days: b.days, limit: b.limit, subject: b.role === 'supplier' ? 'Поставка материалов' : o.subject }); },
  'contract>order'(o, b) { Object.assign(o, { partner: b.partner, contract: b.id }); },
  'contract>payin'(o, b) { Object.assign(o, { partner: b.partner, contract: b.id }); },
  'contract>receipt'(o, b) { Object.assign(o, { partner: b.partner, contract: b.id }); },
  'contract>purchase'(o, b) { Object.assign(o, { partner: b.partner, contract: b.id }); },
  'purchase>receipt'(o, b, eng) { REFILL.receipt.purchase(Object.assign(o, { purchase: b.id }), eng); },
  'purchase>payout'(o, b) { Object.assign(o, { partner: b.partner, contract: b.contract, sum: b.total, purpose: `Предоплата по заказу ${b.no} от ${fdate(b.date)}` }); },
  'receipt>payout'(o, b) { Object.assign(o, { partner: b.partner, contract: b.contract, sum: b.total, due: b.due, purpose: `Оплата по документу ${b.inv || b.no} от ${fdate(b.date)}${b.vatSum ? `, в т. ч. НДС ${fmt(b.vat)} % ${fmt(b.vatSum, 2, 2)} тг` : ''}` }); },
  'plan>batch'(o, b, eng) { const done = new Map(); for (const x of eng.linked('plan', b.id, 'batch')) for (const l of x.lines) done.set(l.item, (done.get(l.item) || 0) + l.mas); Object.assign(o, { plan: b.id, date: b.date > today() ? today() : b.date, lines: b.lines.map(l => { const d = Math.min(l.mas, done.get(l.item) || 0); done.set(l.item, (done.get(l.item) || 0) - d); return { item: l.item, mas: l.mas - d }; }).filter(l => l.mas > 0) }); },
  'batch>load'(o, b, eng) { o.batch = b.id; REFILL.load.batch(o, eng); },
  'batch>output'(o, b, eng) { o.shift = b.shift; o.lines = outLines(b, eng); },
  'batch>lab'(o, b) { o.item = b.lines[0]?.item; },
  'load>output'(o, b, eng) { o.load = b.id; o.lines = outLines(b, eng); },
  'load>lab'(o, b) { o.item = b.lines[0]?.item; },
  'output>lab'(o, b) { o.output = b.id; o.item = b.lines[0]?.item; },
  'output>output'(o, b) { Object.assign(o, { shift: b.shift, wh: b.wh, lines: b.lines.map(l => ({ item: l.item })) }); },
  'equipment>repair'(o, b) { o.eq = b.id; }, 'equipment>downtime'(o, b) { o.eq = b.id; },
  'downtime>repair'(o, b) { Object.assign(o, { eq: b.eq, type: 'fix', what: b.note }); },
  'employee>payout'(o, b, eng) { Object.assign(o, { employee: b.id, article: eng.article('3350') || o.article, sum: Math.max(0, -eng.ledger.balance('3350', { employee: b.id }).v) || null, purpose: 'Зарплата' }); },
  'account>cashmove'(o, b) { o.from = b.id; },
  'payout>payout'(o, b) { Object.assign(o, { partner: b.partner, contract: b.contract, employee: b.employee, article: b.article, tax: b.tax, staff: clone(b.staff), sum: b.sum, account: b.account, purpose: b.purpose }); },
  'salary>payout'(o, b, eng) { const who = new Set(b.lines.map(x => x.employee)); Object.assign(o, { partner: null, article: eng.article('3350') || o.article, salary: b.id, staff: staffDue(eng).filter(x => who.has(x.employee)), purpose: `Зарплата за ${fmonth(b.date)}` }); if (!o.staff.length) fail('По этой ведомости всем уже выплачено'); },
  'shipment>claim'(o, b, eng) { const p = eng.get('partner', b.partner); Object.assign(o, { shipment: b.id, order: b.order, partner: b.partner, contract: b.contract, item: oneItem(b, eng), contact: p?.contacts?.[0]?.name || null, phone: p?.contacts?.[0]?.phone || p?.phone || null }); },
  'order>claim'(o, b, eng) { const p = eng.get('partner', b.partner), s = eng.linked('order', b.id, 'shipment').filter(x => x.posted); if (s.length === 1) return FROM['shipment>claim'](o, s[0], eng); Object.assign(o, { order: b.id, partner: b.partner, contract: b.contract, item: oneItem(b, eng), contact: p?.contacts?.[0]?.name || null, phone: p?.contacts?.[0]?.phone || p?.phone || null }); },
  'partner>claim'(o, b, eng) { Object.assign(o, { partner: b.id, contact: b.contacts?.[0]?.name || null, phone: b.contacts?.[0]?.phone || b.phone || null }); partnerTerms(o, eng); },
  'claim>return'(o, b, eng) { const s = eng.get('shipment', b.shipment), L = (s?.lines || []).filter(l => !b.item || l.item === b.item); Object.assign(o, { claim: b.id, shipment: b.shipment, order: b.order, partner: b.partner, contract: b.contract, wh: s?.wh || o.wh, vat: s?.vat ?? o.vat, why: `По рекламации ${b.no}: ${optLabel(KINDS.claim.fields.what, b.what).toLowerCase()}`, lines: L.length ? L.map(l => ({ item: l.item, qty: b.item && b.qty ? Math.min(b.qty, l.qty) : l.qty, price: l.price })) : b.item ? [{ item: b.item, qty: b.qty || null }] : [] }); },
  'claim>shipment'(o, b, eng) { const s = eng.get('shipment', b.shipment); Object.assign(o, { claim: b.id, partner: b.partner, contract: b.contract, order: null, how: s?.how || o.how, object: s?.object || null, wh: s?.wh || o.wh, vat: s?.vat ?? o.vat, withPal: true, palPrice: 0, deliv: 0, lines: b.item ? [{ item: b.item, qty: b.qty || null, price: 0 }] : [], note: `Замена по рекламации ${b.no}. Цена 0: клиент уже заплатил за эти блоки.` }); },
  'claim>offset'(o, b, eng) { const s = eng.get('shipment', b.shipment); Object.assign(o, { type: 'disc', claim: b.id, partner: b.partner, contract: b.contract, order: b.order, item: b.item, sum: b.sum || null, vat: s?.vat ?? o.vat, note: `Скидка по рекламации ${b.no} от ${fdate(b.date)}${s ? `, отгрузка ${s.no}` : ''}` }); },
  'claim>payout'(o, b, eng) { Object.assign(o, { claim: b.id, partner: b.partner, contract: b.contract, article: eng.get('article', 'ar-refund') && !eng.get('article', 'ar-refund')._del ? 'ar-refund' : eng.list('article', a => a.acc === '1210' && a.dir !== 'in' && !a.off)[0]?.id || o.article, sum: b.sum || null, purpose: `Возврат денег по рекламации ${b.no} от ${fdate(b.date)}` }); },
  'claim>task'(o, b, eng) { Object.assign(o, { partner: b.partner, order: b.order, title: `Рекламация ${b.no}, ${eng.name('partner', b.partner)}: `, due: b.due && b.due >= today() ? b.due : today(), who: b.who || o.who }); },
  'payout>advrep'(o, b) { Object.assign(o, { employee: b.employee, payout: b.id }); }, 'employee>advrep'(o, b) { o.employee = b.id; },
  'price>price'(o, b) { Object.assign(o, { m1: b.m1, m2: b.m2, m3: b.m3, lines: clone(b.lines) }); },
};

// ————— подстановка связанных данных при выборе в форме —————
const pt = (o, eng) => eng.get('partner', o.partner);
/** Код назначения, КБК и получателя налога берём из прошлого такого же платежа: вводить их каждый раз не нужно. */
function payHints(o, eng) {
  const acc = eng.get('article', o.article)?.acc, state = ['3110', '3130', '3190'].includes(acc), tax = acc === '3190' ? o.tax || null : null;
  const prev = eng.list('payout', x => x.id !== o.id && x.state !== 'no' && (state ? x.article === o.article && (x.tax || null) === tax : !!o.partner && x.partner === o.partner)).sort((a, b) => cmp(b.date, a.date) || cmp(b._at, a._at));
  if (state && !o.partner) o.partner = prev.find(x => x.partner)?.partner || null;
  o.knp = prev.find(x => x.knp)?.knp || (acc === '3350' ? KNP.salary : state ? KNP[tax] || (acc === '3190' ? null : KNP.budget) : o.partner && eng.linked('partner', o.partner, 'receipt').some(x => x.lines?.length) ? KNP.goods : null);
  o.kbk = state ? prev.find(x => x.kbk)?.kbk || null : null;
}
const REFILL = {
  deal: { partner(o, eng) { const p = pt(o, eng); if (!p) return; o.phone ||= p.phone; o.contact ||= p.contacts?.[0]?.name || null; if (p.manager) o.manager = p.manager; } },
  order: {
    partner(o, eng) { const p = pt(o, eng); partnerTerms(o, eng); if (!p) return; if (p.manager) o.manager = p.manager; if (!o.object && p.objects?.length === 1) o.object = [p.objects[0].name, p.objects[0].address].filter(Boolean).join(', '); },
    how(o, eng) { if (o.how === 'deliv' && !o.deliv && eng.org?.m3Price) o.deliv = r2(eng.org.m3Price * (o.vol || 0)); },
    date(o, eng) { o.vat = vatOn(eng.org, o.date); },
  },
  shipment: {
    order(o, eng) { const b = eng.get('order', o.order); if (b) { const n = o.note; orderToShip(o, b, eng); o.note = n || o.note; } },
    partner(o, eng) { if (eng.get('order', o.order)?.partner !== o.partner) o.order = null; partnerTerms(o, eng); },
    vehicle(o, eng) { const v = eng.get('vehicle', o.vehicle); if (v) { o.car = v.name; o.driver = v.driver; o.dphone = v.phone; } hire(o, eng); },
    date(o, eng) { if (!o.order) o.vat = vatOn(eng.org, o.date); },
    lines(o, eng) { const b = eng.get('order', o.order); if (b?.deliv) delivShare(o, b, eng); },
    how(o, eng) { const b = eng.get('order', o.order); if (o.vehicle) hire(o, eng); if (o.how !== 'deliv') o.deliv = 0; else if (b?.deliv) delivShare(o, b, eng); else if (!o.deliv && eng.org?.m3Price) o.deliv = r2(eng.org.m3Price * (o.vol || 0)); },
  },
  return: { shipment(o, eng) { const b = eng.get('shipment', o.shipment); if (b) FROM['shipment>return'](o, b); }, partner(o, eng) { partnerTerms(o, eng); } },
  claim: {
    partner(o, eng) { if (eng.get('shipment', o.shipment)?.partner !== o.partner) o.shipment = null; if (eng.get('order', o.order)?.partner !== o.partner) o.order = null; partnerTerms(o, eng); const p = pt(o, eng); if (p) { o.contact = p.contacts?.[0]?.name || null; o.phone = p.contacts?.[0]?.phone || p.phone || null; } },
    shipment(o, eng) { const b = eng.get('shipment', o.shipment); if (b) FROM['shipment>claim'](o, b, eng); },
  },
  palret: { partner(o, eng) { const b = eng.ledger.balance('3390', { partner: o.partner }); if (b.q) o.price = r2(Math.abs(b.v / b.q)); } },
  receipt: {
    partner(o, eng) { partnerTerms(o, eng, 'buy'); },
    date(o, eng) { if (o.vat) o.vat = vatOn(eng.org, o.date); },
    purchase(o, eng) {
      const b = eng.get('purchase', o.purchase); if (!b) return;
      const got = new Map(); for (const r of eng.linked('purchase', b.id, 'receipt')) if (r.posted && r.id !== o.id) for (const l of r.lines) got.set(l.item, r3((got.get(l.item) || 0) + l.qty));
      o.partner = b.partner; o.contract = b.contract;
      o.lines = b.lines.map(l => { const d = Math.min(l.qty, got.get(l.item) || 0); got.set(l.item, (got.get(l.item) || 0) - d); const q = r3(l.qty - d); return { item: l.item, qty: q, price: l.price, sum: r2(q * (l.price || 0)) }; }).filter(l => l.qty > 0);
    },
  },
  purchase: { partner(o, eng) { partnerTerms(o, eng, 'buy'); } },
  payin: { partner(o, eng) { if (eng.get('order', o.order)?.partner !== o.partner) o.order = null; partnerTerms(o, eng); }, order(o, eng) { const b = eng.get('order', o.order); if (b) { o.partner = b.partner; o.contract = b.contract; } } },
  payout: {
    partner(o, eng) { const p = pt(o, eng); if (p && eng.get('article', o.article)?.acc === '3350') o.article = eng.article('3310'); partnerTerms(o, eng, 'buy'); payHints(o, eng); }, tax(o, eng) { payHints(o, eng); },
    employee(o, eng) { if (o.employee) { if (eng.get('article', o.article)?.acc !== '1250') o.article = eng.article('3350') || o.article; o.partner = null; o.contract = null; } },
    article(o, eng) { if (eng.get('article', o.article)?.acc === '1250') { o.partner = null; o.contract = null; o.purpose ||= 'Под отчёт'; } payHints(o, eng); },
  },
  offset: { partner(o, eng) { partnerTerms(o, eng); } },
  output: { load(o, eng) { const b = eng.get('load', o.load); if (b) o.lines = outLines(b, eng); } },
  load: {
    batch(o, eng) {
      const b = eng.get('batch', o.batch); if (!b) return;
      const done = new Map(); for (const x of eng.linked('batch', b.id, 'load')) if (x.id !== o.id) for (const l of x.lines) done.set(l.item, (done.get(l.item) || 0) + l.mas);
      let cap = eng.get('equipment', o.eq)?.mas || 99;
      o.lines = b.lines.map(l => { const d = Math.min(l.mas, done.get(l.item) || 0); done.set(l.item, (done.get(l.item) || 0) - d); const q = Math.min(cap, l.mas - d); cap -= q; return { item: l.item, mas: q }; }).filter(l => l.mas > 0);
    },
    eq(o) { o.end = null; }, start(o) { o.end = null; },
  },
  contract: { partner(o, eng) { const p = pt(o, eng); if (p) Object.assign(o, { terms: p.terms, days: p.days, limit: p.limit, side: p.role === 'supplier' ? 'buy' : o.side }); } },
};

// ————— кнопки «Заполнить» над таблицами —————
/** Загрузка автоклава: тот, что освободится раньше, и ближайшее свободное время. */
function freeEq(o, eng) {
  const now = nowISO().slice(0, 15) + '0', next = q => eng.list('load', l => l.eq === q.id && l.id !== o.id && l.state !== 'done' && l.end > now).reduce((m, l) => l.end > m ? l.end : m, now);
  const q = eng.list('equipment', x => x.type === 'autoclave' && x.state === 'ok').map(x => ({ id: x.id, name: x.name, at: next(x) })).sort((a, b) => cmp(a.at, b.at) || cmp(a.name, b.name))[0];
  if (q) { o.eq = q.id; o.start = q.at; o.end = null; }
}
const FILL = {
  inventory: { stock(o, eng) { const at = eng.stockAt(o.date, o.wh, o.id ? { kind: 'inventory', id: o.id } : null), old = new Map(o.lines.map(x => [x.item, x.fact])); o.lines = [...at].filter(([, q]) => Math.abs(q) > 0.0005).map(([item, book]) => ({ item, book, fact: old.get(item) ?? null })).sort((a, b) => cmp(eng.name('item', a.item), eng.name('item', b.item))); } },
  salary: {
    staff(o, eng) { Object.assign(o, staffPay(eng, o)); if (!o.lines.length) fail('Заполнять нечего: у сотрудников нет ставок. Впишите их в справочнике «Сотрудники».'); if (o.mode !== 'flat') for (const x of o.lines) Object.assign(x, yearBefore(eng, o, x.employee)); },
  },
  tabel: { sched(o, eng) { fillTabel(eng, o); if (!o.lines.length) fail('Некого добавить: все сотрудники уже в табелях этого месяца'); } },
  budget: { fact(o, eng) { fillBudget(eng, o); } },
  payout: { due(o, eng) { const b = eng.get('salary', o.salary), who = b && new Set(b.lines.map(x => x.employee)); o.staff = staffDue(eng).filter(x => !who || who.has(x.employee)); if (!o.staff.length) fail('Сейчас никому не должны'); } },
  payin: {
    fifo(o, eng) {
      if (!o.partner) fail('Сначала выберите клиента'); let left = o.sum || 0; o.order = null; o.lines = [];
      const paid = eng.paid(o.partner);
      const orders = eng.linked('partner', o.partner, 'order').filter(x => ['work', 'done'].includes(x.state)).sort((a, b) => a.date < b.date ? -1 : 1);
      for (const x of orders) { const need = r2(Math.max(x.pay, eng.shipped(x.id).sum) - (paid.get(x.id) || 0)); if (need < 1 || left <= 0) continue; const s = Math.min(need, left); left = r2(left - s); o.lines.push({ order: x.id, contract: x.contract, sum: s }); }
      if (!o.lines.length) fail('Неоплаченных заказов нет — сумма ляжет авансом');
    },
  },
  batch: { norm(o) { for (const x of o.mats) x.fact = x.norm; } },
  purchase: { need(o, eng, svc) { const w = svc.work.supply({}).rows.filter(x => x.buy > 0 && (!o.partner || !x.supplier || x.supplier === o.partner)); if (!w.length) fail('Сырья хватает — заказывать нечего'); o.lines = w.map(x => ({ item: x.item, qty: x.buy, price: x.price, sum: r2(x.buy * x.price) })); } },
  meter: { prev(o, eng) { const last = eng.list('meter', x => x.id !== o.id && x.date <= o.date).sort((a, b) => a.date < b.date ? 1 : -1)[0]; if (!last) fail('Прошлых показаний нет — впишите первые вручную'); o.lines = last.lines.map(x => ({ res: x.res, prev: x.now, now: null, used: null })); } },
};

// ————— кнопки процесса —————
/** Налоги ведомости: сколько начислено по каждому и сколько ещё не оформлено платежами. */
function taxesOf(o, eng) {
  const pays = eng.linked('salary', o.id, 'payout').filter(x => x.state !== 'no' && x.acc === '3190'), has = k => sum(pays.filter(x => (x.tax || 'flat') === k), x => x.sum);
  const all = o.mode === 'flat' ? [['flat', r2(o.taxSum + o.hold)]] : [...TAXES.map(([k]) => [k, r2(sum(o.lines, x => x[k]))]), ['hold', o.hold]];
  return all.filter(x => x[1] > 0).map(([k, v]) => ({ k, sum: v, left: r2(v - has(k)) }));
}
const ACT = {
  deal: {
    toOrder(o, a, eng, user) {
      let p = o.partner;
      if (!p) { if (!o.contact && !o.phone) fail('Укажите в заявке клиента или имя с телефоном'); const dup = eng.dupes({ name: o.contact, phone: o.phone })[0]; p = dup ? dup.id : eng.save('partner', { name: o.contact || o.phone, form: 'fl', role: 'client', phone: o.phone, manager: o.manager, source: o.source }, { user, force: true }).id; eng.patch('deal', o.id, { partner: p }, { user }); }
      return { open: { kind: 'order', base: { kind: 'deal', id: o.id } } };
    },
    lose(o, a, eng, user) { if (!a.lost) fail('Выберите причину отказа'); return eng.patch('deal', o.id, { stage: 'lost', lost: a.lost, next: null, log: logAdd(o, user, 'stage', 'Отказ: ' + optLabel(KINDS.deal.fields.lost, a.lost) + (a.text ? '. ' + a.text : '')) }, { user }); },
    reopen(o, a, eng, user) { return eng.patch('deal', o.id, { stage: 'talk', lost: null, log: logAdd(o, user, 'stage', 'Вернули в работу') }, { user }); },
    stage(o, a, eng, user) { if (!KINDS.deal.fields.stage.opts.some(x => x[0] === a.stage)) fail('Нет такого этапа'); if (a.stage === o.stage) return o; if (a.stage === 'lost') return ACT.deal.lose(o, a, eng, user); return eng.patch('deal', o.id, { stage: a.stage, lost: null, log: logAdd(o, user, 'stage', optLabel(KINDS.deal.fields.stage, a.stage)) }, { user }); },
    note(o, a, eng, user) { if (!a.text) fail('Напишите, о чём договорились'); return eng.patch('deal', o.id, { log: logAdd(o, user, a.type || 'note', String(a.text).slice(0, 1000)), ...(a.next !== undefined ? { next: a.next || null, step: a.step || null } : {}) }, { user }); },
  },
  order: {
    start(o, a, eng, user) {
      if (!o.lines.length) fail('В заказе нет товаров');
      const why = [], p = eng.get('partner', o.partner), max = eng.org?.disc ?? 0;
      if (p?.stop) why.push('клиенту запрещена отгрузка');
      for (const l of o.lines) { const list = listPrice(eng, l.item, o.vol, o.date, p?.disc); if (list && l.price < list * (1 - max / 100) - 0.5) { why.push(`${eng.name('item', l.item)}: цена ниже прайса на ${fmt((1 - l.price / list) * 100, 1)} %`); } }
      if (why.length && !isBoss(user)) {
        tell(eng, 'order', o, `Согласуйте заказ ${o.no}, ${eng.name('partner', o.partner)}: ${why.join('; ')}`, { user, to: bosses(eng), auto: true });
        return eng.patch('order', o.id, { state: 'approve', note: [o.note, 'На согласование: ' + why.join('; ')].filter(Boolean).join('\n') }, { user, action: 'state' });
      }
      const r = eng.patch('order', o.id, { state: 'work' }, { user, action: 'state' });
      const d = eng.get('deal', o.deal); if (d && !['won'].includes(d.stage)) eng.patch('deal', d.id, { stage: 'won', next: null, log: logAdd(d, user, 'stage', 'Стала заказом ' + o.no) }, { user });
      return r;
    },
    approve(o, a, eng, user) { tell(eng, 'order', o, `Заказ ${o.no} согласован`, { user, to: [o.manager, o._by], auto: true }); return ACT.order.start(o, a, eng, user); },
    reject(o, a, eng, user) { tell(eng, 'order', o, `Заказ ${o.no} вернули${a.text ? ': ' + String(a.text).slice(0, 500) : ' — поправьте и отправьте снова'}`, { user, to: [o.manager, o._by], auto: true }); return eng.patch('order', o.id, { state: 'draft' }, { user, action: 'state' }); },
    allow(o, a, eng, user) { return eng.patch('order', o.id, { allow: true, allowBy: `${user.name}, ${fdate(today())}` }, { user, action: 'state' }); },
    disallow(o, a, eng, user) { return eng.patch('order', o.id, { allow: false, allowBy: null }, { user, action: 'state' }); },
    close(o, a, eng, user) { return eng.patch('order', o.id, { state: 'done' }, { user, action: 'state' }); },
    cancel(o, a, eng, user) { if (eng.shipped(o.id).qty.size) fail('По заказу есть отгрузки. Закройте заказ вместо отмены.'); for (const s of eng.linked('order', o.id, 'shipment')) if (['plan', 'load'].includes(s.state)) eng.patch('shipment', s.id, { state: 'cancel' }, { user, action: 'state' }); return eng.patch('order', o.id, { state: 'cancel' }, { user, action: 'state' }); },
    reopen(o, a, eng, user) { return eng.patch('order', o.id, { state: 'work' }, { user, action: 'state' }); },
    ship(o) { return { open: { kind: 'shipment', base: { kind: 'order', id: o.id } } }; },
  },
  shipment: {
    load: (o, a, eng, user) => eng.patch('shipment', o.id, { state: 'load' }, { user, action: 'state' }),
    plan: (o, a, eng, user) => { if (o.posted) fail('Сначала отмените проведение'); return eng.patch('shipment', o.id, { state: 'plan' }, { user, action: 'state' }); },
    cancel: (o, a, eng, user) => { if (o.posted) fail('Сначала отмените проведение'); return eng.patch('shipment', o.id, { state: 'cancel' }, { user, action: 'state' }); },
    deliv: (o, a, eng, user) => eng.patch('shipment', o.id, { state: 'deliv', taker: a.taker || o.taker }, { user, action: 'state' }),
  },
  claim: {
    take: (o, a, eng, user) => eng.patch('claim', o.id, { state: 'check', who: user.id }, { user, action: 'state' }),
    agree(o, a, eng, user) {
      if (!o.cause || !o.solve) fail('Заполните в разделе «Разбор», где это случилось и что решили', { code: 'fields', fields: { ...(o.cause ? {} : { cause: 'Где случилось?' }), ...(o.solve ? {} : { solve: 'Что решили?' }) } });
      if (['disc', 'money'].includes(o.solve) && !(o.sum > 0)) fail('Впишите сумму', { code: 'fields', fields: { sum: 'Сколько?' } });
      tell(eng, 'claim', o, `Рекламацию ${o.no} признали: ${optLabel(KINDS.claim.fields.solve, o.solve).toLowerCase()}`, { user, to: [o._by, o.who, eng.get('partner', o.partner)?.manager], auto: true }); return eng.patch('claim', o.id, { state: 'agree' }, { user, action: 'state' });
    },
    deny(o, a, eng, user) { const why = String(a.text || '').trim().slice(0, 500); if (!why && !o.found) fail('Напишите, почему отклоняете: это увидит менеджер и сможет объяснить клиенту'); tell(eng, 'claim', o, `Рекламацию ${o.no} отклонили${why ? ': ' + why : ''}`, { user, to: [o._by, o.who, eng.get('partner', o.partner)?.manager], auto: true }); return eng.patch('claim', o.id, { state: 'deny', closed: today(), found: [o.found, why].filter(Boolean).join('\n') || null }, { user, action: 'state' }); },
    /** Закрыть можно, когда обещанное сделано: скидка проведена, замена уехала, возврат принят, деньги возвращены. */
    done(o, a, eng, user) {
      const kind = { disc: 'offset', replace: 'shipment', back: 'return', money: 'payout' }[o.solve], what = { disc: 'Скидка', replace: 'Замена', back: 'Возврат', money: 'Возврат денег' }[o.solve]; if (!o.solve) fail('Выберите, что решили', { code: 'fields', fields: { solve: 'Что решили?' } });
      if (kind) {
        const docs = eng.linked('claim', o.id, kind).filter(x => x.state !== 'cancel' && x.state !== 'no');
        if (!docs.length && o.solve !== 'disc') return { open: { kind, base: { kind: 'claim', id: o.id } } };
        if (!docs.length) {      // скидку программа оформляет сама; провести может бухгалтер или директор
          const s = eng.get('shipment', o.shipment), x = defaults('offset', eng, user); FROM['claim>offset'](x, o, eng); if (s) x.vat = s.vat; const p = can(user, 'offset', 'p'), d = eng.save('offset', x, { user, post: p });
          if (!p) { tell(eng, 'offset', d, `Проведите скидку по рекламации ${o.no}: ${money(o.sum)}, ${eng.name('partner', o.partner)}`, { user, to: eng.list('user', u => baseOf(u) === 'accountant' && !u.off).map(u => u.id), auto: true }); return { warn: `Скидку ${money(o.sum)} отправили бухгалтеру: ${docTitle('offset', d)}. Когда её проведут, рекламацию можно будет закрыть.` }; }
        } else if (!docs.some(x => x.posted)) fail(`${what}: документ ещё не проведён — ${docs.map(x => docTitle(kind, x)).join(', ')}`);
      }
      return eng.patch('claim', o.id, { state: 'done', closed: today() }, { user, action: 'state' });
    },
    reopen: (o, a, eng, user) => eng.patch('claim', o.id, { state: 'check', closed: null }, { user, action: 'state' }),
  },
  salary: {
    payroll: o => ({ open: { kind: 'payout', base: { kind: 'salary', id: o.id } } }),
    /** Отдельный платёж на каждый налог: у них разные получатели и коды. Уже созданные не дублируем. */
    paytax(o, a, eng, user) {
      if (!o.posted) fail('Сначала проведите начисление'); const article = eng.article('3190'); if (!article) fail('Заведите статью движения денег «Налоги и отчисления с зарплаты»'); let n = 0;
      eng.atomic(() => { for (const { k, left } of taxesOf(o, eng)) if (left >= 1) { const x = { date: today(), due: taxTill(o.date), article, account: eng.org?.acc || null, tax: k === 'flat' ? null : k, sum: left, salary: o.id, who: user.id, purpose: `${k === 'flat' ? 'Налоги и отчисления с зарплаты' : taxName(k)} за ${fmonth(o.date)}` }; payHints(x, eng); eng.save('payout', x, { user }); n++; } });
      if (!n) fail('Платежи по всем налогам этой ведомости уже созданы'); return o;
    },
  },
  payout: {
    approve: (o, a, eng, user) => { tell(eng, 'payout', o, `Платёж ${o.no} на ${money(o.sum)} согласован`, { user, to: [o._by, ...eng.list('user', u => baseOf(u) === 'accountant').map(u => u.id)], auto: true }); return eng.patch('payout', o.id, { state: 'ok' }, { user, action: 'state' }); },
    reject: (o, a, eng, user) => { if (o.posted) fail('Платёж уже проведён'); tell(eng, 'payout', o, `Платёж ${o.no} отклонён${a.text ? ': ' + String(a.text).slice(0, 500) : ''}`, { user, to: [o._by], auto: true }); return eng.patch('payout', o.id, { state: 'no' }, { user, action: 'state' }); },
    again: (o, a, eng, user) => eng.patch('payout', o.id, { state: 'req' }, { user, action: 'state' }),
  },
  repair: { work: (o, a, eng, user) => { eng.patch('equipment', o.eq, { state: 'repair' }, { user }); return eng.patch('repair', o.id, { state: 'work' }, { user, action: 'state' }); } },
  task: { done: (o, a, eng, user) => eng.patch('task', o.id, { done: true }, { user }), undo: (o, a, eng, user) => eng.patch('task', o.id, { done: false }, { user }) },
  load: {
    run: (o, a, eng, user) => eng.patch('load', o.id, { state: 'run' }, { user, action: 'state' }),
    done: (o, a, eng, user) => { eng.patch('load', o.id, { state: 'done', end: o.end > nowISO().slice(0, 16) && o.start < nowISO().slice(0, 16) ? nowISO().slice(0, 16) : o.end }, { user, action: 'state' }); return { open: { kind: 'output', base: { kind: 'load', id: o.id } } }; },
  },
  purchase: { sent: (o, a, eng, user) => eng.patch('purchase', o.id, { state: 'sent' }, { user, action: 'state' }), done: (o, a, eng, user) => eng.patch('purchase', o.id, { state: 'done' }, { user, action: 'state' }) },
};
const logAdd = (o, user, type, text) => [{ at: nowISO().slice(0, 16), by: user?.id || null, type, text }, ...(o.log || [])].slice(0, 500);

// ————— боковые панели карточек —————
const row = (label, v, t, tone) => ({ label, v, t, tone });
const links = (title, list, f) => list.length ? [{ title, links: list.map(f) }] : [];
/** «Из каких партий» — по отгрузке или рекламации: выпуск, смена, автоклав, проба. */
const lotPan = (o, e, user, kind) => {
  const L = lotsFor(e, kind, o.id); if (!L.length) return []; const many = new Set(L.map(x => x.item)).size > 1, see = can(user, 'output');
  return [{ title: 'Из каких партий', links: L.map(x => { const own = x.own && x.lab, t = x.lab && can(user, 'lab') ? `${own ? 'проба' : 'ближайшая проба'}: ${x.lab.dens || '—'} кг/м³, ${x.lab.mpa ? fmt(x.lab.mpa, 1) : '—'} МПа` : ''; return { ...(see && x.out ? { kind: 'output', id: x.out.id } : {}), text: `${lotName(e, x.lot)}${x.lot ? ` от ${fdate(x.lot.date)}` : ''} — ${qty(x.q)} ${e.get('item', x.item)?.unit || ''}`, sub: [many ? e.name('item', x.item) : '', x.out ? optLabel(KINDS.output.fields.shift, x.out.shift).toLowerCase() : '', x.load ? e.name('equipment', x.load.eq) : '', x.batch?.master ? e.name('employee', x.batch.master) : '', t].filter(Boolean).join(' · '), ...(own && x.lab.res !== 'ok' ? { state: ['lab', x.lab.res] } : {}) }; }) }];
};
const claimLinks = (title, list, e) => links(title, list.sort((a, b) => cmp(b.date, a.date)), c => ({ kind: 'claim', id: c.id, text: `${c.no} от ${fdate(c.date)}`, sub: optLabel(KINDS.claim.fields.what, c.what) + (c.qty ? ` · ${qty(c.qty)}` : ''), state: ['claim', c.state] }));
const PANEL = {
  partner(o, e, user) {
    const s = e.settle(o.id), r = [], money1 = [];
    if (o.role !== 'supplier') {
      if (s.debt) money1.push(row('Должен нам', s.debt, 'm'));
      if (s.over) money1.push(row('Просрочено', s.over, 'm', 'bad'), row('Просрочка с', s.oldest, 'd', 'bad'));
      if (s.adv) money1.push(row('Аванс: мы должны', s.adv, 'm', 'info'));
      if (!s.debt && !s.adv) money1.push(row('Расчёты', 'закрыты'));
      const t = e.terms(o.id); money1.push(row('Условия', t.terms === 'defer' ? `отсрочка ${t.days} дн.${t.limit ? ', лимит ' + money(t.limit) : ''}` : 'предоплата'));
      const pal = e.ledger.balance('1351', { partner: o.id }).q; if (pal) money1.push(row('Поддонов у клиента', pal, 'i'));
      r.push({ title: 'Взаиморасчёты', rows: money1, open: { report: 'recon', params: { partner: o.id } }, openLabel: 'Акт сверки' });
    }
    const w = e.owe(o.id);
    if (o.role !== 'client' || w.debt || w.adv) r.push({ title: 'Как поставщик', rows: [w.adv && !w.debt ? row('Наш аванс', w.adv, 'm') : row('Мы должны', w.debt, 'm'), ...(w.over ? [row('Срок оплаты прошёл', w.over, 'm', 'bad'), row('Самый старый срок', w.oldest, 'd', 'bad')] : [])] });
    const byDate = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : a._at < b._at ? 1 : -1;
    if (can(user, 'contract')) r.push(...links('Договоры', e.linked('partner', o.id, 'contract'), c => ({ kind: 'contract', id: c.id, text: titleOf('contract', c), sub: c.terms === 'defer' ? `отсрочка ${c.days || 0} дн.` : 'предоплата' })));
    if (can(user, 'order')) r.push(...links('Последние заказы', e.linked('partner', o.id, 'order').sort(byDate).slice(0, 6), x => ({ kind: 'order', id: x.id, text: `${x.no} от ${fdate(x.date)}`, sub: `${qty(x.vol)} м³ · ${money(x.total)}`, state: ['order', x.state] })));
    if (can(user, 'deal')) r.push(...links('Заявки в работе', e.linked('partner', o.id, 'deal').filter(d => !['won', 'lost'].includes(d.stage)), x => ({ kind: 'deal', id: x.id, text: `${x.no} от ${fdate(x.date)}`, sub: money(x.total), state: ['deal', x.stage] })));
    if (can(user, 'claim')) r.push(...claimLinks('Рекламации', e.linked('partner', o.id, 'claim').slice(-6), e));
    const kids = e.linked('partner', o.id, 'partner').filter(x => x.head === o.id);
    r.push(...links('В этой группе', kids, x => ({ kind: 'partner', id: x.id, text: x.name })));
    return r;
  },
  order(o, e, user) {
    const s = e.shipped(o.id), paid = e.paid(o.partner).get(o.id) || 0, due = Math.max(o.pay, s.sum), r = [];
    r.push({ title: 'Как идёт заказ', bars: [{ label: 'Отгружено', pct: s.pct, text: `${qty(s.vol)} из ${qty(o.vol)} м³${s.plan ? `, в плане ${qty(s.plan)}` : ''}` }, { label: 'Оплачено', pct: due ? paid / due * 100 : 0, text: `${money(paid)} из ${money(due)}` }] });
    const block = o.state === 'work' && s.left > 0 ? e.creditBlock(o.partner, o.contract, r2(Math.max(0, o.pay - s.sum)), o.id) : null;
    if (block) r.push({ title: 'Перед отгрузкой', note: block, tone: 'warn' });
    if (o.state === 'work' && s.left > 0) { const st = e.stockNow(), rows = remaining(o, e, false).map(l => { const x = st.get(l.item) || { have: 0 }; const it = e.get('item', l.item); return row(it?.name, `${qty(l.qty)} нужно, на складе ${qty(Math.max(0, x.have))}`, null, x.have + 0.001 < l.qty ? 'warn' : 'ok'); }); r.push({ title: 'Осталось отгрузить', rows }); }
    r.push(...links('Отгрузки', e.linked('order', o.id, 'shipment').sort((a, b) => a.date < b.date ? 1 : -1), x => ({ kind: 'shipment', id: x.id, text: `${x.no} от ${fdate(x.date)}`, sub: `${qty(x.vol)} м³ · ${x.car || 'без машины'}`, state: ['shipment', x.state] })));
    r.push(...links('Оплаты', e.linked('order', o.id, 'payin').filter(x => x.posted), x => ({ kind: 'payin', id: x.id, text: `${x.no} от ${fdate(x.date)}`, sub: money(x.lines.length ? sum(x.lines.filter(l => l.order === o.id), l => l.sum) : x.sum) })));
    const st = e.settle(o.partner); r.push({ title: 'Клиент сейчас', rows: [st.net >= 0 ? row('Должен нам', st.net, 'm') : row('Аванс', -st.net, 'm', 'info'), ...(st.over ? [row('Просрочено', st.over, 'm', 'bad')] : [])], open: { kind: 'partner', id: o.partner }, openLabel: 'Карточка клиента' });
    return r;
  },
  shipment(o, e, user) {
    const r = [], st = e.settle(o.partner);
    if (!o.posted && o.state !== 'cancel') {
      const why = e.creditBlock(o.partner, o.contract, o.pay, o.order), rows = o.lines.map(l => { const it = e.get('item', l.item), have = e.ledger.ensure().qtyOn(l.item, o.wh); return it?.type === 'service' ? null : row(it?.name, `грузим ${qty(l.qty)}, на складе ${qty(Math.max(0, have))} ${it?.unit}`, null, have + 0.001 < l.qty ? 'bad' : 'ok'); }).filter(Boolean);
      r.push({ title: 'Готовность к отгрузке', note: why || 'Оплата и лимит в порядке', tone: why ? 'warn' : 'ok', rows });
    } else if (o.posted && sees(user, 'cost')) {
      const en = e.ledger.entriesOf('shipment', o.id), rev = sum(en.filter(x => x.cr === '6010'), x => x.v), c = sum(en.filter(x => x.dr === '7010'), x => x.v);
      const trip = sum(en.filter(x => x.dr === '7110' && x.cr === '3310'), x => x.v), m = rev - c - trip;
      r.push({ title: 'Экономика рейса', rows: [row('Выручка без НДС', rev, 'm'), row('Себестоимость', c, 'm'), ...(trip ? [row('Перевозчику без НДС', trip, 'm')] : []), row(trip ? 'Осталось заводу' : 'Маржа', m, 'm', m >= 0 ? 'ok' : 'bad'), row(trip ? 'Осталось, %' : 'Маржа, %', rev ? m / rev * 100 : 0, 'p')] });
    }
    if (o.posted) r.push(...lotPan(o, e, user, 'shipment'));
    r.push({ title: 'Клиент сейчас', rows: [st.net >= 0 ? row('Должен нам', st.net, 'm') : row('Аванс', -st.net, 'm', 'info'), ...(st.over ? [row('Просрочено', st.over, 'm', 'bad')] : [])], open: { kind: 'partner', id: o.partner }, openLabel: 'Карточка клиента' });
    r.push(...links('По этой отгрузке', e.linked('shipment', o.id), x => ({ kind: x.kind, id: x.o.id, text: docTitle(x.kind, x.o) })));
    return r;
  },
  claim(o, e, user) {
    const r = [], cost = claimCost(e, o), docs = e.linked('claim', o.id).filter(x => can(user, x.kind) && !closed(user, x.kind, x.o, e)), late = claimOpen(o) && o.due && o.due < today();
    if (late) r.push({ title: 'Срок ответа прошёл', tone: 'warn', note: `Обещали ответить до ${fdate(o.due)}` });
    r.push(...lotPan(o, e, user, 'claim')); if (sees(user, 'cost') && docs.length) r.push({ title: 'Во что обошлась', rows: [row('Без НДС', cost, 'm')] });
    r.push(...links('Что сделали', docs, x => ({ kind: x.kind, id: x.o.id, text: docTitle(x.kind, x.o), sub: sumOf(x.kind, x.o), ...(KINDS[x.kind].stateField ? { state: [x.kind, x.o[KINDS[x.kind].stateField]] } : {}) })));
    const old = e.linked('partner', o.partner, 'claim').filter(x => x.id !== o.id); r.push(...claimLinks('Прошлые жалобы клиента', old.slice(-5), e)); return r;
  },
  advrep(o, e) { const v = advOf(e, o.employee); return [{ title: 'Под отчётом у сотрудника', rows: [row(v < 0 ? 'Завод должен вернуть' : 'Сейчас', Math.abs(v), 'm', v < -1 ? 'warn' : null)], open: { report: 'advances', params: { employee: o.employee } }, openLabel: 'Все движения' }]; },
  item(o, e, user) {
    if (o.type === 'service') return [];
    const L = e.ledger.ensure(), s = L.stock.get(o.id), now = e.stockNow().get(o.id) || { have: 0, res: 0, free: 0 }, r = [];
    r.push({ title: 'На складе', rows: [...(s?.w || [])].filter(([, q]) => q).map(([w, q]) => row(e.name('warehouse', w), q, 'n', q < 0 ? 'bad' : null)).concat([row('В резерве под заказы', now.res, 'n'), row('Свободно', now.free, 'n', now.free < 0 ? 'warn' : 'ok')]), open: { report: 'moves', params: { item: o.id } }, openLabel: 'Движение' });
    if (sees(user, 'cost')) { const c = o.type === 'product' && o.grade !== '2' ? L.normCost(o.id) : null; r.push({ title: 'Себестоимость', rows: [row('Средняя на складе', L.avg(o.id), 'm'), ...(c ? [row('Плановая: сырьё', c.mat, 'm'), row('Плановая: упаковка', c.pack, 'm'), row('Плановая: передел', c.conv, 'm'), row('Плановая всего', c.total, 'm')] : [])] }); }
    return r;
  },
  contract(o, e) { const g = e.settle(o.partner).groups.find(x => x.contract === o.id) || { debt: 0, adv: 0 }; return [{ title: 'По этому договору', rows: [row('Должен нам', g.debt, 'm'), row('Аванс', g.adv, 'm')], open: { report: 'recon', params: { partner: o.partner, contract: o.id } }, openLabel: 'Акт сверки' }, ...links('Заказы', e.linked('contract', o.id, 'order').slice(-8).reverse(), x => ({ kind: 'order', id: x.id, text: `${x.no} от ${fdate(x.date)}`, sub: money(x.total), state: ['order', x.state] }))]; },
  plan(o, e) { return links('Заливки по плану', e.linked('plan', o.id, 'batch'), x => ({ kind: 'batch', id: x.id, text: docTitle('batch', x), sub: `${qty(x.vol)} м³` })); },
  batch(o, e, user) {
    const r = links('Загрузки автоклавов', e.linked('batch', o.id, 'load'), x => ({ kind: 'load', id: x.id, text: e.name('equipment', x.eq), sub: `${x.mas} массивов, ${fdt(x.start)}`, state: ['load', x.state] }));
    if (o.posted && sees(user, 'cost')) { const v = sum(e.ledger.entriesOf('batch', o.id), x => x.v); r.unshift({ title: 'Сырьё в деньгах', rows: [row('Списано', v, 'm'), row('На 1 м³', o.vol ? v / o.vol : 0, 'm')] }); }
    return r;
  },
  output(o, e, user) {
    const all = o.vol + o.vol2 + o.bad, r = [{ title: 'Качество', rows: [row('I сорт', all ? o.vol / all * 100 : 0, 'p'), row('II сорт', all ? o.vol2 / all * 100 : 0, 'p'), row('Бой', all ? o.bad / all * 100 : 0, 'p', all && o.bad / all > 0.03 ? 'warn' : null)] }];
    r.push(...links('Пробы ОТК', e.linked('output', o.id, 'lab'), x => ({ kind: 'lab', id: x.id, text: docTitle('lab', x), sub: `${x.dens || '—'} кг/м³ · ${x.mpa || '—'} МПа`, state: ['lab', x.res] })));
    if (o.posted) {
      const L = [...lotBook(e).lots.values()].filter(l => l.kind === 'output' && l.id === o.id && l.q > 0.0005), gone = new Map(); for (const l of L) for (const g of l.gone) { const k = g.kind + ':' + g.id; gone.set(k, r3((gone.get(k) || 0) + g.q)); }
      r.push({ title: 'Где эта партия', rows: L.flatMap(l => [row(L.length > 1 ? e.name('item', l.item) : 'На складе', `${qty(Math.max(0, l.left))} из ${qty(l.q)} м³`, null, l.left > 0.0005 ? 'ok' : null)]) });
      if (can(user, 'shipment')) r.push(...links('Кому ушла', [...gone].map(([k, q]) => { const [kk, id] = k.split(':'); return { kk, d: e.get(kk, id), q }; }).filter(x => x.d && x.kk === 'shipment' && x.q > 0).slice(-20).reverse(), x => ({ kind: 'shipment', id: x.d.id, text: e.name('partner', x.d.partner), sub: `${x.d.no} от ${fdate(x.d.date)} · ${qty(x.q)} м³` })));
      const bad = e.list('claim').filter(c => lotsFor(e, 'claim', c.id).some(x => x.out?.id === o.id)); if (can(user, 'claim')) r.push(...claimLinks('Рекламации на эту партию', bad, e));
    } return r;
  },
  equipment(o, e) {
    const from = addDays(today(), -30), down = e.linked('equipment', o.id, 'downtime').filter(x => x.date >= from), nx = nextService(o, e);
    return [{ title: 'За 30 дней', rows: [row('Простои, часов', sum(down, x => x.mins) / 60, 'n'), ...(nx ? [row('Следующее ТО', nx, 'd', nx < today() ? 'bad' : null)] : [])] }, ...links('Ремонты и ТО', e.linked('equipment', o.id, 'repair').sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 8), x => ({ kind: 'repair', id: x.id, text: docTitle('repair', x), state: ['repair', x.state] }))];
  },
  employee(o, e, user) {
    const m = monthOf(today()), n = monthDays(m), y = m.slice(0, 4), norm = normOf(o, m, e.org), r = [], vac = sum(e.list('tabel', t => t.date.slice(0, 4) === y), t => sum(t.lines.filter(x => x.employee === o.id), x => parseMarks(x.m, monthDays(monthOf(t.date))).filter(c => c === 'О').length));
    if (sees(user, 'salary')) {
      const got = e.linked('employee', o.id, 'salary').filter(d => d.posted).sort((a, b) => cmp(b.date, a.date)).slice(0, 6);
      r.push({ title: 'Расчёты', rows: [row('К выплате', -e.ledger.balance('3350', { employee: o.id }).v, 'm'), row('Средний заработок за день', avgDay(e, o, m), 'm')] });
      if (got.length) r.push({ title: 'Начисления', links: got.map(d => { const x = d.lines.find(l => l.employee === o.id); return { kind: 'salary', id: d.id, text: cap(fmonth(d.date)), sub: `${money(x.gross ?? x.base + x.bonus)} → на руки ${money(x.sum)}` }; }) });
    }
    const av = advOf(e, o.id); if (Math.abs(av) > 0.5) r.push({ title: 'Деньги под отчётом', rows: [row(av < 0 ? 'Завод должен вернуть' : 'Не отчитался', Math.abs(av), 'm', 'warn')], ...(canReport(user, 'advances') ? { open: { report: 'advances', params: { employee: o.id } }, openLabel: 'Все движения' } : {}) });
    if (can(user, 'tabel')) r.push({ title: 'Рабочее время', rows: [row(`Норма на ${fmonth(m)}, смен`, norm, 'i'), row(`Отпуск в ${y} году, дней`, vac, 'i')] }); return r;
  },
  salary(o, e, user) {
    const R = payRates(e.org, o.date), flat = o.mode === 'flat', t = taxesOf(o, e), tabs = e.list('tabel', x => monthOf(x.date) === monthOf(o.date)), pays = e.linked('salary', o.id, 'payout').sort((a, b) => cmp(a.due || a.date, b.due || b.date) || cmp(a.no, b.no)), r = [];
    if (!flat && !R.known) r.push({ title: 'Проверьте ставки', tone: 'warn', note: `На ${R.year} год МРП, минимальная зарплата и ставки в программу не внесены — взяты за ${R.from} год. Впишите их в настройках завода, в таблице «Налоги с зарплаты по годам».`, open: { kind: 'org', id: 'main' }, openLabel: 'Открыть настройки' });
    r.push({ title: `Налоги: заплатить до ${fdate(taxTill(o.date))}`, rows: [...t.map(x => row(x.k === 'flat' ? 'Одной суммой' : taxName(x.k), x.sum, 'm')), row('Всего', sum(t, x => x.sum), 'm')] });
    if (!flat) r.push({ title: 'Как посчитано', rows: [row('МРП', R.mrp, 'm'), row('Минимальная зарплата', R.mzp, 'm'), row('Вычет в месяц', R.ded * R.mrp, 'm'), row('Рабочих дней (пятидневка)', workDays(e.org, monthOf(o.date)), 'i')] });
    r.push(tabs.length ? { title: 'Табели месяца', links: tabs.map(x => ({ kind: 'tabel', id: x.id, text: docTitle('tabel', x), sub: `смен ${fmt(x.days)}, часов ${fmt(x.hours)}` })) } : { title: 'Табель', note: 'Табеля за этот месяц нет — отработанные дни взяты по графику каждого сотрудника.' });
    if (pays.length) r.push({ title: 'Платежи по ведомости', links: pays.map(x => ({ kind: 'payout', id: x.id, text: x.purpose || docTitle('payout', x), sub: money(x.sum), state: ['payout', x.state] })) }); return r;
  },
  tabel(o, e, user) {
    const m = monthOf(o.date), sal = can(user, 'salary') ? e.list('salary', x => monthOf(x.date) === m) : [];
    return [{ title: `Норма: ${fmonth(m)}`, rows: [row('Рабочих дней', workDays(e.org, m), 'i'), row('Часов при пятидневке', workDays(e.org, m) * 8, 'i'), row('Рабочих дней при шестидневке', workDays(e.org, m, 6), 'i')] }, ...links('Начисление зарплаты', sal, x => ({ kind: 'salary', id: x.id, text: docTitle('salary', x), sub: money(x.total) }))];
  },
  account(o, e) { return [{ title: 'Сейчас', rows: [row('Остаток', VCOL.account.bal(o, e), 'm')] }]; },
  purchase(o, e) { return links('Поступления', e.linked('purchase', o.id, 'receipt'), x => ({ kind: 'receipt', id: x.id, text: docTitle('receipt', x), sub: money(x.total) })); },
  payin(o, e) { return o.acc === '1250' && o.employee ? PANEL.advrep(o, e) : []; },
  payout(o, e) { if (o.acc === '1250' && o.employee) return [...PANEL.advrep(o, e), ...links('Авансовые отчёты', e.linked('payout', o.id, 'advrep'), x => ({ kind: 'advrep', id: x.id, text: docTitle('advrep', x), sub: money(x.total) }))]; if (!o.partner) return []; const v = -e.ledger.balance('3310', { partner: o.partner }).v; return [{ title: 'Поставщик сейчас', rows: [v >= 0 ? row('Мы должны', v, 'm') : row('Наш аванс', -v, 'm')], open: { kind: 'partner', id: o.partner }, openLabel: 'Карточка' }]; },
  deal(o, e, user) { const r = links('Заказы', e.linked('deal', o.id, 'order'), x => ({ kind: 'order', id: x.id, text: `${x.no} от ${fdate(x.date)}`, sub: money(x.total), state: ['order', x.state] })); if (o.partner) r.push(...PANEL.partner(e.get('partner', o.partner), e, user).slice(0, 1)); return r; },
};

// ————— команды —————
const PICS = ['logo', 'sign', 'stamp'];
const API = {
  boot(p, user) {
    const e = this.eng, look = {};
    for (const k of LOOKUPS) look[k] = k === 'user' ? [...e.all(k)].filter(o => !o._del).map(o => ({ id: o.id, name: o.name, role: o.role, off: o.off })) : e.list(k).map(o => this.mask(k, o, user));
    const org = e.org && { ...e.org, pics: PICS.filter(k => e.org[k]) }; if (org) for (const k of PICS) delete org[k]; // картинки грузятся только для печати
    return { user: { id: user.id, name: user.name, role: user.role, login: user.login, favs: e.get('user', user.id)?.favs || [] }, org: org || null, look, prices: e.prices.slice(0, 5), today: today(), ...(this.host.info?.(user) || {}) };
  },
  list({ kind, q, where = {}, from, to, sort, offset = 0, limit = 100, del, mine }, user) {
    need(user, kind);
    const e = this.eng, K = KINDS[kind], tokens = norm(q).split(' ').filter(Boolean).map(x => /^[\d+()-]{4,}$/.test(x) ? digits(x) || x : x);
    const W = Object.entries(where).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length));
    let rows = [];
    const src = where.partner ? e.linked('partner', where.partner, kind) : e.all(kind);
    for (const o of src) {
      if (!!o._del !== !!del || closed(user, kind, o, e)) continue;
      if (kind === 'org') continue;
      if (from && o.date < from) continue; if (to && o.date > to) continue;
      if (mine && (o.manager ?? o.who) !== user.id) continue;
      if (!W.every(([k, v]) => { const x = o[k] ?? (KINDS[kind].fields[k]?.t === 'b' ? false : null); return Array.isArray(v) ? v.includes(x) : v === false ? !x : x === v; })) continue;
      if (tokens.length && !this.match(kind, o, tokens)) continue;
      rows.push(o);
    }
    const vc = Object.entries(K.vcols || {}).filter(([, F]) => sees(user, F.mask)).map(x => x[0]);
    const val = (o, k) => { if (k[0] === '@') return this.vcol(kind, k.slice(1), o); const F = K.fields[k], v = o[k]; return F?.t === 'r' ? this.refName(F.ref, v) : F?.t === 'e' ? F.opts.findIndex(x => x[0] === v) : v; };
    const desc = sort?.[0] === '-', key = (sort || (K.type === 'doc' ? (kind === 'task' ? 'due' : '-date') : 'name')).replace(/^-/, '');
    const dsc = sort ? desc : K.type === 'doc' && kind !== 'task';
    if (key !== 'name' || K.fields.name || key[0] === '@') {
      const keyed = rows.map(o => [val(o, key), o]);
      keyed.sort((a, b) => (dsc ? cmp(b[0], a[0]) : cmp(a[0], b[0])) || (dsc ? 1 : -1) * ((b[1].no || b[1]._at || '') > (a[1].no || a[1]._at || '') ? 1 : -1));
      rows = keyed.map(x => x[1]);
    }
    const sums = {}; for (const k of K.sums || []) { const F = k[0] === '@' ? K.vcols[k.slice(1)] : K.fields[k]; if (sees(user, F.mask)) sums[k] = r3(sum(rows, o => val(o, k))); }
    const page = rows.slice(offset, offset + Math.min(limit, 20000));
    const out = page.map(o => { const x = { id: o.id, rev: o.rev }; if (K.posts) x.posted = o.posted; if (o._del) x._del = true; for (const [k, F] of Object.entries(K.fields)) if (o[k] != null && F.t !== 'j' && sees(user, F.mask)) x[k] = o[k]; for (const c of this.eng.extra(kind)) if (o[c.key] != null) x[c.key] = o[c.key]; for (const k of vc) x['@' + k] = this.vcol(kind, k, o); return x; });
    return { rows: out, total: rows.length, sums, names: this.names(kind, page.map(o => ({ ...o, ...Object.fromEntries(Object.keys(K.tables).map(t => [t, null])) }))) };
  },
  /** Партии отгрузки с пробами: для паспорта качества. */
  lotsof({ kind, id }, user) {
    need(user, 'shipment'); if (!['shipment', 'claim'].includes(kind)) fail('Партии есть только у отгрузок'); const e = this.eng, L = (l, ...f) => l && Object.fromEntries(f.map(k => [k, l[k] ?? null]));
    return lotsFor(e, kind, id).map(x => ({ item: x.item, q: x.q, no: lotName(e, x.lot), date: x.lot?.date || '', own: !!x.own, lab: L(x.lab, 'no', 'date', 'dens', 'mpa', 'cls', 'hum', 'shrink', 'res') }));
  },
  /** Готовые тексты для WhatsApp и телефоны, кому писать. */
  texts({ kind, id }, user) { need(user, kind); const o = this.eng.get(kind, id); if (!o || o._del) fail('Запись не найдена'); return messagesFor(this.eng, kind, o, user); },
  /** Отметка в карточке, что клиенту написали: чтобы не писали дважды. */
  texted({ kind, id, label, text }, user) {
    need(user, kind); const e = this.eng, o = e.get(kind, id); if (!o || !canWrite(kind)) fail('Запись не найдена'); if (baseOf(user) === 'viewer') return { ok: true }; const what = String(label || 'сообщение').slice(0, 80), body = String(text || '').trim().slice(0, 900);
    if (kind === 'deal' && can(user, 'deal', 'w')) e.patch('deal', o.id, { log: logAdd(o, user, 'wa', what) }, { user }); else e.save('note', { of: kind + ':' + o.id, text: `Написали в WhatsApp: ${what}\n${body}`, to: [], at: [], seen: [], auto: false }, { user, trusted: true, action: 'note' });
    return { ok: true };
  },
  /** Цифры для авансового отчёта: что было на руках у сотрудника до него. */
  adv({ id }, user) {
    need(user, 'advrep'); const e = this.eng, o = e.get('advrep', id); if (!o) fail('Отчёт не найден'); let bal = 0, got = 0, docs = [];
    for (const x of e.ledger.ensure().entries) {
      const d = x.dr === '1250' && x.a.employee === o.employee, c = x.cr === '1250' && x.b.employee === o.employee; if (!d && !c) continue; if (x.date > o.date || (x.kind === 'advrep' && x.id === id)) break;
      bal = r2(bal + (d ? x.v : -x.v)); if (d && x.kind === 'payout') { got = r2(got + x.v); docs.push(x.id); } else if (x.kind === 'advrep') { got = 0; docs = []; }
    }
    const P = docs.map(i => e.get('payout', i)); return { before: r2(bal - got), got, docs: P.map(x => `${x.no} от ${fdate(x.date)}`).join(', '), why: e.get('payout', o.payout)?.purpose || P.at(-1)?.purpose || '' };
  },
  pick({ kind, q, filter = {}, limit = 30 }, user) {
    if (kind === 'output' && filter.lotOf) return lotPick(this.eng, filter, q, limit, need(user, 'shipment'));
    need(user, kind);
    const e = this.eng, tokens = norm(q).split(' ').filter(Boolean).map(x => /^[\d+()-]{4,}$/.test(x) ? digits(x) || x : x), F = Object.entries(filter).filter(([, v]) => v != null && v !== '');
    const src = filter.partner ? e.linked('partner', filter.partner, kind) : e.all(kind), rows = [];
    for (const o of src) { if (o._del || o.off || o.closed || closed(user, kind, o, e)) continue; if (!F.every(([k, v]) => Array.isArray(v) ? v.includes(o[k]) : o[k] === v)) continue; if (tokens.length && !this.match(kind, o, tokens)) continue; rows.push(o); }
    const doc = KINDS[kind].type === 'doc';
    rows.sort((a, b) => doc ? (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.no < b.no ? 1 : -1)) : cmp(titleOf(kind, a), titleOf(kind, b)));
    return { total: rows.length, rows: rows.slice(0, limit).map(o => ({ id: o.id, name: this.refName(kind, o.id), sub: SUB[kind]?.(o, e, user) || '' })) };
  },
  get({ kind, id }, user) { need(user, kind); const o = this.eng.get(kind, KINDS[kind].single || id); if (!o) { if (KINDS[kind].single) return this.pack(kind, defaults(kind, this.eng, user), user); fail('Запись не найдена — возможно, её удалили'); } return this.pack(kind, o, user); },
  make({ kind, base, copy, preset }, user) { need(user, kind, 'w'); return this.pack(kind, this.make(kind, { base, copy, preset }, user), user); },
  refill({ kind, obj, field }, user) { need(user, kind, 'w'); const o = clone(obj); if (has(REFILL, kind) && has(REFILL[kind], field)) REFILL[kind][field](o, this.eng, this); calc(kind, o, this.eng); return { obj: this.mask(kind, o, user), names: this.names(kind, [o]) }; },
  fill({ kind, obj, what }, user) { need(user, kind, 'w'); const o = clone(obj), f = has(FILL, kind) && has(FILL[kind], what) ? FILL[kind][what] : null; if (!f) fail('Нет такого заполнения'); f(o, this.eng, this); calc(kind, o, this.eng); return { obj: this.mask(kind, o, user), names: this.names(kind, [o]) }; },
  save({ kind, obj, post, rev, force }, user) {
    need(user, kind, 'w');
    const prev = obj?.id ? this.eng.get(kind, obj.id) : null, wasPosted = !!prev?.posted;
    if ((post === true || wasPosted) && KINDS[kind].posts) need(user, kind, 'p');
    if (kind === 'org' && !isBoss(user)) fail('Настройки меняет директор или администратор');
    const extraWarn = [];
    const o = this.eng.save(kind, obj, { user, post, rev, force }); EVENTS[kind]?.(this.eng, o, prev, user);
    if (kind === 'partner' && o.bin && !this.host.binOk?.(o.bin)) extraWarn.push('Контрольный разряд БИН не сходится — проверьте цифры');
    if (o.iik && o.iik !== prev?.iik && !iikOk(o.iik)) extraWarn.push('В номере счёта (ИИК) ошибка: должно быть KZ и 18 знаков, и контрольные цифры не сходятся. Проверьте.');
    return this.pack(kind, o, user, { warn: extraWarn });
  },
  post({ kind, id, force }, user) { need(user, kind, 'p'); return this.pack(kind, this.eng.post(kind, id, { user, force }), user); },
  unpost({ kind, id }, user) { need(user, kind, 'p'); return this.pack(kind, this.eng.unpost(kind, id, { user }), user); },
  remove({ kind, id }, user) { need(user, kind, 'd'); return this.pack(kind, this.eng.remove(kind, id, { user }), user); },
  restore({ kind, id }, user) { need(user, kind, 'd'); return this.pack(kind, this.eng.restore(kind, id, { user }), user); },
  act({ kind, id, act, args }, user) {
    need(user, kind); const o = this.eng.get(kind, id); if (!o) fail('Запись не найдена');
    const free = { deal: ['stage', 'note'] }[kind] || [];
    if (!actsFor(kind, o, user).some(a => a.id === act) && !(free.includes(act) && can(user, kind, 'w'))) fail('Это действие сейчас недоступно');
    const r = this.eng.atomic(() => ACT[kind][act](o, args || {}, this.eng, user, this));
    return r?.open ? r : this.pack(kind, this.eng.get(kind, id), user, r?.warn ? { warn: [].concat(r.warn) } : {});
  },
  entries({ kind, id }, user) {
    if (kind !== 'close') need(user, kind); if (!sees(user, 'cost')) fail('Проводки видят директор и бухгалтерия', { code: 'rights' });
    return { rows: this.eng.ledger.entriesOf(kind, id).map(x => this.entry(x)) };
  },
  history({ kind, id, limit = 100, user: who, before }, user) {
    if (kind) need(user, kind); else if (!isBoss(user)) fail('Журнал действий видят директор и администратор', { code: 'rights' });
    return { rows: (this.host.audit?.({ kind, id, limit: Math.min(limit, 500), user: who, before }) || []).map(x => ({ ...x, userName: this.eng.name('user', x.user) || x.who || 'Система', diff: (x.diff || []).filter(d => sees(user, d.m)) })) };
  },
  links({ kind, id }, user) {
    need(user, kind); const e = this.eng, o = e.get(kind, id); if (!o) fail('Запись не найдена');
    const out = [], seen = new Set();
    const up = (k, x) => { const r = []; for (const [f, F] of Object.entries(KINDS[k].fields)) if (F.t === 'r' && KINDS[F.ref].type === 'doc' && x[f]) { const y = e.get(F.ref, x[f]); if (y) r.push({ kind: F.ref, o: y }); } return r; };
    let root = { kind, o }; for (let i = 0; i < 6; i++) { const u = up(root.kind, root.o)[0]; if (!u) break; root = u; }
    const walk = (k, x, d) => { const key = k + ':' + x.id; if (seen.has(key) || d > 6 || out.length > 200) return; seen.add(key); if (can(user, k) && !closed(user, k, x, e)) out.push({ kind: k, id: x.id, depth: d, text: docTitle(k, x), sub: sumOf(k, x), posted: KINDS[k].posts ? x.posted : null, state: KINDS[k].stateField ? [k, x[KINDS[k].stateField]] : null, cur: k === kind && x.id === id }); const kids = e.linked(k, x.id).filter(y => KINDS[y.kind].type === 'doc').sort((a, b) => a.o.date < b.o.date ? -1 : a.o.date > b.o.date ? 1 : a.o._at < b.o._at ? -1 : 1); for (const y of kids) walk(y.kind, y.o, d + 1); };
    walk(root.kind, root.o, 0); if (!seen.has(kind + ':' + id)) walk(kind, o, 0);
    return { rows: out };
  },
  report({ name, params }, user) {
    if (!has(REPORTS, name)) fail('Нет такого отчёта'); const R = REPORTS[name]; if (!canReport(user, name)) fail('Нет доступа к этому отчёту', { code: 'rights' });
    this.eng.ledger.ensure(); let p = params || {};
    // «только свои клиенты»: отбор по менеджеру ставится сам, чужой клиент закрыт
    if (ownOnly(user)) { if (BYMANAGER.includes(name)) p = { ...p, manager: user.id }; if (p.partner && closed(user, 'partner', this.eng.get('partner', p.partner), this.eng)) fail('Этот клиент закреплён за другим менеджером', { code: 'rights' }); }
    return { name, title: R.title, about: R.about, ...R.run(this.eng, p, user, this) };
  },
  search({ q }, user) {
    const t = norm(q); if (t.length < 2) return { rows: [] };
    const out = []; for (const k of ['partner', 'order', 'shipment', 'deal', 'payin', 'item', 'contract', 'purchase', 'receipt', 'payout', 'claim', 'employee', 'vehicle', 'batch', 'output', 'load']) { if (!can(user, k) || out.length > 40) continue; const r = API.pick.call(this, { kind: k, q, limit: 6 }, user).rows; for (const x of r) out.push({ kind: k, ...x }); }
    return { rows: out };
  },
  home(p, user) { return this.work.home(user); },
  /** Конструктор отчётов: настройки, готовая таблица, значения для отбора, документы за цифрой, сохранённые варианты. */
  cube({ spec }, user) { this.eng.ledger.ensure(); return runCube(this.eng, spec || {}, user); },
  cubevals(p, user) { this.eng.ledger.ensure(); return cubeVals(this.eng, p, user); },
  cubedocs(p, user) { this.eng.ledger.ensure(); return cubeDocs(this.eng, p, user); },
  views(p, user) { const mine = v => v._by === user.id; return { menu: menuOf(user), samples: SAMPLES.filter(([, s]) => allowed(user, s.src)).map(([name, spec]) => ({ name, spec })), rows: this.eng.list('view', v => (v.all || mine(v)) && allowed(user, v.spec?.src)).map(v => ({ id: v.id, name: v.name, spec: v.spec, all: !!v.all, mine: mine(v) || isBoss(user), by: this.eng.name('user', v._by) })).sort((a, b) => cmp(a.name, b.name)) }; },
  viewsave({ id, name, spec, all }, user) {
    const s = tidy(spec, user), was = id && this.eng.get('view', id), t = String(name || '').trim().slice(0, 80); if (!t) fail('Назовите отчёт', { code: 'fields', fields: { name: 'Пусто' } }); if (was && was._by !== user.id && !isBoss(user)) fail('Это чужой отчёт. Сохраните его под другим названием.', { code: 'rights' });
    return { id: this.eng.save('view', { ...(was ? { ...was } : {}), name: t, spec: s, all: !!all }, { user }).id };
  },
  viewdel({ id }, user) { const v = this.eng._need('view', id); if (v._by !== user.id && !isBoss(user)) fail('Это чужой отчёт', { code: 'rights' }); this.eng.remove('view', id, { user }); return { ok: true }; },
  /** Обсуждение, файлы, уведомления. */
  /** Права ролей (roles.js). */
  rightsave(p, user) { return ROLE_API.rightsave.call(this, p, user); },
  rightdel(p, user) { return ROLE_API.rightdel.call(this, p, user); },
  ...Object.fromEntries(Object.entries(TALK_API).map(([k, f]) => [k, function (p, user) { return f.call(this, p, user, need); }])),
  /** Похожие контрагенты и их объединение. */
  dupes(p, user) { need(user, 'partner', 'd'); return { groups: dupeCards(this.eng, dupGroups(this.eng)) }; },
  merge({ kind = 'partner', from, to, force }, user) {
    if (!has(KINDS, kind) || !MERGE.includes(kind)) fail('Этот справочник объединять нельзя'); need(user, kind, 'd'); if (!isBoss(user) && baseOf(user) !== 'accountant') fail('Объединяет карточки руководитель или бухгалтер', { code: 'rights' });
    const ids = [].concat(from || []).filter(x => x !== to); if (!ids.length) fail('Выберите, что присоединить'); let docs = 0, name = '';
    for (const id of ids) { const r = merge(this.eng, kind, id, to, { user, force }); docs += r.docs; name = r.name; } return { docs, name };
  },
  notdupes({ ids }, user) { need(user, 'partner', 'w'); for (const id of [].concat(ids || []).slice(0, 50)) if (!this.eng._need('partner', id).uniq) this.eng.patch('partner', id, { uniq: true }, { user }); return { ok: true }; },
  work({ name, ...p }, user) {
    const map = { funnel: 'deal', plan: 'plan', ship: 'shipment', supply: 'purchase', autoplan: 'plan', applyplan: 'plan', bankparse: 'payin', bankimport: 'payin', payreg: 'payout', payapprove: 'payout', bankfile: 'payout', paydone: 'payout', orderneeds: 'purchase', sale: 'order', close: 'opening', lockmonth: 'opening' };
    if (!has(map, name)) fail('Нет такого рабочего места'); const W = map[name]; need(user, W, ['applyplan', 'orderneeds', 'sale'].includes(name) ? 'w' : ['bankimport', 'bankfile', 'paydone', 'close', 'lockmonth'].includes(name) ? 'p' : 'r');
    return this.work[name](p, user);
  },
  /** Свои поля в карточках: завод добавляет их сам, без программиста. */
  extra({ kind, fields }, user) {
    if (!isBoss(user)) fail('Свои поля настраивает директор или администратор', { code: 'rights' }); need(user, kind); const org = this.eng.org, seen = new Set(), list = [];
    if (!org || kind === 'org' || !Array.isArray(fields) || fields.length > 20) fail('Не больше 20 своих полей в одном разделе');
    for (const x of fields) {
      const label = String(x.label || '').replace(/\s+/g, ' ').trim().slice(0, 60), t = ['s', 'tx', 'n', 'm', 'd', 'b', 'e'].includes(x.t) ? x.t : 's', key = /^x_[a-z0-9]{4,20}$/.test(x.key || '') ? x.key : 'x_' + uid().replace(/[^a-z0-9]/g, '').slice(-12).padStart(6, '0');
      if (!label) fail('У каждого поля должно быть название'); if (seen.has(norm(label)) || seen.has(key)) fail(`Поле «${label}» указано дважды`); seen.add(norm(label)); seen.add(key);
      if (Object.values(KINDS[kind].fields).some(F => norm(F.label) === norm(label))) fail(`Поле «${label}» здесь уже есть`);
      const f = { key, t, label, list: !!x.list }; if (t === 'e') { const o = [...new Set((x.opts || []).map(v => String(Array.isArray(v) ? v[1] : v).trim().slice(0, 60)).filter(Boolean))].slice(0, 50); if (o.length < 2) fail(`Поле «${label}»: перечислите хотя бы два варианта через запятую`); f.opts = o.map(v => [v, v]); } list.push(f);
    }
    this.eng.patch('org', 'main', { extra: { ...(org.extra || {}), [kind]: list } }, { user }); return { extra: this.eng.org.extra };
  },
  importinfo(p, user) { return { kinds: IMPORTS.filter(x => can(user, x.kind, 'w')) }; },
  import({ target, rows, dry }, user) { const t = IMPORTS.find(x => x.id === target); if (!t) fail('Неизвестный вид загрузки'); need(user, t.kind, 'w'); return importRows(this.eng, target, rows, { user, dry }); },
  /** Логотип — всем, подпись и печать — только тем, кому это разрешено ролью: кто выставляет счета. */
  pics(p, user) { const o = this.eng.org || {}; return Object.fromEntries(PICS.map(k => [k, sees(user, KINDS.org.fields[k].mask) && o[k] || null])); },
  /** Избранные страницы человека: одинаковы на любом компьютере, журнал не засоряют. */
  fav({ route, title, on } = {}, user) {
    const r = String(route || '').slice(0, 120), was = this.eng.get('user', user.id)?.favs || []; if (!/^[a-z]-[\w-]+$/i.test(r) || r.startsWith('n-')) fail('Эту страницу нельзя добавить в избранное');
    const favs = on === false ? was.filter(x => x.r !== r) : was.some(x => x.r === r) ? was : [...was, { r, t: String(title || '').replace(/\s+/g, ' ').trim().slice(0, 80) }]; if (favs.length > 15) fail('В избранном уже 15 страниц — уберите лишние');
    this.eng.quiet('user', user.id, { favs }); return { favs };
  },
  me({ name, phone }, user) { return this.pack('user', this.eng.patch('user', user.id, { ...(name ? { name: String(name).slice(0, 100) } : {}), phone: phone ?? user.phone }, { user }), user); },
};
/** Партии товара, которые ещё лежат на складе: для колонки «Партия» в отгрузке. */
function lotPick(e, { lotOf, wh }, q, limit) {
  const t = norm(q), rows = [...lotBook(e).lots.values()].filter(l => l.kind === 'output' && l.item === lotOf && l.left > 0.0005 && (!wh || e.get('output', l.id)?.wh === wh)).sort((a, b) => cmp(a.date, b.date)).map(l => ({ id: l.id, name: `${e.get('output', l.id).no} от ${fdate(l.date)}`, sub: `осталось ${qty(l.left)} м³` })).filter(x => !t || norm(x.name).includes(t));
  return { total: rows.length, rows: rows.slice(0, limit) };
}
const sumOf = (k, x) => ['order', 'shipment', 'receipt', 'purchase', 'deal'].includes(k) ? money(x.total) : ['payin', 'payout', 'offset'].includes(k) ? money(x.sum) : ['return', 'advrep'].includes(k) ? money(x.total) : k === 'claim' ? optLabel(KINDS.claim.fields.what, x.what) : x.vol ? qty(x.vol) + ' м³' : '';
const SUB = {
  partner: (o, e, u) => { const s = can(u, 'payin') || can(u, 'order') ? e.settle(o.id) : null; return [o.bin, s && s.debt ? 'долг ' + money(s.debt) : s && s.adv ? 'аванс ' + money(s.adv) : null].filter(Boolean).join(' · '); },
  order: (o, e) => `${e.name('partner', o.partner)} · ${qty(o.vol)} м³ · ${optLabel(KINDS.order.fields.state, o.state)}`,
  shipment: (o, e) => `${e.name('partner', o.partner)} · ${qty(o.vol)} м³`, deal: (o, e) => `${e.name('partner', o.partner) || o.contact || ''} · ${optLabel(KINDS.deal.fields.stage, o.stage)}`,
  payin: (o, e) => `${e.name('partner', o.partner)} · ${money(o.sum)}`, payout: (o, e) => `${e.name('partner', o.partner) || e.name('employee', o.employee) || (o.staff?.length ? `Зарплата, ${o.staff.length} чел.` : o.tax ? taxName(o.tax) : e.name('article', o.article))} · ${money(o.sum)}`, purchase: (o, e) => e.name('partner', o.partner), receipt: (o, e) => `${e.name('partner', o.partner)} · ${money(o.total)}`,
  claim: (o, e) => `${e.name('partner', o.partner)} · ${optLabel(KINDS.claim.fields.what, o.what)}`, advrep: (o, e) => `${e.name('employee', o.employee)} · ${money(o.total)}`,
  contract: (o, e) => e.name('partner', o.partner), batch: o => `${qty(o.vol)} м³`, output: o => `${qty(o.vol)} м³`, load: (o, e) => e.name('equipment', o.eq), employee: o => o.post || '', vehicle: o => o.model || '', item: (o, e) => { if (o.type === 'service') return 'Услуга' + (o.price ? ' · ' + money(o.price) : ''); const st = e.stockNow().get(o.id); return `${optLabel(KINDS.item.fields.type, o.type)} · свободно ${qty(st?.free || 0)} ${o.unit || ''}`; },
};
Service.prototype.entry = function (x) {
  const e = this.eng, an = (acc, a) => (ACC[acc].dims.length ? ACC[acc].dims : []).map(d => d === 'wh' ? e.name('warehouse', a.wh) : d === 'order' ? (a.order ? 'заказ ' + (e.get('order', a.order)?.no || '') : '') : d === 'contract' ? (a.contract ? 'дог. ' + e.name('contract', a.contract) : '') : d === 'item' ? (a.item === 'deliv' ? 'Доставка' : a.item === 'disc' ? 'Скидка после отгрузки' : e.name('item', a.item)) : d === 'tax' ? taxName(a.tax) : e.name(d, a[d])).filter(Boolean).join(', ') || a.text || '';
  return { date: x.date, kind: x.kind, id: x.id, doc: x.kind === 'close' ? 'Закрытие месяца' : docTitle(x.kind, e.get(x.kind, x.id)), dr: x.dr, cr: x.cr, drName: ACC[x.dr].name, crName: ACC[x.cr].name, drAn: an(x.dr, x.a), crAn: an(x.cr, x.b), q: x.q, v: x.v, text: x.a.text || (x.a.article ? e.name('article', x.a.article) : '') };
};
