// Партии, рекламации, рейсы перевозчиков, подотчётные деньги и обновление старой базы.
import test from 'node:test';
import assert from 'node:assert/strict';
import { r2, r3, sum, cmp, addDays, diffDays, setToday } from '../app/core/util.js';
import { upgrade } from '../app/core/upgrade.js';
import { lotBook, lotsFor, testOf } from '../app/core/lots.js';
import { plant, fill, balanced } from './plant.js';

const rep = (p, name, params = {}, who = 'admin') => p.call('report', { name, params }, who);
const tile = (r, label) => r.blocks.filter(b => b.type === 'kpi').flatMap(b => b.items).find(x => x.label.startsWith(label));
const tab = (r, title) => r.blocks.find(b => b.type === 'table' && b.title.startsWith(title));
const year = { from: '2026-01-01', to: '2026-12-31' };
/** Завод, где выпустили две партии и отгрузили обе одной машиной. */
function ready() {
  const p = plant(), x = fill(p), { add } = p;
  const a = add('output', { date: '2026-09-03', shift: 'day', lines: [{ item: 'it-b200', q1: 24 }] }), b = add('output', { date: '2026-09-05', shift: 'night', lines: [{ item: 'it-b200', q1: 36 }] });
  const lab = add('lab', { date: '2026-09-03', item: 'it-b200', output: a.id, dens: 505, mpa: 3.1, cls: 'B2,5', res: 'ok' });
  const ship = (date, qty, o = {}, line = {}) => add('shipment', { date, partner: x.cl.id, how: 'self', car: '777 AAA 01', wh: 'wh-fg', lines: [{ item: 'it-b200', qty, price: 46400, ...line }], ...o });
  return { ...p, ...x, a, b, lab, ship };
}

test('партии: раньше выпустили — раньше отгрузили, указанная партия берётся первой, возврат ложится обратно', () => {
  const p = ready(), { eng, ship, call, add, a, b, lab } = p, left = o => sum([...lotBook(eng).lots.values()].filter(l => l.id === o.id), l => l.left), of = s => lotsFor(eng, 'shipment', s.id).map(x => [x.lot.id, x.q]);
  const s1 = ship('2026-09-06', 30); assert.deepEqual(of(s1), [[a.id, 24], [b.id, 6]]);
  const L = lotsFor(eng, 'shipment', s1.id); assert.equal(L[0].lab.id, lab.id); assert.equal(L[0].own, true); assert.equal(L[1].lab.id, lab.id, 'у второй партии своей пробы нет — берём ближайшую'); assert.equal(L[1].own, false);
  const c = add('output', { date: '2026-09-07', lines: [{ item: 'it-b200', q1: 12 }] }), s2 = ship('2026-09-08', 12, {}, { lot: c.id });
  assert.deepEqual(of(s2), [[c.id, 12]], 'кладовщик указал партию'); assert.equal(left(b), 30);
  const rt = call('make', { kind: 'return', base: { kind: 'shipment', id: s1.id } }).obj; add('return', { ...rt, date: '2026-09-09', lines: [{ ...rt.lines[0], qty: 6 }] });
  assert.equal(left(b), 36, 'вернулось в последнюю партию отгрузки'); assert.equal(left(a), 0);
  assert.equal(r3(sum([...lotBook(eng).lots.values()].filter(l => l.item === 'it-b200'), l => l.left)), r3(eng.ledger.ensure().qtyOn('it-b200')), 'партии сходятся со складом');
  const r = rep(p, 'lots', year); assert.equal(tab(r, 'Партии').rows.length, 3); assert.equal(tab(r, 'Партии').sums.left, 36);
  const list = call('pick', { kind: 'output', filter: { lotOf: 'it-b200', wh: 'wh-fg' } }, 'warehouse').rows; assert.deepEqual(list.map(x => x.id), [b.id], 'в списке только партии с остатком');
  assert.deepEqual(call('lotsof', { kind: 'shipment', id: s1.id }).map(x => x.no), [a.no, b.no]); balanced(eng);
});

