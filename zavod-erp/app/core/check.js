// Проверка учёта: программа сама ищет ошибки и пропуски, как «Экспресс-проверка ведения учёта» в 1С.
// Каждая проверка возвращает строки {text, sub, v, open}; пустой список — всё хорошо.
import { r2, r3, sum, by, cmp, today, addDays, addMonths, diffDays, monthOf, monthStart, monthEnd, quarterStart, fdate, fmonth, money, qty, digits, phoneKey, orgKey } from './util.js';
import { KINDS, docTitle, itemAcc } from './schema.js';
import { recipeOf } from './rules.js';
import { sees } from './rights.js';
import { kpi, table, C } from './kit.js';
import { vatIssues, usesEsf } from './reports-tax.js';
import { payDue } from './reports-pay.js';
import { payRates, taxName, yearBefore } from './pay.js';

const BAD = 'bad', WARN = 'warn', INFO = 'info';
const doc = (kind, o, sub, v) => ({ text: docTitle(kind, o), sub, v, open: { kind, id: o.id } });
const money0 = v => money(Math.round(v));

/** Разовый проход по проводкам: всё, что нужно сразу нескольким проверкам. */
const scan = e => e.memo('checkscan', () => {
  const run = new Map(), low = new Map(), free = new Map(); let sales = 0;
  const cash = (id, v, x) => { const s = r2((run.get(id) || 0) + v); run.set(id, s); const d = low.get(id) || { days: new Map() }; d.days.set(x.date, s); low.set(id, d); };
  const L = e.ledger.ensure();
  for (const x of L.entries) {
    if (x.dr === '1010' || x.dr === '1030') cash(x.a.account, x.v, x); if (x.cr === '1010' || x.cr === '1030') cash(x.b.account, -x.v, x);
    if (x.dr === '7010') { sales++; if (x.q && !x.v) { const k = x.kind + ':' + x.id; if (!free.has(k)) free.set(k, x); } }
  }
  return { low, free, sales };
});

