// Банк: файл платежей, согласование, выписка закрывает заявки, номера счетов.
import test from 'node:test';
import assert from 'node:assert/strict';
import { iikOk, to1251, sum } from '../app/core/util.js';
import { parseBank, bankText, NAMES } from '../app/core/bankfile.js';
import { plant, fill, balanced, T, BINS } from './plant.js';

/** Придуманный счёт с верными контрольными цифрами: банка с кодом 000 не бывает. */
const iik = n => { const b = '000TEST' + String(n).padStart(9, '0'); for (let k = 2; k < 98; k++) { const s = 'KZ' + String(k).padStart(2, '0') + b; if (iikOk(s)) return s; } };
const own = iik(1), sup1 = iik(2), tax = iik(3);
function ready() {
  const p = plant(), x = fill(p), { eng, add, call } = p;
  add('org', { ...eng.org, name: 'ТОО «Тест»', bin: BINS.too }); add('account', { ...eng.get('account', 'acc-bank'), iik: own, bank: 'АО «Пример Банк»', bik: 'TESTKZKA' });
  const s = add('partner', { ...x.sup, form: 'too', bin: '009840000018', iik: sup1, bank: 'Другой Банк', bik: 'DRUGKZKA' });
  return { ...p, ...x, sup: s, bal: () => eng.ledger.ensure().balance('1030').v };
}

test('номер счёта: длина и контрольные цифры, кодировка для банка', () => {
  assert.ok(iikOk(own)); assert.ok(iikOk('')); assert.ok(iikOk(own.replace(/(.{4})/g, '$1 '))); assert.equal(iikOk(own.slice(0, -1) + (own.at(-1) === '9' ? '8' : '9')), false); assert.equal(iikOk('KZ12'), false);
  const b = to1251('Ёжик № 5 «Қазақ» І ₸ — я'); assert.equal(new TextDecoder('windows-1251').decode(b), 'Ёжик № 5 «Казак» І тг — я');
});