test('рекламация со скидкой: разбор, решение, скидка уменьшает долг, выручку и НДС', () => {
  const p = ready(), { eng, call, add, cl, ship } = p, s = ship('2026-09-06', 30), debt = () => eng.settle(cl.id).debt, was = debt();
  const c = call('make', { kind: 'claim', base: { kind: 'shipment', id: s.id } }, 'sales').obj; assert.equal(c.partner, cl.id); assert.equal(c.item, 'it-b200');
  const saved = add('claim', { ...c, what: 'chip', qty: 2.4, text: 'Сколы' }, 'sales'); assert.equal(saved.state, 'new'); assert.equal(saved.due, '2026-09-18');
  assert.throws(() => add('claim', { ...c, what: 'chip', qty: 31, text: 'x' }, 'sales'), /больше, чем отгрузили/);
  const act = (a, who, args) => call('act', { kind: 'claim', id: saved.id, act: a, args }, who);
  act('take', 'production'); assert.equal(eng.get('claim', saved.id).who, p.u.production.id);
  assert.throws(() => act('agree', 'production'), /где это случилось/);
  add('claim', { ...eng.get('claim', saved.id), cause: 'load', solve: 'disc' }, 'production'); assert.throws(() => act('agree', 'production'), /сумму/);
  add('claim', { ...eng.get('claim', saved.id), sum: 58000 }, 'production'); act('agree', 'production');
  // менеджер закрыть деньгами не может: программа готовит скидку и зовёт бухгалтера
  const r = act('done', 'sales'); assert.match(r.warn[0], /отправили бухгалтеру/); assert.equal(eng.get('claim', saved.id).state, 'agree'); assert.equal(debt(), was);
  const d = eng.list('offset')[0]; assert.equal(d.posted, false); assert.equal(d.sum, 58000); assert.equal(d.vatSum, 8000); assert.ok(call('bell', {}, 'accountant').rows.some(x => x.kind === 'offset'));
  assert.throws(() => act('done', 'sales'), /ещё не проведён/);
  call('post', { kind: 'offset', id: d.id }, 'accountant'); act('done', 'sales'); assert.equal(eng.get('claim', saved.id).state, 'done'); assert.equal(eng.get('claim', saved.id).closed, '2026-09-15');
  assert.equal(debt(), r2(was - 58000)); assert.equal(eng.ledger.balance('6020').v, 50000); balanced(eng);
  const v = rep(p, 'vat', { from: '2026-07-01', to: '2026-09-30' }); assert.ok(tile(v, 'Сверка с проводками').v.startsWith('сходится')); assert.equal(tile(v, 'НДС с продаж').v, r2(30 * 46400 * 16 / 116 - 8000));
  const cr = rep(p, 'claims', year); assert.equal(tile(cr, 'Рекламаций').v, 1); assert.equal(tile(cr, 'Обошлись').v, 50000); assert.equal(tile(cr, 'Отгрузок с претензией').v, 100); assert.equal(tab(cr, 'Где это').rows[0].name, 'Погрузка');
  const sales = () => rep(p, 'sales', { ...year, group: 'item' }); assert.equal(tab(sales(), 'Детали').rows[0].rev, r2(30 * 40000 - 50000), 'скидка снижает выручку этого товара'); assert.equal(tile(sales(), 'Отгружено').v, 30, 'скидка объём не меняет');
  add('offset', { type: 'disc', partner: cl.id, sum: 11600, date: '2026-09-14' }); assert.ok(tab(sales(), 'Детали').rows.some(x => x.name === 'Скидки после отгрузки' && x.rev === -10000), 'скидка без товара — отдельной строкой');
  assert.equal(rep(p, 'balance').blocks.flatMap(b => b.items || []).find(x => x.label.startsWith('Баланс сходится')).v, 0);
});

test('рекламация с заменой и с отказом: пока замена не уехала, закрыть нельзя', () => {
  const p = ready(), { eng, call, add, ship, cl } = p, s = ship('2026-09-06', 30), mk = o => add('claim', { ...call('make', { kind: 'claim', base: { kind: 'shipment', id: s.id } }).obj, what: 'crack', qty: 2.4, text: 'Трещины', ...o }), act = (c, a, args) => call('act', { kind: 'claim', id: c.id, act: a, args });
  const c = mk({ cause: 'plant', solve: 'replace' }), was = eng.settle(cl.id).debt; act(c, 'take'); act(c, 'agree');
  const go = act(c, 'done'); assert.deepEqual(go.open, { kind: 'shipment', base: { kind: 'claim', id: c.id } });
  const x = call('make', go.open).obj; assert.equal(x.claim, c.id); assert.equal(x.lines[0].qty, 2.4); assert.equal(x.lines[0].price, 0); assert.equal(x.palPrice, 0);
  add('shipment', { ...x, date: '2026-09-15', car: '1' }); assert.equal(eng.settle(cl.id).debt, was, 'замена долга не прибавляет');
  act(c, 'done'); assert.equal(eng.get('claim', c.id).state, 'done'); balanced(eng);
  const cost = tile(rep(p, 'claims', year), 'Обошлись').v; assert.ok(cost > 0, 'замена стоит себестоимости блоков и поддонов');
  const no = mk({}); assert.throws(() => act(no, 'deny'), /почему отклоняете/); act(no, 'deny', { text: 'Повредили на объекте' }); assert.equal(eng.get('claim', no.id).state, 'deny'); assert.match(eng.get('claim', no.id).found, /на объекте/);
  assert.equal(rep(p, 'check').blocks.some(b => b.title === 'Отгружено без цены'), false, 'замена по рекламации — не ошибка');
});

