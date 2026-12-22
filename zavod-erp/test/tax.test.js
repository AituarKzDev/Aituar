// Учёт основных средств, НДС, возвраты, «Проверка учёта» и закрытие месяца.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setToday, r2, sum } from '../app/core/util.js';
import { plant, fill, balanced } from './plant.js';

const bal = (eng, a) => eng.ledger.ensure().balance(a).v;
const rep = (p, name, params = {}, who = 'admin') => p.call('report', { name, params }, who);
const tile = (r, label) => r.blocks.filter(b => b.type === 'kpi').flatMap(b => b.items).find(x => x.label.startsWith(label));
const tab = (r, title) => r.blocks.find(b => b.type === 'table' && b.title.startsWith(title));

test('основные средства: стоимость, износ и списание не теряются и не удваиваются', () => {
  const p = plant(), { eng, add } = p; fill(p);
  // было до начала учёта: 12 млн, половина изношена
  add('asset', { name: 'Мостовой кран', start: '2023-01-10', cost: 12000000, months: 96, worn: 6000000, dept: 'prod' });
  // куплено уже при программе
  const sup = eng.list('partner')[0]; add('receipt', { date: '2026-09-08', partner: sup.id, serv: [{ article: 'ar-invest', text: 'Погрузчик', sum: 11600000 }] });
  setToday('2026-12-05'); eng.version++;
  assert.equal(r2(eng.ledger.ensure().bal.get('2410|')?.[0] || 0), 10000000, 'куплено, а карточки ещё нет');
  const fork = add('asset', { name: 'Погрузчик', start: '2026-09-08', cost: 10000000, months: 50, dept: 'prod' });
  assert.equal(r2(eng.ledger.ensure().bal.get('2410|')?.[0] || 0), 0, 'карточка закрыла покупку');
  assert.equal(eng.ledger.assetWorn(fork.id), r2(400000 + 200000 * 5 / 31), 'износ со следующего месяца: октябрь, ноябрь и пять дней декабря');
  balanced(eng);
  // продали: остаток уходит в расходы, на счетах средства больше нет
  p.call('save', { kind: 'asset', obj: { ...fork, off: '2026-11-20' } });
  assert.equal(r2(eng.ledger.ensure().balance('2410', { asset: fork.id }).v), 0); assert.equal(r2(eng.ledger.balance('2420', { asset: fork.id }).v), 0);
  assert.equal(eng.ledger.balance('7470').v, 9800000, 'износ начислен только за октябрь, остальное списано'); balanced(eng);
});

test('НДС: в конце квартала зачитывается, реестр сходится с проводками, возврат уменьшает налог', () => {
  const p = plant(), { eng, add, call } = p, { sup, cl } = fill(p);
  add('receipt', { date: '2026-09-02', partner: sup.id, lines: [{ item: 'it-cement', qty: 50, price: 44000 }] });
  add('output', { date: '2026-09-04', lines: [{ item: 'it-b200', q1: 57.6 }] }, 'admin');
  const sh = add('shipment', { date: '2026-09-05', partner: cl.id, how: 'self', car: '1', wh: 'wh-fg', lines: [{ item: 'it-b200', qty: 36, price: 46400 }] });
  const rt = call('make', { kind: 'return', base: { kind: 'shipment', id: sh.id } }).obj; rt.lines = [{ ...rt.lines[0], qty: 6 }]; add('return', { ...rt, date: '2026-09-10' });
  const r = rep(p, 'vat', { from: '2026-07-01', to: '2026-09-30' });
  const out = r2(30 * 46400 * 16 / 116), inp = r2(50 * 44000 * 16 / 116);
  assert.equal(tile(r, 'НДС с продаж').v, out); assert.equal(tile(r, 'НДС к зачёту').v, inp); assert.equal(tile(r, 'Превышение зачёта').v, r2(inp - out));
  assert.ok(tile(r, 'Сверка с проводками').v.startsWith('сходится'));
  assert.equal(tab(r, 'Продажи').rows.length, 2); assert.ok(tab(r, 'Продажи').rows[1].vat < 0, 'возврат с минусом');
  assert.ok(tab(r, 'Покупки').rows[0].why.includes('нет БИН') && tab(r, 'Покупки').rows[0].why.includes('нет документа'));
  // после конца квартала НДС с продаж закрыт зачётом, остаток зачёта переходит дальше
  setToday('2026-10-05'); eng.version++;
  assert.equal(r2(bal(eng, '3130')), 0); assert.equal(r2(bal(eng, '1420')), r2(inp - out)); balanced(eng);
  // продажи с возвратом: и по клиентам, и по менеджерам, и в неделе директора
  for (const g of ['partner', 'item', 'manager']) { const s = rep(p, 'sales', { from: '2026-09-01', to: '2026-09-30', by: g }), t = s.blocks.find(b => b.type === 'table'); assert.equal(r2(sum(t.rows, x => x.vol)), 30, g); assert.equal(r2(sum(t.rows, x => x.rev)), r2(30 * 46400 / 1.16), g); }
});