test('реестр платежей: заявка → согласование → файл для банка → выписка закрывает заявку без дубля', () => {
  const p = ready(), { eng, add, call, sup, bal, u } = p, was = bal();
  add('receipt', { date: '2026-09-02', partner: sup.id, inv: '77', lines: [{ item: 'it-cement', qty: 10, price: 46400 }] });
  const r = eng.list('receipt')[0], a = call('make', { kind: 'payout', base: { kind: 'receipt', id: r.id } }, 'supply').obj;
  assert.equal(a.knp, '710', 'товар'); assert.match(a.purpose, /НДС 16 % 64.000,00/);
  const o = add('payout', a, 'supply', { post: undefined }); assert.equal(o.state, 'req');
  let g = call('work', { name: 'payreg' }, 'accountant'); assert.equal(g.rows.length, 1); assert.deepEqual(g.rows[0].lacks, []); assert.equal(g.boss, false);
  assert.throws(() => call('work', { name: 'bankfile', account: 'acc-bank', ids: [o.id] }, 'accountant'), /не согласован/); assert.throws(() => call('work', { name: 'payapprove', ids: [o.id] }, 'accountant'), /директор/); assert.throws(() => call('work', { name: 'bankfile', account: 'acc-bank', ids: [o.id] }, 'supply'), /прав/);
  assert.equal(call('work', { name: 'payapprove', ids: [o.id] }, 'director').n, 1); assert.equal(eng.get('payout', o.id).state, 'ok'); assert.ok(call('bell', {}, 'supply').rows.some(x => /согласован/.test(x.text)));
  // согласовано одно, а сумму подняли — снова ждёт согласования; уменьшить можно
  add('payout', { ...eng.get('payout', o.id), sum: 500000 }, 'accountant', { post: undefined }); assert.equal(eng.get('payout', o.id).state, 'req'); call('work', { name: 'payapprove', ids: [o.id] }, 'director'); add('payout', { ...eng.get('payout', o.id), sum: 464000 }, 'accountant', { post: undefined }); assert.equal(eng.get('payout', o.id).state, 'ok');
  const f = call('work', { name: 'bankfile', account: 'acc-bank', ids: [o.id] }, 'accountant'), d = parseBank(f.text); assert.equal(d.docs.length, 1); assert.equal(eng.get('payout', o.id).doc, '1'); assert.ok(eng.get('payout', o.id).sent);
  const x = d.docs[0]; assert.equal(x['Сумма'], '464000.00'); assert.equal(x['ПлательщикИИК'], own); assert.equal(x['ПлательщикБИН_ИИН'], BINS.too); assert.equal(x['ПолучательИИК'], sup1); assert.equal(x['ПолучательКБЕ'], '17'); assert.equal(x['КодНазначенияПлатежа'], '710'); assert.equal(x['НомерДокумента'], '1'); assert.ok(f.text.endsWith('КонецФайла\r\n'));
  // поправили после выгрузки — отметка снимается, чтобы не ушёл старый вариант
  add('payout', { ...eng.get('payout', o.id), purpose: 'Оплата за цемент' }, 'accountant', { post: undefined }); assert.equal(eng.get('payout', o.id).sent, null); call('work', { name: 'bankfile', account: 'acc-bank', ids: [o.id] }, 'accountant'); assert.equal(eng.get('payout', o.id).doc, '1', 'номер прежний');
  // банк исполнил: в выписке поля называются по-своему
  const text = ['1CClientBankExchange', 'ВерсияФормата=1.03', 'РасчСчет=' + own, 'СекцияДокумент=Платёжное поручение', 'Номер=1', 'Дата=16.09.2026', 'ДатаСписано=16.09.2026', 'Сумма=464000.00', 'ПлательщикИНН=' + BINS.too, 'ПлательщикРасчСчет=' + own, 'Получатель1=ТОО Цемент Снаб', 'ПолучательИНН=009840000018', 'ПолучательРасчСчет=' + sup1, 'НазначениеПлатежа=Оплата за цемент', 'КНП=710', 'КонецДокумента', 'КонецФайла'].join('\r\n');
  const s = call('work', { name: 'bankparse', text }, 'accountant'); assert.equal(s.account, 'acc-bank'); assert.equal(s.rows[0].req, o.id); assert.equal(s.stats.unknown, 0);
  const n = eng.list('payout').length, m = call('work', { name: 'bankimport', account: 'acc-bank', rows: s.rows, fmt: s.fmt }, 'accountant'); assert.deepEqual([m.made, m.closed, m.errors.length], [1, 1, 0]); assert.equal(eng.list('payout').length, n, 'второй платёж не появился'); assert.equal(eng.get('payout', o.id).state, 'paid'); assert.equal(eng.get('payout', o.id).date, '2026-09-16'); assert.equal(bal(), was - 464000); balanced(eng);
  assert.equal(call('work', { name: 'bankparse', text }, 'accountant').rows[0].dup, true, 'повторно не загрузится');
  // следующий файл — уже с названиями полей этого банка
  const o2 = add('payout', { partner: sup.id, sum: 1000, purpose: 'Аванс', knp: '710', account: 'acc-bank' }, 'director', { post: undefined }); assert.equal(o2.state, 'ok', 'заявка директора согласована сразу');
  const y = call('work', { name: 'bankfile', account: 'acc-bank', ids: [o2.id] }, 'accountant').text; assert.match(y, /ПолучательРасчСчет=/); assert.match(y, /ПолучательИНН=/); assert.match(y, /КНП=710/); assert.match(y, /ВерсияФормата=1.03/); assert.match(y, /СекцияДокумент=Платёжное поручение/); assert.doesNotMatch(y, /БИН_ИИН/); assert.equal(eng.get('payout', o2.id).doc, '2');
  assert.equal(call('work', { name: 'paydone', account: 'acc-bank', ids: [o2.id], date: T }, 'accountant').n, 1); assert.equal(eng.get('payout', o2.id).posted, true);
});

