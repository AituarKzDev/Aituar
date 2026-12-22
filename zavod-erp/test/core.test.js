// Проверка ядра: полный круг от заливки до прибыли. Запуск: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../app/core/engine.js';
import { Service } from '../app/core/service.js';
import { seedBase } from '../app/core/seed.js';
import { REPORTS } from '../app/core/reports.js';
import { ROLES } from '../app/core/rights.js';
import { KINDS } from '../app/core/schema.js';
import { setToday, addDays, r2, sum, binOk, parseDate } from '../app/core/util.js';
import { parseBank } from '../app/core/work.js';

const T = '2026-09-15';
/** Придуманные номера: месяца 99 не бывает, а контрольный разряд сходится. */
const BINS = { too: '009940000016', fl: '009901300012' };

export function plant() {
  setToday(T);
  const saved = [];
  const eng = new Engine({ save: (list, a) => saved.push([list, a]) });
  seedBase(eng, { name: 'Тестовый завод', date: '2026-01-01' });
  const svc = new Service(eng, { binOk });
  const mk = (id, role) => eng.save('user', { id, name: ROLES[role].name, login: role, role }, { trusted: true });
  const u = {}; for (const r of Object.keys(ROLES)) u[r] = mk('u-' + r, r);
  const call = (m, p, who = 'admin') => svc.call(m, p, u[who]);
  const add = (kind, obj, who = 'admin', o = {}) => call('save', { kind, obj, post: KINDS[kind].posts ? true : undefined, ...o }, who).obj;
  return { eng, svc, u, call, add, saved };
}
/** Активы = обязательства + капитал + прибыль; оборотка сходится. */
function balanced(eng) {
  eng.ledger.ensure();
  let s = 0; for (const [, x] of eng.ledger.bal) s += x[0];
  assert.ok(Math.abs(s) < 0.02, 'сумма всех сальдо должна быть 0, а она ' + s);
  assert.equal(eng.ledger.neg.length, 0, 'склад ушёл в минус: ' + JSON.stringify(eng.ledger.neg.slice(0, 3)));
}
function fill(p) {
  const { add } = p;
  add('opening', { date: '2026-09-01', stock: [{ item: 'it-cement', wh: 'wh-raw', qty: 100, cost: 38000 }, { item: 'it-lime', wh: 'wh-raw', qty: 80, cost: 53000 }, { item: 'it-sand', wh: 'wh-raw', qty: 300, cost: 5000 }, { item: 'it-gypsum', wh: 'wh-raw', qty: 20, cost: 33000 }, { item: 'it-alu', wh: 'wh-raw', qty: 500, cost: 2900 }, { item: 'it-film', wh: 'wh-raw', qty: 300, cost: 800 }, { item: 'it-tape', wh: 'wh-raw', qty: 9000, cost: 12 }, { item: 'it-pallet', wh: 'wh-raw', qty: 500, cost: 1900 }], money: [{ account: 'acc-bank', sum: 5000000 }] });
  const sup = add('partner', { name: 'Цемент Снаб', role: 'supplier' });
  const cl = add('partner', { name: 'СтройДом', role: 'client', phone: '+7 701 111 22 33', terms: 'defer', days: 10, limit: 3000000 });
  return { sup, cl };
}