export const CHECKS = [
  { id: 'balance', level: BAD, title: 'Баланс не сходится', why: 'Сумма всех счетов должна быть равна нулю. Если вы видите это сообщение — покажите его тому, кто обслуживает программу.', run(e) { let s = 0; for (const [, x] of e.ledger.ensure().bal) s += x[0]; return Math.abs(s) >= 1 ? [{ text: 'Расхождение', v: r2(s), open: { report: 'balance' } }] : []; } },
  { id: 'neg', level: BAD, title: 'Склад уходил в минус', why: 'Списали больше, чем было. Обычно забыли провести приход, выпуск или перемещение — либо дата прихода позже даты расхода.', run(e) {
    return e.ledger.ensure().neg.map(x => ({ text: `${e.name('item', x.item)} — ${e.name('warehouse', x.wh) || 'склад не указан'}`, sub: `${docTitle(x.kind, e.get(x.kind, x.id))}: не хватило ${qty(-x.left)}`, open: { kind: x.kind, id: x.id } }));
  } },
  { id: 'cash', level: BAD, title: 'Минус в кассе или на счёте', why: 'Денег не может стать меньше нуля. Проверьте, все ли поступления внесены и на тот ли счёт.', run(e) {
    const r = []; for (const [id, { days }] of scan(e).low) { const bad = [...days].filter(([, v]) => v < -0.5); if (bad.length) { const m = bad.reduce((a, b) => b[1] < a[1] ? b : a); r.push({ text: e.name('account', id) || 'Счёт не указан', sub: `впервые ${fdate(bad[0][0])}, хуже всего ${fdate(m[0])}`, v: m[1], open: { kind: 'account', id } }); } } return r;
  } },
  { id: 'opening', level: WARN, title: 'Не введены начальные остатки', why: 'Без остатков неверны склад, долги и прибыль. Заполните документ «Ввод остатков» — таблицы можно загрузить из Excel.', run(e) { return e.openingDate() || !e.pm.size ? [] : [{ text: 'Документ «Ввод начальных остатков» не проведён', open: { list: 'opening' } }]; } },
  { id: 'draft', level: WARN, title: 'Документы не проведены', why: 'Записаны, но в учёт не попали. Проведите или пометьте на удаление.', run(e) {
    const r = [], lim = addDays(today(), -2);
    for (const [k, K] of Object.entries(KINDS)) if (K.posts && k !== 'payout') for (const o of e.all(k)) if (!o._del && !o.posted && o.date < lim && !(k === 'shipment' && o.state === 'cancel') && !(k === 'repair' && o.state === 'plan')) r.push({ ...doc(k, o, K.many, o.total ?? o.sum), date: o.date });
    return r.sort((a, b) => cmp(a.date, b.date));
  } },
  { id: 'cross', level: WARN, title: 'У клиента и долг, и аванс', why: 'Оплата легла на один договор, а отгрузка — на другой. Перенесите её документом «Корректировка расчётов», иначе программа покажет просрочку, которой нет.', run(e) {
    return e.list('partner').map(p => [p, e.settle(p.id)]).filter(([, s]) => s.debt > 1 && s.adv > 1).map(([p, s]) => ({ text: p.name, sub: `долг ${money0(s.debt)}, аванс ${money0(s.adv)}`, v: Math.min(s.debt, s.adv), open: { kind: 'partner', id: p.id } })).sort((a, b) => b.v - a.v);
  } },
  { id: 'payin', level: WARN, title: 'Оплата без договора', why: 'У клиента несколько договоров, а в платеже ни договор, ни заказ не указаны — непонятно, какой долг закрывать.', run(e) {
    const r = [], from = addMonths(monthOf(today()), -3) + '-01';
    for (const o of e.all('payin')) if (o.posted && !o._del && o.date >= from && o.partner && !o.contract && !o.order && !o.lines.length && e.get('article', o.article)?.acc === '1210' && e.linked('partner', o.partner, 'contract').filter(c => !c.closed && c.side !== 'buy').length > 1) r.push(doc('payin', o, e.name('partner', o.partner), o.sum));
    return r;
  } },
  { id: 'dupes', level: WARN, title: 'Похожие контрагенты', why: 'Один и тот же клиент заведён несколько раз — долги и продажи разъезжаются по карточкам. Откройте «Объединение дублей».', run(e) { return dupGroups(e).map(g => ({ text: g.list.map(x => x.name).join(' = '), sub: g.why, open: { page: 's-dupes' } })); } },
  { id: 'nobin', level: WARN, title: 'Юрлица без БИН', why: 'Без БИН нельзя выписать счёт-фактуру, а дубли не находятся.', run(e) {
    const from = addDays(today(), -180);
    return e.list('partner', p => p.form !== 'fl' && !p.bin && [...e.linked('partner', p.id, 'shipment'), ...e.linked('partner', p.id, 'receipt')].some(x => x.posted && x.date >= from)).map(p => ({ text: p.name, open: { kind: 'partner', id: p.id } }));
  } },
  { id: 'price0', level: WARN, title: 'Отгружено без цены', why: 'В строке отгрузки цена ноль — выручка и долг занижены.', run(e) { return e.list('shipment', o => o.posted && !o.claim && o.lines.some(l => !l.price)).map(o => doc('shipment', o, e.name('partner', o.partner))); } },
  { id: 'cost0', level: WARN, title: 'Продано с нулевой себестоимостью', why: 'Товар списан, а его цена прихода неизвестна: прибыль завышена. Проверьте остатки, поступление или рецептуру.', run(e) { return [...scan(e).free.values()].map(x => ({ ...doc(x.kind, e.get(x.kind, x.id), e.name('item', x.a.item)) })); } },
  { id: 'recipe', level: WARN, title: 'Продукция без рецептуры', why: 'Программа не знает, сколько сырья уходит, и не спишет его.', run(e) { return e.list('item', i => i.type === 'product' && i.grade !== '2' && !i.off && !recipeOf(e, i)).map(i => ({ text: i.name, open: { kind: 'item', id: i.id } })); } },
  { id: 'wip', level: WARN, title: 'Залито, но не выпущено', why: 'Заливок больше, чем выпуска, за последние дни. Проверьте, все ли выпуски и бой внесены.', run(e) {
    const w = e.ledger.ensure().wip, from = addDays(today(), -4), fresh = sum(e.list('batch', b => b.posted && b.date >= from), b => b.vol), left = r3(w.q - fresh);
    return left > 1 ? [{ text: `Старше четырёх дней: ${qty(left)} м³`, sub: `всего в производстве ${qty(w.q)} м³`, v: w.q ? r2(w.v / w.q * left) : 0, open: { list: 'output' } }] : [];
  } },
  { id: 'asset', level: WARN, title: 'Основные средства не совпадают с покупками', why: 'Куплено оборудование — заведите карточку основного средства. Есть карточка без покупки — внесите поступление или поправьте дату ввода.', run(e) {
    const v = e.ledger.ensure().bal.get('2410|')?.[0] || 0; return Math.abs(v) < 1 ? [] : [{ text: v > 0 ? 'Куплено, но карточки нет' : 'Карточка есть, а покупки нет', v, open: { list: 'asset' } }];
  } },
  { id: 'vat', level: WARN, title: 'НДС: не хватает реквизитов', why: 'В этом квартале есть документы без БИН, без документа поставщика или без ЭСФ.', run(e) {
    const from = quarterStart(addDays(today(), -20)), r = [];
    for (const k of ['receipt', 'shipment']) { const esf = usesEsf(e, k); for (const o of e.all(k)) if (o.posted && !o._del && o.date >= from) { const why = vatIssues(e, k, o, esf); if (why.length) r.push(doc(k, o, `${e.name('partner', o.partner)}: ${why.join(', ')}`, o.vatSum)); } }
    return r;
  } },
  { id: 'pallets', level: WARN, title: 'Поддонов вернули больше, чем взяли', why: 'У клиента минус по поддонам: забыли отгрузку или не ввели остаток.', run(e) { return [...e.ledger.balBy('1351', 'partner')].filter(([, x]) => x.q < -0.5).map(([id, x]) => ({ text: e.name('partner', id), sub: `${qty(x.q)} шт`, open: { kind: 'partner', id } })); } },
  { id: 'contract', level: WARN, title: 'Договор закончился, а работа идёт', why: 'Срок договора прошёл, но по нему есть заказ в работе. Продлите или заключите новый.', run(e) { return e.list('contract', c => !c.closed && c.till && c.till < today() && e.linked('contract', c.id, 'order').some(o => o.state === 'work')).map(c => ({ text: `${docTitle('contract', c)} — ${e.name('partner', c.partner)}`, sub: `действовал до ${fdate(c.till)}`, open: { kind: 'contract', id: c.id } })); } },
  { id: 'cert', level: WARN, title: 'Сертификат соответствия', why: 'Номер сертификата печатается в паспорте качества. Впишите новый в настройках завода.', run(e) { const o = e.org || {}; return o.cert && o.certTill && o.certTill < addDays(today(), 30) ? [{ text: o.cert, sub: o.certTill < today() ? `закончился ${fdate(o.certTill)}` : `закончится ${fdate(o.certTill)}`, open: { kind: 'org', id: 'main' } }] : []; } },
  { id: 'salary', level: WARN, secret: 'salary', title: 'Зарплата не начислена', why: 'За прошлый месяц нет документа «Начисление зарплаты»: себестоимость и прибыль неполные.', run(e) {
    const m = addMonths(monthOf(today()), -1), op = e.openingDate(); if ((op && monthOf(op) > m) || !e.list('employee', x => x.rate && !x.fired).length || !e.list('salary', o => o.posted).length) return [];
    return e.list('salary', o => o.posted && monthOf(o.date) === m).length ? [] : [{ text: fmonth(m), open: { list: 'salary' } }];
  } },
  { id: 'rates', level: WARN, secret: 'salary', title: 'Нет ставок налогов на новый год', why: 'МРП, минимальную зарплату и ставки государство меняет каждый год. Впишите их в настройках завода, в таблице «Налоги с зарплаты по годам», — до этого зарплата считается по прошлогодним.', run(e) {
    if (!e.list('employee', x => x.rate && !x.fired).length) return []; const t = today(), y = Number(t.slice(0, 4)); return [y, ...(t.slice(5, 7) === '12' ? [y + 1] : [])].map(k => payRates(e.org, k + '-06-30')).filter(R => !R.known).map(R => ({ text: `${R.year} год`, sub: `взяты ставки за ${R.from} год`, open: { kind: 'org', id: 'main' } }));
  } },
  { id: 'paytax', level: WARN, secret: 'salary', title: 'Налоги с зарплаты просрочены', why: 'Срок — 25 число следующего месяца, дальше начисляют пеню. Если уже заплатили, внесите платёж и укажите в нём вид налога.', run(e) { return payDue(e).filter(x => x.till < today()).map(x => ({ text: `${taxName(x.tax)} за ${fmonth(x.m)}`, sub: `срок был ${fdate(x.till)}`, v: x.left, open: { report: 'payroll' } })); } },
  { id: 'payrecalc', level: WARN, secret: 'salary', title: 'Подоходный налог посчитан по старым данным', why: 'После проведения ведомости поменяли зарплату за более ранний месяц того же года. Откройте ведомость и сохраните её ещё раз — налог с начала года пересчитается.', run(e) {
    const y = today().slice(0, 4) - 1 + '-12-31'; return e.list('salary', o => o.posted && o.mode !== 'flat' && o.date > y && o.lines.some(x => { const b = yearBefore(e, o, x.employee); return Math.abs(b.yt - (x.yt || 0)) > 1 || Math.abs(b.ys - (x.ys || 0)) > 1; })).map(o => doc('salary', o, fmonth(o.date)));
  } },
  { id: 'overpaid', level: WARN, secret: 'salary', title: 'Выплатили больше, чем начислили', why: 'Аванс выдан, а зарплата ещё не начислена, или сумма ошибочна.', run(e) { return [...e.ledger.balBy('3350', 'employee')].filter(([, x]) => x.v > 1).map(([id, x]) => ({ text: e.name('employee', id) || 'Сотрудник не указан', v: x.v, open: id ? { kind: 'employee', id } : { list: 'payout' } })); } },
  { id: 'late', level: INFO, title: 'Заказы просрочены больше месяца', why: 'Держат резерв и план производства. Отгрузите, перенесите срок или закройте.', run(e) { const lim = addDays(today(), -30); return e.list('order', o => o.state === 'work' && o.ship < lim).map(o => doc('order', o, `${e.name('partner', o.partner)}: срок был ${fdate(o.ship)}, осталось ${qty(e.shipped(o.id).left)} м³`, o.total)); } },
  { id: 'terms', level: INFO, title: 'Отсрочка без лимита', why: 'Клиент может набрать любой долг — программа его не остановит.', run(e) { return e.list('partner', p => p.terms === 'defer' && !p.limit && e.settle(p.id).debt > 0).map(p => ({ text: p.name, sub: 'долг сейчас', v: e.settle(p.id).debt, open: { kind: 'partner', id: p.id } })); } },
  { id: 'price', level: INFO, title: 'Продукция без цены', why: 'Нет ни в прайс-листе, ни в карточке — в заказе будет ноль.', run(e) { const pl = e.prices[0]; return e.list('item', i => i.type === 'product' && !i.off && !i.price && !pl?.lines.some(l => l.item === i.id && l.p0)).map(i => ({ text: i.name, open: { kind: 'item', id: i.id } })); } },
];