test('порог согласования, реквизиты с ошибкой, перевод между своими счетами', () => {
  const p = ready(), { eng, add, call, sup } = p; add('org', { ...eng.org, payMin: 100000 });
  assert.throws(() => add('payout', { partner: sup.id, article: 'ar-supplier', sum: 100000, account: 'acc-bank' }, 'accountant'), /после согласования/); add('payout', { partner: sup.id, article: 'ar-supplier', sum: 99000, account: 'acc-bank' }, 'accountant');
  const o = add('payout', { partner: sup.id, article: 'ar-supplier', sum: 200000, account: 'acc-bank', purpose: 'Песок' }, 'accountant', { post: undefined }); assert.throws(() => call('post', { kind: 'payout', id: o.id }, 'accountant'), /ещё не согласован/);
  call('act', { kind: 'payout', id: o.id, act: 'approve' }, 'director'); assert.throws(() => add('payout', { ...eng.get('payout', o.id), sum: 300000 }, 'accountant'), /согласован/); call('post', { kind: 'payout', id: o.id }, 'accountant'); assert.equal(eng.get('payout', o.id).state, 'paid');
  const bad = add('partner', { name: 'Без счёта', role: 'supplier', form: 'ip' }), b = add('payout', { partner: bad.id, article: 'ar-supplier', sum: 50, account: 'acc-bank' }, 'director', { post: undefined }); assert.throws(() => call('work', { name: 'bankfile', account: 'acc-bank', ids: [b.id] }), /нет ИИК.*нет БИН.*нет БИК.*нет КНП.*за что/);
  assert.ok(call('save', { kind: 'partner', obj: { ...eng.get('partner', bad.id), iik: 'KZ00123' } }).warn.some(x => /ИИК/.test(x)));
  // второй счёт: в выписке это перевод, а не доход
  add('account', { name: 'Второй счёт', type: 'bank', iik: iik(9) }); const a2 = eng.list('account').find(x => x.name === 'Второй счёт');
  const text = ['1CClientBankExchange', 'РасчСчет=' + own, 'СекцияДокумент=ПлатежноеПоручение', 'Номер=5', 'Дата=10.09.2026', 'Сумма=1000', 'ПлательщикИИК=' + own, 'ПолучательИИК=' + iik(9), 'НазначениеПлатежа=Перевод собственных средств', 'КонецДокумента', 'СекцияДокумент=ПлатежноеПоручение', 'Номер=6', 'Дата=10.09.2026', 'Сумма=850', 'ПлательщикИИК=' + own, 'ПолучательИИК=' + iik(77), 'ПолучательНаименование=АО Пример Банк', 'НазначениеПлатежа=Комиссия за ведение счёта', 'КонецДокумента'].join('\n');
  const s = call('work', { name: 'bankparse', text }); assert.ok(s.rows[0].move); assert.equal(s.rows[1].article, 'ar-bankfee'); s.rows[1].create = true;
  call('work', { name: 'bankimport', account: 'acc-bank', rows: s.rows }); assert.equal(eng.list('cashmove').length, 1); assert.equal(eng.ledger.ensure().balance('1030', { account: a2.id }).v, 1000); assert.equal(call('work', { name: 'bankparse', text }).rows.every(r => r.dup), true); balanced(eng);
});

test('налоги: получатель, КНП и КБК запоминаются с прошлого раза', () => {
  const p = ready(), { eng, add, call } = p, gu = add('partner', { name: 'УГД (пример)', role: 'other', form: 'gu', bin: BINS.fl, iik: tax, bik: 'TESTKZ2A', kbe: '11' });
  add('payout', { date: '2026-08-10', article: 'ar-vat', partner: gu.id, sum: 1000, account: 'acc-bank', kbk: '105101', purpose: 'НДС' }); eng.patch('payout', eng.list('payout')[0].id, { knp: '911' });
  const n = call('refill', { kind: 'payout', obj: { ...call('make', { kind: 'payout' }).obj, article: 'ar-vat' }, field: 'article' }).obj; assert.deepEqual([n.partner, n.knp, n.kbk], [gu.id, '911', '105101']);
  const s = call('refill', { kind: 'payout', obj: { ...call('make', { kind: 'payout' }).obj, article: 'ar-paytax', tax: 'opv' }, field: 'tax' }).obj; assert.deepEqual([s.partner, s.knp], [null, '010']);
  assert.ok(Object.values(NAMES).every(x => x.length)); assert.equal(sum(eng.list('payout'), x => x.sum), 1000);
});
