// Права ролей: стандартные, настроенные администратором, свои роли, «только свои клиенты».
import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS } from '../app/core/schema.js';
import { ROLES, AREA_KINDS, ops, stdRole, can, isBoss, baseOf, canReport } from '../app/core/rights.js';
import { blind } from '../app/core/roles.js';
import { REPORTS } from '../app/core/reports.js';
import { CUBES, allowed } from '../app/core/cube.js';
import { plant, fill, T } from './plant.js';

const rights = /[Пп]рав|доступ/;

test('все разделы программы есть в настройке прав, стандартные роли могут то, что им нужно', () => {
  plant(); assert.deepEqual(Object.keys(KINDS).filter(k => !KINDS[k].sys && !KINDS[k].aux && !['org', 'user'].includes(k)).sort(), [...AREA_KINDS].sort());
  for (const r of Object.keys(ROLES)) assert.deepEqual(blind(ROLES[r].can).filter(x => !(r === 'production' && x.kind === 'partner')), [], `${r}: документ есть, а справочника к нему не видно`);
  assert.equal(ops('order', 'wd'), 'rwd'); assert.equal(ops('order', 'p'), ''); assert.equal(ops('payin', 'p'), 'rp'); assert.equal(ops('payin', 'dwpr'), 'rwpd');
});

test('администратор меняет права роли: хранится только отличие, действует сразу, видно в журнале', () => {
  const p = plant(), x = fill(p), { eng, call, add, u } = p;
  const o = add('order', { date: T, partner: x.cl.id, ship: T, lines: [{ item: 'it-b200', qty: 12 }] }, 'sales');
  assert.throws(() => call('rightsave', { role: 'sales' }, 'director'), rights); assert.throws(() => call('rightsave', { role: 'director', can: { order: 'r' } }), /не меняются/);
  add('org', { ...eng.org, rights: { sales: { can: { opening: 'rwpd' } } } }, 'director'); assert.equal(can(u.sales, 'opening'), false, 'через карточку завода права не поменять');
  call('rightsave', { role: 'sales', can: { ...stdRole('sales').can, order: 'r', shipment: '', salary: 'r' }, see: { cost: true }, reports: { sales: true, debts: false, pnl: true } });
  assert.deepEqual(eng.org.rights.sales, { can: { order: 'r', shipment: '', salary: 'r' }, see: { cost: true }, reports: { debts: false, pnl: true }, own: false });
  assert.throws(() => call('save', { kind: 'order', obj: { ...o, note: 'x' }, rev: o.rev }, 'sales'), rights); assert.throws(() => call('list', { kind: 'shipment' }, 'sales'), rights); assert.throws(() => call('report', { name: 'debts' }, 'sales'), rights);
  assert.equal(call('list', { kind: 'salary' }, 'sales').total, 0); assert.ok(call('report', { name: 'pnl' }, 'sales').blocks.length); assert.ok(canReport(u.sales, 'sales'));
  const log = p.saved.at(-1)[1], text = [].concat(log).at(-1).diff.map(d => `${d.f}: ${d.a} → ${d.b}`).join('; '); assert.match(text, /Менеджер продаж: Заказы клиентов: видит, меняет, удаляет → видит/); assert.match(text, /закрыты отчёты: Долги клиентов/); assert.doesNotMatch(text, /…|object/);
  // вернули как было
  call('rightsave', { role: 'sales', can: stdRole('sales').can, see: { cost: false }, reports: { debts: true, pnl: false } }); assert.deepEqual(eng.org.rights, {}); assert.ok(can(u.sales, 'shipment', 'w'));
  call('rightsave', { role: 'warehouse', can: { price: '' } }); assert.equal(can(u.warehouse, 'price'), false); assert.ok(can(u.warehouse, 'shipment', 'p'), 'остальное не тронуто'); call('rightdel', { role: 'warehouse' }); assert.ok(can(u.warehouse, 'price'));
});

test('своя роль на основе готовой: логист, заместитель директора', () => {
  const p = plant(), { eng, call, add } = p, dup = f => call('rightsave', { name: 'Логист', base: 'warehouse', ...f });
  assert.throws(() => dup({ name: ' ' }), /Назовите/); assert.throws(() => dup({ base: 'admin' }), /похожа/); assert.throws(() => dup({ name: 'Бухгалтерия' }), /уже есть/);
  const { role } = dup({ about: 'Машины и рейсы', can: { inventory: '', receipt: 'r' } }); assert.ok(ROLES[role] && KINDS.user.fields.role.opts.some(x => x[0] === role));
  const log = add('user', { name: 'Марат', login: 'marat', role }), me = eng.get('user', log.id); assert.ok(can(me, 'shipment', 'p')); assert.equal(can(me, 'inventory'), false); assert.equal(can(me, 'receipt', 'w'), false); assert.equal(baseOf(me), 'warehouse');
  assert.equal(p.svc.call('boot', {}, me).org.rights[role].name, 'Логист', 'браузер получает те же права');
  assert.throws(() => call('rightdel', { role }), /Марат/); assert.throws(() => dup({}), /уже есть/);
  const z = call('rightsave', { name: 'Заместитель директора', base: 'director', see: { salary: false } }).role, d = { id: 'z', role: z }; assert.ok(isBoss(d)); assert.equal(can(d, 'user', 'w'), false); assert.equal(ROLES[z].see.includes('salary'), false);
  add('user', { ...eng.get('user', log.id), role: 'sales' }); call('rightdel', { role }); assert.equal(ROLES[role], undefined); assert.equal(can({ role }, 'order'), false, 'удалённая роль не даёт ничего');
  plant(); assert.equal(ROLES[z], undefined, 'права одного завода не попадают в другой');
});