/** Группы похожих контрагентов: общий БИН, телефон или название. */
export function dupGroups(e) {
  return e.memo('dupgroups', () => {
    const all = e.list('partner'), root = new Map(), why = new Map(); const find = x => { while (root.get(x) && root.get(x) !== x) x = root.get(x); return x; };
    const join = (key, label) => { for (const [k, list] of by(all.filter(p => key(p)), key)) if (k && list.length > 1) { const a = find(list[0].id); for (const p of list) { const b = find(p.id); root.set(b, a); } (why.get(a) || why.set(a, new Set()).get(a)).add(label); } };
    join(p => digits(p.bin), 'один БИН'); join(p => phoneKey(p.phone), 'один телефон'); join(p => { const k = orgKey(p.name); return k.length > 2 ? k : ''; }, 'одно название');
    const g = new Map(); for (const p of all) { const r = root.has(p.id) ? find(p.id) : null; if (r) (g.get(r) || g.set(r, []).get(r)).push(p); }
    const reasons = r => { const s = new Set(); for (const [k, v] of why) if (find(k) === r) for (const x of v) s.add(x); return [...s].join(', '); };
    return [...g].filter(([, l]) => l.length > 1 && !l.every(p => p.uniq)).map(([r, list]) => ({ why: reasons(r), list: list.sort((a, b) => (e.back.get('partner:' + b.id)?.size || 0) - (e.back.get('partner:' + a.id)?.size || 0)) }));
  });
}

