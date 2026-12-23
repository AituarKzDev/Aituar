// Конструктор отчётов: любые показатели в любых разрезах. Источник → строки, колонки, отбор, показатели; щелчок по строке показывает документы.
import { r2, r3, sum, cmp, today, monthOf, monthStart, weekStart, quarterStart, addDays, weekday, fdate, fday, fmonth, fmonthSh, fquarter, DAYS_SH, fail } from './util.js';
import { KINDS, HOW, DEPTS, CLAIMS, CAUSES, SOLVES, docTitle, itemAcc } from './schema.js';
import { can, canReport, sees, ownOnly } from './rights.js';
import { OVER, HELD } from './pay.js';
import { period, headOf, mgrOf } from './kit.js';
import { claimCost } from './reports-ops.js';

const R = (label, ref, o) => ({ label, t: 'r', ref, ...o }), E = (label, opts, o) => ({ label, t: 'e', opts: Array.isArray(opts) ? opts : opts.opts, ...o }), S = (label, name, o) => ({ label, t: 's', name, ...o });
const M = (label, o) => ({ label, t: 'm', ...o }), N = (label, o) => ({ label, t: 'n', ...o }), U = (label, by, o) => ({ label, t: 'i', uniq: by || 'doc', ...o }), per = (label, a, b, o) => ({ label, t: 'm', uses: [a, b], calc: v => v[b] ? r2(v[a] / v[b]) : null, ...o }), pct = (label, a, b, o) => ({ label, t: 'p', uses: [a, b], calc: v => v[b] ? r2(v[a] / v[b] * 100) : null, ...o });
const F = (k, f) => KINDS[k].fields[f].opts, cost = { mask: 'cost' }, pay = { mask: 'salary' };

