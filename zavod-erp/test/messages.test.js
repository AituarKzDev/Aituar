// Готовые сообщения для WhatsApp: тексты по состоянию записи, кому писать, свои шаблоны, отметка в карточке.
import test from 'node:test';
import assert from 'node:assert/strict';
import { greet, waLink, firstName } from '../app/core/messages.js';
import { MSG_KINDS } from '../app/core/schema.js';
import { Engine } from '../app/core/engine.js';
import { Service } from '../app/core/service.js';
import { seedDemo } from '../app/core/demo.js';
import { plant, fill, T, BINS } from './plant.js';

const ids = r => r.list.map(x => x.id), txt = (r, id) => r.list.find(x => x.id === id).text.replace(/[\u00a0\u202f]/g, ' ');

test('имя в приветствии и ссылка WhatsApp', () => {
  assert.equal(firstName('Нурлан, прораб'), 'Нурлан'); assert.equal(firstName('Стройка у озера'), ''); assert.equal(firstName('Әлия'), 'Әлия'); assert.equal(firstName('ТОО'), '');
  assert.equal(greet('Здравствуйте!\nТекст', 'Елена'), 'Здравствуйте, Елена!\nТекст'); assert.equal(greet('Здравствуйте, Елена!\nТекст', ''), 'Здравствуйте!\nТекст'); assert.equal(greet('Добрый день!', 'Елена'), 'Добрый день!');
  assert.equal(waLink('8 701 111-22-33', 'Привет & 5 %'), 'https://wa.me/77011112233?text=%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82%20%26%205%20%25');
});

test('тексты зависят от состояния: счёт, готовность, машина, долг, рекламация', () => {
  const p = plant(), x = fill(p), { eng, add, call } = p, t = (kind, id, who) => call('texts', { kind, id }, who);
  add('org', { ...eng.org, name: 'ТОО «Тест»', short: 'ТЕСТ', bin: BINS.too, address: 'Промзона, 1', phone: '+77010000001', hours: 'Пн–Пт 08:00–17:00', msgs: [{ kind: 'order', name: 'Қазақша', text: 'Сәлеметсіз бе! {номер} дайын.\\nСомасы: {сумма}. {нет такого}' }] });
  const cl = add('partner', { name: 'Клиент', form: 'too', role: 'client', bin: BINS.too2 || '009840000018', phone: '+77012223344', terms: 'defer', days: 5, limit: 9e7, contacts: [{ name: 'Асхат', role: 'прораб', phone: '87015556677' }, { name: 'Без номера' }] }, 'admin', { force: true });
  add('output', { date: '2026-09-02', shift: 'day', lines: [{ item: 'it-b200', q1: 24 }] });
  const o = add('order', { date: '2026-09-02', partner: cl.id, ship: '2026-09-04', lines: [{ item: 'it-b200', qty: 12 }] }), k = eng.get('order', o.id); if (k.state !== 'work') call('act', { kind: 'order', id: o.id, act: 'start' });
  let r = t('order', o.id, 'sales'); assert.deepEqual(r.people.map(q => [q.name, q.phone]), [['Клиент', '+77012223344'], ['Асхат', '+77015556677']]);
  assert.match(txt(r, 'pay'), /Это завод ТЕСТ\. Ваш заказ/); assert.match(txt(r, 'pay'), /БИН \d{12}/); assert.match(txt(r, 'pay'), /10 поддонов/); assert.match(txt(r, 'pay'), /залог за поддоны/); assert.match(txt(r, 'ready'), /Промзона, 1/); assert.match(txt(r, 'ready'), /Пн–Пт/); assert.match(txt(r, 'ready'), /доверенность/);
  const own = r.list.find(z => z.own); assert.equal(own.label, 'Қазақша'); assert.match(own.text, new RegExp(`${k.no} дайын\\.\nСомасы: .*₸\\. \\{нет такого\\}`));
  const s = add('shipment', { date: '2026-09-04', order: o.id, partner: cl.id, how: 'deliv', object: 'Объект', car: '123ABC01', driver: 'Ержан, наёмный', dphone: '+77019998877', withPal: true, palPrice: 2600, lines: [{ item: 'it-b200', qty: 12, price: 43500 }] });
  r = t('shipment', s.id, 'warehouse'); assert.ok(ids(r).includes('go') && ids(r).includes('docs') && ids(r).includes('driver')); assert.match(txt(r, 'driver'), /Здравствуйте, Ержан!/); assert.equal(r.people.find(q => q.id === 'driver').phone, '+77019998877'); assert.match(txt(r, 'go'), /123ABC01/); assert.doesNotMatch(txt(r, 'go'), /₸/, 'водителю и складу суммы не нужны');
  r = t('partner', cl.id, 'sales'); assert.deepEqual(ids(r).slice(0, 3), ['debt', 'recon', 'pal']); assert.match(txt(r, 'debt'), /Срок оплаты прошёл 09\.09\.2026/); assert.match(txt(r, 'price'), /от 100 м³ — 42 300 ₸/);
  // деньги пришли: напоминать не о чем
  add('payin', { date: '2026-09-10', partner: cl.id, order: o.id, sum: eng.settle(cl.id).debt, account: 'acc-bank' }); assert.equal(ids(t('partner', cl.id)).includes('debt'), false); assert.equal(ids(t('order', o.id)).includes('pay'), false); assert.match(txt(t('payin', eng.list('payin').at(-1).id), 'got'), /оплачен полностью/);
  const c = add('claim', { date: '2026-09-11', partner: cl.id, shipment: s.id, item: 'it-b200', qty: 1.2, what: 'crack', contact: 'Асхат', phone: '87015556677', due: '2026-09-14' }); assert.deepEqual(ids(t('claim', c.id)), ['got']); assert.match(txt(t('claim', c.id), 'got'), /14\.09\.2026/);
  assert.throws(() => t('payout', 'x'), /сообщений нет|не найдена/); assert.throws(() => t('claim', c.id, 'supply'), /прав|доступ/);
  // отметка: в заявке — история общения, в остальных — обсуждение
  call('texted', { kind: 'order', id: o.id, label: 'Счёт', text: 'Здравствуйте!' }, 'sales'); assert.match(call('talk', { kind: 'order', id: o.id }).notes.at(-1).text, /WhatsApp: Счёт/); assert.equal(call('bell', {}, 'director').rows.some(z => /WhatsApp/.test(z.text)), false, 'без лишних уведомлений');
  const d = add('deal', { date: T, contact: 'Елена', phone: '87010000009', lines: [] }); assert.deepEqual(ids(t('deal', d.id)), ['ask']); call('texted', { kind: 'deal', id: d.id, label: 'Уточнить' }, 'sales'); assert.deepEqual([eng.get('deal', d.id).log.at(-1).type, eng.get('deal', d.id).log.at(-1).text], ['wa', 'Уточнить']);
});

