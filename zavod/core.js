// Ядро: форматирование, даты и все расчёты по заводу. Работает поверх глобального состояния S.
let S = null;          // всё состояние (настройки + коллекции)
let DATA_REV = 0;      // растёт при любом изменении данных — по нему сбрасывается кэш расчётов
let TODAY = isoDay(0);

// ---------- форматирование ----------
const NB = '\u00a0';
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtInt = (n) => Math.round(Number(n) || 0).toLocaleString('ru-RU');
const money = (n) => fmtInt(n) + NB + '₸';
const num = (n, d = 0) => (Number(n) || 0).toLocaleString('ru-RU', { maximumFractionDigits: d });
const mln = (n) => {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: a >= 1e8 ? 0 : 1 }) + NB + 'млн' + NB + '₸';
  if (a >= 1e3) return Math.round(n / 1e3).toLocaleString('ru-RU') + NB + 'тыс.' + NB + '₸';
  return money(n);
};
const pct = (x) => Math.round((Number(x) || 0) * 100) + '%';
const round1 = (x) => Math.round(x * 10) / 10;
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const plural = (n, one, few, many) => {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
};

// ---------- даты (локальные, без UTC) ----------
const parseISO = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1, 12); };
const addDays = (iso, n) => { const x = parseISO(iso); x.setDate(x.getDate() + n); return localISO(x); };
const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
const fmtDate = (iso) => { if (!iso) return '—'; const [, m, d] = iso.split('-'); return `${d}.${m}`; };
const fmtDay = (iso) => parseISO(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
const fmtDayW = (iso) => parseISO(iso).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' });
const monthName = (key) => parseISO(key + '-15').toLocaleDateString('ru-RU', { month: 'long' });
const monthShort = (key) => parseISO(key + '-15').toLocaleDateString('ru-RU', { month: 'short' }).replace('.', '');
const daysInMonth = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const relDay = (iso) => {
  const d = daysBetween(TODAY, iso);
  if (d === 0) return 'сегодня';
  if (d === 1) return 'завтра';
  if (d === -1) return 'вчера';
  return fmtDate(iso);
};
const nowTime = () => new Date().toTimeString().slice(0, 5);
const nowStamp = () => new Date().toISOString();
const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- справочники и статусы ----------
const STATUSES = {
  offer: { label: 'КП', long: 'КП отправлено', cls: 'gray' },
  contract: { label: 'Договор', long: 'Договор', cls: 'blue' },
  invoice: { label: 'Счёт', long: 'Счёт выставлен', cls: 'violet' },
  production: { label: 'В работе', long: 'В работе', cls: 'amber' },
  shipped: { label: 'Отгружено', long: 'Отгружено', cls: 'teal' },
};
const FLOW = ['offer', 'contract', 'invoice', 'production', 'shipped'];
const PAY_METHODS = ['Банк', 'Kaspi', 'Наличные'];

// ---------- индекс: суммы по журналам (кэшируется до следующего изменения) ----------
let IX = null, IX_REV = -1;
function ix() {
  if (IX && IX_REV === DATA_REV) return IX;
  const I = {
    client: {}, product: {}, material: {}, order: {}, employee: {},
    paid: {}, prodIn: {}, shipOut: {}, matIn: {}, matUse: {}, transit: {}, palletsOut: {}, palletsBack: {},
    adjProduct: {}, adjMaterial: {}, adjPallets: {}, cashIn: 0, cashOut: 0, cashAdj: 0, receiptsBy: {}, shipQty: {},
  };
  const add = (obj, k, v) => { obj[k] = (obj[k] || 0) + (Number(v) || 0); };
  S.clients.forEach((c) => (I.client[c.id] = c));
  S.products.forEach((p) => (I.product[p.id] = p));
  S.materials.forEach((m) => (I.material[m.id] = m));
  S.orders.forEach((o) => (I.order[o.id] = o));
  S.employees.forEach((e) => (I.employee[e.id] = e));
  // hist — записи до начала учёта: уже входят в остаток денег на начало (cash0)
  S.receipts.forEach((r) => { add(I.paid, r.orderId, r.amount); if (!r.hist) I.cashIn += Number(r.amount) || 0; (I.receiptsBy[r.orderId] ||= []).push(r); });
  S.shipments.forEach((s) => {
    add(I.shipOut, s.productId, s.qty);
    add(I.shipQty, s.orderId, s.qty);
    const o = I.order[s.orderId];
    if (o) add(I.palletsOut, o.clientId, s.pallets);
  });
  S.production.forEach((p) => {
    if (p.hist) return;
    add(I.prodIn, p.productId, p.qty);
    Object.entries(p.uses || {}).forEach(([k, v]) => add(I.matUse, k, v));
  });
  S.purchases.forEach((p) => {
    if (p.status === 'received') { if (!p.hist) add(I.matIn, p.materialId, p.qty); } else add(I.transit, p.materialId, p.qty);
  });
  S.returns.forEach((r) => { add(I.palletsBack, r.clientId, r.qty); add(I.matIn, S.settings.palletMaterial, r.qty); });
  S.adjustments.forEach((a) => {
    if (a.kind === 'product') add(I.adjProduct, a.ref, a.qty);
    else if (a.kind === 'material') add(I.adjMaterial, a.ref, a.qty);
    else if (a.kind === 'pallets') add(I.adjPallets, a.ref, a.qty);
    else if (a.kind === 'cash') I.cashAdj += Number(a.qty) || 0;
  });
  S.payments.forEach((p) => { if (p.status === 'paid' && !p.hist) I.cashOut += Number(p.amount) || 0; });
  IX = I; IX_REV = DATA_REV;
  return I;
}

const client = (id) => ix().client[id];
const product = (id) => ix().product[id];
const material = (id) => ix().material[id];
const order = (id) => ix().order[id];
const clientName = (id) => (client(id) ? client(id).name : 'Клиент удалён');
const productName = (id) => (product(id) ? product(id).name : 'Продукция удалена');
const unitOf = (id) => (product(id) ? product(id).unit : '');

// ---------- остатки, деньги, долги ----------
const productStock = (p) => (p.stock0 || 0) + (ix().prodIn[p.id] || 0) - (ix().shipOut[p.id] || 0) + (ix().adjProduct[p.id] || 0);
const materialStock = (m) => (m.stock0 || 0) + (ix().matIn[m.id] || 0) - (ix().matUse[m.id] || 0) + (ix().adjMaterial[m.id] || 0);
const inTransit = (m) => ix().transit[m.id] || 0;
const cashNow = () => (S.settings.cash0 || 0) + ix().cashIn - ix().cashOut + ix().cashAdj;
const clientPallets = (c) => (c.pallets0 || 0) + (ix().palletsOut[c.id] || 0) - (ix().palletsBack[c.id] || 0) + (ix().adjPallets[c.id] || 0);

const isShipped = (o) => o.status === 'shipped';
// сколько по заказу ещё не отгружено (с учётом частичных отгрузок)
const restQty = (o) => (isShipped(o) ? 0 : Math.max(0, (o.qty || 0) - (ix().shipQty[o.id] || 0)));
const goodsSum = (o) => (o.qty || 0) * (o.price || 0);
const palletSum = (o) => (o.palletCharge ? (o.pallets || 0) * (o.palletPrice ?? S.settings.palletDeposit) : 0);
const total = (o) => goodsSum(o) + palletSum(o) + (o.deliveryCost || 0);
const orderPaid = (o) => (o.paid0 || 0) + (ix().paid[o.id] || 0);
const toPay = (o) => Math.max(0, total(o) - orderPaid(o));
const debt = (o) => (isShipped(o) ? toPay(o) : 0);
const dueDate = (o) => addDays(o.delivery, client(o.clientId) ? client(o.clientId).terms || 0 : 0);
const overdueDays = (o) => (debt(o) > 0 ? Math.max(0, daysBetween(dueDate(o), TODAY)) : 0);
const payState = (o) => { const p = orderPaid(o), t = total(o); return p >= t - 0.5 ? 'paid' : p > 0 ? 'partial' : 'none'; };

// Себестоимость единицы: сырьё по рецептуре + прочие переменные затраты (энергия, газ)
function unitCost(p) {
  if (!p) return 0;
  let c = Number(p.extraCost) || 0;
  Object.entries(p.recipe || {}).forEach(([k, v]) => { const m = material(k); if (m) c += (Number(v) || 0) * (m.price || 0); });
  return c;
}
function costParts(p) {
  const parts = Object.entries(p.recipe || {}).map(([k, v]) => { const m = material(k); return { label: m ? m.name : k, value: m ? v * m.price : 0 }; })
    .filter((x) => x.value > 0);
  parts.push({ label: 'Энергия, газ и прочее', value: Number(p.extraCost) || 0 });
  return parts.sort((a, b) => b.value - a.value);
}

// Сколько поддонов, тонн и машин нужно под заказ
function loadPlan(productId, qty) {
  const p = product(productId);
  const s = S.settings;
  if (!p || !qty) return { pallets: 0, kg: 0, trucks: 0, perTruck: s.truckPallets };
  const pallets = Math.ceil(qty / (p.perPallet || 1) - 1e-9);
  const palletKg = (p.perPallet || 1) * (p.weight || 0) + s.palletKg;
  const perTruck = Math.max(1, Math.min(s.truckPallets, Math.floor((s.truckTons * 1000) / Math.max(1, palletKg))));
  return { pallets, kg: qty * (p.weight || 0) + pallets * s.palletKg, trucks: Math.ceil(pallets / perTruck), perTruck };
}
const deliveryPrice = (trucks, km) => (km > 0 ? trucks * (S.settings.deliveryBase + km * S.settings.deliveryPerKm) : 0);

// ---------- продажи ----------
const shippedBetween = (from, to) => S.orders.filter((o) => isShipped(o) && o.delivery >= from && o.delivery <= to);
const revenueBetween = (from, to) => shippedBetween(from, to).reduce((s, o) => s + goodsSum(o), 0);
const volumeOf = (orders) => orders.filter((o) => unitOf(o.productId) === 'м³').reduce((s, o) => s + o.qty, 0);

function monthStats(key = TODAY.slice(0, 7)) {
  const dim = daysInMonth(key);
  const current = key === TODAY.slice(0, 7);
  const dom = current ? Number(TODAY.slice(8)) : dim;
  const orders = shippedBetween(key + '-01', current ? TODAY : key + '-' + String(dim).padStart(2, '0'));
  const revenue = orders.reduce((s, o) => s + goodsSum(o), 0);
  const cost = orders.reduce((s, o) => s + unitCost(product(o.productId)) * o.qty, 0);
  const fixed = S.settings.fixedCosts * (dom / dim);
  const margin = revenue ? (revenue - cost) / revenue : 0.38;
  const forecast = current ? (revenue / Math.max(1, dom)) * dim : revenue;
  return {
    key, dim, dom, orders, revenue, cost, fixed, margin, forecast, volume: volumeOf(orders),
    profit: revenue - cost - fixed, forecastProfit: forecast * margin - S.settings.fixedCosts,
  };
}

// Накопленная выручка по дням месяца (для графика на главной)
function monthCurve(key = TODAY.slice(0, 7)) {
  const dim = daysInMonth(key);
  const byDay = new Array(dim + 1).fill(0);
  shippedBetween(key + '-01', key + '-' + String(dim).padStart(2, '0')).forEach((o) => { byDay[Number(o.delivery.slice(8))] += goodsSum(o); });
  const cum = [0];
  for (let d = 1; d <= dim; d++) cum[d] = cum[d - 1] + byDay[d];
  return { dim, byDay, cum };
}

function clientStats(c) {
  const os = S.orders.filter((o) => o.clientId === c.id);
  const shipped = os.filter(isShipped);
  const late = shipped.filter((o) => overdueDays(o) > 0);
  const yearAgo = addDays(TODAY, -365);
  const bought = shipped.filter((o) => o.delivery >= yearAgo).reduce((s, o) => s + goodsSum(o), 0);
  const d = shipped.reduce((s, o) => s + debt(o), 0);
  const lateSum = late.reduce((s, o) => s + debt(o), 0);
  const maxLate = late.reduce((m, o) => Math.max(m, overdueDays(o)), 0);
  const last = os.reduce((m, o) => (o.delivery > m ? o.delivery : m), '');
  const rating = lateSum > 0 ? (maxLate > 7 ? 'bad' : 'warn') : shipped.length ? 'good' : 'new';
  return { orders: os, shipped, bought, debt: d, lateSum, maxLate, last, rating, pallets: clientPallets(c), open: os.filter((o) => !isShipped(o)).length };
}
const RATING = { good: ['Платит в срок', 'teal'], warn: ['Задерживает', 'amber'], bad: ['Должник', 'red'], new: ['Новый', 'gray'] };
const clientOverdue = (cid) => S.orders.filter((o) => o.clientId === cid && overdueDays(o) > 0).reduce((s, o) => s + debt(o), 0);

// ---------- склад ----------
function dailyUse(m) {
  const from = addDays(TODAY, -14);
  const used = S.production.filter((p) => p.date > from && p.date <= TODAY).reduce((s, p) => s + ((p.uses || {})[m.id] || 0), 0);
  return used / 14;
}
function stockDays(m) { const u = dailyUse(m); return u > 0 ? Math.max(0, materialStock(m)) / u : Infinity; }
function salesPerDay(p) {
  const from = addDays(TODAY, -14);
  return S.orders.filter((o) => isShipped(o) && o.productId === p.id && o.delivery > from && o.delivery <= TODAY).reduce((s, o) => s + o.qty, 0) / 14;
}
const blocks = () => S.products.filter((p) => p.unit === 'м³');
const fgBlocksM3 = () => blocks().reduce((s, p) => s + Math.max(0, productStock(p)), 0);
const fmtDays = (d) => (d === Infinity ? 'нет расхода' : d >= 99 ? '99+ дн.' : num(d, d < 10 ? 1 : 0) + ' дн.');

function materialNeed(items) {
  const need = {};
  S.materials.forEach((m) => (need[m.id] = 0));
  items.forEach((it) => {
    const p = product(it.productId);
    if (!p) return;
    Object.entries(p.recipe || {}).forEach(([k, v]) => { need[k] = (need[k] || 0) + v * it.qty; });
  });
  return need;
}

// ---------- производство: что выпускать и график автоклавов ----------
function productionPlan(horizonDays = 3) {
  const s = S.settings;
  const left = {};
  S.products.forEach((p) => (left[p.id] = Math.max(0, productStock(p))));
  const orders = S.orders.filter((o) => !isShipped(o) && o.status !== 'offer' && product(o.productId) && o.delivery <= addDays(TODAY, horizonDays))
    .sort((a, b) => a.delivery.localeCompare(b.delivery) || a.created.localeCompare(b.created));
  const byProduct = {};
  const needs = [];
  orders.forEach((o) => {
    const q = restQty(o);
    const take = Math.min(left[o.productId], q);
    left[o.productId] -= take;
    const rest = round1(q - take);
    const row = (byProduct[o.productId] ||= { p: product(o.productId), demand: 0, make: 0, stock: Math.max(0, productStock(product(o.productId))) });
    row.demand += q;
    if (rest > 0) { row.make += rest; needs.push({ o, p: product(o.productId), qty: rest }); }
  });

  // массивы по продуктам в порядке самой ранней отгрузки
  const groups = [];
  needs.filter((n) => n.p.unit === 'м³').forEach((n) => {
    let g = groups.find((x) => x.p.id === n.p.id);
    if (!g) { g = { p: n.p, qty: 0, orders: [] }; groups.push(g); }
    g.qty += n.qty; g.orders.push(n);
  });
  const massifs = [];
  groups.forEach((g) => {
    const count = Math.ceil(g.qty / s.massifM3 - 1e-9);
    let covered = 0, oi = 0, need = 0;
    for (let i = 0; i < count; i++) {
      // какому заказу «принадлежит» массив — для проверки опозданий
      while (oi < g.orders.length && covered >= need + g.orders[oi].qty - 1e-9) { need += g.orders[oi].qty; oi++; }
      massifs.push({ p: g.p, o: (g.orders[Math.min(oi, g.orders.length - 1)] || {}).o });
      covered += s.massifM3;
    }
  });
  // срочные заказы — в первые загрузки, независимо от марки
  massifs.sort((a, b) => (a.o ? a.o.delivery : '').localeCompare(b.o ? b.o.delivery : ''));
  const orderMassifs = massifs.length;

  // Автоклав не гоняют полупустым: неполную загрузку и свободные циклы на 48 часов
  // заполняем продукцией на склад — той маркой, которой меньше всего дней продаж в запасе.
  const capacity48 = Math.floor(48 / s.cycleHours) * s.autoclaves;
  const target = s.stockDays ?? 20;
  // свободный остаток после всех заказов в работе, в том числе с отгрузкой позже горизонта
  const after = {};
  blocks().forEach((p) => (after[p.id] = left[p.id] || 0));
  S.orders.filter((o) => !isShipped(o) && o.status !== 'offer' && after[o.productId] != null && o.delivery > addDays(TODAY, horizonDays))
    .forEach((o) => (after[o.productId] -= restQty(o)));
  // приоритет: сначала марки, которых не хватает под заказы, потом — с наименьшим запасом в днях продаж
  const score = (p) => { const spd = salesPerDay(p); return after[p.id] < 0 ? -1e9 + after[p.id] : spd > 0 ? after[p.id] / spd : Infinity; };
  const rem = massifs.length % s.autoclaveLoad;
  if (rem && target > 0) {
    const p = massifs[massifs.length - 1].p;
    for (let i = rem; i < s.autoclaveLoad; i++) massifs.push({ p, stock: true });
    after[p.id] += (s.autoclaveLoad - rem) * s.massifM3;
  }
  let freeLoads = capacity48 - Math.ceil(massifs.length / s.autoclaveLoad);
  while (freeLoads > 0 && target > 0) {
    const pick = blocks().map((p) => ({ p, d: score(p) })).filter((x) => x.d < target).sort((a, b) => a.d - b.d)[0];
    if (!pick) break;
    for (let i = 0; i < s.autoclaveLoad; i++) massifs.push({ p: pick.p, stock: true });
    after[pick.p.id] += s.autoclaveLoad * s.massifM3;
    freeLoads--;
  }

  const start = new Date(); start.setMinutes(0, 0, 0); start.setHours(start.getHours() + 1);
  const t0 = start.getTime();
  const H = 3600e3;
  const free = Array.from({ length: Math.max(1, s.autoclaves) }, (_, i) => t0 + i * (s.cycleHours / Math.max(1, s.autoclaves)) * H);
  const loads = [];
  const readyAt = {};
  for (let i = 0; i < massifs.length; i += s.autoclaveLoad) {
    const chunk = massifs.slice(i, i + s.autoclaveLoad);
    let a = 0;
    free.forEach((t, k) => { if (t < free[a]) a = k; });
    const st = free[a], en = st + s.cycleHours * H;
    free[a] = en;
    chunk.forEach((m) => { if (m.o) readyAt[m.o.id] = Math.max(readyAt[m.o.id] || 0, en); });
    const late = chunk.filter((m) => m.o && en > deadline(m.o)).map((m) => m.o);
    const labels = [...new Set(chunk.map((m) => m.p.short))];
    const forStock = chunk.filter((m) => m.stock).length;
    const orderNums = [...new Set(chunk.filter((m) => m.o).map((m) => m.o.num))];
    loads.push({ autoclave: a, start: st, end: en, massifs: chunk.length, label: labels.join(' + '), late: [...new Set(late)], forStock, orders: orderNums, products: [...new Set(chunk.map((m) => m.p.id))] });
  }
  const glue = needs.filter((n) => n.p.unit !== 'м³');
  const lateOrders = [...new Set(loads.flatMap((l) => l.late))];
  // когда выйдет первая загрузка каждой марки — для заказов позже горизонта
  const firstEnd = {};
  loads.forEach((l) => l.products.forEach((id) => { if (!firstEnd[id] || l.end < firstEnd[id]) firstEnd[id] = l.end; }));
  // сколько выйдет каждой марки: под заказы и на склад
  const out = {};
  massifs.forEach((m) => { const r = (out[m.p.id] ||= { p: m.p, order: 0, stock: 0 }); r[m.stock ? 'stock' : 'order'] += s.massifM3; });
  const gross = Object.values(out).map((r) => ({ productId: r.p.id, qty: r.order + r.stock }));
  glue.forEach((n) => gross.push({ productId: n.p.id, qty: n.qty }));
  return {
    rows: Object.values(byProduct), needs, groups, glue, loads, t0, lateOrders, capacity48, readyAt, firstEnd, out: Object.values(out),
    makeM3: groups.reduce((x, g) => x + g.qty, 0), massifCount: orderMassifs, planM3: massifs.length * s.massifM3,
    stockM3: (massifs.length - orderMassifs) * s.massifM3, totalMassifs: massifs.length, stockDays: target,
    need: materialNeed(gross),
  };
}
// План на 3 дня пересчитывается только при изменении данных или в новый час
let PLAN3 = null, PLAN3_KEY = '';
function plan3() {
  const k = DATA_REV + '|' + TODAY + '|' + new Date().getHours();
  if (PLAN3_KEY !== k) { PLAN3 = productionPlan(3); PLAN3_KEY = k; }
  return PLAN3;
}
function deadline(o) { const d = parseISO(o.delivery); d.setHours(8, 0, 0, 0); return d.getTime(); }

// ---------- деньги ----------
function cashForecast(days = 14) {
  let bal = cashNow();
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(TODAY, i);
    let inflow = 0;
    S.orders.forEach((o) => {
      if (isShipped(o)) {
        const d = debt(o);
        if (!d) return;
        const due = dueDate(o);
        if (due === date || (i === 0 && due < TODAY)) inflow += d * (overdueDays(o) > 0 ? 0.3 : 0.85);
      } else if (o.status !== 'offer' && o.delivery === date) inflow += toPay(o) * 0.5;
    });
    const outflow = S.payments.filter((p) => p.status !== 'paid' && (p.date === date || (i === 0 && p.date < TODAY))).reduce((s, p) => s + p.amount, 0);
    bal += inflow - outflow;
    out.push({ date, inflow, outflow, balance: bal });
  }
  return out;
}