test('полный круг: сырьё → заливка → выпуск → отгрузка → оплата → отчёты', () => {
  const p = plant(), { eng, call, add } = p, { sup, cl } = fill(p);
  const rc = add('receipt', { date: '2026-09-02', partner: sup.id, lines: [{ item: 'it-cement', qty: 50, price: 44000 }], serv: [{ article: 'ar-delivery', text: 'Доставка цемента', sum: 116000, add: true }] });
  assert.equal(rc.total, 2316000); assert.equal(rc.vatSum, r2(2316000 * 16 / 116));
  const b = add('batch', { date: '2026-09-03', lines: [{ item: 'it-b200', mas: 20 }] }, 'production');
  assert.equal(b.vol, 60); assert.equal(b.mats.length, 5); assert.equal(b.mats.find(x => x.item === 'it-cement').fact, 5.4);
  assert.equal(b.lines[0].cost, undefined, 'производство не видит себестоимость');
  const o = add('output', { date: '2026-09-04', lines: [{ item: 'it-b200', q1: 57.6, q2: 1.2, bad: 1.2 }] }, 'production');
  assert.equal(o.pal, 48); balanced(eng);
  assert.equal(eng.ledger.qtyOn('it-b200', 'wh-fg'), 57.6); assert.equal(eng.ledger.qtyOn('it-b2', 'wh-fg'), 1.2);

  const m = call('make', { kind: 'order', base: { kind: 'partner', id: cl.id } }, 'sales').obj;
  assert.equal(m.partner, cl.id); assert.equal(m.vat, 16); assert.equal(m.palPrice, 2600);
  m.lines = [{ item: 'it-b200', qty: 36 }];
  let ord = add('order', m, 'sales', { post: undefined });
  assert.equal(ord.lines[0].price, 43100, 'от 25 м³ — вторая цена'); assert.equal(ord.pal, 30); assert.equal(ord.pay, r2(36 * 43100 + 30 * 2600));
  ord = call('act', { kind: 'order', id: ord.id, act: 'start' }, 'sales').obj; assert.equal(ord.state, 'work');
  assert.equal(eng.stockNow().get('it-b200').free, 21.6);
  const go = call('act', { kind: 'order', id: ord.id, act: 'ship' }, 'warehouse'); assert.equal(go.open.kind, 'shipment');
  const sm = call('make', { kind: 'shipment', base: go.open.base }, 'warehouse').obj; assert.equal(sm.lines[0].qty, 36);
  assert.throws(() => call('save', { kind: 'shipment', obj: { ...sm, date: '2026-09-05' }, post: true }, 'warehouse'), /номер машины/);
  const sh = call('save', { kind: 'shipment', obj: { ...sm, date: '2026-09-05', car: '777ABC01' }, post: true }, 'warehouse').obj;
  assert.equal(sh.state, 'done'); assert.equal(eng.settle(cl.id).debt, ord.pay); balanced(eng);
  assert.equal(eng.settle(cl.id).over, 0, 'срок 15.09 — ещё не просрочено');
  setToday('2026-09-16'); eng.version++; assert.equal(eng.settle(cl.id).over, ord.pay, 'на следующий день — просрочено'); setToday(T); eng.version++;
  add('payin', { date: '2026-09-06', partner: cl.id, sum: 1000000, order: ord.id }, 'accountant');
  assert.equal(eng.settle(cl.id).debt, r2(ord.pay - 1000000));
  assert.equal(eng.paid(cl.id).get(ord.id), 1000000);
  add('palret', { date: '2026-09-10', partner: cl.id, got: 20, price: 2600 }, 'warehouse');
  assert.equal(eng.settle(cl.id).debt, r2(ord.pay - 1000000 - 52000)); assert.equal(eng.ledger.balance('1351', { partner: cl.id }).q, 10);
  balanced(eng);

  // отчёты не падают ни у одной роли, баланс сходится
  for (const name of Object.keys(REPORTS)) {
    const r = call('report', { name, params: REPORTS[name].params.some(x => x.name === 'partner' && x.req) ? { partner: cl.id } : {} });
    assert.ok(Array.isArray(r.blocks) && r.blocks.length, 'пустой отчёт ' + name);
  }
  const bal = JSON.stringify(call('report', { name: 'balance' }));
  assert.ok(!/не сходится/i.test(bal), 'баланс не сходится');
  for (const role of Object.keys(ROLES)) { const h = call('home', {}, role); assert.ok(Array.isArray(h.tiles)); call('boot', {}, role); }
});

