// Зарплата: законы РК, рабочий календарь, табель, ведомость, проводки, выплата и доступ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { plant, balanced } from './plant.js';
import { payRates, payTax, workDays, holidays, dayOff, planned, normOf, markOf, bornOf, tabelOf, avgDay, TAXES } from '../app/core/pay.js';
import { setToday, r2, sum } from '../app/core/util.js';

/** Сумма всех счетов — ноль (склад здесь нарочно в минусе: сырьё не приходовали). */
const even = eng => assert.ok(Math.abs(sum([...eng.ledger.ensure().bal.values()], x => x[0])) < 0.02);
const pick = (o, ...k) => Object.fromEntries(k.map(x => [x, o[x]]));
const months = (org, y, w) => Array.from({ length: 12 }, (_, i) => workDays(org, `${y}-${String(i + 1).padStart(2, '0')}`, w));

test('налоги с зарплаты совпадают с опубликованными примерами', () => {
  const R6 = payRates({}, '2026-11-30'), R7 = payRates({}, '2027-01-31');
  assert.deepEqual(pick(payTax(300000, {}, R6), 'opv', 'vosms', 'ipn', 'sn', 'so', 'oosms', 'opvr'), { opv: 30000, vosms: 6000, ipn: 13425, sn: 15840, so: 13500, oosms: 9000, opvr: 10500 });
  assert.deepEqual(pick(payTax(300000, {}, R7), 'ipn', 'opvr'), { ipn: 12321, opvr: 13500 });
  // льготы
  const pens = payTax(300000, { cat: 'pens' }, R6), inv3 = payTax(300000, { cat: 'inv3' }, R6), inv12 = payTax(300000, { cat: 'inv12' }, R6);
  assert.deepEqual(pick(pens, 'opv', 'vosms', 'opvr', 'so', 'oosms', 'ipn', 'sn'), { opv: 0, vosms: 0, opvr: 0, so: 0, oosms: 0, ipn: 17025, sn: 18000 });
  assert.deepEqual(pick(inv3, 'opv', 'vosms', 'ipn', 'so', 'oosms'), { opv: 30000, vosms: 0, ipn: 0, so: 13500, oosms: 0 });
  assert.deepEqual(pick(inv12, 'opv', 'vosms', 'opvr', 'ipn', 'so'), { opv: 0, vosms: 0, opvr: 0, ipn: 0, so: 15000 });
  assert.equal(payTax(300000, { born: '1974-12-31' }, R6).opvr, 0, 'взносы завода — только за родившихся с 1975 года');
  assert.equal(payTax(300000, { ded: false }, R6).ipn, 26400, 'без заявления вычета нет');
  // границы: 50, 20, 40 и 7 минимальных зарплат
  assert.deepEqual(pick(payTax(6000000, {}, R6), 'opv', 'vosms', 'oosms', 'so', 'opvr'), { opv: 425000, vosms: 34000, oosms: 102000, so: 29750, opvr: 148750 });
  assert.equal(payTax(60000, {}, R6).so, 4250, 'социальные отчисления — не меньше чем с одной минимальной зарплаты');
  // прогрессивная ставка: часть дохода с начала года выше 8 500 МРП — по 15 %
  assert.equal(payTax(1000000, {}, R6, { yt: 36762500 }).ipn, Math.round((1000000 - 100000 - 20000 - 129750) * 0.15));
  assert.deepEqual(pick(payTax(0, {}, R6), 'opv', 'so', 'sn'), { opv: 0, so: 0, sn: 0 });
});

test('ставки на новый год вписываются в настройках, без них программа предупреждает', () => {
  assert.equal(payRates({}, '2028-01-31').known, false); assert.equal(payRates({}, '2028-01-31').from, 2027);
  const R = payRates({ pay: [{ year: 2028, mrp: 5000, mzp: 120000, opvr: 5, opv: null }] }, '2028-03-31');
  assert.equal(R.known, true); assert.deepEqual(pick(R, 'mrp', 'mzp', 'opvr', 'opv'), { mrp: 5000, mzp: 120000, opvr: 5, opv: 10 });
  const p = plant(); setToday('2028-02-03'); p.add('employee', { name: 'Первый', rate: 300000 });
  const f = p.call('fill', { kind: 'salary', what: 'staff', obj: p.call('make', { kind: 'salary' }).obj }).obj; assert.equal(f.date, '2028-01-31', 'в начале месяца предлагается прошлый');
  const d = p.add('salary', f); assert.ok(p.call('get', { kind: 'salary', id: d.id }).panel.some(x => /Проверьте ставки/.test(x.title)));
  assert.ok(p.call('report', { name: 'check' }).blocks.some(b => /ставок/i.test(b.title) && b.rows.length), 'проверка учёта напоминает о ставках');
});

