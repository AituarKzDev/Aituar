// Демо-завод на разные даты: склад не уходит в минус, баланс сходится, у всех ролей всё открывается.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../app/core/engine.js';
import { Service } from '../app/core/service.js';
import { seedDemo } from '../app/core/demo.js';
import { REPORTS } from '../app/core/reports.js';
import { ROLES, can, canReport } from '../app/core/rights.js';
import { KINDS } from '../app/core/schema.js';
import { setToday, binOk } from '../app/core/util.js';

for (const [day, hour] of [['2026-12-22', '14:00'], ['2027-01-01', '03:00'], ['2027-03-01', '08:15'], ['2027-02-28', '21:30']]) test('демо на ' + day, () => {
  setToday(day); const eng = new Engine(null); seedDemo(eng, { now: day + 'T' + hour }); eng.ledger.ensure();
  assert.equal(eng.ledger.neg.length, 0); let s = 0; for (const [, x] of eng.ledger.bal) s += x[0]; assert.ok(Math.abs(s) < 0.02);
  assert.ok(eng.list('order').length > 100 && eng.list('shipment').length > 300); assert.ok(eng.list('load', l => l.state === 'run').length >= (hour > '07:30' && hour < '08:00' ? 0 : 1), 'автоклавы работают');
  const svc = new Service(eng, { binOk });
  const call2 = (m, p) => svc.call(m, p, eng.get('user', 'u-dir'));
  for (const u of eng.list('user')) {
    const call = (m, p) => svc.call(m, p, u); call('boot'); call('home');
    for (const k of Object.keys(KINDS)) if (can(u, k)) { const r = call('list', { kind: k, limit: 5 }); if (r.rows[0]) call('get', { kind: k, id: r.rows[0].id }); if (can(u, k, 'w')) call('make', { kind: k }); }
    for (const name of Object.keys(REPORTS)) if (canReport(u, name)) call('report', { name, params: name === 'recon' ? { partner: 'c-alfa' } : {} });
    for (const [n, k] of [['funnel', 'deal'], ['plan', 'plan'], ['ship', 'shipment'], ['supply', 'purchase'], ['close', 'opening']]) if (can(u, k)) call('work', { name: n });
  }
  const bad = call2('report', { name: 'check', params: {} }).blocks.flatMap(b => b.rows || []).filter(r => r._tone === 'bad'); assert.deepEqual(bad, [], 'в демо нет ошибок учёта'); assert.equal(call2('dupes').groups.length, 1); assert.ok(call2('bell').n > 0, 'директору есть что прочитать');
  assert.equal(Object.keys(ROLES).length, 8);
});