test('исправление задним числом пересчитывает всё', () => {
  const p = plant(), { eng, add, call } = p, { cl } = fill(p);
  add('batch', { date: '2026-09-03', lines: [{ item: 'it-b200', mas: 20 }] });
  const out = add('output', { date: '2026-09-04', lines: [{ item: 'it-b200', q1: 48 }] });
  add('shipment', { date: '2026-09-05', partner: cl.id, car: 'A1', lines: [{ item: 'it-b200', qty: 36, price: 43000 }] }, 'admin');
  assert.throws(() => call('save', { kind: 'output', obj: { ...out, lines: [{ item: 'it-b200', q1: 24 }] }, post: true }), /уйдёт в минус/);
  balanced(eng); assert.equal(eng.ledger.qtyOn('it-b200', 'wh-fg'), 12, 'после отказа ничего не поменялось');
  call('save', { kind: 'output', obj: { ...out, lines: [{ item: 'it-b200', q1: 60 }] }, post: true });
  balanced(eng); assert.equal(eng.ledger.qtyOn('it-b200', 'wh-fg'), 24);
  assert.throws(() => add('shipment', { date: '2026-09-05', partner: cl.id, car: 'A1', lines: [{ item: 'it-b200', qty: 30, price: 1 }] }), /Не хватает товара/);
});

test('предоплата, лимит и просрочка останавливают отгрузку; директор может разрешить', () => {
  const p = plant(), { eng, add, call } = p; fill(p);
  add('batch', { date: '2026-09-03', lines: [{ item: 'it-b200', mas: 20 }] }); add('output', { date: '2026-09-04', lines: [{ item: 'it-b200', q1: 60 }] });
  const c = add('partner', { name: 'Без денег', role: 'client' });
  const sh = { date: '2026-09-05', partner: c.id, car: 'A1', lines: [{ item: 'it-b200', qty: 12, price: 43500 }] };
  assert.throws(() => add('shipment', sh, 'warehouse'), /предоплате/);
  assert.throws(() => add('shipment', sh, 'director'), e => e.canForce === true);
  add('payin', { date: '2026-09-05', partner: c.id, sum: 700000 }, 'accountant');
  add('shipment', sh, 'warehouse'); assert.ok(eng.settle(c.id).adv > 0);
});

test('права: менеджер не видит себестоимость, зарплату и чужие разделы', () => {
  const p = plant(), { call, add } = p; fill(p);
  const emp = add('employee', { name: 'Иванов', dept: 'prod', rate: 300000 });
  assert.equal(call('get', { kind: 'employee', id: emp.id }, 'sales').obj.rate, undefined);
  assert.throws(() => call('list', { kind: 'salary' }, 'sales'), /Нет доступа/);
  assert.throws(() => call('save', { kind: 'payin', obj: { sum: 1 } }, 'sales'), /Недостаточно прав/);
  assert.throws(() => call('report', { name: 'pnl' }, 'sales'), /Нет доступа/);
  assert.throws(() => call('save', { kind: 'user', obj: { name: 'x', login: 'xx', role: 'admin' } }, 'director'), /Недостаточно прав/);
  assert.throws(() => call('constructor', {}), /Неизвестная команда/);
  assert.throws(() => call('list', { kind: 'constructor' }), /Неизвестный вид/);
  assert.throws(() => call('report', { name: 'constructor' }), /Нет такого отчёта/);
});

test('скидка больше разрешённой уходит на согласование', () => {
  const p = plant(), { call, add } = p, { cl } = fill(p);
  const o = add('order', { partner: cl.id, ship: T, byList: false, lines: [{ item: 'it-b200', qty: 12, price: 30000 }] }, 'sales', { post: undefined });
  const r = call('act', { kind: 'order', id: o.id, act: 'start' }, 'sales'); assert.equal(r.obj.state, 'approve'); assert.match(r.obj.note, /ниже прайса/);
  assert.equal(call('act', { kind: 'order', id: o.id, act: 'approve' }, 'director').obj.state, 'work');
});

