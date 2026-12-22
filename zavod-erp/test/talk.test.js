// Обсуждение, уведомления и объединение дублей.
import test from 'node:test';
import assert from 'node:assert/strict';
import { r2 } from '../app/core/util.js';
import { plant, fill, balanced, BINS } from './plant.js';

test('обсуждение: сообщение доходит причастным, видно только тем, кому видна запись', () => {
  const p = plant(), { eng, call, u } = p, { cl } = fill(p);
  const o = call('save', { kind: 'order', obj: { partner: cl.id, ship: '2026-09-20', how: 'self', lines: [{ item: 'it-b200', qty: 36 }] } }, 'sales').obj, bell = who => call('bell', {}, who);
  const t = call('say', { kind: 'order', id: o.id, text: 'Клиент просит машину до 10:00', at: [u.warehouse.id, u.production.id] }, 'accountant');
  assert.equal(t.notes.length, 1); assert.deepEqual(t.notes[0].to, [u.warehouse.name], 'производство заказов не видит — звать его бесполезно');
  assert.equal(bell('sales').n, 1, 'автор заказа узнаёт без упоминания'); assert.equal(bell('warehouse').n, 1); assert.equal(bell('production').n, 0); assert.equal(bell('accountant').n, 0, 'себе не напоминаем');
  assert.equal(bell('sales').rows[0].kind, 'order'); assert.match(bell('sales').rows[0].title, /Заказ/);
  assert.equal(call('get', { kind: 'order', id: o.id }, 'sales').talk.un, 1); const seen = call('talk', { kind: 'order', id: o.id }, 'sales'); assert.equal(seen.notes[0].fresh, true); assert.equal(bell('sales').n, 0, 'прочитано'); assert.equal(bell('warehouse').n, 1);
  call('say', { kind: 'order', id: o.id, text: 'Сделаем' }, 'warehouse'); assert.equal(bell('accountant').n, 1, 'кто писал раньше — тоже участник');
  assert.throws(() => call('say', { kind: 'order', id: o.id, text: 'x' }, 'viewer'), /Только просмотр/); assert.throws(() => call('talk', { kind: 'salary', id: 'x' }, 'sales'), /Нет доступа/); assert.throws(() => call('list', { kind: 'note' }, 'admin'), /Нет доступа/); assert.throws(() => call('get', { kind: 'file', id: 'x' }, 'admin'), /Нет доступа/);
  assert.throws(() => call('unsay', { id: t.notes[0].id }, 'sales'), /своё/); call('unsay', { id: t.notes[0].id }, 'accountant'); assert.equal(call('talk', { kind: 'order', id: o.id }, 'sales').notes.length, 1);
  call('seen', {}, 'accountant'); assert.equal(bell('accountant').n, 0); const v = eng.version; call('say', { kind: 'order', id: o.id, text: 'ещё' }, 'sales'); assert.equal(eng.version, v, 'сообщения не заставляют пересчитывать учёт');
});

test('программа сама сообщает: согласовать, согласовано, вернули, поручена задача', () => {
  const p = plant(), { call, u } = p, { cl, sup } = fill(p), bell = who => call('bell', {}, who).rows.map(x => x.text);
  const o = call('save', { kind: 'order', obj: { partner: cl.id, ship: '2026-09-20', how: 'self', byList: false, lines: [{ item: 'it-b200', qty: 36, price: 30000 }] } }, 'sales').obj;
  call('act', { kind: 'order', id: o.id, act: 'start' }, 'sales'); assert.match(bell('director')[0], /Согласуйте заказ .*цена ниже/); assert.equal(bell('sales').length, 0);
  call('act', { kind: 'order', id: o.id, act: 'reject', args: { text: 'слишком дёшево' } }, 'director'); assert.match(bell('sales')[0], /вернули: слишком дёшево/); call('seen', {}, 'sales');
  call('act', { kind: 'order', id: o.id, act: 'start' }, 'sales'); call('act', { kind: 'order', id: o.id, act: 'approve' }, 'director'); assert.match(bell('sales')[0], /согласован/);
  call('save', { kind: 'task', obj: { title: 'Проверить весы', who: u.warehouse.id, due: '2026-09-18' } }, 'director'); assert.match(bell('warehouse')[0], /Проверить весы, срок 18.09.2026/);
  const pay = call('save', { kind: 'payout', obj: { sum: 500000, article: 'ar-supplier', partner: sup.id, purpose: 'Цемент' } }, 'supply').obj; assert.match(bell('admin').join(), /Согласуйте платёж/); call('act', { kind: 'payout', id: pay.id, act: 'approve' }, 'director'); assert.match(bell('supply')[0], /согласован/); assert.match(bell('accountant')[0], /согласован/);
});