test('наёмная машина: рейс из карточки, расход, НДС и долг перевозчику', () => {
  const p = ready(), { eng, call, add, cl } = p, car = add('partner', { name: 'Перевозчик', role: 'supplier', form: 'too', bin: '009940000016', terms: 'defer', days: 7 });
  const v = add('vehicle', { name: '123 ABC 01', carrier: car.id, rate: 46400, rateVat: true, driver: 'Водитель' });
  let o = call('make', { kind: 'shipment', preset: { partner: cl.id, how: 'deliv', object: 'Объект', deliv: 58000, lines: [{ item: 'it-b200', qty: 30, price: 46400 }] } }).obj;
  o = call('refill', { kind: 'shipment', obj: { ...o, vehicle: v.id }, field: 'vehicle' }).obj; assert.equal(o.carrier, car.id); assert.equal(o.trip, 46400); assert.equal(o.tripVat, true);
  const k = add('contract', { partner: cl.id, no: 'К-7', date: '2026-01-05', side: 'sale', terms: 'defer', days: 60 });
  const s = add('shipment', { ...o, date: '2026-09-08', contract: k.id }); assert.equal(eng.owe(car.id).debt, 46400); assert.equal(eng.owe(car.id).lots[0].due, '2026-09-15', 'срок — по условиям перевозчика, а не клиента'); assert.equal(eng.ledger.balance('7110', { partner: car.id }).v, 40000); assert.equal(eng.ledger.balance('1420').v, 6400); balanced(eng);
  const r = rep(p, 'trips', year); assert.equal(tile(r, 'Взяли с клиентов').v, 50000); assert.equal(tile(r, 'Платим за машины').v, 40000); assert.equal(tile(r, 'Осталось на доставке').v, 10000);
  assert.ok(tile(rep(p, 'vat', { from: '2026-07-01', to: '2026-09-30' }), 'Сверка с проводками').v.startsWith('сходится'));
  // самовывоз: рейс не нужен
  const self = call('refill', { kind: 'shipment', obj: { ...s, how: 'self' }, field: 'how' }).obj; assert.equal(self.trip, null); assert.equal(self.carrier, null);
  const own = add('vehicle', { name: '321 ABC 01', own: true }); assert.equal(call('refill', { kind: 'shipment', obj: { ...o, vehicle: own.id }, field: 'vehicle' }).obj.carrier, null);
  assert.throws(() => add('shipment', { ...o, date: '2026-09-09', carrier: cl.id, trip: 1000 }), /одна компания/);
});