// ---------- зарплаты ----------
function payroll() {
  const key = TODAY.slice(0, 7);
  const m = monthStats(key);
  const workdays = 22;
  const passed = Math.max(1, Math.round((m.dom * workdays) / m.dim));
  const producedM3 = S.production.filter((p) => p.date.startsWith(key) && unitOf(p.productId) === 'м³').reduce((s, p) => s + p.qty, 0);
  return S.employees.map((e) => {
    const base = (e.base * passed) / workdays;
    let kpi = 0, note = 'оклад';
    if (e.kpi === 'sales') {
      const sales = m.orders.filter((o) => o.manager === e.name).reduce((s, o) => s + goodsSum(o), 0);
      kpi = sales * e.rate; note = `${num(e.rate * 100, 1)}% от продаж ${mln(sales)}`;
    } else if (e.kpi === 'volume') {
      kpi = producedM3 * e.rate; note = `${num(e.rate)} ₸ × ${num(producedM3)} м³ выпуска`;
    }
    const now = base + kpi;
    return { e, base, kpi, note, now, forecast: (now / m.dom) * m.dim };
  });
}

// ---------- задачи на сегодня ----------
function todayTasks() {
  const t = [];
  const late = S.orders.filter((o) => overdueDays(o) > 0);
  const byClient = {};
  late.forEach((o) => { (byClient[o.clientId] ||= { sum: 0, days: 0, n: 0 }); byClient[o.clientId].sum += debt(o); byClient[o.clientId].days = Math.max(byClient[o.clientId].days, overdueDays(o)); byClient[o.clientId].n++; });
  Object.entries(byClient).sort((a, b) => b[1].sum - a[1].sum).slice(0, 3).forEach(([cid, x]) => {
    t.push({ level: x.days > 14 ? 'red' : 'amber', icon: 'phone', text: `Напомнить об оплате: ${clientName(cid)}`, sub: `${money(x.sum)} · просрочка до ${x.days} дн.`, act: 'open-client', id: cid, label: 'Открыть' });
  });
  S.payments.filter((p) => p.status === 'planned' && daysBetween(TODAY, p.date) <= 2).forEach((p) => {
    t.push({ level: 'amber', icon: 'check', text: `Согласовать платёж: ${p.to}`, sub: `${money(p.amount)} · ${relDay(p.date)}`, act: 'approve', id: p.id, label: 'Согласовать' });
  });
  S.materials.forEach((m) => {
    const d = stockDays(m);
    if (d < 7 && !inTransit(m)) t.push({ level: d < 4 ? 'red' : 'amber', icon: 'box', text: `Заказать: ${m.name}`, sub: `осталось на ${fmtDays(d)}`, act: 'go', id: 'supply', label: 'Снабжение' });
  });
  S.purchases.filter((p) => p.status === 'ordered' && p.eta && p.eta <= TODAY).forEach((p) => {
    t.push({ level: 'amber', icon: 'truck', text: `Принять на склад: ${material(p.materialId) ? material(p.materialId).name : 'сырьё'}`, sub: `${num(p.qty)} ${material(p.materialId) ? material(p.materialId).unit : ''} · ожидалось ${relDay(p.eta)}`, act: 'receive-purchase', id: p.id, label: 'Принять' });
  });
  const tomorrow = addDays(TODAY, 1);
  S.orders.filter((o) => ['contract', 'invoice'].includes(o.status) && o.delivery <= tomorrow).forEach((o) => {
    t.push({ level: 'amber', icon: 'factory', text: `Передать в работу ${o.num}`, sub: `${clientName(o.clientId)} · отгрузка ${relDay(o.delivery)}`, act: 'to-work', id: o.id, label: 'В работу' });
  });
  const plan = plan3();
  if (plan.lateOrders.length) t.push({ level: 'red', icon: 'alert', text: `Не успеваем к сроку: ${plan.lateOrders.length} ${plural(plan.lateOrders.length, 'заказ', 'заказа', 'заказов')}`, sub: plan.lateOrders.map((o) => o.num).join(', '), act: 'go', id: 'production', label: 'План' });
  const unread = S.chats.filter((c) => c.unread > 0);
  if (unread.length) t.push({ level: 'amber', icon: 'chat', text: `Ответить в чатах: ${unread.length}`, sub: unread.map((c) => c.client.split(' — ')[0]).join(', '), act: 'go', id: 'chats', label: 'Чаты' });
  S.clients.forEach((c) => {
    const n = clientPallets(c);
    if (n >= 40) t.push({ level: 'gray', icon: 'pallet', text: `Вернуть поддоны: ${c.name}`, sub: `у клиента ${n} шт. · ${money(n * S.settings.palletDeposit)}`, act: 'open-client', id: c.id, label: 'Открыть' });
  });
  const order = { red: 0, amber: 1, gray: 2 };
  return t.sort((a, b) => order[a.level] - order[b.level]);
}