/** Прогнать все проверки. Результат — по одной строке на проверку. */
export const runChecks = e => e.memo('checks', () => { e.ledger.ensure(); return CHECKS.map(c => ({ ...c, rows: c.run(e) })); });

export const checkReport = {
  title: 'Проверка учёта', about: 'Программа сама ищет ошибки и пропуски: минусы, непроведённые документы, оплаты не на тот договор, дубли, забытые реквизиты.',
  params: [],
  run(e, p, user) {
    const all = runChecks(e).filter(c => sees(user, c.secret)), found = all.filter(c => c.rows.length), n = l => sum(found.filter(c => c.level === l), c => c.rows.length), rank = { bad: 0, warn: 1, info: 2 };
    found.sort((a, b) => rank[a.level] - rank[b.level]);
    return { params: this.params, blocks: [
      { type: 'kpi', items: [kpi('Ошибки: исправить сейчас', n(BAD), 'i', { tone: n(BAD) ? 'bad' : 'ok' }), kpi('Стоит проверить', n(WARN), 'i', { tone: n(WARN) ? 'warn' : 'ok' }), kpi('На заметку', n(INFO), 'i'), kpi('Проверок без замечаний', all.length - found.length, 'i', { tone: 'ok', sub: `из ${all.length}` })] },
      ...found.map(c => table(c.title, [C.s('text', 'Что'), C.s('sub', 'Подробности'), ...(c.rows.some(r => r.v != null) ? [C.m('v', 'Сумма')] : [])], c.rows.slice(0, 300).map(r => ({ ...r, _open: r.open, _tone: c.level === INFO ? null : c.level })), { note: c.why })),
      table('Без замечаний', [C.s('text', 'Проверка')], all.filter(c => !c.rows.length).map(c => ({ text: PASS[c.id] || c.title }))),
    ] };
  },
};
const PASS = { balance: 'Баланс сходится', neg: 'Склад не уходил в минус', cash: 'Деньги не уходили в минус', opening: 'Начальные остатки введены', draft: 'Все документы проведены', cross: 'Оплаты лежат на своих договорах', payin: 'В оплатах указаны договоры', dupes: 'Дублей клиентов нет', nobin: 'У всех юрлиц есть БИН', price0: 'Во всех отгрузках есть цены', cost0: 'Себестоимость есть у всех продаж', recipe: 'У всей продукции есть рецептура', wip: 'Выпуск не отстаёт от заливок', asset: 'Основные средства совпадают с покупками', vat: 'Реквизиты для НДС заполнены', pallets: 'Поддоны сходятся', contract: 'Договоры действуют', cert: 'Сертификат действует', salary: 'Зарплата за прошлый месяц начислена', rates: 'Ставки налогов с зарплаты внесены', paytax: 'Налоги с зарплаты уплачены в срок', payrecalc: 'Подоходный налог с начала года сходится', overpaid: 'Переплат сотрудникам нет', late: 'Сильно просроченных заказов нет', terms: 'У отсрочек есть лимиты', price: 'У всей продукции есть цена' };
