// Печатные формы: касса, подотчёт, доверенность, рекламация, ярлыки на поддоны.
import { h } from './dom.js';
import { S, call, nameOf, ctx } from './api.js';
import { KINDS, CLAIMS, CAUSES, SOLVES, SHIFTS, DEPTS, itemAcc, optLabel } from '../core/schema.js';
import { vatOn, vatPart } from '../core/rules.js';
import { fdate, fdateLong, fmt, money, qty, moneyWords, qtyWords, r2, sum, addDays, today, phone, count } from '../core/util.js';
import { qr } from '../core/qr.js';
import { logo } from './brand.js';
import { T, sign, head, title, full, req, org, it, m2 } from './print.js';

const pick = (list, v) => list.find(x => x[0] === v)?.[1] || '';
const official = (form, n) => h('div.p-two', h('span'), h('span.p-small.r', n && [`Приложение ${n} к приказу Министра финансов`, h('br'), 'Республики Казахстан от 20 декабря 2012 года № 562', h('br')], 'Форма ' + form));
const firm = () => h('div.p-two', h('span', 'Организация (индивидуальный предприниматель): ', h('b', org().name)), h('span', 'ИИН/БИН ', h('b', org().bin || '____________')));
const numbered = o => h('table.p.narrow', h('thead', h('tr', h('th', 'Номер документа'), h('th', 'Дата составления'))), h('tbody', h('tr', h('td', o.no), h('td', fdate(o.date)))));
const verify = () => h('p.p-small.no-print', 'Форма составлена по образцу приказа № 562. Перед первым использованием сверьте её с бухгалтером.');
const row = (label, v) => h('p', label + ': ', h('b', v || '____________________________________________'));
export const isCash = o => (S.look.account || []).find(a => a.id === o.account)?.type === 'cash';
const accOf = o => ctx.get('article', o.article)?.acc || '';
/** Поле над листом: на бумагу не попадает, но меняет текст формы. */
const knob = (label, el) => h('label.no-print.knob', h('span', label), el);

