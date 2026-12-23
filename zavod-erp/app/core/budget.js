// Бюджет завода на год: строки, подсчёт по месяцам, факт по тем же строкам и прогноз на конец года. Все суммы без НДС.
import { r2, r3, sum, today, monthOf, monthEnd, addMonths, MONTHS_GEN, UserError } from './util.js';

export const MM = Array.from({ length: 12 }, (_, i) => 'm' + (i + 1));
export const SECTIONS = [['sale', 'Продажи'], ['prod', 'Производство'], ['sell', 'Продажа и доставка'], ['admin', 'Управление, проценты и потери'], ['res', 'Итог'], ['inv', 'Вложения в завод']];
/** Счёт статьи → раздел бюджета. */
const WHERE = { 8110: 'prod', 7110: 'sell', 7210: 'admin', 7470: 'admin', 7310: 'admin', 7710: 'res', 6280: 'sale', 2410: 'inv' };
const DEPT = { 8110: 'prod', 7110: 'sell', 7210: 'admin' };
/** Строки, которые есть всегда. calc — считает программа; per — показатель на единицу: [что, на что]; good: 1 — больше лучше, −1 — меньше лучше; cost — это расход. */
const BASE = [
  { key: 'vol', sec: 'sale', name: 'Продажи, м³', t: 'n', good: 1 }, { key: 'price', sec: 'sale', name: 'Средняя цена 1 м³', t: 'm', per: ['rev', 'vol'], good: 1 },
  { key: 'rev', sec: 'sale', name: 'Выручка за блоки', t: 'm', calc: 1, good: 1 }, { key: 'more', sec: 'sale', name: 'Доставка, клей и прочая выручка', t: 'm', good: 1, plus: 1 },
  { key: 'made', sec: 'prod', name: 'Выпуск, м³', t: 'n', good: 1 }, { key: 'mat1', sec: 'prod', name: 'Сырьё и упаковка на 1 м³', t: 'm', per: ['mat', 'made'], good: -1 },
  { key: 'mat', sec: 'prod', name: 'Сырьё и упаковка', t: 'm', calc: 1, good: -1 },
];
const TAIL = {
  prod: [['pay.prod', 'Зарплата цехов с налогами'], ['dep.prod', 'Износ оборудования']],
  sell: [['pay.sell', 'Зарплата продаж и отгрузки с налогами'], ['dep.sell', 'Износ машин'], ['goods', 'Закупка товаров для перепродажи']],
  admin: [['pay.admin', 'Зарплата управления с налогами'], ['dep.admin', 'Износ прочего имущества']],
};
const RES = [
  { key: 'exp', sec: 'res', name: 'Все расходы', t: 'm', calc: 1, good: -1 }, { key: 'stock', sec: 'res', name: 'Осело в запасах на складе', t: 'm', calc: 1, good: 0 },
  { key: 'profit', sec: 'res', name: 'Прибыль до налога', t: 'm', calc: 1, good: 1, bold: 1 }, null,
  { key: 'net', sec: 'res', name: 'Чистая прибыль', t: 'm', calc: 1, good: 1, bold: 1 }, { key: 'marg', sec: 'res', name: 'Рентабельность, %', t: 'p', calc: 1, good: 1 },
];
/** Все строки бюджета по порядку. arts — справочник статей. */
export function budgetLines(arts = []) {
  const of = sec => arts.filter(a => !a.off && !a._del && WHERE[a.acc] === sec).map(a => ({ key: a.id, sec, name: a.name, t: 'm', art: 1, acc: a.acc, ...(sec === 'sale' ? { good: 1, plus: 1 } : { good: sec === 'inv' ? 0 : -1, cost: sec === 'inv' ? 0 : 1 }) }));
  const tail = sec => (TAIL[sec] || []).map(([key, name]) => ({ key, sec, name, t: 'm', good: -1, cost: 1 }));
  return [...BASE.filter(x => x.sec === 'sale'), ...of('sale'), ...BASE.filter(x => x.sec === 'prod'), ...of('prod'), ...tail('prod'), ...of('sell'), ...tail('sell'), ...of('admin'), ...tail('admin'), ...RES.flatMap(x => x || of('res')), ...of('inv')];
}
export const lineName = (arts, key) => budgetLines(arts).find(x => x.key === key)?.name || 'строка';

