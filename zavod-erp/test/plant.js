// Общий тестовый завод: движок, пользователи всех ролей и начальные остатки.
import assert from 'node:assert/strict';
import { Engine } from '../app/core/engine.js';
import { Service } from '../app/core/service.js';
import { seedBase } from '../app/core/seed.js';
import { ROLES } from '../app/core/rights.js';
import { KINDS } from '../app/core/schema.js';
import { setToday, binOk } from '../app/core/util.js';

export const T = '2026-09-15';
/** Придуманные номера: месяца 99 не бывает, а контрольный разряд сходится. */
export const BINS = { too: '009940000016', fl: '009901300012' };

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
export function balanced(eng) {
  eng.ledger.ensure();
  let s = 0; for (const [, x] of eng.ledger.bal) s += x[0];
  assert.ok(Math.abs(s) < 0.02, 'сумма всех сальдо должна быть 0, а она ' + s);
  assert.equal(eng.ledger.neg.length, 0, 'склад ушёл в минус: ' + JSON.stringify(eng.ledger.neg.slice(0, 3)));
}
export function fill(p) {
  const { add } = p;
  add('opening', { date: '2026-09-01', stock: [{ item: 'it-cement', wh: 'wh-raw', qty: 100, cost: 38000 }, { item: 'it-lime', wh: 'wh-raw', qty: 80, cost: 53000 }, { item: 'it-sand', wh: 'wh-raw', qty: 300, cost: 5000 }, { item: 'it-gypsum', wh: 'wh-raw', qty: 20, cost: 33000 }, { item: 'it-alu', wh: 'wh-raw', qty: 500, cost: 2900 }, { item: 'it-film', wh: 'wh-raw', qty: 300, cost: 800 }, { item: 'it-tape', wh: 'wh-raw', qty: 9000, cost: 12 }, { item: 'it-pallet', wh: 'wh-raw', qty: 500, cost: 1900 }], money: [{ account: 'acc-bank', sum: 5000000 }] });
  const sup = add('partner', { name: 'Цемент Снаб', role: 'supplier' });
  const cl = add('partner', { name: 'СтройДом', role: 'client', phone: '+7 701 111 22 33', terms: 'defer', days: 10, limit: 3000000 });
  return { sup, cl };
}