test('проверка учёта находит ошибки и молчит, когда всё в порядке', () => {
  const p = plant(), { eng, add, call } = p, { cl } = fill(p);
  const found = who => Object.fromEntries(rep(p, 'check', {}, who).blocks.filter(b => b.type === 'table' && b.title !== 'Без замечаний').map(b => [b.title, b.rows]));
  add('output', { date: '2026-09-04', lines: [{ item: 'it-b200', q1: 57.6 }] });
  const c1 = add('contract', { partner: cl.id, no: 'А-1', date: '2026-09-01' }), c2 = add('contract', { partner: cl.id, no: 'А-2', date: '2026-09-01' });
  assert.ok(!found()['Склад уходил в минус'] && !found()['У клиента и долг, и аванс']);
  add('shipment', { date: '2026-09-05', partner: cl.id, contract: c1.id, how: 'self', car: '1', wh: 'wh-fg', lines: [{ item: 'it-b200', qty: 36, price: 0 }, { item: 'it-b200', qty: 3, price: 46400 }] }, 'admin', { force: true });
  add('payin', { date: '2026-09-06', partner: cl.id, contract: c2.id, sum: 100000 }); add('payin', { date: '2026-09-06', partner: cl.id, sum: 5000 });
  add('partner', { name: 'ТОО «СтройДом»', role: 'client' }, 'admin', { force: true });
  call('save', { kind: 'shipment', obj: { date: '2026-09-07', partner: cl.id, how: 'self', car: '2', wh: 'wh-fg', lines: [{ item: 'it-b200', qty: 3, price: 46400 }] } });
  add('payout', { date: '2026-09-03', account: 'acc-cash', article: 'ar-delivery', sum: 700, state: 'ok' }, 'admin', { force: true });
  const f = found();
  assert.equal(f['Отгружено без цены'].length, 1); assert.equal(f['У клиента и долг, и аванс'][0].v, 100000); assert.equal(f['Оплата без договора'].length, 1);
  assert.equal(f['Похожие контрагенты'].length, 1); assert.equal(f['Документы не проведены'].length, 1); assert.ok(f['Юрлица без БИН'].length === 1);
  assert.ok(!f['Баланс не сходится']); balanced(eng);
  assert.throws(() => rep(p, 'check', {}, 'sales'), /Нет доступа/);
  assert.equal(p.call('home', {}, 'warehouse').todo.filter(x => /Проверка учёта/.test(x.text)).length, 0);
});

test('закрытие месяца: подсказывает забытое, закрывает и не даёт править задним числом', () => {
  const p = plant(), { eng, add, call } = p, { sup } = fill(p);
  const gas = (date, s) => add('receipt', { date, partner: sup.id, inv: '1', serv: [{ article: 'ar-gas', text: 'Газ', sum: s }] });
  gas('2026-09-28', 116000); add('employee', { name: 'Рабочий', dept: 'prod', pay: 'month', rate: 300000, hired: '2026-01-01' });
  setToday('2026-12-03'); eng.version++; gas('2026-10-30', 120000);
  const st = (who = 'accountant') => call('work', { name: 'close' }, who), step = (r, id) => r.steps.find(s => s.id === id);
  let r = st(); assert.equal(r.month, '2026-11'); assert.equal(step(r, 'costs').state, 'todo'); assert.equal(step(r, 'costs').rows[0].v, r2(120000 / 1.16)); assert.equal(step(r, 'salary').state, 'todo');
  gas('2026-11-30', 130000); r = st(); assert.equal(step(r, 'costs').state, 'ok'); assert.ok(!step(r, 'vat'), 'ноябрь — не конец квартала'); assert.ok(step(call('work', { name: 'close', month: '2026-09' }, 'accountant'), 'vat'));
  assert.throws(() => call('work', { name: 'lockmonth', month: '2026-12' }, 'accountant'), /ещё не закончился/); assert.throws(() => call('work', { name: 'close' }, 'sales'), /Нет доступа|прав/i);
  call('work', { name: 'lockmonth', month: '2026-11' }, 'accountant'); assert.equal(eng.org.lock, '2026-12-01'); assert.equal(st().locked, true);
  assert.throws(() => add('receipt', { date: '2026-11-15', partner: sup.id, serv: [{ article: 'ar-gas', text: 'Газ', sum: 1000 }] }, 'accountant'), /закрыт/);
  assert.throws(() => call('work', { name: 'lockmonth', month: '2026-11', open: true }, 'accountant'), /директор/);
  call('work', { name: 'lockmonth', month: '2026-11', open: true }, 'director'); assert.equal(eng.org.lock, '2026-11-01');
});