test('одновременная правка, дубли, закрытый период, удаление используемого', () => {
  const p = plant(), { call, add, eng } = p, { cl } = fill(p);
  const a = call('get', { kind: 'partner', id: cl.id }).obj;
  call('save', { kind: 'partner', obj: { ...a, note: '1' }, rev: a.rev });
  assert.throws(() => call('save', { kind: 'partner', obj: { ...a, note: '2' }, rev: a.rev }), /Пока вы правили/);
  assert.throws(() => add('partner', { name: 'ТОО «Стройдом»', role: 'client' }), e => e.code === 'dupe' && e.canForce);
  const org = call('get', { kind: 'org' }).obj; call('save', { kind: 'org', obj: { ...org, lock: '2026-09-10' } });
  assert.throws(() => add('payin', { date: '2026-09-05', partner: cl.id, sum: 5 }, 'accountant'), /закрыт/);
  add('payin', { date: '2026-09-05', partner: cl.id, sum: 5 }, 'admin');
  assert.throws(() => call('remove', { kind: 'partner', id: cl.id }), /Нельзя удалить/);
  assert.throws(() => call('remove', { kind: 'user', id: 'u-admin' }), /Последн|последн|Нельзя удалить/);
  balanced(eng);
});

test('месяц закрывается: износ, зарплата, отклонения, прибыль сходится с балансом', () => {
  const p = plant(), { eng, add, call } = p; setToday('2026-10-05'); eng.version++;
  const { cl, sup } = fill(p);
  add('asset', { name: 'Автоклавы', start: '2025-01-01', cost: 120000000, months: 120, worn: 20000000 });
  const e = add('employee', { name: 'Мастер', dept: 'prod', rate: 400000 });
  add('batch', { date: '2026-09-03', lines: [{ item: 'it-b200', mas: 30 }] }); add('output', { date: '2026-09-04', lines: [{ item: 'it-b200', q1: 90 }] });
  add('receipt', { date: '2026-09-20', partner: sup.id, serv: [{ article: 'ar-gas', text: 'Газ', sum: 580000 }] });
  const sal = call('fill', { kind: 'salary', what: 'staff', obj: { ...call('make', { kind: 'salary' }).obj, date: '2026-09-30' } }).obj; assert.equal(sal.total, 400000);
  add('salary', sal);
  add('shipment', { date: '2026-09-05', partner: cl.id, car: 'A', lines: [{ item: 'it-b200', qty: 48, price: 43100 }] });
  balanced(eng);
  const close = eng.ledger.entriesOf('close', '2026-09'); assert.ok(close.some(x => x.cr === '2420' && x.v === 1000000)); assert.ok(close.some(x => x.dr === '7011'));
  const prod = eng.ledger.entries.filter(x => x.date <= '2026-09-30').reduce((s, x) => s + (x.dr === '8110' ? x.v : 0) - (x.cr === '8110' ? x.v : 0), 0);
  assert.equal(r2(prod), 0, 'все затраты сентября разнесены');
  const pay = call('make', { kind: 'payout', base: { kind: 'employee', id: e.id } }).obj; assert.equal(pay.sum, 400000); assert.equal(eng.get('article', pay.article).acc, '3350');
  setToday(T);
});