test('подотчёт: выдали, отчитался, вернул остаток; без сотрудника нельзя', () => {
  const p = ready(), { eng, call, add } = p, e = add('employee', { name: 'Снабженец', dept: 'admin' }), bal = () => eng.ledger.ensure().balance('1250', { employee: e.id }).v;
  add('payin', { date: '2026-09-02', account: 'acc-cash', article: 'ar-owner', sum: 300000 }); assert.throws(() => add('payout', { date: '2026-09-03', account: 'acc-cash', article: 'ar-advance', sum: 100000 }), /под отчёт/);
  const out = add('payout', { date: '2026-09-03', account: 'acc-cash', article: 'ar-advance', employee: e.id, sum: 100000 }); assert.equal(bal(), 100000);
  const a = call('make', { kind: 'advrep', base: { kind: 'payout', id: out.id } }).obj; assert.equal(a.employee, e.id);
  assert.throws(() => add('advrep', { ...a, date: '2026-09-05', lines: [{ text: 'Что-то', sum: 10 }] }), /выберите статью/); assert.throws(() => add('advrep', { ...a, date: '2026-09-05', lines: [{ article: 'ar-supplier', sum: 10 }] }), /какому поставщику/);
  const d = add('advrep', { ...a, date: '2026-09-05', lines: [{ doc: 'Чек', text: 'Бумага', article: 'ar-office', sum: 20000 }, { item: 'it-glue', qty: 10, sum: 23000 }] }); assert.equal(d.total, 43000); assert.equal(bal(), 57000); assert.equal(r3(eng.ledger.qtyOn('it-glue')), 10);
  const { why, ...got } = call('adv', { id: d.id }); assert.deepEqual(got, { before: 0, got: 100000, docs: `${out.no} от 03.09.2026` }); assert.equal(typeof why, 'string');
  add('payin', { date: '2026-09-06', account: 'acc-cash', article: 'ar-advance', employee: e.id, sum: 57000 }); assert.equal(bal(), 0); balanced(eng);
  const r = rep(p, 'advances', year), x = tab(r, 'По сотрудникам').rows[0]; assert.deepEqual([x.got, x.rep, x.back, x.bal], [100000, 43000, 57000, 0]);
  // перерасход: завод должен сотруднику — это обязательство, а не долг перед заводом
  add('advrep', { employee: e.id, date: '2026-09-07', lines: [{ article: 'ar-office', sum: 5000 }] }); assert.equal(bal(), -5000); const b = rep(p, 'balance'); assert.ok(b.blocks.flatMap(z => z.rows || []).some(z => z.name.startsWith('Должны сотрудникам') && z.v === 5000)); assert.equal(tile(b, 'Баланс сходится').v, 0);
  setToday('2026-11-20'); eng.version++; add('payout', { date: '2026-10-01', account: 'acc-cash', article: 'ar-advance', employee: e.id, sum: 50000 }); assert.ok(call('home', {}).todo.some(z => z.text.startsWith('Не отчитались')));
  const step = m => call('work', { name: 'close', month: m }).steps.find(x => x.id === 'advance'); assert.equal(step('2026-10').state, 'tip', 'выдали в этом месяце'); assert.match(step('2026-10').text, /45.000/); assert.equal(step('2026-09').state, 'ok'); assert.equal(step('2026-08'), undefined);
  assert.throws(() => rep(p, 'advances', {}, 'sales'), /доступ|прав/i);
});

test('ближайшая проба ОТК: быстрый поиск даёт то же, что простой перебор', () => {
  const { eng } = plant(); let z = 7; const R = n => (z = (z * 1103515245 + 12345) % 2147483648) % n;
  const slow = (labs, out, date, till) => {
    const own = labs.filter(l => out && l.output === out); if (own.length) return own.filter(l => l.res === 'ok').at(-1) || own.at(-1);
    let best = null; for (const l of labs) if (l.res === 'ok' && l.date <= till && (!best || Math.abs(diffDays(l.date, date)) <= Math.abs(diffDays(best.date, date)))) best = l; return best;
  };
  for (let t = 0; t < 40; t++) {
    const labs = Array.from({ length: R(14) }, (_, i) => ({ id: `l${t}-${i}`, no: 'ЛБ-' + String(R(40)).padStart(3, '0') + i, date: addDays('2026-05-01', R(25)), item: 'it-b200', res: R(3) ? 'ok' : 'bad', output: R(4) ? null : 'o' + R(5) }));
    eng.data.lab.clear(); for (const l of labs) eng.data.lab.set(l.id, l); eng.version++; labs.sort((a, b) => cmp(a.date, b.date) || cmp(a.no, b.no));
    for (let k = 0; k < 40; k++) { const out = R(3) ? null : 'o' + R(6), date = addDays('2026-04-26', R(35)), till = addDays(date, R(12) - 3); assert.equal(testOf(eng, 'it-b200', out, date, till).lab, slow(labs, out, date, till)); }
  }
});

test('старая база получает новые статьи один раз, удалённые руками не возвращаются', () => {
  const p = plant(), { eng } = p; assert.deepEqual(upgrade(eng), [], 'новой базе ничего не нужно');
  eng.data.article.delete('ar-advance'); eng.version++; assert.equal(upgrade(eng).length, 1); assert.equal(eng.article('1250'), 'ar-advance'); assert.deepEqual(upgrade(eng), []);
  eng.remove('article', 'ar-advance', { trusted: true }); assert.deepEqual(upgrade(eng), []);
});