test('рабочий календарь 2026 и 2027 годов, переносы и графики', () => {
  assert.deepEqual(months({}, 2026), [19, 20, 18, 22, 17, 22, 22, 21, 22, 21, 21, 22]); assert.deepEqual(months({}, 2027), [18, 20, 18, 22, 18, 22, 21, 22, 22, 20, 22, 22]);
  assert.ok(holidays(2026).has('2026-03-24')); assert.ok(holidays(2027).has('2027-01-04'));
  const org = { offs: [{ date: '2026-12-31', work: false }, { date: '2026-12-26', work: true }] }; assert.equal(dayOff(org, '2026-12-31'), true); assert.equal(dayOff(org, '2026-12-26'), false); assert.equal(workDays(org, '2026-12'), 22);
  const two = { sched: '22', anchor: '2026-12-02' }; assert.deepEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'].map(d => planned(two, d, {}) > 0), [false, true, true, false, false, true]);
  assert.equal(planned({ sched: '13', anchor: '2026-12-01' }, '2026-12-05', {}), 22); assert.equal(planned({ hired: '2026-12-10' }, '2026-12-09', {}), 0); assert.equal(planned({ fired: '2026-12-10' }, '2026-12-11', {}), 0);
  assert.equal(normOf({ sched: '5', hired: '2026-12-21' }, '2026-12', {}), 22, 'норма не зависит от даты приёма');
  assert.deepEqual(['8', '11,5', 'о', 'б', 'C', '25', 'кофе', '-3'].map(markOf), ['8', '11.5', 'О', 'Б', 'С', '', '', '']);
  assert.equal(bornOf('750101300123'), '1975-01-01'); assert.equal(bornOf('051231500123'), '2005-12-31'); assert.equal(bornOf('123'), null);
});