export const PAPERS = {
  cashin({ o, p }) {
    const who = p ? full(p) : o.employee ? nameOf('employee', o.employee) : '', vat = o.acc === '1210' ? vatOn(S.org || {}, o.date) : 0, why = o.purpose || nameOf('article', o.article);
    return [official('КО-1', 1), firm(), numbered(o), title('ПРИХОДНЫЙ КАССОВЫЙ ОРДЕР'), T(['Дебет', 'Кредит, корреспондирующий счёт', 'Сумма, в KZT', 'Код целевого назначения'], [['1010', o.acc || '', { n: m2(o.sum) }, '']]), row('Принято от', who), row('Основание', why), row('Сумма (прописью)', moneyWords(o.sum)), h('p', 'в том числе НДС: ', vat ? h('b', `${fmt(vat)} %, ${m2(vatPart(o.sum, vat))} KZT`) : 'без НДС'), h('p', 'Приложение: ______________________________'), h('div.p-two', sign('Главный бухгалтер', org().chief), sign('Получил кассир', '')),
      h('div.p-tear', h('span', 'линия отреза')), h('div.p-two', h('b', org().name), h('span.p-small', 'КВИТАНЦИЯ')), title('Квитанция к приходному кассовому ордеру', `№ ${o.no} от ${fdateLong(o.date)}`), row('Принято от', who), row('Основание', why), row('Сумма', `${m2(o.sum)} KZT (${moneyWords(o.sum)})`), h('p', 'в том числе НДС: ', vat ? h('b', m2(vatPart(o.sum, vat)) + ' KZT') : 'без НДС'), h('div.p-two', sign('Главный бухгалтер', org().chief), sign('Кассир', '')), h('p.p-small', 'М. П.'), verify()];
  },
  cashout({ o, p }) {
    const list = o.staff?.length, who = p ? full(p) : o.employee ? nameOf('employee', o.employee) : list ? `Сотрудникам по платёжной ведомости № ${o.no}, ${count(o.staff.length, 'человек', 'человека', 'человек')}` : '';
    return [official('КО-2', 2), firm(), numbered(o), title('РАСХОДНЫЙ КАССОВЫЙ ОРДЕР'), T(['Дебет, корреспондирующий счёт', 'Кредит', 'Сумма, в KZT', 'Код целевого назначения'], [[accOf(o), '1010', { n: m2(o.sum) }, '']]), row('Выдать', who), row('Основание', o.purpose || nameOf('article', o.article)), row('Сумма (прописью)', moneyWords(o.sum)), h('p', 'Приложение: ' + (list ? `платёжная ведомость № ${o.no}` : '______________________________')),
      h('div.p-two', sign('Руководитель', org().boss), sign('Главный бухгалтер', org().chief)), h('div.sg', h('span', 'Получил (сумма прописью)'), h('span.ln')), h('div.p-two', h('p', '«____» ______________ 20____ г.'), sign('Подпись', '')), h('div.sg', h('span', 'Документ получателя: вид, номер, дата, кем выдан'), h('span.ln')), sign('Выдал кассир', ''), verify()];
  },
  async advance({ o }) {
    const a = await call('adv', { id: o.id }), e = ctx.get('employee', o.employee) || {}, had = r2(a.before + a.got), left = r2(had - o.total);
    return [official('Т-3'), firm(), numbered(o), title('АВАНСОВЫЙ ОТЧЁТ'), h('p', 'Подотчётное лицо: ', h('b', nameOf('employee', o.employee)), e.post && `, ${e.post.toLowerCase()}`), e.dept && h('p', 'Подразделение: ', h('b', pick(DEPTS, e.dept))), h('p', 'Назначение аванса: ', h('b', a.why || '____________________')),
      T(['Показатель', 'Сумма, в KZT'], [[a.before < 0 ? 'Перерасход по прошлому отчёту' : 'Остаток от прошлого аванса', { n: m2(Math.abs(a.before)) }], [`Получен аванс${a.docs ? ': ' + a.docs : ''}`, { n: m2(a.got) }], ['Израсходовано по этому отчёту', { n: m2(o.total) }], [h('b', left < 0 ? 'Перерасход: завод возвращает сотруднику' : 'Остаток на руках'), { n: h('b', m2(Math.abs(left))) }]]),
      T(['№', 'Дата', 'Документ', 'За что уплачено', 'Кол-во', 'Дебет счёта', 'Сумма, в KZT'], o.lines.map((l, i) => { const x = it(l.item); return [i + 1, l.date ? fdate(l.date) : '', l.doc || '', [l.text, x?.name || nameOf('article', l.article)].filter(Boolean).join('. '), { n: x ? `${qty(l.qty)} ${x.unit}` : '' }, x ? itemAcc(x) : accOf(l), { n: m2(l.sum) }]; }), [[{ span: 6, t: 'Итого' }, { n: m2(o.total) }]]),
      row('К утверждению (прописью)', moneyWords(o.total)), h('p', 'Приложение: _______ документов на _______ листах'), h('div.p-two.sides', h('div', sign('Подотчётное лицо', nameOf('employee', o.employee)), sign('Отчёт проверил, бухгалтер', org().chief)), h('div', sign('Утверждаю, директор', org().boss), h('p', '«____» ______________ 20____ г.'))), verify()];
  },
  /** Доверенность на получение материалов: выписывают водителю или снабженцу по заказу поставщику. */
  proxy({ o, p }) {
    const staff = (S.look.employee || []).filter(e => !e.fired).sort((a, b) => a.name < b.name ? -1 : 1), a = ctx.get('account', org().acc) || {}, who = h('b'), till = h('b');
    const name = () => { const e = staff.find(x => x.id === sel.value); who.textContent = e ? [e.post, e.name].filter(Boolean).join(', ') : '____________________________________________'; }, day = () => { till.textContent = date.value ? fdateLong(date.value) : '«____» ______________ 20____ г.'; };
    const sel = h('select.inp', { 'aria-label': 'Кому доверенность', onchange: name }, h('option', { value: '' }, 'Впишу от руки'), staff.map(e => h('option', { value: e.id }, e.name)));
    const date = h('input.inp', { type: 'date', value: addDays(o.date > today() ? o.date : today(), 10), 'aria-label': 'Действует до', onchange: day }); name(); day();
    return [h('div.no-print.knobs', knob('Кому', sel), knob('Действует до', date)), official('Д-1', 6), firm(), title(`ДОВЕРЕННОСТЬ № ${o.no}`, `Дата выдачи: ${fdateLong(today())}`), h('p', 'Доверенность действительна по: ', till), h('p', 'Потребитель и его адрес: ', h('b', [org().name, org().address].filter(Boolean).join(', '))), h('p', 'Плательщик и его адрес: ', h('b', [org().name, org().address].filter(Boolean).join(', '))), h('p', 'Счёт: ', h('b', a.iik ? `${a.iik}, ${a.bank || ''}, БИК ${a.bik || ''}` : '____________________')), h('p', 'Доверенность выдана: ', who), h('p', 'Удостоверение личности: № ______________ от «____» ______________ г., выдано ______________________'), h('p', 'На получение от: ', h('b', full(p))), h('p', 'запасов по: ', h('b', `заказ № ${o.no} от ${fdate(o.date)}`)),
      h('h3', 'Перечень запасов, подлежащих получению'), T(['№', 'Наименование запасов', 'Единица измерения', 'Количество (прописью)'], o.lines.map((l, i) => [i + 1, it(l.item)?.name || nameOf('item', l.item), it(l.item)?.unit || '', qtyWords(l.qty)])), h('p', 'Подпись лица, получившего доверенность: ____________________ удостоверяем.'), h('div.p-two', sign('Руководитель', org().boss), sign('Главный бухгалтер', org().chief)), h('p.p-small', 'М. П.'), verify()];
  },
  async claimact({ o, p }) {
    const s = o.shipment ? (await call('get', { kind: 'shipment', id: o.shipment }).catch(() => null))?.obj : null, x = it(o.item), was = s && o.item ? sum(s.lines.filter(l => l.item === o.item), l => l.qty) : 0, u = x?.unit || 'м³';
    return [head(), title('Акт о рекламации', `№ ${o.no} от ${fdateLong(o.date)}`), h('p', h('b', 'Поставщик: '), org().name), h('p', h('b', 'Покупатель: '), p ? req(p) : ''), h('p', h('b', 'Поставка: '), s ? `накладная № ${s.no} от ${fdate(s.date)}${s.object ? ', ' + s.object : ''}` : '____________________'),
      T(['Показатель', 'Данные'], [['Продукция', x?.name || ''], ['Поставлено', was ? `${qty(was)} ${u}` : ''], ['Количество с недостатками', o.qty ? `${qty(o.qty)} ${u}` : ''], ['На что жалуется покупатель', [pick(CLAIMS, o.what), o.text].filter(Boolean).join('. ')], ['Что установили при осмотре', o.found || ''], ['Где возник недостаток', pick(CAUSES, o.cause)], ['Решение', [pick(SOLVES, o.solve), o.sum ? `${money(o.sum)} (${moneyWords(o.sum)})` : ''].filter(Boolean).join(': ')]].map(r => [h('b', r[0]), r[1] || h('div.p-blank')])),
      h('p', 'Осмотр провели «____» ______________ 20____ г. по адресу: ____________________________________'), h('div.p-two.sides', h('div', h('b', 'За поставщика'), sign('Ответственный', nameOf('user', o.who)), sign('Начальник ОТК', '')), h('div', h('b', 'За покупателя'), sign('Представитель', o.contact || p?.boss), sign('Свидетель', ''))), o.phone && h('p.p-small', `Контакт покупателя: ${[o.contact, phone(o.phone)].filter(Boolean).join(', ')}`)];
  },
  /** Ярлык на каждый поддон: по QR-коду открывается карточка партии. */
  labels({ o }) {
    const box = h('div.labels'), per = h('select.inp', { 'aria-label': 'Сколько на листе' }, h('option', { value: '2' }, 'По 2 на листе, крупные'), h('option', { value: '4' }, 'По 4 на листе')), how = h('select.inp', { 'aria-label': 'Сколько ярлыков' }, h('option', { value: 'all' }, 'На каждый поддон'), h('option', { value: 'one' }, 'По одному на размер'));
    const code = qr(`${location.origin}${location.pathname}#d-output-${o.id}`), draw = () => {
      box.className = 'labels n' + per.value; box.replaceChildren(...o.lines.flatMap(l => {
        const x = it(l.item) || {}, n = Math.max(1, Math.ceil((l.q1 || 0) / (x.n || 1) - 0.05)); if (!(l.q1 > 0)) return [];
        return Array.from({ length: how.value === 'one' ? 1 : n }, (_, i) => h('section.label', h('header', logo({}), code && square(code)), h('p', x.l ? 'Блок стеновой из автоклавного газобетона' : ''), h('h2', [x.dens && 'D' + x.dens, x.l ? `${x.l}×${x.h}×${x.th}` : x.name].filter(Boolean).join(' ')), h('p.big', [x.cls && 'класс ' + x.cls, x.frost, x.pcs && `${x.pcs} шт`, x.n && `${qty(x.n)} м³`].filter(Boolean).join(' · ')),
          h('dl', h('dt', 'Партия'), h('dd', h('b', o.no)), h('dt', 'Выпущено'), h('dd', `${fdate(o.date)}, ${pick(SHIFTS, o.shift).toLowerCase()}`), h('dt', 'Поддон'), h('dd', how.value === 'one' ? '______' : `${i + 1} из ${n}`), h('dt', 'ОТК'), h('dd', '____________')), h('footer', [org().name, org().gost, org().phone && phone(org().phone)].filter(Boolean).join(' · '))));
      })); };
    per.onchange = how.onchange = draw; draw(); return [h('div.no-print.knobs', knob('Размер', per), knob('Количество', how)), box, code && h('p.p-small.no-print', 'QR-код открывает карточку этой партии на телефоне, если он в сети завода и вы вошли в программу.')];
  },
};
/** QR-код рисуем одним контуром: чётко печатается в любом размере. */
function square(m) {
  const N = m.length + 4, s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', `0 0 ${N} ${N}`); s.setAttribute('class', 'qr'); s.setAttribute('shape-rendering', 'crispEdges'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'QR-код партии');
  p.setAttribute('d', m.map((r, y) => r.map((on, x) => on ? `M${x + 2} ${y + 2}h1v1h-1z` : '').join('')).join('')); s.append(p); return s;
}
