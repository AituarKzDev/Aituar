// Избранное, логотип, подпись и печать завода.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plant } from './plant.js';

const PNG = 'data:image/png;base64,' + 'iVBORw0KGgo'.padEnd(400, 'A');

test('логотип, подпись и печать: хранятся в настройках, в общие данные не попадают, печать видят не все', () => {
  const p = plant(), org = () => p.call('get', { kind: 'org', id: 'main' }, 'admin').obj;
  p.call('save', { kind: 'org', obj: { ...org(), logo: PNG, stamp: PNG, sign: PNG } }, 'admin');
  const boot = p.call('boot', {}, 'sales'); assert.deepEqual(boot.org.pics, ['logo', 'sign', 'stamp']); assert.equal(boot.org.stamp, undefined); assert.equal(boot.org.logo, undefined);
  assert.equal(p.call('pics', {}, 'sales').stamp, PNG); assert.equal(p.call('pics', {}, 'accountant').sign, PNG);
  const wh = p.call('pics', {}, 'warehouse'); assert.equal(wh.logo, PNG); assert.equal(wh.stamp, null); assert.equal(wh.sign, null);
  const seen = p.call('get', { kind: 'org', id: 'main' }, 'warehouse').obj; assert.equal(seen.stamp, undefined); assert.equal(seen.sign, undefined);
  for (const bad of ['http://example.com/a.png', 'data:text/html;base64,PGI+', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,' + 'A'.repeat(700001), 'data:image/png;base64,AAA" onerror="x']) assert.throws(() => p.call('save', { kind: 'org', obj: { ...org(), logo: bad } }, 'admin'), /картинка/);
  p.call('save', { kind: 'org', obj: { ...org(), stamp: null } }, 'admin'); assert.deepEqual(p.call('boot', {}, 'sales').org.pics, ['logo', 'sign']);
});

test('избранное: у каждого своё, без повторов, не больше пятнадцати, правка карточки его не стирает', () => {
  const p = plant(); p.call('fav', { route: 'l-order', title: 'Заказы клиентов' }, 'sales'); p.call('fav', { route: 'l-order', title: 'Ещё раз' }, 'sales');
  assert.deepEqual(p.call('boot', {}, 'sales').user.favs, [{ r: 'l-order', t: 'Заказы клиентов' }]); assert.deepEqual(p.call('boot', {}, 'director').user.favs, []);
  for (const r of ['n-order-1', 'home', 'javascript:alert(1)', 'l-order"><b>', '']) assert.throws(() => p.call('fav', { route: r }, 'sales'), /избранное/);
  const u = p.call('get', { kind: 'user', id: 'u-sales' }, 'admin').obj; p.call('save', { kind: 'user', obj: { ...u, phone: '+77000000000', favs: [] } }, 'admin'); assert.equal(p.call('boot', {}, 'sales').user.favs.length, 1);
  for (let i = 0; i < 14; i++) p.call('fav', { route: 'd-order-x' + i, title: 'Заказ' }, 'sales'); assert.throws(() => p.call('fav', { route: 'r-debts' }, 'sales'), /15 страниц/);
  p.call('fav', { route: 'l-order', on: false }, 'sales'); assert.equal(p.call('fav', { route: 'r-debts', title: 'Долги' }, 'sales').favs.at(-1).r, 'r-debts');
});