test('табель → ведомость → проводки → выплата и налоги', () => {
  const p = plant(), { eng, add, call } = p; setToday('2026-12-31');
  const boss = add('employee', { name: 'Абаев', dept: 'admin', rate: 660000, iin: '700101300123' }), shift = add('employee', { name: 'Бекова', dept: 'prod', pay: 'day', rate: 15000, sched: '22', anchor: '2026-12-01' }), hour = add('employee', { name: 'Валиев', dept: 'prod', pay: 'hour', rate: 2000 }), piece = add('employee', { name: 'Гусев', dept: 'prod', pay: 'piece', rate: 1000 }), late = add('employee', { name: 'Дулатов', dept: 'sales', rate: 220000, hired: '2026-12-21' }), gone = add('employee', { name: 'Ержанов', dept: 'sales', rate: 220000, fired: '2026-11-30' });
  assert.equal(boss.born, '1970-01-01', 'дата рождения взялась из ИИН');
  eng.patch('org', 'main', { neg: true }); add('output', { date: '2026-12-03', lines: [{ item: 'it-b200', q1: 40 }] }); add('output', { date: '2026-12-04', lines: [{ item: 'it-b200', q1: 60 }] });
  // табель ведёт мастер: видит людей и график, но не ставки
  const t = call('fill', { kind: 'tabel', what: 'sched', obj: { ...call('make', { kind: 'tabel' }, 'production').obj, dept: 'prod' } }, 'production').obj; assert.equal(t.date, '2026-12-31'); assert.deepEqual(t.lines.map(x => x.employee), [shift.id, hour.id, piece.id]);
  const marks = id => t.lines.find(x => x.employee === id), set = (id, day, v) => { const a = marks(id).m.split(','); a[day - 1] = v; marks(id).m = a.join(','); };
  assert.equal(marks(hour.id).days, 22); assert.equal(marks(hour.id).hours, 176); assert.equal(marks(shift.id).days, 16);
  for (let d = 7; d <= 13; d++) set(hour.id, d, 'О'); set(hour.id, 14, '4'); set(piece.id, 4, 'Б'); set(shift.id, 1, 'н');
  const tab = add('tabel', { ...t, done: true }, 'production'), h = tab.lines.find(x => x.employee === hour.id); assert.deepEqual(pick(h, 'days', 'hours', 'vac', 'sick'), { days: 17, hours: 132, vac: 5, sick: 0 }, 'неделя отпуска — это 5 рабочих дней, выходные не считаются');
  assert.throws(() => add('tabel', { date: '2026-12-31', lines: [{ employee: hour.id, m: '8' }] }), /уже есть в другом табеле/);
  assert.equal(call('get', { kind: 'employee', id: hour.id }, 'production').obj.rate, undefined);
  // ведомость
  const f = call('fill', { kind: 'salary', what: 'staff', obj: call('make', { kind: 'salary' }).obj }).obj, line = id => f.lines.find(x => x.employee === id); assert.equal(f.date, '2026-12-31'); assert.equal(f.work, 22);
  assert.equal(line(boss.id).base, 660000); assert.equal(line(shift.id).base, 15 * 15000, 'одна неявка'); assert.equal(line(hour.id).base, 132 * 2000); assert.equal(line(hour.id).vac, 5 * 16000, 'средний дневной — из ставки, пока начислений не было');
  assert.equal(line(piece.id).base, 40 * 1000, 'сделка — только за дни, когда человек работал'); assert.equal(line(late.id).base, Math.round(220000 * 9 / 22), 'принят 21 декабря'); assert.equal(line(gone.id), undefined);
  assert.equal(line(boss.id).opvr, 0, 'родился до 1975 года'); assert.equal(line(late.id).opvr, Math.round(line(late.id).gross * 0.035));
  f.lines.find(x => x.employee === hour.id).bonus = 50000; f.lines.find(x => x.employee === hour.id).hold = 10000; const o = add('salary', f);
  assert.equal(o.total, r2(sum(o.lines, x => x.base + x.bonus + x.vac + x.sick))); assert.equal(o.pay, r2(o.total - o.held - 10000)); assert.equal(o.cost, r2(o.total + o.taxSum)); even(eng);
  for (const [k] of TAXES) assert.equal(-eng.ledger.balance('3190', { tax: k }).v, r2(sum(o.lines, x => x[k])), 'на счёте налогов: ' + k); assert.equal(-eng.ledger.balance('3190', { tax: 'hold' }).v, 10000);
  assert.equal(-eng.ledger.balance('3350', {}).v, o.pay);
  assert.throws(() => add('salary', { date: '2026-12-31', lines: [{ employee: boss.id, base: 1000 }] }), /уже начислена/); assert.throws(() => add('salary', { date: '2026-12-31', lines: [{ employee: boss.id, base: 1 }, { employee: boss.id, base: 1 }] }), /дважды/);
  // календарь платежей и отчёт: каждый налог отдельно, срок — 25 января
  const plan = call('report', { name: 'payplan', params: { days: '60' } }).blocks.find(b => b.title === 'Календарь').rows.filter(x => /Налоги с зарплаты/.test(x.what)); assert.equal(plan.length, 8); assert.ok(plan.every(x => x.date === '2027-01-25')); assert.equal(r2(sum(plan, x => x.out)), r2(o.held + o.hold + o.taxSum));
  const rep = call('report', { name: 'payroll', params: { period: 'month' } }), tx = rep.blocks.find(b => b.title === 'Налоги и взносы').rows, ppl = rep.blocks.find(b => b.title === 'По сотрудникам'); assert.equal(tx.find(x => x.k === 'opv').got, r2(sum(o.lines, x => x.opv))); assert.equal(ppl.sums.cost, o.cost); assert.equal(ppl.sums.sum, o.pay); assert.throws(() => call('report', { name: 'payroll' }, 'production'), /Нет доступа|доступ/i);
  // больничный: не больше 25 МРП в месяц
  const sick = call('fill', { kind: 'tabel', what: 'sched', obj: { date: '2026-11-30', dept: 'admin', lines: [] } }).obj; sick.lines[0].m = sick.lines[0].m.split(',').map(x => x ? 'Б' : '').join(','); add('tabel', sick);
  const s = call('fill', { kind: 'salary', what: 'staff', obj: { ...call('make', { kind: 'salary' }).obj, date: '2026-11-30' } }).obj.lines.find(x => x.employee === boss.id); assert.equal(s.base, 0); assert.equal(s.sick, 25 * 4325);
  // выплата одним документом и налоги отдельными платежами
  const pay = call('make', { kind: 'payout', base: { kind: 'salary', id: o.id } }).obj; assert.equal(pay.sum, o.pay); assert.equal(pay.staff.length, o.lines.length); add('payout', { ...pay, account: 'acc-bank' }); assert.equal(eng.ledger.balance('3350', {}).v, 0);
  assert.throws(() => call('make', { kind: 'payout', base: { kind: 'salary', id: o.id } }), /уже выплачено/);
  call('act', { kind: 'salary', id: o.id, act: 'paytax' }); const taxes = eng.linked('salary', o.id, 'payout').filter(x => x.tax); assert.deepEqual(taxes.map(x => x.tax).sort(), ['hold', ...TAXES.map(x => x[0])].sort()); assert.ok(taxes.every(x => x.due === '2027-01-25' && !x.posted));
  assert.throws(() => call('act', { kind: 'salary', id: o.id, act: 'paytax' }), /уже созданы/); for (const x of taxes) call('post', { kind: 'payout', id: x.id }); assert.equal(eng.ledger.balance('3190', {}).v, 0); even(eng);
  // чужие глаза: снабжение видит платежи поставщикам, но не зарплату
  const seen = call('list', { kind: 'payout' }, 'supply').rows; assert.equal(seen.length, 0); assert.throws(() => call('get', { kind: 'payout', id: taxes[0].id }, 'supply'), /директор и бухгалтерия/); assert.equal(call('search', { q: taxes[0].no }, 'supply').rows.length, 0); assert.equal(call('list', { kind: 'payout' }, 'accountant').rows.length, 9);
  assert.throws(() => call('get', { kind: 'salary', id: o.id }, 'production'), /Нет доступа/); assert.throws(() => call('list', { kind: 'tabel' }, 'viewer'), /Нет доступа/);
});