test('«только свои клиенты»: чужие карточки, документы, долги и отчёты закрыты', () => {
  const p = plant(), x = fill(p), { eng, call, add, u } = p, two = eng.save('user', { id: 'u-two', name: 'Второй менеджер', login: 'two', role: 'sales' }, { trusted: true }), as = (m, q, who) => p.svc.call(m, q, who === 2 ? two : u.sales);
  add('output', { date: '2026-09-02', shift: 'day', lines: [{ item: 'it-b200', q1: 60 }] });
  const mine = add('partner', { name: 'Мой клиент', role: 'client', manager: 'u-sales', terms: 'defer', days: 5, limit: 9e6 }), his = add('partner', { name: 'Чужой клиент', role: 'client', manager: 'u-two', terms: 'defer', days: 5, limit: 9e6 });
  const doc = (c, m) => { const o = add('order', { date: '2026-09-03', partner: c.id, manager: m, ship: '2026-09-04', lines: [{ item: 'it-b200', qty: 12 }] }); if (eng.get('order', o.id).state !== 'work') call('act', { kind: 'order', id: o.id, act: 'start' }); return [o, add('shipment', { date: '2026-09-04', order: o.id, partner: c.id, how: 'self', car: '1', lines: [{ item: 'it-b200', qty: 6, price: 43500 }] })]; };
  const [o1, s1] = doc(mine, 'u-sales'), [o2, s2] = doc(his, 'u-two'), d2 = add('deal', { date: T, partner: his.id, manager: 'u-two', lines: [] }), names = r => r.rows.map(q => q.id);
  assert.equal(as('list', { kind: 'partner' }).rows.some(q => q.id === his.id), true, 'обычный менеджер видит всех');
  call('rightsave', { role: 'sales', own: true });
  assert.equal(names(as('list', { kind: 'partner' })).includes(his.id), false); assert.ok(names(as('list', { kind: 'partner' })).includes(mine.id)); assert.ok(names(as('list', { kind: 'partner' })).includes(x.cl.id), 'клиент без менеджера виден всем');
  for (const [kind, a, b] of [['order', o1, o2], ['shipment', s1, s2]]) { const l = names(as('list', { kind })); assert.ok(l.includes(a.id) && !l.includes(b.id), kind); assert.throws(() => as('get', { kind, id: b.id }), /другим менеджером/); assert.ok(as('get', { kind, id: b.id }, 2).obj); }
  assert.throws(() => as('texts', { kind: 'partner', id: his.id }), /другим менеджером/); assert.throws(() => as('make', { kind: 'order', base: { kind: 'deal', id: d2.id } }), /другим менеджером/);
  assert.equal(as('search', { q: 'чужой' }).rows.length, 0); assert.equal(as('pick', { kind: 'partner', q: 'чужой' }).rows.length, 0);
  assert.equal(JSON.stringify(as('work', { name: 'ship', date: '2026-09-04' })).includes('Чужой'), false); assert.equal(JSON.stringify(as('work', { name: 'funnel' })).includes(d2.id), false); assert.equal(JSON.stringify(as('home')).includes('Чужой'), false);
  for (const n of Object.keys(REPORTS)) if (canReport(u.sales, n)) { const need = (REPORTS[n].params || []).find(q => q.req)?.name; assert.equal(JSON.stringify(as('report', { name: n, params: { period: 'all', from: '2026-01-01', to: '2026-12-31', manager: 'u-two', ...(need === 'partner' ? { partner: mine.id } : need === 'item' ? { item: 'it-b200' } : {}) } })).includes('Чужой клиент'), false, 'отчёт ' + n); }
  assert.match(JSON.stringify(as('report', { name: 'debts' })), /Мой клиент/); assert.throws(() => as('report', { name: 'recon', params: { partner: his.id } }), /другим менеджером/); assert.throws(() => as('report', { name: 'top10' }), rights);
  for (const src of Object.keys(CUBES)) if (allowed(u.sales, src)) assert.equal(JSON.stringify(as('cube', { spec: { src, rows: [CUBES[src].dims.partner ? 'partner' : Object.keys(CUBES[src].dims)[0]], from: '2026-01-01', to: '2026-12-31' } })).includes('Чужой клиент'), false, 'конструктор ' + src);
  assert.ok(allowed(u.sales, 'sales') && !allowed(u.sales, 'claims')); assert.equal(as('talk', { kind: 'partner', id: mine.id }).people.some(q => q.id === 'u-two'), false, 'в обсуждении нельзя позвать того, кому запись закрыта');
});