/** Досчитать месяц: выручку, сырьё, расходы, запасы, прибыль. unit — средняя стоимость 1 м³ на случай месяца без выпуска. */
export function solve(v, L, unit = 0) {
  const n = k => v[k] || 0, all = sec => sum(L, x => x.sec === sec && x.cost ? n(x.key) : 0);
  v.rev = r2(n('vol') * n('price')); v.mat = r2(n('made') * n('mat1')); const prod = v.mat + all('prod');
  v.exp = r2(prod + all('sell') + all('admin')); v.stock = r2((n('made') - n('vol')) * (n('made') ? prod / n('made') : unit)); return finish(v, L);
}
/** Прибыль и рентабельность из уже известных выручки, расходов и запасов. */
function finish(v, L) {
  const n = k => v[k] || 0, inc = n('rev') + sum(L, x => x.plus ? n(x.key) : 0);
  v.profit = r2(inc - n('exp') + n('stock')); v.net = r2(v.profit - sum(L, x => x.sec === 'res' && x.cost ? n(x.key) : 0)); v.marg = inc ? r2(v.net / inc * 100) : 0; return v;
}
/** Сложить месяцы: суммы складываются, показатели «на 1 м³» считаются заново. */
export function total(list, L) {
  const v = {}; for (const x of L) if (!x.per && x.key !== 'marg') v[x.key] = (x.t === 'n' ? r3 : r2)(sum(list, m => m[x.key] || 0));
  for (const x of L) if (x.per) v[x.key] = v[x.per[1]] ? r2((v[x.per[0]] || 0) / v[x.per[1]]) : 0;
  const net = v.net; finish(v, L); v.net = net; return v;
}
/** Двенадцать месяцев документа, посчитанные до прибыли. */
export function monthsOfPlan(o, L) {
  const by = new Map((o.rows || []).map(x => [x.key, x])), raw = MM.map(m => Object.fromEntries(L.filter(x => !x.calc).map(x => [x.key, by.get(x.key)?.[m] || 0])));
  const made = sum(raw, v => v.made), unit = made ? sum(raw, v => v.made * v.mat1 + sum(L, x => x.sec === 'prod' && x.cost ? v[x.key] : 0)) / made : 0; return raw.map(v => solve(v, L, unit));
}

/** Основной бюджет года: помеченный «основным», иначе последний. */
export const budgetOf = (eng, year) => { const a = eng.list('budget', x => x.year === String(year)); return a.find(x => x.main) || a.at(-1) || null; };
/** План продаж или выпуска на месяц: из бюджета, а если его нет — одно число из настроек завода. */
export function planM3(eng, m, what = 'vol') { const b = budgetOf(eng, m.slice(0, 4)), x = b?.rows.find(r => r.key === what); return x?.[MM[Number(m.slice(5)) - 1]] || (what === 'made' ? eng.org?.planOut : eng.org?.planM3) || 0; }

/** Факт по строкам бюджета: Map(месяц → значения). */
export function facts(eng) {
  return eng.memo('budget.facts', () => {
    const L = budgetLines(eng.list('article')), loss = eng.article('7470'), fix = eng.list('article', a => a.acc === '8110' && /ремонт/i.test(a.name))[0]?.id || eng.article('8110'), out = new Map(), at = d => out.get(monthOf(d)) || out.set(monthOf(d), {}).get(monthOf(d)), kinds = new Map(eng.list('item').map(i => [i.id, i.type]));
    const put = (d, k, v) => { const m = at(d); m[k] = (m[k] || 0) + v; };
    for (const x of eng.ledger.entries) {
      if (x.kind === 'opening') continue; const sale = x.cr === '6010' ? 1 : x.dr === '6020' ? -1 : 0;
      if (sale) { if (kinds.get(x.a.item) === 'product') { put(x.date, 'rev', sale * x.v); if (x.q) put(x.date, 'vol', sale * x.q); } else put(x.date, 'more', sale * x.v); }
      for (const [acc, a, s] of [[x.dr, x.a, 1], [x.cr, x.b, -1]]) {
        if (acc === '6280') { put(x.date, a.article || eng.article('6280') || 'more', -s * x.v); continue; }
        if (acc === '7010') { if (x.cr === '1330' || x.dr === '1330') put(x.date, 'goods', s * x.v); else put(x.date, 'cogs', s * x.v); continue; } if (acc === '7011') { put(x.date, 'cogs', s * x.v); continue; }
        if (acc === '2410') { if (s > 0 && x.cr !== '2420' && x.cr !== '5510') put(x.date, a.article || eng.article('2410'), x.v); continue; }
        if (acc === '8110' && s < 0) continue; if (!WHERE[acc]) continue; const d = DEPT[acc] || 'admin', t = a.text;
        const k = a.article || (x.cr === '3350' || x.cr === '3190' || x.dr === '3350' || x.dr === '3190' ? 'pay.' + d : x.cr === '2420' ? 'dep.' + d : acc === '8110' ? (x.kind === 'repair' ? fix : 'mat') : acc === '7470' ? loss : null) || `${acc}:${t || ''}`;
        put(x.date, k, s * x.v); if (acc === '8110') put(x.date, 'spent', x.v);
      }
    }
    for (const o of eng.list('output', o => o.posted)) put(o.date, 'made', (o.vol || 0) + (o.vol2 || 0));
    const known = new Set(L.map(x => x.key));
    for (const v of out.values()) {
      for (const k of Object.keys(v)) if (/^\d{4}:/.test(k) || (!known.has(k) && !['cogs', 'spent'].includes(k))) { const other = loss || 'pay.admin'; v[other] = (v[other] || 0) + v[k]; delete v[k]; }
      v.price = v.vol ? r2(v.rev / v.vol) : 0; v.mat1 = v.made ? r2((v.mat || 0) / v.made) : 0; v.exp = r2(sum(L, x => x.cost && x.sec !== 'res' ? v[x.key] || 0 : 0) + (v.mat || 0)); v.stock = r2((v.spent || 0) - (v.cogs || 0)); for (const x of L) if (!x.per && v[x.key]) v[x.key] = (x.t === 'n' ? r3 : r2)(v[x.key]); finish(v, L);
    }
    return out;
  });
}
/** Месяц, с которого в программе есть обычные документы (не остатки). */
export const firstMonth = eng => [...facts(eng).keys()].sort()[0] || null;