test('налог с начала года: порог 15 %, ручная правка и закрытый период', () => {
  const p = plant(), { eng, add, call } = p; setToday('2026-12-31'); const e = add('employee', { name: 'Топ', dept: 'admin', rate: 8000000 }); let all = 0;
  const doc = m => add('salary', call('fill', { kind: 'salary', what: 'staff', obj: { ...call('make', { kind: 'salary' }).obj, date: m } }).obj);
  for (const m of ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']) all += doc(m).lines[0].inc; const six = doc('2026-06-30').lines[0]; assert.equal(six.yt, all);
  const lim = 8500 * 4325, tax = x => Math.min(x, lim) * 0.1 + Math.max(0, x - lim) * 0.15; assert.equal(six.ipn, Math.round(tax(all + six.inc) - tax(all)));
  assert.equal(avgDay(eng, e, '2026-07'), r2(6 * 8000000 / sum(['01', '02', '03', '04', '05', '06'], m => workDays(eng.org, '2026-' + m))));
  // налог, вписанный руками, не пересчитывается
  const d = add('salary', { date: '2026-07-31', lines: [{ employee: e.id, base: 100000, ipn: 777, opv: 1, vosms: 2, own: true }] }); assert.deepEqual(pick(d.lines[0], 'ipn', 'opv', 'vosms', 'sum'), { ipn: 777, opv: 1, vosms: 2, sum: 99220 });
  // закрытый месяц: табель меняет только администратор
  const t = add('tabel', { date: '2026-07-31', lines: [{ employee: e.id, m: '8,8' }] }, 'accountant'); eng.patch('org', 'main', { lock: '2026-08-01' }); assert.throws(() => call('save', { kind: 'tabel', obj: { ...t, note: 'x' } }, 'accountant'), /закрыт/); assert.equal(tabelOf(eng, '2026-07').get(e.id).hours, 16);
});

test('ведомости прошлых версий и одна ставка сверху работают по-старому', () => {
  const p = plant(), { eng, add } = p; setToday('2026-12-31'); const e = add('employee', { name: 'Старый', dept: 'prod', rate: 100000 });
  eng.load([{ kind: 'salary', obj: { id: 'old1', rev: 1, no: 'ЗН-00001', date: '2026-10-31', tax: 20, taxSum: 20000, total: 100000, hold: 5000, pay: 95000, posted: true, lines: [{ employee: e.id, base: 100000, hold: 5000, sum: 95000 }] } }]); assert.equal(eng.get('salary', 'old1').mode, 'flat');
  assert.equal(-eng.ledger.balance('3190', {}).v, 25000); assert.equal(-eng.ledger.balance('3350', { employee: e.id }).v, 95000); balanced(eng);
  const o = add('salary', { date: '2026-11-30', mode: 'flat', tax: 20, lines: [{ employee: e.id, base: 200000, bonus: 10000 }] }); assert.deepEqual(pick(o, 'total', 'held', 'taxSum', 'pay', 'cost'), { total: 210000, held: 0, taxSum: 42000, pay: 210000, cost: 252000 }); balanced(eng);
  p.call('act', { kind: 'salary', id: o.id, act: 'paytax' }); const x = eng.linked('salary', o.id, 'payout'); assert.equal(x.length, 1); assert.equal(x[0].sum, 42000); assert.equal(x[0].tax, null);
});

test('загрузка сотрудников из Excel понимает график, вид оплаты и ИИН', () => {
  const { eng, call } = plant(), iin = '850615300017'; // выдуманный номер: мужчина, 15.06.1985
  const rows = [{ name: 'Иванов Иван', post: 'Оператор', dept: 'Цех', pay: 'за смену', rate: '15 000', sched: '2 через 2', hired: '01.02.2024', iin, iik: 'kz12 3456' }, { name: 'Петров Пётр', dept: 'Склад', pay: 'сдельно, м3', rate: 210, sched: '5/2' }, { name: 'Ошибкин', iin: '991399300017' }];
  const dry = call('import', { target: 'employees', rows, dry: true }, 'accountant'); assert.equal(dry.errors.length, 1); assert.match(dry.errors[0].msg, /ИИН/);
  call('import', { target: 'employees', rows: rows.slice(0, 2) }, 'accountant'); const a = eng.list('employee', x => x.name === 'Иванов Иван')[0], b = eng.list('employee', x => x.name === 'Петров Пётр')[0];
  assert.deepEqual([a.dept, a.pay, a.rate, a.sched, a.hired, a.born, a.iik], ['prod', 'day', 15000, '22', '2024-02-01', '1985-06-15', 'KZ123456']); assert.deepEqual([b.dept, b.pay, b.sched], ['sales', 'piece', '5']);
});

test('закрытие месяца напоминает о табелях, зарплате и просроченных налогах', () => {
  const { eng, call, add } = plant(); eng.patch('org', 'main', { neg: true }, { trusted: true });
  const em = add('employee', { name: 'Иванов', pay: 'month', rate: 300000 }).id, step = (m, id) => call('work', { name: 'close', month: m }, 'accountant').steps.find(x => x.id === id);
  assert.equal(step('2026-08', 'tabel').state, 'todo'); assert.equal(step('2026-08', 'salary').state, 'todo'); assert.match(step('2026-08', 'tabel').text, /Иванов/);
  const t = add('tabel', { date: '2026-07-31', lines: [{ employee: em }] }); call('fill', { kind: 'tabel', obj: t, what: 'sched' }); add('tabel', call('fill', { kind: 'tabel', obj: t, what: 'sched' }).obj); assert.equal(step('2026-07', 'tabel').state, 'ok');
  add('salary', call('fill', { kind: 'salary', obj: { date: '2026-07-31', mode: 'law' }, what: 'staff' }).obj); assert.equal(step('2026-07', 'salary').state, 'ok');
  // налоги за июль надо было заплатить до 25 августа, сегодня 15 сентября
  assert.equal(step('2026-08', 'paytax').state, 'warn'); assert.match(step('2026-08', 'paytax').text, /ОПВ/);
});

test('о выплате сотруднику не узнают из обсуждений и уведомлений', () => {
  const { eng, call, add } = plant(), em = add('employee', { name: 'Иванов', pay: 'month', rate: 300000 }).id;
  const o = add('payout', { date: '2026-09-15', article: 'ar-salary', employee: em, sum: 100000 }, 'accountant', { post: undefined });
  assert.ok(!call('talk', { kind: 'payout', id: o.id }, 'accountant').people.some(x => x.id === 'u-supply'), 'снабжение нельзя упомянуть'); call('say', { kind: 'payout', id: o.id, text: 'Выдать сегодня', at: ['u-supply', 'u-director'] }, 'accountant');
  assert.equal(call('bell', {}, 'supply').n, 0); assert.ok(call('bell', {}, 'director').n >= 1); assert.throws(() => call('talk', { kind: 'payout', id: o.id }, 'supply'));
  // а свои заявки поставщикам снабжение видит как раньше
  const s = add('partner', { name: 'Поставщик', role: 'supplier' }), x = add('payout', { date: '2026-09-15', article: 'ar-supplier', partner: s.id, sum: 5000 }, 'supply', { post: undefined }); assert.ok(call('list', { kind: 'payout' }, 'supply').rows.some(r => r.id === x.id)); assert.ok(!call('list', { kind: 'payout' }, 'supply').rows.some(r => r.id === o.id)); assert.ok(eng.get('payout', o.id));
});
