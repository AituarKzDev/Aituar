// Конструктор отчётов: итоги равны готовым отчётам, права, отбор, расшифровка до документов.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../app/core/engine.js';
import { Service } from '../app/core/service.js';
import { seedDemo } from '../app/core/demo.js';
import { REPORTS } from '../app/core/reports.js';
import { CUBES, SAMPLES, tidy } from '../app/core/cube.js';
import { setToday, sum, r2 } from '../app/core/util.js';

setToday('2026-12-22'); const eng = new Engine(null); seedDemo(eng, { now: '2026-12-22T14:00' }); const svc = new Service(eng), U = id => eng.get('user', id), dir = U('u-dir'), run = (spec, who = dir) => svc.call('cube', { spec }, who), tab = r => r.blocks.find(b => b.type === 'table'), kpis = r => Object.fromEntries(r.blocks[0].items.map(x => [x.label, x.v]));
const near = (a, b, d = 0.5) => assert.ok(Math.abs(a - b) <= d, `${a} ≠ ${b}`), rep = (name, p = { period: 'year' }) => REPORTS[name].run(eng, p, dir, svc), kpi = (r, l) => r.blocks.flatMap(b => b.type === 'kpi' ? b.items : []).find(x => x.label === l).v;

test('итоги совпадают с готовыми отчётами', () => {
  const s = kpis(run({ src: 'sales', meas: ['rev', 'vol', 'margin', 'docs'] })), R = rep('sales'); near(s['Выручка без НДС'], kpi(R, 'Выручка без НДС')); near(s['Объём, м³'], kpi(R, 'Отгружено'), 0.01); near(s['Маржа'], kpi(R, 'Маржа'));
  const c = kpis(run({ src: 'money', meas: ['inn', 'out'] })), K = rep('cash'); near(c['Пришло'], kpi(K, 'Пришло')); near(c['Ушло'], kpi(K, 'Ушло'));
  const o = kpis(run({ src: 'output', meas: ['all', 'bad'] })), want = eng.list('output', x => x.posted); near(o['Годных всего, м³'], sum(want, x => x.vol + x.vol2), 0.01); near(o['Бой, м³'], sum(want, x => x.bad), 0.01);
  const p = kpis(run({ src: 'pay', meas: ['gross', 'net', 'full'] })), S = eng.list('salary', x => x.posted); near(p['Начислено'], sum(S, x => x.total)); near(p['На руки'], sum(S, x => x.pay)); near(p['Обошлось заводу'], sum(S, x => x.cost), 5);
  const m = tab(run({ src: 'mats', rows: ['item'], meas: ['norm', 'fact'], period: 'month' })), M = rep('materials', { period: 'month' }).blocks[1].rows; for (const x of M) { const y = m.rows.find(r => r.name === x.name); near(y.m1, x.fact, 0.01); near(y.m0, x.norm, 0.01); }
  const net = rep('pnl').blocks.find(b => b.title === 'Отчёт о прибыли').rows, C = tab(run({ src: 'costs', rows: ['dept'], meas: ['sum'] })).rows, row = n => net.find(r => r.name === n).total; near(C.find(x => x.name === 'Продажа и доставка').m0, row('Расходы на продажу')); near(C.find(x => x.name === 'Управление').m0, row('Расходы на управление')); near(C.find(x => x.name === 'Проценты по кредитам').m0, row('Проценты по кредитам'));
});
test('строки, подытоги и колонки складываются', () => {
  const t = tab(run({ src: 'sales', rows: ['manager', 'partner', 'item'], col: 'month', meas: ['rev', 'price'] })), top = t.rows.filter(r => r._lvl === 0), mid = t.rows.filter(r => r._lvl === 1), low = t.rows.filter(r => r._lvl === 2), n = t.cols.filter(c => /^c\d+m0$/.test(c.name)).length;
  assert.ok(top.length >= 2 && n >= 4); near(sum(top, r => r.m0), t.sums.m0); near(sum(mid, r => r.m0), t.sums.m0); near(sum(low, r => r.m0), t.sums.m0); for (let j = 0; j < n; j++) near(sum(top, r => r[`c${j}m0`] || 0), t.sums[`c${j}m0`]); near(sum(Array.from({ length: n }, (_, j) => t.sums[`c${j}m0`])), t.sums.m0);
  assert.ok(t.sums.m1 > 30000 && t.sums.m1 < 45000, 'средняя цена — не сумма средних'); assert.deepEqual(top.map(r => r.m0), [...top.map(r => r.m0)].sort((a, b) => b - a));
  const T = tab(run({ src: 'sales', rows: ['partner'], meas: ['rev', 'docs'], top: 10 })); assert.equal(T.rows.length, 11); assert.match(T.rows.at(-1).name, /^Прочие \(\d+\)$/); near(sum(T.rows, r => r.m0), T.sums.m0);
  const Z = tab(run({ src: 'sales', rows: ['partner'], meas: ['rev'], sort: { by: 'name', dir: 1 } })).rows.map(r => r.name); assert.deepEqual(Z, [...Z].sort((a, b) => a.localeCompare(b, 'ru')));
});
test('отбор и расшифровка до документов', () => {
  const spec = { src: 'sales', rows: ['partner', 'item'], meas: ['rev', 'vol', 'docs'], filt: { itype: ['product'] } }, t = tab(run(spec)), r = t.rows.find(x => x._lvl === 1), d = svc.call('cubedocs', { spec, path: r._path }, dir);
  assert.ok(d.rows.length && d.rows.every(x => x._open)); near(sum(d.rows, x => x.m0), r.m0); assert.ok(d.title.includes('→'));
  const v = svc.call('cubevals', { spec, dim: 'itype' }, dir).rows; assert.ok(v.some(x => x.id === 'product') && v.some(x => x.id === 'goods'), 'в списке для отбора видны и неотмеченные значения');
  const cut = run({ ...spec, top: 10, rows: ['partner'] }), rest = tab(cut).rows.at(-1); near(sum(svc.call('cubedocs', { spec: cut.spec, path: rest._path }, dir).rows, x => x.m0), rest.m0);
});
test('права: закрытые источники и показатели не отдаются', () => {
  const s1 = U('u-s1'); assert.throws(() => run({ src: 'pay' }, s1), /доступ/i); assert.throws(() => run({ src: 'money' }, s1), /доступ/i); assert.throws(() => run({ src: '__proto__' }, dir), /доступ/i);
  const r = run({ src: 'sales', meas: ['rev', 'margin', 'cogs'], sort: { by: 'margin' } }, s1); assert.deepEqual(r.spec.meas, ['rev']); assert.equal(r.spec.sort, null); const m = svc.call('views', {}, s1); assert.ok(!m.menu.some(x => x.id === 'pay' || x.id === 'costs')); assert.ok(!m.menu.find(x => x.id === 'sales').meas.some(x => x.id === 'margin'));
  assert.deepEqual(tidy({ src: 'sales', rows: ['constructor', 'item'], col: 'item', meas: ['toString'] }, dir).rows, ['item']);
});
test('сохранённые отчёты: свои, общие, чужие', () => {
  const s1 = U('u-s1'), s2 = U('u-s2'), a = svc.call('viewsave', { name: 'Мой', spec: { src: 'sales', rows: ['item'] } }, s1).id, b = svc.call('viewsave', { name: 'Для всех', all: true, spec: { src: 'sales', rows: ['partner'], meas: ['rev', 'margin'] } }, dir).id, names = u => svc.call('views', {}, u).rows.filter(x => !/^view-/.test(x.id)).map(x => x.name);
  assert.deepEqual(names(s1), ['Для всех', 'Мой']); assert.deepEqual(names(s2), ['Для всех']); assert.throws(() => svc.call('viewdel', { id: a }, s2), /чужой/); assert.throws(() => svc.call('viewsave', { id: b, name: 'x', spec: { src: 'sales' } }, s1), /чужой/); assert.throws(() => svc.call('viewsave', { name: ' ', spec: { src: 'sales' } }, s1), /Назовите/);
  svc.call('viewsave', { id: a, name: 'Мой новый', spec: { src: 'sales', rows: ['month'] } }, s1); assert.ok(names(s1).includes('Мой новый')); svc.call('viewdel', { id: a }, s1); assert.deepEqual(names(s1), ['Для всех']); assert.throws(() => svc.call('list', { kind: 'view' }, dir), /доступ/i);
});
test('все источники, все разрезы и примеры строятся без ошибок', () => {
  for (const [src, C] of Object.entries(CUBES)) { for (const d of [...Object.keys(C.dims), 'month', 'week', 'day', 'wday', 'quarter', 'year']) { const r = run({ src, rows: [d], col: d === 'month' ? 'week' : 'month', meas: Object.keys(C.meas), period: 'all' }); assert.ok(r.facts > 0, src); const t = tab(r); assert.ok(t.rows.length && t.rows.every(x => x.name && x.name !== 'undefined'), src + '.' + d); } }
  for (const [n, s] of SAMPLES) { const r = run(s); assert.ok(tab(r).rows.length, n); assert.equal(r.spec.src, s.src); assert.deepEqual(r.spec.rows, s.rows, n); assert.deepEqual(r.spec.meas, s.meas, n); }
});