test('мелкий долг из-за округления машину не останавливает', () => {
  const p = plant(), x = fill(p), { eng, add } = p; add('output', { date: '2026-09-02', shift: 'day', lines: [{ item: 'it-b200', q1: 60 }] }); const cl = add('partner', { ...x.cl, terms: 'prepay' });
  const o = { date: '2026-09-05', partner: cl.id, how: 'self', car: '1', withPal: false, lines: [{ item: 'it-b200', qty: 12, price: 43500 }] }; add('payin', { date: '2026-09-03', partner: cl.id, sum: 522000 - 100, account: 'acc-bank' }); add('shipment', o, 'warehouse');
  add('payin', { date: '2026-09-06', partner: cl.id, sum: 522000, account: 'acc-bank' }); add('org', { ...eng.org, tiny: 0 }); assert.throws(() => add('shipment', o, 'warehouse'), /не хватает 100/); add('org', { ...eng.org, tiny: 1000 }); add('shipment', o, 'warehouse');
});

test('демо: у каждой записи тексты без пустых мест', () => {
  const eng = new Engine(); seedDemo(eng); const svc = new Service(eng, {}), u = eng.get('user', 'u-dir'); let n = 0;
  for (const [kind] of MSG_KINDS) for (const o of eng.list(kind).slice(-60)) for (const x of svc.call('texts', { kind, id: o.id }, u).list) { n++; assert.doesNotMatch(x.text, /undefined|null|NaN|\[object|: \n|\{/, `${kind} ${o.no || o.name} ${x.label}`); assert.ok(x.text.length > 60 && x.text.length < 2500); }
  assert.ok(n > 300);
});