/** Разрезы по времени есть в каждом источнике. */
export const TIME = {
  month: { label: 'Месяц', of: monthOf, name: fmonth, sh: fmonthSh }, week: { label: 'Неделя', of: weekStart, name: k => `${fday(k)} — ${fday(addDays(k, 6))} ${k.slice(0, 4)}`, sh: fday }, day: { label: 'День', of: d => d, name: fdate, sh: fday },
  wday: { label: 'День недели', of: d => String(weekday(d)), name: k => ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'][k] ?? k, sh: k => DAYS_SH[k] }, quarter: { label: 'Квартал', of: d => quarterStart(d).slice(0, 7), name: k => fquarter(k + '-01'), sh: k => `${Math.ceil(Number(k.slice(5)) / 3)} кв. ${k.slice(2, 4)}` }, year: { label: 'Год', of: d => d.slice(0, 4), name: k => k + ' год', sh: k => k },
};
const who = (e, p) => { const x = e.get('partner', p); return { partner: p || null, head: p ? headOf(e, p) : null, form: x?.form || null, src: x?.source || null }; };
const PARTNER = { partner: R('Клиент', 'partner'), head: R('Группа компаний', 'partner'), form: E('Вид клиента', F('partner', 'form')), src: E('Откуда узнал о нас', F('partner', 'source')) };
const ITEM = { item: R('Номенклатура', 'item', { extra: { deliv: 'Доставка', disc: 'Скидка после отгрузки' } }), itype: E('Вид номенклатуры', F('item', 'type')) };
const seen = fn => { const m = new Map(); return k => { let v = m.get(k); if (v === undefined) m.set(k, v = fn(k)); return v; }; };

export const CUBES = {
  sales: {
    name: 'Продажи', about: 'Отгрузки за вычетом возвратов, без НДС', right: 'sales', def: { rows: ['partner'], meas: ['rev', 'vol', 'price'] },
    dims: { ...PARTNER, ...ITEM, manager: R('Менеджер', 'user'), how: E('Самовывоз или доставка', HOW), contract: R('Договор', 'contract'), order: R('Заказ', 'order') },
    meas: { rev: M('Выручка без НДС'), vol: N('Объём, м³'), price: per('Средняя цена 1 м³', 'revb', 'vol'), cogs: M('Себестоимость', cost), margin: M('Маржа', cost), mpct: pct('Маржа, %', 'margin', 'rev', cost), docs: U('Отгрузок и возвратов'), clients: U('Клиентов', 'partner') },
    rows(e) {
      const P = seen(p => who(e, p)), D = seen(k => { const [kind, id] = k.split(':'), o = e.get(kind, id); return { how: o?.how || e.get('order', o?.order)?.how || null, contract: o?.contract || null, order: o?.order || null, m: o ? mgrOf(e, o) : null }; }), T = seen(i => e.get('item', i)?.type || null), out = [];
      for (const x of e.ledger.entries) {
        const s = x.cr === '6010' ? 1 : x.dr === '6020' ? -1 : 0, c = x.dr === '7010' ? 1 : x.cr === '7010' ? -1 : 0; if (!s && !c) continue; const a = x.a, d = D(x.kind + ':' + x.id), base = { d: x.date, k: x.kind, i: x.id, ...P(a.partner), item: a.item, itype: a.item === 'deliv' || a.item === 'disc' ? 'service' : T(a.item), manager: a.mgr || d.m, how: d.how, contract: d.contract, order: d.order };
        out.push(s ? { ...base, rev: s * x.v, vol: s * (x.q || 0), revb: x.q ? s * x.v : 0, margin: s * x.v } : { ...base, cogs: c * x.v, margin: -c * x.v });
      }
      return out;
    },
  },
  orders: {
    name: 'Заказы', about: 'Что заказали клиенты, с НДС', right: 'portfolio', def: { rows: ['state'], meas: ['docs', 'vol', 'sum'] },
    dims: { ...PARTNER, ...ITEM, manager: R('Менеджер', 'user'), state: E('Состояние', F('order', 'state')), how: E('Самовывоз или доставка', HOW) },
    meas: { docs: U('Заказов'), vol: N('Объём, м³'), sum: M('Сумма с НДС'), check: { label: 'Средний заказ', t: 'm', uses: ['sum'], needs: 'docs', calc: (v, n) => n('docs') ? r2(v.sum / n('docs')) : null }, pal: { label: 'Поддонов', t: 'i' }, clients: U('Клиентов', 'partner') },
    rows(e) { return e.list('order').flatMap(o => { const b = { d: o.date, k: 'order', i: o.id, ...who(e, o.partner), manager: o.manager, state: o.state, how: o.how }; return [...o.lines.map(l => { const t = e.get('item', l.item)?.type; return { ...b, item: l.item, itype: t, vol: t === 'product' ? l.qty || 0 : 0, sum: l.sum || 0, pal: l.pal || 0 }; }), ...(o.deliv ? [{ ...b, item: 'deliv', itype: 'service', sum: o.deliv }] : [])]; }); },
  },
  deals: {
    name: 'Заявки', about: 'Обращения, источники, отказы', right: 'funnel', def: { rows: ['source'], meas: ['docs', 'won', 'conv', 'sum'] },
    dims: { source: E('Источник', F('deal', 'source')), stage: E('Этап', F('deal', 'stage')), lost: E('Причина отказа', F('deal', 'lost')), manager: R('Менеджер', 'user'), partner: R('Клиент', 'partner') },
    meas: { docs: U('Заявок'), won: { label: 'Стали заказом', t: 'i' }, lostn: { label: 'Отказов', t: 'i' }, conv: { label: 'Доходит до заказа, %', t: 'p', uses: ['won', 'lostn'], calc: v => v.won + v.lostn ? r2(v.won / (v.won + v.lostn) * 100) : null }, vol: N('Объём, м³'), sum: M('Сумма с НДС') },
    rows(e) { return e.list('deal').map(o => ({ d: o.date, k: 'deal', i: o.id, source: o.source || null, stage: o.stage, lost: o.stage === 'lost' ? o.lost || null : null, manager: o.manager, partner: o.partner, won: o.stage === 'won' ? 1 : 0, lostn: o.stage === 'lost' ? 1 : 0, vol: o.vol || 0, sum: o.total || 0 })); },
  },
  money: {
    name: 'Деньги', about: 'Поступления и платежи по всем счетам и кассам, с НДС', right: 'cash', def: { rows: ['article'], col: 'month', meas: ['net'] },
    dims: { dir: E('Пришло или ушло', [['in', 'Пришло'], ['out', 'Ушло']]), article: S('Статья', (e, k) => e.get('article', k)?.name || k), partner: R('Клиент или поставщик', 'partner'), account: R('Счёт или касса', 'account'), act: E('Раздел', KINDS.article.fields.act?.opts || []) },
    meas: { inn: M('Пришло'), out: M('Ушло'), net: M('Разница'), docs: U('Платежей') },
    rows(e) {
      const out = [], cash = a => a === '1010' || a === '1030', word = { 1210: 'Расчёты с покупателями', 3310: 'Расчёты с поставщиками', 3350: 'Зарплата', 3190: 'Налоги с зарплаты', 5510: 'Остатки на начало' };
      for (const x of e.ledger.entries) { const i = cash(x.dr), o = cash(x.cr); if (i === o || x.kind === 'opening') continue; const own = i ? x.a : x.b, art = x.a.article || x.b.article || e.article(i ? x.cr : x.dr) || word[i ? x.cr : x.dr] || 'Прочее'; out.push({ d: x.date, k: x.kind, i: x.id, dir: i ? 'in' : 'out', article: art, partner: x.a.partner || x.b.partner || null, account: own.account, act: e.get('article', art)?.act || 'oper', inn: i ? x.v : 0, out: o ? x.v : 0, net: i ? x.v : -x.v }); }
      return out;
    },
  },
  costs: {
    name: 'Расходы', about: 'Все затраты завода по статьям, без НДС', right: 'pnl', def: { rows: ['dept', 'article'], col: 'month', meas: ['sum'] },
    dims: { dept: E('Где потрачено', [['8110', 'Производство'], ['7110', 'Продажа и доставка'], ['7210', 'Управление'], ['7310', 'Проценты по кредитам'], ['7470', 'Прочие расходы и потери'], ['7710', 'Налог на прибыль']]), article: S('Статья', (e, k) => e.get('article', k)?.name || k), partner: R('Поставщик', 'partner'), kind: S('Документ', (e, k) => KINDS[k]?.one || (k === 'close' ? 'Закрытие месяца' : k)), item: R('Материал', 'item') },
    meas: { sum: M('Сумма без НДС', cost), docs: U('Документов') },
    rows(e) {
      const A = new Set(['8110', '7110', '7210', '7310', '7470', '7710']), out = [];
      for (const x of e.ledger.entries) { if (x.kind === 'opening') continue; for (const [acc, a, b, s] of [[x.dr, x.a, x.b, 1], [x.cr, x.b, x.a, -1]]) { if (!A.has(acc) || (acc === '8110' && s < 0)) continue; out.push({ d: x.date, k: x.kind, i: x.id, dept: acc, article: a.article || a.text || 'Прочее', partner: (s > 0 && x.cr === '3310' ? b.partner : null) || null, kind: x.kind, item: b.item || a.item || null, sum: s * x.v }); } }
      return out;
    },
  },
  buys: {
    name: 'Закупки', about: 'Сырьё, товары и услуги от поставщиков', right: 'suppliers', def: { rows: ['partner', 'item'], meas: ['sum', 'qty', 'price'] },
    dims: { partner: R('Поставщик', 'partner'), item: S('Товар или услуга', (e, k) => e.get('item', k)?.name || e.get('article', k)?.name || k), itype: E('Вид номенклатуры', F('item', 'type')), wh: R('Склад', 'warehouse'), contract: R('Договор', 'contract') },
    meas: { sum: M('Сумма с НДС'), net: M('Сумма без НДС'), qty: N('Количество'), price: per('Средняя цена с НДС', 'sumq', 'qty'), docs: U('Поступлений') },
    rows(e) { return e.list('receipt', o => o.posted).flatMap(o => { const b = { d: o.date, k: 'receipt', i: o.id, partner: o.partner, wh: o.wh, contract: o.contract }, k = 1 + (o.vat || 0) / 100; return [...o.lines.map(l => ({ ...b, item: l.item, itype: e.get('item', l.item)?.type, qty: l.qty || 0, sum: l.sum || 0, sumq: l.sum || 0, net: (l.sum || 0) / k })), ...o.serv.map(l => ({ ...b, item: l.article, itype: 'service', sum: l.sum || 0, net: (l.sum || 0) / k }))]; }); },
  },
  output: {
    name: 'Выпуск', about: 'Что выпустили: I сорт, II сорт, бой', right: 'output', def: { rows: ['item'], col: 'month', meas: ['q1'] },
    dims: { item: R('Продукция', 'item'), shift: E('Смена', F('output', 'shift')), who: R('Кто сдал', 'employee'), wh: R('Склад', 'warehouse') },
    meas: { all: N('Годных всего, м³'), q1: N('I сорт, м³'), q2: N('II сорт, м³'), bad: N('Бой, м³'), bpct: { label: 'Бой, %', t: 'p', uses: ['bad', 'all'], calc: v => v.all + v.bad ? r2(v.bad / (v.all + v.bad) * 100) : null }, p2: pct('II сорт, %', 'q2', 'all'), pal: { label: 'Поддонов', t: 'i' }, docs: U('Выпусков') },
    rows(e) { return e.list('output', o => o.posted).flatMap(o => o.lines.map(l => ({ d: o.date, k: 'output', i: o.id, item: l.item, shift: o.shift, who: o.who, wh: o.wh, q1: l.q1 || 0, q2: l.q2 || 0, all: (l.q1 || 0) + (l.q2 || 0), bad: l.bad || 0, pal: l.pal || 0 }))); },
  },
  mats: {
    name: 'Расход сырья', about: 'Норма и факт по каждому материалу', right: 'materials', def: { rows: ['item'], meas: ['norm', 'fact', 'dpct', 'v'] },
    dims: { item: R('Материал', 'item'), kind: S('Где израсходовано', (e, k) => KINDS[k]?.one || k), shift: E('Смена', F('batch', 'shift')), who: R('Мастер смены', 'employee') },
    meas: { norm: N('По норме'), fact: N('По факту'), diff: N('Перерасход'), dpct: pct('Отклонение, %', 'diff', 'norm'), v: M('Стоимость факта', cost), docs: U('Документов') },
    rows(e) {
      const out = [], doc = seen(k => { const [a, b] = k.split(':'), o = e.get(a, b); return { shift: o?.shift || null, who: o?.master || o?.who || null }; });
      for (const kind of ['batch', 'output']) for (const o of e.list(kind, o => o.posted)) for (const l of o.mats || []) { const n = kind === 'batch' ? l.norm || 0 : l._norm || l.fact || 0; out.push({ d: o.date, k: kind, i: o.id, item: l.item, kind, ...doc(kind + ':' + o.id), norm: n, fact: l.fact || 0, diff: (l.fact || 0) - n }); }
      for (const x of e.ledger.entries) if (x.dr === '8110' && x.cr === '1310' && (x.kind === 'batch' || x.kind === 'output')) out.push({ d: x.date, k: x.kind, i: x.id, item: x.b.item, kind: x.kind, ...doc(x.kind + ':' + x.id), v: x.v }); return out;
    },
  },
  stock: {
    name: 'Движение по складу', about: 'Приход и расход по каждой позиции', right: 'moves', def: { rows: ['itype', 'item'], meas: ['inn', 'out', 'net'] },
    dims: { ...ITEM, wh: R('Склад', 'warehouse'), kind: S('Документ', (e, k) => KINDS[k]?.one || k), partner: R('Клиент или поставщик', 'partner') },
    meas: { inn: N('Приход'), out: N('Расход'), net: N('Изменение'), vin: M('Приход, ₸', cost), vout: M('Расход, ₸', cost), docs: U('Документов') },
    rows(e) {
      const st = a => a === '1310' || a === '1320' || a === '1330', T = seen(i => e.get('item', i)?.type || null), out = [];
      for (const x of e.ledger.entries) { if (!x.q) continue; const f = (a, b, s) => out.push({ d: x.date, k: x.kind, i: x.id, item: a.item, itype: T(a.item), wh: a.wh, kind: x.kind, partner: b.partner || a.partner || null, inn: s > 0 ? x.q : 0, out: s < 0 ? x.q : 0, net: s * x.q, vin: s > 0 ? x.v : 0, vout: s < 0 ? x.v : 0 }); if (st(x.dr) && x.a.item) f(x.a, x.b, 1); if (st(x.cr) && x.b.item) f(x.b, x.a, -1); }
      return out;
    },
  },
  downs: {
    name: 'Простои', about: 'Что стояло, сколько и почему', right: 'autoclaves', def: { rows: ['why'], meas: ['hours', 'docs'] },
    dims: { eq: R('Оборудование', 'equipment'), why: E('Причина', F('downtime', 'why')), who: R('Кто записал', 'employee') }, meas: { hours: N('Часов'), docs: U('Случаев') },
    rows: e => e.list('downtime').map(o => ({ d: o.date, k: 'downtime', i: o.id, eq: o.eq, why: o.why, who: o.who, hours: (o.mins || 0) / 60 })),
  },
  claims: {
    name: 'Рекламации', about: 'Жалобы клиентов, причины и цена вопроса', right: 'claims', def: { rows: ['what'], meas: ['docs', 'qty'] },
    dims: { what: E('На что жалуются', CLAIMS), cause: E('Где случилось', CAUSES), solve: E('Решение', SOLVES), state: E('Состояние', F('claim', 'state')), ...PARTNER, item: R('Товар', 'item'), who: R('Кто занимался', 'user') },
    meas: { docs: U('Рекламаций'), qty: N('Плохих блоков'), cost: M('Обошлось без НДС', cost), clients: U('Клиентов', 'partner') },
    rows: e => e.list('claim').map(o => ({ d: o.date, k: 'claim', i: o.id, ...who(e, o.partner), what: o.what, cause: o.cause || null, solve: o.solve || null, state: o.state, item: o.item || null, who: o.who || null, qty: o.qty || 0, cost: claimCost(e, o) })),
  },
  trips: {
    name: 'Рейсы', about: 'Машины с доставкой: сколько взяли с клиента и заплатили перевозчику, без НДС', right: 'trips', def: { rows: ['carrier'], meas: ['docs', 'vol', 'inn', 'out', 'left'] },
    dims: { carrier: R('Перевозчик', 'partner'), car: S('Машина', (e, k) => k), driver: S('Водитель', (e, k) => k), partner: R('Клиент', 'partner'), manager: R('Менеджер', 'user') },
    meas: { docs: U('Рейсов'), vol: N('Увезли, м³'), inn: M('Взяли с клиентов'), out: M('Заплатили за рейсы'), left: M('Разница'), per: per('Рейс на 1 м³', 'out', 'vol') },
    rows: e => e.list('shipment', o => o.posted && (o.how === 'deliv' || o.trip)).map(o => { const n = (v, vat) => vat ? (v || 0) / (1 + vat / 100) : v || 0, inn = n(o.deliv, o.vat), out = n(o.trip, o.tripVat ? o.vat : 0); return { d: o.date, k: 'shipment', i: o.id, carrier: o.carrier || null, car: o.car || null, driver: o.driver || null, partner: o.partner, manager: mgrOf(e, o), vol: o.vol || 0, inn, out, left: inn - out }; }),
  },
  pay: {
    name: 'Зарплата', about: 'Начислено, налоги и выплаты по людям', right: 'payroll', need: 'salary', def: { rows: ['dept', 'employee'], meas: ['gross', 'held', 'net', 'over'] },
    dims: { employee: R('Сотрудник', 'employee'), dept: E('Подразделение', DEPTS), post: S('Должность', (e, k) => k) },
    meas: { gross: M('Начислено', pay), base: M('Оклад и смены', pay), bonus: M('Премия', pay), vac: M('Отпускные', pay), sick: M('Больничные', pay), held: M('Налоги из зарплаты', pay), net: M('На руки', pay), over: M('Налоги завода сверху', pay), full: M('Обошлось заводу', pay), days: N('Отработано смен'), people: U('Сотрудников', 'employee') },
    rows(e) { return e.list('salary', o => o.posted).flatMap(o => o.lines.map(l => { const em = e.get('employee', l.employee), held = sum(HELD, k => l[k] || 0), over = o.mode === 'flat' ? (l.gross || 0) * (o.tax || 0) / 100 : sum(OVER, k => l[k] || 0); return { d: o.date, k: 'salary', i: o.id, employee: l.employee, dept: em?.dept || null, post: em?.post || null, gross: l.gross || 0, base: l.base || 0, bonus: l.bonus || 0, vac: l.vac || 0, sick: l.sick || 0, held, net: l.sum || 0, over, full: (l.gross || 0) + over, days: l.days || 0 }; })); },
  },
};
/** Готовые примеры, чтобы не начинать с пустого листа. */
export const SAMPLES = [
  ['Продажи по месяцам и продукции', { src: 'sales', rows: ['item'], col: 'month', meas: ['vol'], filt: { itype: ['product'] } }], ['Маржа по менеджерам', { src: 'sales', rows: ['manager', 'partner'], meas: ['rev', 'margin', 'mpct', 'clients'] }], ['Частные клиенты и компании', { src: 'sales', rows: ['form'], col: 'month', meas: ['rev'] }],
  ['Расходы по статьям и месяцам', { src: 'costs', rows: ['dept', 'article'], col: 'month', meas: ['sum'] }], ['Кому и сколько заплатили', { src: 'money', rows: ['partner', 'article'], meas: ['out', 'docs'], filt: { dir: ['out'] } }], ['Поступления по дням недели', { src: 'money', rows: ['wday'], meas: ['inn', 'docs'], filt: { dir: ['in'] } }],
  ['Цены поставщиков по месяцам', { src: 'buys', rows: ['item', 'partner'], col: 'month', meas: ['price'], filt: { itype: ['material'] } }], ['Бой и II сорт по сменам', { src: 'output', rows: ['shift', 'item'], meas: ['all', 'bpct', 'p2'] }], ['Перерасход сырья по мастерам', { src: 'mats', rows: ['who', 'item'], meas: ['norm', 'fact', 'dpct'], filt: { kind: ['batch'] } }],
  ['Простои по оборудованию и причинам', { src: 'downs', rows: ['eq', 'why'], meas: ['hours', 'docs'] }], ['Откуда приходят заказы', { src: 'deals', rows: ['source', 'manager'], meas: ['docs', 'won', 'conv', 'sum'] }], ['Зарплата по подразделениям', { src: 'pay', rows: ['dept', 'employee'], col: 'month', meas: ['full'] }],
];

export const allowed = (user, src) => { const C = Object.hasOwn(CUBES, src) ? CUBES[src] : null; return !!C && canReport(user, C.right) && (!C.need || sees(user, C.need)) && !(ownOnly(user) && C.dims.partner && !C.dims.manager); };
const dimOf = (C, k) => Object.hasOwn(TIME, k) ? { ...TIME[k], t: 't' } : Object.hasOwn(C.dims, k) ? C.dims[k] : null;
/** Привести настройки к допустимым: лишнее и закрытое правами убирается. */
export function tidy(spec, user) {
  const src = spec?.src || Object.keys(CUBES).find(k => allowed(user, k)); if (!allowed(user, src)) fail('Нет доступа к этим данным', { code: 'rights' }); const C = CUBES[src], ok = k => typeof k === 'string' && !!dimOf(C, k), ms = [...new Set([].concat(spec?.meas || C.def.meas))].filter(k => Object.hasOwn(C.meas, k) && sees(user, C.meas[k].mask)).slice(0, 8);
  const rows = [...new Set([].concat(spec?.rows || C.def.rows))].filter(ok).slice(0, 3), col = ok(spec?.col) && !rows.includes(spec.col) ? spec.col : null, filt = {}; for (const [k, v] of Object.entries(spec?.filt || {})) if (ok(k) && [].concat(v).length) filt[k] = [].concat(v).slice(0, 200).map(String);
  const meas = ms.length ? ms : Object.keys(C.meas).filter(k => sees(user, C.meas[k].mask)).slice(0, 1), sort = spec?.sort && (spec.sort.by === 'name' || meas.includes(spec.sort.by)) ? { by: spec.sort.by, dir: spec.sort.dir === 1 ? 1 : -1 } : null;
  return { src, rows: rows.length ? rows : ['month'], col, meas, filt, sort, top: [10, 20, 50].includes(Number(spec?.top)) ? Number(spec.top) : 0, period: spec?.period || (spec?.from && spec?.to ? undefined : 'year'), ...(spec?.from && spec?.to ? { from: spec.from, to: spec.to } : {}) };
}
/** Что можно выбрать этому человеку — для экрана настроек. */
export const menuOf = user => Object.keys(CUBES).filter(k => allowed(user, k)).map(k => { const C = CUBES[k]; return { id: k, name: C.name, about: C.about, dims: [...Object.entries(C.dims), ...Object.entries(TIME)].map(([id, x]) => ({ id, name: x.label, time: id in TIME })), meas: Object.entries(C.meas).filter(([, x]) => sees(user, x.mask)).map(([id, x]) => ({ id, name: x.label })) }; });

const key = (dim, id, f) => String((Object.hasOwn(TIME, id) ? dim.of(f.d) : f[id]) ?? '');
const label = (e, dim, k, sh) => k === '' ? 'Не указано' : dim.t === 't' ? (sh && dim.sh ? dim.sh(k) : dim.name(k)) : dim.t === 'r' ? dim.extra?.[k] || (KINDS[dim.ref].type === 'doc' ? (e.get(dim.ref, k) ? docTitle(dim.ref, e.get(dim.ref, k)) : '—') : e.name(dim.ref, k) || '—') : dim.t === 'e' ? dim.opts.find(x => x[0] === k)?.[1] || k : dim.name(e, k);
function take(e, s, user, path = []) {
  const C = CUBES[s.src], pr = period(s, 'year'), want = Object.entries(s.filt).map(([k, v]) => [dimOf(C, k), k, new Set(v)]), at = path.map(([k, v]) => [dimOf(C, k), k, new Set([].concat(v))]), all = e.memo('cube.' + s.src, () => C.rows(e));
  const mine = ownOnly(user) && C.dims.manager; // чужих клиентов эта роль не видит и в сводных отчётах
  return all.filter(f => (!mine || f.manager === user.id) && f.d >= pr.from && f.d <= pr.to && want.every(([d, k, v]) => v.has(key(d, k, f))) && at.every(([d, k, v]) => v.has(key(d, k, f))));
}
/** Какие поля складывать и что считать по штукам для выбранных показателей. */
function plan(C, meas) { const sums = new Set(), uniq = new Map(); const need = m => { const x = C.meas[m]; if (x.uniq) uniq.set(m, x.uniq); else if (x.uses) { x.uses.forEach(u => sums.add(u)); if (x.needs) need(x.needs); } else sums.add(m); }; meas.forEach(need); return { sums: [...sums], uniq: [...uniq] }; }
const cell = P => ({ v: Object.fromEntries(P.sums.map(k => [k, 0])), u: Object.fromEntries(P.uniq.map(([m]) => [m, new Set()])), n: 0 });
const add = (c, f, P) => { c.n++; for (const k of P.sums) if (f[k]) c.v[k] += f[k]; for (const [m, by] of P.uniq) { const id = by === 'doc' ? f.k + ':' + f.i : f[by]; if (id) c.u[m].add(id); } };
const join = (a, b) => { a.n += b.n; for (const k in b.v) a.v[k] += b.v[k]; for (const m in b.u) for (const x of b.u[m]) a.u[m].add(x); return a; };
const read = (C, c, m) => { if (!c?.n) return null; const x = C.meas[m]; if (x.uniq) return c.u[m].size || null; const v = x.calc ? x.calc(c.v, k => c.u[k]?.size || 0) : c.v[m]; return v == null ? null : x.t === 'n' ? r3(v) : r2(v); };

export function runCube(e, spec, user) {
  const s = tidy(spec, user), C = CUBES[s.src], P = plan(C, s.meas), facts = take(e, s, user), dims = s.rows.map(k => dimOf(C, k)), cd = s.col && dimOf(C, s.col), m0 = s.meas[0], node = k => ({ k, kids: new Map(), all: cell(P), by: new Map() }), root = node(''), names = new Map(), nm = (d, id, k, sh) => { const q = `${id}\u0000${k}\u0000${sh ? 1 : ''}`; let v = names.get(q); if (v === undefined) names.set(q, v = label(e, d, k, sh)); return v; };
  for (const f of facts) {
    const c = cd ? key(cd, s.col, f) : null, put = n => { add(n.all, f, P); if (c !== null) { let x = n.by.get(c); if (!x) n.by.set(c, x = cell(P)); add(x, f, P); } }; let n = root; put(n);
    for (let i = 0; i < dims.length; i++) { const k = key(dims[i], s.rows[i], f); let x = n.kids.get(k); if (!x) n.kids.set(k, x = node(k)); n = x; put(n); }
  }
  // порядок: время — по порядку, остальное — по первому показателю; сортировку можно задать щелчком по заголовку
  const val = (n, m = m0) => read(C, n.all, m) ?? -Infinity, order = (n, i) => { const d = dims[i], a = [...n.kids.values()], by = s.sort?.by, dir = s.sort?.dir || -1; return a.sort(by === 'name' || (!by && d.t === 't') ? (x, y) => (by ? dir : 1) * (d.t === 't' ? cmp(x.k, y.k) : cmp(nm(d, s.rows[i], x.k), nm(d, s.rows[i], y.k))) : (x, y) => (by ? dir : -1) * (val(x, by || m0) - val(y, by || m0)) || cmp(x.k, y.k)); };
  let first = order(root, 0), rest = null; if (s.top && first.length > s.top + 1) { const tail = first.slice(s.top); rest = node('\u0001'); rest.keys = tail.map(n => n.k); for (const n of tail) { join(rest.all, n.all); for (const [c, x] of n.by) { const y = rest.by.get(c) || rest.by.set(c, cell(P)).get(c); join(y, x); } } first = [...first.slice(0, s.top), rest]; }
  let cols = cd ? [...root.by.keys()] : [], cut = 0; if (cd) { cols = cd.t === 't' ? cols.sort(cmp) : cols.sort((a, b) => (read(C, root.by.get(b), m0) ?? 0) - (read(C, root.by.get(a), m0) ?? 0)); if (cols.length > 40) { cut = cols.length - 40; cols = cd.t === 't' ? cols.slice(-40) : cols.slice(0, 40); } }
  const one = s.meas.length === 1, T = [{ name: 'name', label: dims.map(d => d.label).join(' → '), t: 's', sort: 'name' }]; cols.forEach((c, j) => s.meas.forEach((m, i) => T.push({ name: `c${j}m${i}`, label: nm(cd, s.col, c, true) + (one ? '' : ': ' + C.meas[m].label), t: C.meas[m].t }))); s.meas.forEach((m, i) => T.push({ name: 'm' + i, label: cd ? (one ? 'Всего' : 'Всего: ' + C.meas[m].label) : C.meas[m].label, t: C.meas[m].t, sort: m }));
  const line = n => { const r = {}; cols.forEach((c, j) => s.meas.forEach((m, i) => { r[`c${j}m${i}`] = read(C, n.by.get(c), m); })); s.meas.forEach((m, i) => { r['m' + i] = read(C, n.all, m); }); return r; }, rows = [], last = dims.length - 1;
  const walk = (list, i, path) => { for (const n of list) { if (rows.length >= 5000) return; const here = [...path, [s.rows[i], n.keys || n.k]]; rows.push({ name: n === rest ? `Прочие (${rest.keys.length})` : nm(dims[i], s.rows[i], n.k), ...line(n), _lvl: i, _bold: i < last, _path: here }); if (i < last && n !== rest) walk(order(n, i + 1), i + 1, here); } }; walk(first, 0, []);
  const total = line(root), fmt = C.meas[m0].t, blocks = [{ type: 'kpi', items: s.meas.slice(0, 6).map((m, i) => ({ label: C.meas[m].label, v: total['m' + i] ?? 0, t: C.meas[m].t })) }];
  const additive = !C.meas[m0].calc && !C.meas[m0].uniq, x0 = dims[0].t === 't' && s.rows[0] !== 'wday', num = c => read(C, c, m0) || 0, ck = x => x.length; let ch = null;
  if (x0 && first.length > 1) { const keys = first, few = cd ? cols.slice(0, 5) : [], more = cd ? cols.slice(5) : []; ch = { type: 'chart', title: C.meas[m0].label + (cd ? ': ' + cd.label.toLowerCase() : '') + ' — ' + dims[0].label.toLowerCase(), x: keys.map(n => nm(dims[0], s.rows[0], n.k, true)), fmt, ...(cd && additive ? { kind: 'stack', series: [...few.map(c => ({ name: nm(cd, s.col, c, true), data: keys.map(n => num(n.by.get(c))) })), ...(more.length ? [{ name: 'Прочие', data: keys.map(n => r3(sum(more, c => num(n.by.get(c))))) }] : [])] } : { series: [{ name: C.meas[m0].label, data: keys.map(n => num(n.all)) }] }) }; }
  else if (cd?.t === 't' && s.col !== 'wday' && cols.length > 1) { const lead = first.filter(n => n !== rest).slice().sort((a, b) => num(b.all) - num(a.all)), few = lead.slice(0, 5), more = [...lead.slice(5), ...(rest ? [rest] : [])]; ch = { type: 'chart', title: `${C.meas[m0].label} по ${{ month: 'месяцам', week: 'неделям', day: 'дням', quarter: 'кварталам', year: 'годам' }[s.col]}`, x: cols.map(c => nm(cd, s.col, c, true)), fmt, ...(additive && few.every(n => cols.every(c => num(n.by.get(c)) >= 0)) ? { kind: 'stack', series: [...few.map(n => ({ name: nm(dims[0], s.rows[0], n.k), data: cols.map(c => num(n.by.get(c))) })), ...(more.length ? [{ name: 'Прочие', data: cols.map(c => r3(sum(more, n => num(n.by.get(c))))) }] : [])] } : { series: [{ name: C.meas[m0].label, data: cols.map(c => num(root.by.get(c))) }] }) }; }
  else if (ck(first) > 1) { const a = first.filter(n => n !== rest).slice(0, 12); ch = { type: 'chart', kind: 'rows', title: C.meas[m0].label + (first.length > 12 ? ': первые 12' : ''), x: a.map(n => nm(dims[0], s.rows[0], n.k)), fmt, series: [{ name: C.meas[m0].label, data: a.map(n => num(n.all)) }] }; }
  if (ch) blocks.push(ch); blocks.push({ type: 'table', title: 'Таблица', cols: T, rows, sums: total, sort: s.sort, tree: dims.length > 1, note: cut ? `Показаны не все колонки: ещё ${cut}. Возьмите период короче или группировку крупнее.` : rows.length >= 5000 ? 'Показаны первые 5 000 строк.' : null });
  return { spec: s, blocks, facts: facts.length };
}
/** Значения разреза — для отбора. */
export function cubeVals(e, { spec, dim }, user) {
  const s = tidy({ ...spec, filt: Object.fromEntries(Object.entries(spec?.filt || {}).filter(([k]) => k !== dim)) }, user), C = CUBES[s.src], d = dimOf(C, dim); if (!d) fail('Нет такого разреза'); const n = new Map();
  for (const f of take(e, s, user)) { const k = key(d, dim, f); n.set(k, (n.get(k) || 0) + 1); } return { rows: [...n].map(([k, c]) => ({ id: k, name: label(e, d, k), n: c })).sort((a, b) => d.t === 't' ? cmp(a.id, b.id) : a.id === '' ? 1 : b.id === '' ? -1 : cmp(a.name, b.name)).slice(0, 1000) };
}
/** Из каких документов сложилась строка. */
export function cubeDocs(e, { spec, path }, user) {
  const s = tidy(spec, user), C = CUBES[s.src], P = plan(C, s.meas), m = new Map(), at = (path || []).filter(([k]) => dimOf(C, k)); for (const f of take(e, s, user, at)) { const k = f.k + ':' + f.i; let x = m.get(k); if (!x) m.set(k, x = { d: f.d, k: f.k, i: f.i, c: cell(P) }); add(x.c, f, P); }
  const ms = s.meas.filter(x => !C.meas[x].uniq), all = [...m.values()].sort((a, b) => cmp(b.d, a.d)), rows = all.slice(0, 500).map(x => { const o = e.get(x.k, x.i), p = o?.partner && e.name('partner', o.partner); return { name: o ? docTitle(x.k, o) : x.k === 'close' ? 'Закрытие месяца ' + fmonth(x.i) : '—', date: x.d, who: p || (o?.employee && can(user, 'employee') ? e.name('employee', o.employee) : '') || '', ...Object.fromEntries(ms.map((q, i) => ['m' + i, read(C, x.c, q)])), _open: o && can(user, x.k) ? { kind: x.k, id: x.i } : null }; });
  return { title: at.map(([k, v]) => Array.isArray(v) ? 'Прочие' : label(e, dimOf(C, k), String(v))).join(' → ') || 'Всё', total: all.length, cols: [{ name: 'name', label: 'Документ', t: 's' }, { name: 'date', label: 'Дата', t: 'd' }, { name: 'who', label: 'С кем', t: 's' }, ...ms.map((q, i) => ({ name: 'm' + i, label: C.meas[q].label, t: C.meas[q].t }))], rows };
}