test('план, снабжение, отгрузка, воронка, банк', () => {
  const p = plant(), { eng, call, add } = p, { cl } = fill(p);
  const o = add('order', { partner: cl.id, ship: addDays(T, 4), lines: [{ item: 'it-b200', qty: 120 }, { item: 'it-b100', qty: 24 }] }, 'sales', { post: undefined });
  call('act', { kind: 'order', id: o.id, act: 'start' }, 'sales');
  const plan = call('work', { name: 'autoplan', days: 7 }, 'production'); assert.ok(plan.days.length);
  const made = call('work', { name: 'applyplan', days: plan.days }, 'production'); assert.ok(made.made > 0);
  const board = call('work', { name: 'plan', from: T, days: 7 }, 'production'); assert.equal(board.days.length, 7); assert.ok(sum(board.days, d => d.plan?.vol || 0) >= 100);
  const sup = call('work', { name: 'supply', days: 14 }, 'supply'); assert.ok(sup.rows.length);
  const ship = call('work', { name: 'ship', date: T }, 'warehouse'); assert.ok(ship.ready.length === 1);
  const f = call('work', { name: 'funnel' }, 'sales'); assert.ok(f.stages.length);
  const d = add('deal', { contact: 'Асхат', phone: '8 701 555 44 33', lines: [{ item: 'it-b200', qty: 10 }] }, 'sales'); assert.equal(d.total, 435000);
  const to = call('act', { kind: 'deal', id: d.id, act: 'toOrder' }, 'sales'); const no = call('make', { kind: 'order', base: to.open.base }, 'sales').obj; assert.ok(no.partner); assert.equal(no.lines[0].qty, 10);
  const text = ['1CClientBankExchange', 'РасчСчет=KZ1', 'СекцияДокумент=ПлатежноеПоручение', 'Номер=15', 'Дата=14.09.2026', 'Сумма=500000.00', 'ПлательщикНаименование=ТОО СтройДом', 'ПлательщикИИК=KZ2', 'ПолучательИИК=KZ1', 'НазначениеПлатежа=Оплата по заказу ' + o.no, 'КонецДокумента', 'КонецФайла'].join('\r\n');
  assert.equal(parseBank(text).docs.length, 1);
  const bank = call('work', { name: 'bankparse', text }, 'accountant'); assert.equal(bank.rows[0].partner, cl.id); assert.equal(bank.rows[0].order, o.id);
  const done = call('work', { name: 'bankimport', rows: bank.rows, account: 'acc-bank' }, 'accountant'); assert.equal(done.made, 1); assert.equal(eng.paid(cl.id).get(o.id), 500000);
  assert.ok(call('work', { name: 'bankparse', text }, 'accountant').rows[0].dup, 'повторная загрузка видна');
});

test('загрузка из Excel: клиенты и остатки', () => {
  const p = plant(), { call, eng } = p;
  const rows = [{ name: 'ТОО Альфа', bin: BINS.too, phone: '87011234567' }, { name: 'ТОО Альфа', bin: BINS.too }, { name: '' }];
  const dry = call('import', { target: 'partners', rows, dry: true }); assert.equal(eng.list('partner').length, 0); assert.ok(dry.created >= 1);
  const r = call('import', { target: 'partners', rows }); assert.equal(eng.list('partner').length, 1); assert.ok(r.created === 1);
  for (const t of call('importinfo', {}).kinds) assert.ok(t.cols.length);
});