/** Черновик бюджета по прошлому: тот же месяц год назад, а если его нет — средний месяц. Рост объёма и цен — из полей документа. */
export function fillBudget(eng, o) {
  const cur = monthOf(today()), F = facts(eng), done = [...F.keys()].filter(m => m < cur).sort().slice(-12), L = budgetLines(eng.list('article')); if (!done.length) throw new UserError('Пока не по чему считать: в программе ещё нет ни одного полного месяца работы');
  const g = 1 + (o.grow || 0) / 100, p = 1 + (o.infl || 0) / 100, avg = total(done.map(m => F.get(m)), L), n = done.length, had = new Map((o.rows || []).map(x => [x.key, x]));
  // с объёмом растут сырьё, энергия, вода, доставка и закупка товаров; аренда, зарплата и износ — нет
  const byVol = x => x.key === 'goods' || x.key === 'more' || (x.art && (x.acc === '7110' ? /достав|перевоз/i : /электр|газ|вода|пар|топлив/i).test(x.name)), nice = v => { const s = v >= 1e6 ? 1e4 : v >= 1e5 ? 1e3 : v >= 1e3 ? 100 : 10; return Math.round(v / s) * s; };
  o.rows = L.filter(x => !x.calc).map(x => {
    const row = { ...(had.get(x.key) || {}), key: x.key };
    MM.forEach((k, i) => { const m = F.get(done.find(d => d.slice(5) === String(i + 1).padStart(2, '0')) || ''); let v = x.per ? (m?.[x.key] || avg[x.key] || 0) : x.sec === 'inv' ? 0 : m && !x.key.startsWith('dep.') ? m[x.key] || 0 : (avg[x.key] || 0) / n; if (x.t === 'n') v *= g; else if (x.key.startsWith('dep.')) v *= 1; else v *= p * (byVol(x) ? g : 1); row[k] = Math.abs(v) < 0.5 ? null : nice(Math.max(0, v)); });
    return row;
  }).filter(x => MM.some(m => x[m]));
  return o;
}

/** План, факт и прогноз: период from–to внутри года. Прогноз: прошедшие месяцы — факт, текущий — большее из плана и факта, будущие — план. */
export function planFact(eng, year, from, to) {
  const doc = budgetOf(eng, year); if (!doc) return null; const L = budgetLines(eng.list('article')), F = facts(eng), P = monthsOfPlan(doc, L), cur = monthOf(today()), months = MM.map((_, i) => `${year}-${String(i + 1).padStart(2, '0')}`), first = firstMonth(eng) || cur;
  const had = m => P[Number(m.slice(5)) - 1], start = [from, first].sort().at(-1), span = months.filter(m => m >= start && m <= to), fact = m => F.get(m) || {}, zero = L.map(x => x.key);
  const guess = m => { if (m < cur) return m < first ? had(m) : fact(m); if (m > cur) return had(m); const a = fact(m), b = had(m), v = {}; for (const k of zero) v[k] = Math.max(a[k] || 0, b[k] || 0); v.price = b.price || a.price; v.mat1 = b.mat1 || a.mat1; const s = b.stock; solve(v, L); v.stock = s; return finish(v, L); };
  return { doc, L, months, span, start, first, plan: total(span.map(had), L), fact: total(span.map(fact), L), year: total(P, L), guess: total(months.map(guess), L), byMonth: months.map(m => ({ m, plan: had(m), fact: m <= cur ? F.get(m) || null : null })), late: start > from ? `Учёт в программе идёт с ${MONTHS_GEN[Number(start.slice(5)) - 1]} ${year} года, поэтому сравнение начинается с этого месяца.` : '' };
}
export const lastDay = m => monthEnd(m + '-01'), nextYear = () => { const t = today(); return String(Number(t.slice(0, 4)) + (Number(t.slice(5, 7)) >= 11 ? 1 : 0)); }, prevMonth = () => addMonths(monthOf(today()), -1);
