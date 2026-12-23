// Бюджет: факт совпадает с отчётом о прибыли, план считается по строкам, черновик и прогноз.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../app/core/engine.js';
import { Service } from '../app/core/service.js';
import { seedDemo } from '../app/core/demo.js';
import { REPORTS } from '../app/core/reports.js';
import { facts, budgetOf, planFact, planM3, budgetLines, monthsOfPlan, total } from '../app/core/budget.js';
import { payDays } from '../app/core/reports-plan.js';
import { setToday, r2, sum } from '../app/core/util.js';
import { plant } from './plant.js';

const near = (a, b, d = 1) => assert.ok(Math.abs(a - b) <= d, `${a} ≠ ${b}`);
function demo(day) { setToday(day); const e = new Engine(null); seedDemo(e, { now: day + 'T14:00' }); e.ledger.ensure(); return e; }

test('факт бюджета по месяцам равен отчёту о прибыли', () => {
  for (const day of ['2026-12-22', '2027-02-10']) {
    const e = demo(day), u = { id: 'u-dir', role: 'director' }, net = REPORTS.pnl.run(e, { period: 'all' }, u).blocks.find(b => b.title === 'Отчёт о прибыли').rows.at(-1), F = facts(e);
    assert.ok(F.size >= 3); for (const [m, v] of F) near(v.net, net[m] || 0, 0.05);
  }
});
test('план: выручка, сырьё, запасы и прибыль считаются по строкам', () => {
  const p = plant(); p.add('budget', { year: '2027', main: true, rows: [{ key: 'vol', m1: 100, m2: 100 }, { key: 'price', m1: 40000, m2: 40000 }, { key: 'made', m1: 200 }, { key: 'mat1', m1: 10000 }, { key: 'pay.prod', m1: 1000000 }, { key: 'pay.admin', m1: 500000, m2: 500000 }] }, 'director');
  const o = budgetOf(p.eng, '2027'), L = budgetLines(p.eng.list('article')), M = monthsOfPlan(o, L);
  // январь: выпустили 200 м³ по 15 000 ₸, продали 100 — 1,5 млн осело на складе; февраль продаёт этот запас
  assert.equal(M[0].rev, 4000000); assert.equal(M[0].mat, 2000000); assert.equal(M[0].stock, 1500000); assert.equal(M[0].net, 4000000 - 3500000 + 1500000); assert.equal(M[1].stock, -1500000); assert.equal(M[1].net, 2000000);
  const Y = total(M, L); assert.equal(Y.net, 4000000); assert.equal(Y.price, 40000); assert.equal(o.vol, 200); assert.equal(o.net, 4000000); assert.equal(planM3(p.eng, '2027-01'), 100);
});
test('основной бюджет года один, история показывает строку и месяц', () => {
  const p = plant(), a = p.add('budget', { year: '2027', main: true, rows: [{ key: 'vol', m1: 100 }] }, 'director'), b = p.add('budget', { year: '2027', name: 'осторожный', main: true, rows: [{ key: 'vol', m1: 80 }] }, 'director');
  assert.equal(p.eng.get('budget', a.id).main, false); assert.equal(budgetOf(p.eng, 2027).id, b.id); assert.throws(() => p.add('budget', { year: '27', rows: [] }, 'director'), /четыре цифры/);
  p.call('save', { kind: 'budget', obj: { ...p.eng.get('budget', b.id), rows: [{ key: 'vol', m1: 90 }] } }, 'director'); const h = p.saved.flatMap(x => x[1] || []).filter(x => x.kind === 'budget' && x.diff?.length).at(-1)?.diff || []; assert.ok(h.some(x => x.f === 'Продажи, м³' && /80/.test(x.a) && /90/.test(x.b)), JSON.stringify(h));
  assert.throws(() => p.call('list', { kind: 'budget' }, 'sales'), /доступ/i);
});
test('черновик по прошлому и прогноз на конец года', () => {
  const e = demo('2026-12-22'), s = new Service(e), u = e.get('user', 'u-dir'), r = s.call('fill', { kind: 'budget', what: 'fact', obj: { year: '2027', grow: 10, infl: 0, rows: [] } }, u).obj, F = facts(e), avg = sum(['2026-09', '2026-10', '2026-11'], m => F.get(m).vol) / 3;
  near(r.rows.find(x => x.key === 'vol').m1, avg * 1.1, 60); assert.ok(!r.rows.some(x => x.key === 'rev'));
  const R = planFact(e, '2026', '2026-01', '2026-12'); assert.equal(R.span[0], '2026-09'); assert.match(R.late, /с сентября/); const past = R.byMonth.slice(8, 11), want = sum(R.byMonth.slice(0, 8), x => x.plan.net) + sum(past, x => x.fact.net); assert.ok(R.guess.net > want); near(R.fact.net, sum(R.byMonth, x => x.fact?.net || 0), 1);
});
test('срок оплаты: предоплата — заранее, долг — по дням, частичные оплаты взвешены', () => {
  const p = plant(), pr = { from: '2026-01-01', to: '2026-12-31' };
  const ship = (d, sum) => p.eng.ledger.entries.push({ date: d, kind: 'shipment', id: d, dr: '1210', cr: '6010', v: sum, a: { partner: 'x' }, b: {} }) - 1, pay = (d, sum) => p.eng.ledger.entries.push({ date: d, kind: 'payin', id: 'p' + d, dr: '1030', cr: '1210', v: sum, a: {}, b: { partner: 'x' } }) - 1;
  p.eng.ledger.ensure(); const ix = [ship('2026-09-01', 100), pay('2026-09-11', 50), pay('2026-09-21', 50)]; p.eng.ledger.byPartner.set('x', ix); assert.equal(payDays(p.eng, ['x'], pr), 15);
  const y = [pay('2026-09-01', 100), ship('2026-09-05', 100)]; p.eng.ledger.byPartner.set('x', y); assert.equal(payDays(p.eng, ['x'], pr), -4); assert.equal(payDays(p.eng, ['нет'], pr), null);
});