test('загрузка выгрузки из 1С: договоры, сроки, «Итого», съеденные нули в БИН', () => {
  const p = plant(), { call, eng } = p, imp = (target, rows, dry) => call('import', { target, rows, dry });
  const r = imp('partners', [{ name: 'Бета ТОО', bin: Number(BINS.too), full: 'Товарищество с ограниченной ответственностью «Бета»', iik: 'KZ00TEST0000000001' }, { name: 'ИП Пробный' }, { name: 'Пробная Анна', bin: BINS.fl }, { name: 'Итого' }]);
  assert.deepEqual([r.created, r.skipped, r.errors.length], [3, 1, 0]); const beta = eng.list('partner').find(x => x.name === 'Бета ТОО');
  assert.equal(beta.bin, BINS.too, 'нули в начале БИН вернулись'); assert.deepEqual(eng.list('partner').map(x => x.form).sort(), ['fl', 'ip', 'too']); assert.equal(beta.iik, 'KZ00TEST0000000001');
  // долги: два договора у одного клиента, срок в прошлом и в будущем, аванс, новый клиент
  const rows = [{ partner: 'ТОО «Бета»', contract: 'Договор поставки № 12/26 от 01.02.2026 г.', debt: '1 250 000,50', due: '01.09.2026' }, { partner: 'Бета', contract: 'Договор № 12/26', debt: 100000, due: '2026-10-01' },
    { partner: 'Бета', contract: 'Основной договор', adv: 40000 }, { partner: 'Новый Должник', contract: 'без договора', debt: 500000 }, { partner: 'Итого', debt: 1850000.5, adv: 40000 }, { partner: 'Кривой срок', debt: 1, due: 'завтра' }];
  const dry = imp('debts', rows, true); assert.deepEqual([dry.created, dry.newPartners, dry.newContracts, dry.skipped, dry.errors.length], [4, 1, 1, 1, 1]); assert.equal(eng.list('contract').length, 0);
  const d = imp('debts', rows), con = eng.list('contract'); assert.equal(con.length, 1); assert.deepEqual([con[0].no, con[0].date, con[0].partner], ['12/26', '2026-02-01', beta.id]);
  call('post', { kind: 'opening', id: d.doc.id }); balanced(eng);
  const s = eng.settle(beta.id); assert.equal(s.debt, 1310000.5); assert.equal(s.over, 1210000.5, 'аванс без договора закрыл самый старый долг'); assert.equal(s.oldest, '2026-09-01');
  // долги поставщикам со своим сроком
  const q = imp('supdebts', [{ partner: 'Цемент Снаб', debt: 700000, due: '20.09.2026' }, { partner: 'Цемент Снаб', debt: 300000, due: '01.09.2026' }]); call('post', { kind: 'opening', id: q.doc.id }); balanced(eng);
  const o = eng.owe(eng.list('partner').find(x => x.name === 'Цемент Снаб').id); assert.deepEqual([o.debt, o.over, o.oldest], [1000000, 300000, '2026-09-01']);
});

test('быстрая продажа: заказ, деньги и отгрузка разом, а при нехватке — ничего', () => {
  const p = plant(), { eng, call, add } = p; fill(p); add('batch', { lines: [{ item: 'it-b200', mas: 10 }] }); add('output', { lines: [{ item: 'it-b200', q1: 24 }] });
  const n = () => ['partner', 'order', 'payin', 'shipment'].map(k => eng.list(k).length), was = n(), seq = { ...eng.seq }, sale = (x, who) => call('work', { name: 'sale', account: 'acc-bank', withPal: false, ...x }, who);
  assert.throws(() => sale({ phone: '8 701 222 33 44', lines: [{ item: 'it-b200', qty: 99999 }], sum: 99999 * 43500, ship: true }), /[Нн]е хватает/);
  assert.throws(() => sale({ phone: '8 701 222 33 44', lines: [{ item: 'it-b200', qty: 2.4 }], sum: 1000, ship: true }), /не хватает/);
  assert.deepEqual(n(), was); assert.deepEqual(eng.seq, seq); balanced(eng);
  const r = sale({ who: 'Ержан', phone: '8 701 222 33 44', lines: [{ item: 'it-b200', qty: 2.4 }], sum: 2.4 * 43500, ship: true, car: '123 ABC 01' });
  assert.ok(r.shipment.posted); assert.equal(r.debt, 0); assert.deepEqual(n(), was.map(x => x + 1)); balanced(eng);
  const again = sale({ phone: '+7 (701) 222-33-44', lines: [{ item: 'it-b200', qty: 1.2 }] }, 'sales'); assert.equal(again.partner.id, r.partner.id, 'тот же телефон — тот же клиент'); assert.equal(again.shipment.posted, false); assert.equal(again.payin, undefined);
  assert.throws(() => sale({ lines: [{ item: 'it-b200', qty: 1.2 }], sum: 52200 }, 'sales'), e => e.code === 'rights');
});