test('объединение дублей: документы, долги и файлы переходят, чужие БИН — только с разрешения', () => {
  const p = plant(), { eng, call, add } = p, { cl } = fill(p); add('output', { date: '2026-09-04', lines: [{ item: 'it-b200', q1: 57.6 }] });
  const d = call('save', { kind: 'partner', obj: { name: 'ТОО «СтройДом»', role: 'client', bin: BINS.too, email: 'a@b.kz', contacts: [{ name: 'Прораб', phone: '+77015554433' }], objects: [{ name: 'ЖК Север' }] }, force: true }).obj;
  const c = add('contract', { partner: d.id, no: '7', date: '2026-09-01' }), s1 = add('shipment', { date: '2026-09-05', partner: cl.id, how: 'self', car: '1', wh: 'wh-fg', lines: [{ item: 'it-b200', qty: 12, price: 46400 }] }), s2 = add('shipment', { date: '2026-09-06', partner: d.id, contract: c.id, how: 'self', car: '2', wh: 'wh-fg', lines: [{ item: 'it-b200', qty: 6, price: 46400 }] }, 'admin', { force: true });
  call('say', { kind: 'partner', id: d.id, text: 'Любит звонить утром' }); const debt = r2(eng.settle(cl.id).debt + eng.settle(d.id).debt), g = call('dupes', {}, 'accountant').groups; assert.equal(g.length, 1); assert.equal(g[0].list.length, 2);
  assert.throws(() => call('merge', { from: d.id, to: cl.id }, 'sales'), /руководитель|прав/); const r = call('merge', { from: [d.id], to: cl.id }, 'accountant'); assert.equal(r.docs, 3, 'договор, отгрузка и сообщение');
  const m = eng.get('partner', cl.id); assert.equal(m.bin, BINS.too, 'недостающий БИН взят из дубля'); assert.equal(m.name, 'СтройДом'); assert.equal(m.contacts.length, 1); assert.equal(m.objects.length, 1); assert.equal(eng.get('partner', d.id)._del, true);
  assert.equal(eng.settle(cl.id).debt, debt); assert.equal(eng.get('shipment', s2.id).partner, cl.id); assert.equal(eng.get('contract', c.id).partner, cl.id); assert.equal(call('talk', { kind: 'partner', id: cl.id }).notes.length, 1); assert.equal(call('dupes').groups.length, 0); balanced(eng); assert.ok(s1);
  const x = add('partner', { name: 'Другой', role: 'client', bin: '010240000019' }, 'admin', { force: true }); assert.throws(() => call('merge', { from: x.id, to: cl.id }), /БИН разные/);
  const a = add('item', { name: 'Песок речной', type: 'material', unit: 'т' }), b = add('item', { name: 'Гвозди', type: 'spare', unit: 'кг' }); assert.throws(() => call('merge', { kind: 'item', from: b.id, to: a.id }), /разное поле/); assert.throws(() => call('merge', { kind: 'user', from: 'u-sales', to: 'u-admin' }), /нельзя/);
  const e1 = add('partner', { name: 'Близнец', role: 'client', phone: '+77019998877' }), e2 = add('partner', { name: 'Сестра', role: 'client', phone: '+77019998877' }, 'admin', { force: true }); assert.equal(call('dupes').groups.length, 1); call('notdupes', { ids: [e1.id, e2.id] }); assert.equal(call('dupes').groups.length, 0, 'отметили, что это разные люди');
});

test('группы компаний: продажи и долги складываются на головную, по договорам — раздельно', () => {
  const p = plant(), { eng, call, add } = p, { cl } = fill(p); add('output', { date: '2026-09-04', lines: [{ item: 'it-b200', q1: 57.6 }] });
  const kid = add('partner', { name: 'Дочка', role: 'client', head: cl.id }), k1 = add('contract', { partner: kid.id, no: '1', date: '2026-09-01', terms: 'defer', days: 5 }), k2 = add('contract', { partner: kid.id, no: '2', date: '2026-09-01', terms: 'defer', days: 60 });
  const ship = (partner, contract, qty, date) => add('shipment', { date, partner, contract, how: 'self', car: '1', wh: 'wh-fg', lines: [{ item: 'it-b200', qty, price: 46400 }] }, 'admin', { force: true });
  ship(cl.id, null, 12, '2026-09-05'); ship(kid.id, k1.id, 6, '2026-09-05'); ship(kid.id, k2.id, 3.6, '2026-09-06');
  const rep = (name, params) => call('report', { name, params }).blocks, tab = (b, t) => b.find(x => x.type === 'table' && (!t || x.title === t));
  const per = { from: '2026-09-01', to: '2026-09-30' }, one = tab(rep('sales', { ...per, group: 'partner' })), grp = tab(rep('sales', { ...per, group: 'head' }));
  assert.equal(one.rows.length, 2); assert.equal(grp.rows.length, 1); assert.equal(grp.rows[0].vol, 21.6); assert.equal(one.sums.rev, grp.sums.rev); assert.equal(tab(rep('sales', { ...per, group: 'head', partner: kid.id })).rows[0].vol, 21.6, 'фильтр по дочке показывает всю группу');
  const byC = tab(rep('debts', { group: 'contract' })), byH = tab(rep('debts', { group: 'head' })), byP = tab(rep('debts', {})), k = byC.rows.filter(x => x.name === 'Дочка');
  assert.equal(k.length, 2); assert.equal(byC.sums.debt, byP.sums.debt); assert.equal(byH.sums.debt, byP.sums.debt); assert.equal(byH.rows.length, 1); assert.match(byH.rows[0].name, /компаний: 2/);
  assert.ok(k.find(x => /№ 1|1 от/.test(x.contract)).over > 0 && k.find(x => /№ 2|2 от/.test(x.contract)).over === 0, 'срок у каждого договора свой: ' + JSON.stringify(k.map(x => [x.contract, x.over])));
  const top = tab(rep('top10', { from: '2026-09-01', to: '2026-09-07' })); assert.equal(top.rows.length, 1); assert.equal(top.rows[0].debt, byP.sums.debt); assert.equal(top.rows[0].full, r2(top.rows[0].rev * 1.16)); assert.ok(eng);
});