test('долги поставщикам: платёж закрывает старую накладную, календарь не считает дважды', () => {
  const p = plant(), { call, add, eng } = p, { sup } = fill(p), kpi = (r, l) => r.blocks[0].items.find(x => x.label === l);
  const buy = (date, due, price) => add('receipt', { date, due, partner: sup.id, lines: [{ item: 'it-cement', qty: 10, price }] });
  buy('2026-09-02', '2026-09-05', 10000); buy('2026-09-06', '2026-09-10', 20000); const last = buy('2026-09-12', '2026-09-20', 30000);
  add('payout', { date: '2026-09-07', partner: sup.id, article: 'ar-supplier', account: 'acc-bank', sum: 150000 });
  const w = eng.owe(sup.id);
  assert.deepEqual([w.debt, w.over, w.oldest, w.lots.map(l => l.left)], [450000, 150000, '2026-09-10', [150000, 300000]]);
  let r = call('report', { name: 'suppliers' }); assert.equal(kpi(r, 'Должны поставщикам').v, 450000); assert.equal(kpi(r, 'Срок оплаты прошёл').v, 150000);
  assert.equal(kpi(call('report', { name: 'payplan' }), 'Предстоит заплатить').v, 450000);
  // заявка на оплату того же долга не должна прибавляться к нему
  add('payout', { date: '2026-09-15', due: '2026-09-18', partner: sup.id, article: 'ar-supplier', account: 'acc-bank', sum: 200000, state: 'req' }, 'admin', { post: undefined });
  r = call('report', { name: 'payplan' }); assert.equal(kpi(r, 'Предстоит заплатить').v, 450000);
  const rest = r.blocks.find(b => b.title === 'Календарь').rows.filter(x => x._open?.kind === 'receipt'); assert.deepEqual(rest.map(x => [x._open.id, x.out]), [[last.id, 250000]]);
  // переплата — это аванс, а не отрицательный долг
  add('payout', { date: '2026-09-15', partner: sup.id, article: 'ar-supplier', account: 'acc-bank', sum: 500000 });
  assert.deepEqual([eng.owe(sup.id).debt, eng.owe(sup.id).adv], [0, 50000]); balanced(eng);
});

test('налоги в календаре: НДС за квартал и налоги с зарплаты со своими сроками', () => {
  const p = plant(), { call, add } = p; fill(p);
  add('receipt', { date: '2026-09-03', partner: add('partner', { name: 'Услуги', role: 'supplier' }).id, lines: [], serv: [{ article: 'ar-delivery', text: 'Перевозка', sum: 11600 }] });
  const cl = add('partner', { name: 'Покупатель', role: 'client' }), wh = add('output', { date: '2026-09-04', lines: [{ item: 'it-b200', q1: 24 }] });
  assert.ok(wh.posted); add('shipment', { date: '2026-09-10', partner: cl.id, withPal: false, lines: [{ item: 'it-b200', qty: 1.2, price: 48333.33 }] }, 'admin', { force: ['credit'] });
  const rows = call('report', { name: 'payplan', params: { days: '90' } }).blocks.find(b => b.title === 'Календарь').rows, vat = rows.find(x => /НДС за 3 квартал/.test(x.what));
  assert.equal(vat.date, '2026-11-25'); assert.equal(vat.out, r2(8000 - 1600));
});

test('свои поля: добавляет только руководитель, повторы и чужие типы не проходят', () => {
  const p = plant(), { call, eng } = p;
  const f = call('extra', { kind: 'partner', fields: [{ t: 's', label: 'Откуда узнал' }, { t: 'e', label: 'Класс', opts: ['A', 'B', 'C'] }] }, 'director').extra.partner;
  assert.equal(f.length, 2); assert.ok(f.every(x => x.key)); assert.deepEqual(eng.org.extra.partner.map(x => x.label), ['Откуда узнал', 'Класс']);
  const c = p.add('partner', { name: 'С полем', role: 'client', [f[0].key]: 'Instagram' }); assert.equal(call('get', { kind: 'partner', id: c.id }).obj[f[0].key], 'Instagram');
  assert.throws(() => call('extra', { kind: 'partner', fields: [{ t: 's', label: 'А' }, { t: 's', label: 'а' }] }, 'director'));
  assert.throws(() => call('extra', { kind: 'partner', fields: [] }, 'sales'));
});

test('заказ закрывается сам, когда всё отгружено, и возвращается в работу при отмене отгрузки', () => {
  const p = plant(), { call, add, eng } = p, { cl } = fill(p);
  add('output', { date: '2026-09-04', lines: [{ item: 'it-b200', q1: 60 }] });
  let o = add('order', { partner: cl.id, ship: '2026-09-15', withPal: false, lines: [{ item: 'it-b200', qty: 24 }] }, 'sales', { post: undefined }); call('act', { kind: 'order', id: o.id, act: 'start' }, 'sales');
  const ship = qty => add('shipment', { date: '2026-09-15', partner: cl.id, order: o.id, car: '123 ABC 01', withPal: false, lines: [{ item: 'it-b200', qty, price: 43500 }] }), st = () => eng.get('order', o.id).state;
  const a = ship(12); assert.equal(st(), 'work'); const b = ship(12); assert.equal(st(), 'done');
  add('shipment', { ...eng.get('shipment', b.id), driver: 'Другой водитель' }); assert.equal(st(), 'done', 'правка водителя не должна открывать заказ');
  call('unpost', { kind: 'shipment', id: b.id }); assert.equal(st(), 'work'); call('post', { kind: 'shipment', id: b.id }); assert.equal(st(), 'done');
  call('remove', { kind: 'shipment', id: a.id }); assert.equal(st(), 'work'); balanced(eng);
  // закрыли с остатком руками — правка старой отгрузки его не открывает
  call('act', { kind: 'order', id: o.id, act: 'close' }); add('shipment', { ...eng.get('shipment', b.id), note: 'уточнили' }); assert.equal(st(), 'done');
});

test('даты из Excel и банка читаются в любом привычном виде', () => {
  for (const [a, b] of [['22.12.2026', '2026-12-22'], ['22.12.26', '2026-12-22'], ['1.2.2026', '2026-02-01'], ['22/12/2026 10:15', '2026-12-22'], ['2026-12-22T10:00', '2026-12-22'], [46378, '2026-12-22'], ['31.02.2026', null], ['завтра', null]]) assert.equal(parseDate(a), b, String(a));
  const p = plant(), text = ['1CClientBankExchange', 'ДатаНачала=14.09.2026', 'ДатаКонца=15.09.2026', 'СекцияДокумент=ПлатежноеПоручение', 'Номер=15', 'Дата=14.09.2026', 'Сумма=1000.50', 'ПлательщикНаименование=Клиент', 'НазначениеПлатежа=Оплата', 'КонецДокумента', 'КонецФайла'].join('\r\n');
  const r = p.call('work', { name: 'bankparse', text }); assert.equal(r.from, '2026-09-14'); assert.equal(r.to, '2026-09-15'); assert.equal(r.rows[0].date, '2026-09-14'); assert.equal(r.rows[0].sum, 1000.5);
});

test('новая загрузка сама находит свободный автоклав и время', () => {
  const p = plant(), a = p.call('make', { kind: 'load' }).obj; assert.ok(a.eq && a.start && a.end > a.start);
  const L = [{ item: 'it-b200', mas: 6 }]; p.add('load', { ...a, lines: L });
  const b = p.call('make', { kind: 'load' }).obj; assert.notEqual(b.eq, a.eq); p.add('load', { ...b, lines: L });
  const c = p.call('make', { kind: 'load' }).obj; assert.equal(c.eq, a.eq); assert.equal(c.start, a.end);
});
