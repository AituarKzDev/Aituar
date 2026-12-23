// Рабочие места: главная, воронка, план и автоклавы, отгрузка, закупки, банк, быстрая продажа.
import { h, icon, put, btn, chip, menu, toast, oops, later, local, spinner, empty, dialog, ask, insist, field } from './dom.js';
import { S, T, call, work, ctx, nameOf, card, newKey } from './api.js';
import { editor, pickPop, numText } from './fields.js';
import { go, create, open } from './shell.js';
import { tiles, block, val, pallets } from './blocks.js';
import { askLost } from './form.js';
import { printForm } from './print.js';
import { closeView } from './close.js';
import { writeTo } from './message.js';
import { readText, pickFile, saveText, saveTable } from './xlsx.js';
import { SOURCES } from '../core/schema.js';
import { calc, defaults, listPrice, isM3 } from '../core/rules.js';
import { can, isBoss, baseOf } from '../core/rights.js';
import { today, addDays, monthOf, weekStart, weekday, DAYS_SH, fday, fdate, fdt, fmt, money, short, qty, sum, r2, r3, phone, phoneKey, plural, count, clone } from '../core/util.js';

/** Общая рамка: заголовок, кнопки, загрузка, обновление при изменениях. */
function frame(tab, title, sub, tools, load, paint) {
  const body = h('div.wp'); let seq = 0, had = false;
  const run = async how => {
    if (how === 'live' && tab.busy) return; const my = ++seq; if (!had) put(body, spinner());
    try { const d = await load(); if (my !== seq) return; had = true; put(body, paint(d)); } catch (e) { if (my === seq) { had = false; put(body, empty(e.message, btn('Повторить', () => run()))); } }
  };
  tab.refresh = run; put(tab.el, h('div.page.wide', h('div.bar', h('div', h('h1', title), sub && h('p.hint', sub)), h('div.grow'), tools), body)); return run;
}
const pill = (label, on, onclick) => h('button', { type: 'button', class: 'pill' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick }, label);
const longDay = d => new Intl.DateTimeFormat('ru', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00'));
const act = (kind, id, name, args) => call('act', { kind, id, act: name, args }, newKey());

// ————— главная —————
export async function homeView(tab) {
  const start = h('div');
  // первые шаги после установки и предупреждение о копиях: сверяем при каждом обновлении экрана
  const notice = () => {
    if (S.mode !== 'server') return;
    if (isBoss(S.user) && !S.org.demo && !local.get('started')) return checklist(start, notice);
    if (S.user.role === 'admin') T.raw('backups').then(r => put(start, r.copyErr && h('p.note', h('b.t-bad', 'Вторая резервная копия не записана: ' + r.copyErr + '. '), h('button.link', { type: 'button', onclick: () => go('s-backup') }, 'Открыть резервные копии')))).catch(() => {});
  };
  const run = frame(tab, 'Рабочий стол', longDay(today()), [], () => call('home'), d => [
    start, tiles(d.tiles),
    h('div.split', h('section.block', h('h3', 'Требует внимания'), d.todo.length ? h('ul.todo', d.todo.map(x => h('li', h('button', { type: 'button', class: x.tone, onclick: () => open(x.open) }, icon(x.tone === 'bad' ? 'warn' : 'flag'), h('span', x.text, x.sub && h('small', x.sub)), icon('right'))))) : h('p.none', 'Срочного нет: сроки, долги и платежи в порядке.'), d.more > 0 && h('p.hint', `И ещё ${d.more}. Сначала показано самое срочное.`)), h('div', d.blocks.map(block)))]);
  tab.refresh = how => { notice(); return run(how); }; notice(); await run();
}
/** Первые шаги после установки: что заполнить, чтобы программа начала считать. */
async function checklist(el, notice) {
  const n = async (kind, where) => (await call('list', { kind, where, limit: 1 }).catch(() => ({ total: 0 }))).total;
  const adm = S.user.role === 'admin', [pt, op, us, bk] = await Promise.all([n('partner'), n('opening'), n('user'), adm ? T.raw('backups').catch(() => ({})) : {}]), org = S.org;
  const steps = [[!!org.bin, 'Впишите реквизиты завода', 'Название, БИН, адрес и счёт попадут в счета, договоры и накладные', 'd-org-main'], [us > 1, 'Заведите сотрудников', 'Каждому — свой вход и роль: менеджер, склад, производство, бухгалтерия', 'l-user'], [(S.look.item || []).some(i => i._upd > i._at) || (S.prices[0]?.rev || 0) > 1, 'Проверьте номенклатуру и цены', 'Блоки, сырьё и прайс уже внесены как пример — замените своими', 'l-price'], [(S.look.recipe || []).some(r => r.rev > 1), 'Впишите свою рецептуру', 'Нормы сырья на 1 м³ — от них зависят списание и себестоимость', 'l-recipe'], [pt > 0, 'Загрузите клиентов и поставщиков', 'Из Excel или по одному', 's-import'], [op > 0, 'Введите остатки на начало', 'Склад, деньги, долги клиентов и поставщикам', 'l-opening'], ...(adm ? [[!!bk.copyTo, 'Включите вторую резервную копию', 'На флешку или другой компьютер, чтобы не потерять всё, если сломается диск', 's-backup']] : [])];
  const left = steps.filter(x => !x[0]).length; if (!left) { local.set('started', true); return put(el); }
  put(el, h('section.block.start', h('header', h('h3', `Запуск программы: осталось ${count(left, 'шаг', 'шага', 'шагов')}`), h('button.link', { type: 'button', onclick: () => { local.set('started', true); put(el); notice?.(); } }, 'Скрыть')), h('ol', steps.map(([ok, t, sub, r]) => h('li', { class: ok ? 'ok' : '' }, h('button', { type: 'button', onclick: () => go(r) }, icon(ok ? 'ok' : 'dot'), h('span', t, h('small', sub)), icon('right')))))));
}

// ————— воронка —————
async function funnel(tab) {
  const w = can(S.user, 'deal', 'w'), st = { mine: local.get('fun', baseOf(S.user) === 'sales'), manager: null }, tools = h('div.row');
  const draw = () => { const b = h('button', { type: 'button', class: 'pill' + (st.manager ? ' on' : ''), onclick: () => pickPop(b, { t: 'r', ref: 'user', label: 'Менеджер' }, v => { st.manager = v; st.mine = false; draw(); run(); }, { value: st.manager }) }, st.manager ? nameOf('user', st.manager) : 'Все менеджеры', icon('down')); put(tools, pill('Только мои', st.mine, () => { st.mine = !st.mine; st.manager = null; local.set('fun', st.mine); draw(); run(); }), b, w && btn('Быстрая заявка', quick, { ic: 'phone', cls: 'main' })); };
  const move = async (d, stage) => {
    if (d.stage === stage) return;
    try {
      if (stage === 'won') { const r = await act('deal', d.id, 'toOrder'); return create('order', { base: r.open.base }); }
      let args = { stage }; if (stage === 'lost') { const a = await askLost(); if (!a) return; args = { ...args, ...a }; }
      await act('deal', d.id, 'stage', args); toast('Перенесено'); run();
    } catch (e) { oops(e); }
  };
  const one = (d, s, all) => {
    const m = btn('', () => menu(m, [{ head: 'Перенести' }, ...all.filter(x => x.id !== s.id).map(x => ({ label: x.id === 'won' ? 'Создать заказ' : x.label, ic: x.id === 'won' ? 'order' : x.id === 'lost' ? 'x' : 'right', danger: x.id === 'lost', run: () => move(d, x.id) })), '-', phoneKey(d.phone) && { label: 'Позвонить ' + phone(d.phone), ic: 'phone', run: () => { location.href = 'tel:' + phoneKey(d.phone); } }, { label: 'Написать в WhatsApp', ic: 'chat', run: () => writeTo('deal', d.id).catch(oops) }, { label: 'Коммерческое предложение', ic: 'print', run: () => printForm('quote', { kind: 'deal', id: d.id }) }]), { ic: 'more', cls: 'icon', title: 'Действия' });
    d.stage = s.id;
    return h('article.deal', { draggable: w ? 'true' : null, class: d.late ? 'late' : d.now ? 'now' : '', ondragstart: e => { e.dataTransfer.setData('text/plain', d.id); e.dataTransfer.effectAllowed = 'move'; drag = d; tab.busy = true; }, ondragend: () => { drag = null; tab.busy = false; } },
      h('header', h('a', { href: '#d-deal-' + d.id }, d.title), w && m), h('p', d.vol ? `${qty(d.vol)} м³ · ` : '', d.total ? h('b', money(d.total)) : 'сумма не посчитана'), s.id !== 'won' && s.id !== 'lost' && h('p.when', icon(d.idle ? 'warn' : 'calendar'), d.idle ? 'нет следующего шага' : `${fday(d.next)}: ${d.step || 'связаться'}`), h('small', d.no, ' · ', d.manager ? d.manager.split(',')[0] : 'без менеджера'));
  };
  let drag = null;
  const run = frame(tab, 'Воронка продаж', 'Перетащите карточку на следующий этап или откройте меню на ней', tools, () => work('funnel', st), d => h('div.kan', d.stages.map(s => {
    const LIM = ['won', 'lost'].includes(s.id) ? 8 : 30, list = h('div.kan-list', s.deals.slice(0, LIM).map(x => one(x, s, d.stages)), s.n > LIM && h('button.link', { type: 'button', onclick: () => open({ list: 'deal', where: { stage: [s.id] } }) }, `Ещё ${s.n - LIM}`), !s.n && h('p.none', 'Пусто'));
    const col = h('section', { class: 'kan-col' + (s.n ? '' : ' none'), ondragover: e => { if (drag && drag.stage !== s.id) { e.preventDefault(); col.classList.add('over'); } }, ondragleave: e => { if (!col.contains(e.relatedTarget)) col.classList.remove('over'); }, ondrop: e => { e.preventDefault(); col.classList.remove('over'); if (drag) move(drag, s.id); } },
      h('header', { class: s.tone }, h('b', s.label), h('span', s.n), h('small', s.sum ? short(s.sum) : 'сумм нет')), list); return col;
  })));
  async function quick() {
    const F = { contact: h('input.inp', { type: 'text', autocomplete: 'off' }), phone: h('input.inp', { type: 'tel', placeholder: '+7' }), note: h('textarea.inp', { rows: 2, placeholder: 'Например: D500 200 мм, 60 м³, с доставкой' }), source: h('select.inp', SOURCES.map(([v, l]) => h('option', { value: v }, l))), next: h('input.inp', { type: 'date', value: today() }), step: h('input.inp', { type: 'text', value: 'Посчитать и перезвонить' }) };
    const r = await dialog({ title: 'Быстрая заявка', body: h('div.fields', field('Телефон', F.phone, { req: 1 }), field('Имя', F.contact), field('Что нужно клиенту', F.note, { wide: 1 }), field('Откуда узнал', F.source), field('Связаться', F.next), field('Что сделать', F.step, { wide: 1 })), buttons: [{ label: 'Отмена' }, { label: 'Записать', main: true, run: async () => (await call('save', { kind: 'deal', obj: { ...Object.fromEntries(Object.entries(F).map(([k, x]) => [k, x.value.trim() || null])), stage: 'new' } }, newKey())).obj }], onopen: () => F.phone.focus() });
    if (r) { toast(`Заявка ${r.no} записана`, 'ok', { action: 'Открыть', onaction: () => open({ kind: 'deal', id: r.id }) }); run(); }
  }
  draw(); await run();
}

// ————— отгрузка: доска на день —————
async function ship(tab) {
  let date = tab.opts.date || today(); const w = can(S.user, 'shipment', 'w'), p = can(S.user, 'shipment', 'p'), tools = h('div.row');
  const to = d => { date = d; draw(); run(); };
  const draw = () => put(tools, btn('', () => to(addDays(date, -1)), { ic: 'left', cls: 'icon', title: 'День назад' }), h('input.inp.mini.date', { type: 'date', value: date, 'aria-label': 'Дата отгрузки', onchange: e => e.target.value && to(e.target.value) }), btn('', () => to(addDays(date, 1)), { ic: 'right', cls: 'icon', title: 'День вперёд' }), date !== today() && btn('Сегодня', () => to(today())), w && btn('Отгрузка', () => create('shipment', { preset: { date } }), { ic: 'plus', cls: 'main' }));
  const go1 = (f, text, id) => async () => { try { const r = await insist(f); if (r) { toast(text, 'ok', id ? { action: 'Написать клиенту', onaction: () => writeTo('shipment', id).catch(oops) } : {}); run(); } } catch (e) { oops(e); } };
  const lines = x => h('ul.goods', x.lines.map(l => h('li', l)));
  const warns = x => [x.late && chip(x.state ? 'не закрыта с ' + fdate(x.date) : 'срок прошёл ' + fdate(x.ship), 'bad'), x.short?.length > 0 && chip('Не хватает на складе: ' + x.short.join(', '), 'bad'), x.block && chip(x.block, 'warn')].filter(Boolean);
  const truck = x => h('article.truck-card', { class: 'is-' + x.state }, h('header', h('b', x.time || '—'), h('a', { href: '#d-shipment-' + x.id }, x.partner), h('small', x.no)), lines(x), h('div.load', pallets(x.pal, x.cap), h('small', `${x.pal} из ${x.cap} подд. · ${qty(x.vol)} м³`)), h('p', h('b', x.car || 'машина не назначена'), x.driver && ' · ' + x.driver, phoneKey(x.dphone) && [' · ', h('a', { href: 'tel:' + phoneKey(x.dphone) }, phone(x.dphone))]), x.object && h('p.to', x.how === 'self' ? 'самовывоз' : x.object), warns(x), h('footer',
    x.state === 'plan' && w && btn('На погрузку', go1(() => act('shipment', x.id, 'load'), 'Машина на погрузке'), { cls: 'small' }), ['plan', 'load'].includes(x.state) && p && btn('Отгрузить', go1(f => call('post', { kind: 'shipment', id: x.id, force: f }, newKey()), 'Отгрузка проведена', x.id), { cls: 'small main', ic: 'posted' }), x.state === 'done' && w && btn('Доставлена', go1(() => act('shipment', x.id, 'deliv'), 'Отмечено: доставлена'), { cls: 'small' }), x.state === 'deliv' && chip('Доставлена', 'ok'), ['done', 'deliv'].includes(x.state) && btn('', () => printForm('waybill', { kind: 'shipment', id: x.id }), { ic: 'print', cls: 'icon', title: 'Печать накладной' }), btn('', () => writeTo('shipment', x.id).catch(oops), { ic: 'chat', cls: 'icon', title: 'Написать в WhatsApp' })));
  const ready = o => h('article.truck-card.ready', h('header', h('a', { href: '#d-order-' + o.id }, o.partner), h('small', o.no)), lines(o), h('p', `Срок ${fdate(o.ship)} · ${o.how === 'self' ? 'самовывоз' : o.object || 'доставка'}`), warns(o), !o.stockOk && chip('На складе пока не всё', 'warn'), w && h('footer', btn('Назначить машину', () => create('shipment', { base: { kind: 'order', id: o.id }, preset: { date } }), { cls: 'small', ic: 'truck' })));
  const colm = (t, list, f, note, cls = '') => h('section', { class: 'kan-col ' + cls + (list.length ? '' : ' none') }, h('header', h('b', t), h('span', list.length)), h('div.kan-list', list.length ? list.map(f) : h('p.none', note)));
  const run = frame(tab, 'Доска отгрузок', '', tools, () => work('ship', { date }), d => { tab.setTitle('Отгрузка ' + fday(d.date)); return [
    tiles([{ label: 'Машин', v: d.totals.cars, t: 'i', sub: `уехало ${d.totals.done}` }, { label: 'Объём', v: d.totals.vol, t: 'n', unit: 'м³', sub: `отгружено ${qty(d.totals.doneVol)} м³`, pct: d.totals.vol ? d.totals.doneVol / d.totals.vol * 100 : 0 }, { label: 'Поддонов', v: d.totals.pal, t: 'i', sub: 'в машинах за день' }, { label: 'Заказов ждут отгрузки', v: d.ready.length, t: 'i', sub: `${qty(sum(d.ready, x => x.vol))} м³` }]),
    h('div.kan.four', colm('В плане', d.cols.plan, truck, 'Машин в плане нет'), colm('На погрузке', d.cols.load, truck, 'Никто не грузится'), colm('Уехали', d.cols.done, truck, 'Пока никто не уехал'), colm('Ждут машину', d.ready.slice(0, 40), ready, 'Все заказы распределены по машинам', 'wait'))]; });
  tab.reopen = o => { if (o.date) to(o.date); }; draw(); await run();
}

// ————— план и автоклавы —————
async function plan(tab) {
  let from = addDays(today(), -1), days = 14; const w = can(S.user, 'plan', 'w'), wl = can(S.user, 'load', 'w'), tools = h('div.row'), to = d => { from = d; run(); };
  put(tools, btn('', () => to(addDays(from, -7)), { ic: 'left', cls: 'icon', title: 'Неделя назад' }), btn('Сегодня', () => to(addDays(today(), -1))), btn('', () => to(addDays(from, 7)), { ic: 'right', cls: 'icon', title: 'Неделя вперёд' }), w && btn('Предложить план', auto, { ic: 'spark', cls: 'main' }));
  const bar = (a, b) => h('span.t-bar', h('i', { class: a >= b && b ? 'ok' : '', style: { width: Math.min(100, b ? a / b * 100 : 0) + '%' } }));
  const day = (d, cap) => {
    const past = d.date < today(), pm = d.plan?.mas || 0, fm = d.poured?.mas || 0;
    return h('section', { class: 'day' + (d.date === today() ? ' now' : past ? ' past' : '') + (d.work ? '' : ' off') }, h('header', h('b', fday(d.date)), h('small', DAYS_SH[weekday(d.date)])),
      d.plan ? h('button.day-plan', { type: 'button', onclick: () => open({ kind: 'plan', id: d.plan.id }) }, d.plan.lines.map(l => h('span', h('i', l.mas), l.name.replace(/^Газоблок /, '')))) : !past && w ? h('button.day-plan.new', { type: 'button', onclick: () => create('plan', { preset: { date: d.date } }) }, icon('plus'), d.work ? 'План' : 'Выходной') : h('p.none', d.work ? 'Плана не было' : 'Выходной'),
      (pm > 0 || fm > 0) && h('div', bar(fm, pm || fm), h('small', past || d.date === today() ? `залито ${fm}${pm ? ' из ' + pm : ''} масс.` : `${pm} масс. · ${qty(d.plan.vol)} м³${cap && pm > cap ? ' — больше мощности' : ''}`)), d.out && h('small', `выпуск ${qty(d.out.vol)} м³${d.out.bad ? `, бой ${qty(d.out.bad)}` : ''}`));
  };
  const run = frame(tab, 'План и автоклавы', 'Что нужно под заказы, что заливаем и когда свободны автоклавы', tools, () => work('plan', { from, days }), d => {
    const total = Math.max(1, d.days.length) * 1440, at = t => (new Date(t) - new Date(d.from + 'T00:00')) / 6e4 / total * 100, need = d.demand.filter(x => x.need || x.have || x.plan || x.wip || x.min), lack = sum(need, x => x.deficit);
    return [
      tiles([{ label: 'Мощность в день', v: d.capDay, t: 'i', unit: plural(d.capDay, 'массив', 'массива', 'массивов'), sub: `${qty(d.capDay * d.masVol)} м³ годного` }, { label: 'Нужно под заказы', v: sum(need, x => x.need), t: 'n', unit: 'м³', sub: sum(need, x => x.late) ? `срок уже прошёл: ${qty(sum(need, x => x.late))} м³` : 'сроки не нарушены', tone: sum(need, x => x.late) ? 'warn' : null }, { label: 'Есть на складе', v: sum(need, x => x.have), t: 'n', unit: 'м³', sub: `в производстве ещё ${qty(sum(need, x => x.wip))} м³` }, { label: 'Нет ни на складе, ни в плане', v: lack, t: 'n', unit: 'м³', tone: lack ? 'bad' : null, sub: lack ? 'нажмите «Предложить план»' : 'спрос закрыт' }]),
      h('section.block', h('h3', 'План по дням'), h('div.days', d.days.map(x => day(x, d.capDay)))),
      h('section.block', h('header', h('h3', 'Автоклавы'), wl && btn('Загрузить автоклав', () => create('load'), { cls: 'small', ic: 'steam' })), h('div.scroll', h('div.gantt', { style: { '--n': d.days.length } }, h('div.g-row.g-head', h('span'), h('div', d.days.map(x => h('span', { class: x.date === d.today ? 'now' : '' }, fday(x.date))))), d.eqs.map(q => h('div.g-row', h('span', q.name, q.state !== 'ok' && chip('ремонт', 'bad')), h('div', d.loads.filter(l => l.eq === q.id).map(l => { const a = Math.max(0, at(l.start)), b = Math.min(100, at(l.end)); return h('button', { type: 'button', class: 'g-bar ' + (l.state === 'run' && l.end <= d.now ? 'late' : l.state), title: `${l.no}: ${fdt(l.start)} — ${fdt(l.end)}. ${l.title}`, style: { left: a + '%', width: Math.max(0.6, b - a) + '%' }, onclick: () => open({ kind: 'load', id: l.id }) }, h('span', qty(l.vol))); }), d.now >= d.from && at(d.now) < 100 && h('i.g-now', { style: { left: at(d.now) + '%' } })))))), h('div.legend', h('span', h('i.lg.plan'), 'запланировано'), h('span', h('i.lg.run'), 'идёт запарка'), h('span', h('i.lg.done'), 'выгружено'), h('span', h('i.lg.late'), 'пора выгружать'))),
      h('section.block', h('h3', 'Спрос по видам блоков, м³'), h('div.scroll', h('table.grid', h('thead', h('tr', ['Блок', 'Нужно под заказы', 'Ближайший срок', 'На складе', 'В производстве', 'В плане', 'Не хватает', 'Пополнить запас'].map((x, i) => h('th', { class: i && i !== 2 ? 'r' : '' }, x)))), h('tbody', need.map(x => h('tr', h('td.key', x.name), ...[['Нужно под заказы', x.need], ['Ближайший срок', x.first && fdate(x.first), x.first && x.first < d.today ? 't-bad' : ''], ['На складе', x.have], ['В производстве', x.wip], ['В плане', x.plan], ['Не хватает', x.deficit, x.deficit ? 't-bad' : ''], ['Пополнить запас', x.refill]].map(([l, v, c], i) => h('td', { class: (i === 1 ? '' : 'r ') + (c || '') + (v ? '' : ' nil'), data: { l } }, typeof v === 'number' ? (v ? qty(v) : '—') : v || '')))))))),
    ];
  });
  async function auto() {
    let a; try { a = await work('autoplan', { days: 7 }); } catch (e) { return oops(e); }
    if (!a.days.length) return dialog({ title: 'План составлять не нужно', body: h('p', a.note), buttons: [{ label: 'Понятно', main: true }] });
    const D = a.days.map(d => ({ ...d, lines: d.lines.map(l => ({ ...l })) })), box = h('div');
    const paint = () => put(box, D.map(d => { const m = sum(d.lines, l => l.mas); return h('section.auto-day', h('header', h('b', longDay(d.date)), h('small', { class: m > a.capDay ? 't-bad' : '' }, `${m} из ${a.capDay} массивов · ${qty(m * a.masVol)} м³`)), d.lines.map(l => h('label', h('input.inp.num.mini', { type: 'number', min: 0, max: 999, value: l.mas, 'aria-label': 'Массивов', onchange: e => { l.mas = Math.max(0, Math.round(Number(e.target.value) || 0)); paint(); } }), h('span', l.name, h('small', l.note))))); }));
    paint();
    const r = await dialog({ title: 'Предлагаемый план', cls: 'wide', body: [h('p', 'Посчитано по заказам: чего не хватает на складе, в производстве и в уже готовых планах. Сначала самые срочные, потом пополнение минимального остатка. Количество массивов можно поправить.'), a.note && h('p.t-warn', a.note), box], buttons: [{ label: 'Отмена' }, { label: 'Записать план', main: true, run: () => work('applyplan', { days: D }) }] });
    if (r) { toast(`План записан: ${count(r.made, 'день', 'дня', 'дней')}`); run(); }
  }
  await run();
}

// ————— закупки —————
async function supply(tab) {
  let days = 14, off = new Set(); const w = can(S.user, 'purchase', 'w'), tools = h('div.row');
  const draw = () => put(tools, [7, 14, 30].map(n => pill(`${n} дней`, days === n, () => { days = n; draw(); run(); })));
  const run = frame(tab, 'Что закупить', '', tools, () => work('supply', { days }), d => {
    const buy = d.rows.filter(x => x.buy > 0), on = () => buy.filter(x => !off.has(x.item)), foot = h('div.sum-line');
    const paint = () => put(foot, h('span', 'К закупке: ', h('b', money(sum(on(), x => x.sum))), ` · ${count(on().length, 'позиция', 'позиции', 'позиций')}`), w && btn('Создать заказы поставщикам', make, { cls: 'main', ic: 'cart', disabled: !on().length }));
    const make = async () => { try { const r = await work('orderneeds', { days, items: on().map(x => x.item) }); toast(`Создано черновиков: ${r.made.length}. Проверьте и отправьте поставщикам.`); r.made.length === 1 ? open({ kind: 'purchase', id: r.made[0].id }) : open({ list: 'purchase', where: { state: ['draft'] } }); } catch (e) { oops(e); } };
    paint();
    return [h('p.hint', d.planned ? `Потребность посчитана по плану производства: ${count(d.planned, 'день', 'дня', 'дней')} с планом на ближайшие ${d.days}.` : `Плана производства впереди нет, поэтому расход взят средний за последний месяц.`),
      !d.rows.length ? empty('Сырья и материалов пока нет') : [h('div.scroll', h('table.grid', h('thead', h('tr', h('th.lead'), ['Материал', 'На складе', 'Хватит, дней', 'Нужно', 'Уже едет', 'Купить', 'Сумма', 'Поставщик'].map((x, i) => h('th', { class: i && i < 7 ? 'r' : '' }, x)))), h('tbody', d.rows.map(x => h('tr', { class: x.tone ? 'row-' + x.tone : '' }, h('td.lead', x.buy > 0 && h('input', { type: 'checkbox', checked: !off.has(x.item), 'aria-label': 'Включить в заказ: ' + x.name, onchange: e => { e.target.checked ? off.delete(x.item) : off.add(x.item); paint(); } })), h('td.key', h('a', { href: '#d-item-' + x.item }, x.name)), ...[['На складе', `${qty(x.have) || 0} ${x.unit}`], ['Хватит, дней', x.daysLeft == null ? '' : fmt(x.daysLeft), x.daysLeft != null && x.daysLeft <= x.lead ? 't-bad' : ''], ['Нужно', x.need ? qty(x.need) : ''], ['Уже едет', x.incoming ? qty(x.incoming) : ''], ['Купить', x.buy ? `${qty(x.buy)} ${x.unit}` : '', 'b'], ['Сумма', x.sum ? money(x.sum) : '']].map(([l, v, c]) => h('td', { class: 'r ' + (c || '') + (v ? '' : ' nil'), data: { l } }, v)), h('td', { data: { l: 'Поставщик' } }, x.supplier ? x.supplierName : x.buy > 0 ? h('a', { href: '#d-item-' + x.item }, 'указать') : '')))))), buy.length ? foot : h('p.none', 'Закупать нечего: запасов хватает.')]];
  });
  draw(); await run();
}

// ————— выписка банка —————
async function bank(tab) {
  const body = h('div.wp'), w = can(S.user, 'payin', 'p'); let d = null;
  const F = { partner: { t: 'r', ref: 'partner', label: 'Контрагент' }, order: { t: 'r', ref: 'order', label: 'Заказ' }, article: { t: 'r', ref: 'article', label: 'Статья' } };
  put(tab.el, h('div.page.wide', h('div.bar', h('h1', 'Выписка банка'), h('div.grow'), btn('Выбрать файл', file, { ic: 'upload', cls: 'main' })), body));
  const intro = () => put(body, h('section.block', h('p', 'Скачайте в интернет-банке выписку в формате «1С» (обычно файл kl_to_1c.txt) и выберите его здесь. Программа узнает клиентов по БИН, найдёт номер заказа в назначении платежа и создаст поступления и платежи. Списания закроют согласованные заявки из реестра платежей. Повторно те же платежи не загрузятся.'), S.mode === 'demo' && btn('Показать на примере', sample, { ic: 'spark' })));
  async function file() { const f = await pickFile('.txt,text/plain'); if (f) parse(readText(await f.arrayBuffer())); }
  async function sample() {
    const { rows } = await call('list', { kind: 'order', where: { state: ['work'] }, limit: 4 }), t = today().split('-').reverse().join('.'), acc = (S.look.account || []).find(a => a.type === 'bank'), out = ['1CClientBankExchange', 'Кодировка=Windows', 'ДатаНачала=' + t, 'ДатаКонца=' + t, 'РасчСчет=' + (acc?.iik || 'KZ000')];
    const doc = (n, o) => out.push('СекцияДокумент=ПлатежноеПоручение', 'Номер=' + n, 'Дата=' + t, ...Object.entries(o).map(x => x.join('=')), 'КонецДокумента'); let n = 401;
    for (const o of rows.slice(0, 3)) { const p = await card('partner', o.partner); doc(n++, { 'Сумма': Math.round(o.pay / 2), 'ДатаПоступило': t, 'ПлательщикНаименование': p.full || p.name, 'ПлательщикБИН_ИИН': p.bin || '', 'ПлательщикИИК': 'KZ111', 'ПолучательИИК': acc?.iik || 'KZ000', 'НазначениеПлатежа': `Оплата по заказу ${o.no} за газоблок` }); }
    doc(n++, { 'Сумма': 435000, 'ДатаПоступило': t, 'ПлательщикНаименование': 'ИП Новый Клиент', 'ПлательщикБИН_ИИН': '', 'ПлательщикИИК': 'KZ222', 'ПолучательИИК': acc?.iik || 'KZ000', 'НазначениеПлатежа': 'За стройматериалы' });
    // банк исполнил один согласованный платёж и списал комиссию
    if (can(S.user, 'payout')) { const g = await work('payreg', { account: acc?.id }), x = g.rows.find(x => x.state === 'ok' && !x.lacks.length); if (x) { const { obj } = await call('get', { kind: 'payout', id: x.id }), p = await card('partner', obj.partner); doc(obj.doc || n++, { 'Сумма': x.sum, 'ДатаСписано': t, 'ПлательщикИИК': acc?.iik, 'ПолучательНаименование': p.full || p.name, 'ПолучательБИН_ИИН': p.bin || '', 'ПолучательИИК': p.iik || '', 'НазначениеПлатежа': obj.purpose, 'КодНазначенияПлатежа': obj.knp || '' }); } }
    doc(n++, { 'Сумма': 1250, 'ДатаСписано': t, 'ПлательщикИИК': acc?.iik, 'ПолучательНаименование': acc?.bank || 'Банк', 'НазначениеПлатежа': 'Комиссия за перевод' }); parse(out.join('\r\n'));
  }
  async function parse(text) { put(body, spinner()); try { d = await work('bankparse', { text }); for (const r of d.rows) { if (r.partner) S.names.set('partner:' + r.partner, r.partnerName); if (r.order) S.names.set('order:' + r.order, r.orderNo); r.create = !r.partner && !r.bad && !r.move && !r.req && !!r.name && r.article !== 'ar-bankfee'; } paint(); } catch (e) { put(body, empty(e.message, btn('Выбрать другой файл', file))); } }
  function paint() {
    const acc = editor({ t: 'r', ref: 'account', label: 'Счёт', req: 1 }, { value: d.account, onchange: v => { d.account = v; } }), foot = h('div.sum-line'), on = () => d.rows.filter(r => r.take);
    const total = () => put(foot, h('span', 'К загрузке: ', h('b', count(on().length, 'платёж', 'платежа', 'платежей')), ` · приход ${money(sum(on().filter(r => r.dir === 'in'), r => r.sum))} · расход ${money(sum(on().filter(r => r.dir === 'out'), r => r.sum))}`), w && btn('Создать платежи', save, { cls: 'main', ic: 'posted', disabled: !on().length }));
    const line = r => { const pick = (k, extra) => editor(F[k], { small: true, value: r[k], onchange: v => { r[k] = v; if (k === 'partner') { r.create = !v && !!r.name; r.order = null; paint(); } }, filter: extra }).el; const c = h('input', { type: 'checkbox', checked: r.take, disabled: !!r.bad, 'aria-label': 'Загрузить платёж', onchange: () => { r.take = c.checked; total(); } });
      return h('tr', { class: r.bad ? 'row-bad' : r.dup ? 'draft' : '' }, h('td.lead', c), h('td', { data: { l: 'Дата' } }, fdate(r.date), h('small', '№ ' + (r.no || '—'))), h('td.r', { data: { l: 'Сумма' }, class: r.dir === 'in' ? 't-ok' : '' }, (r.dir === 'in' ? '+' : '−') + money(r.sum, false)), h('td.key', { data: { l: 'Из выписки' } }, r.name || '—', h('small', r.purpose)), r.move ? h('td', { colspan: 3, data: { l: 'Перевод' } }, r.move.name) : r.req ? h('td', { colspan: 3, data: { l: 'Заявка' } }, h('a', { href: '#d-payout-' + r.req }, 'Закроет заявку ' + r.reqNo), h('small', h('button.link', { type: 'button', onclick: () => { r.req = null; r.create = !r.partner && !!r.name; paint(); } }, 'это другой платёж'))) : [h('td', { data: { l: 'Контрагент' } }, pick('partner'), r.create && h('label.mini-check', h('input', { type: 'checkbox', checked: true, onchange: e => { r.create = e.target.checked; } }), 'создать нового')), h('td', { data: { l: 'Заказ' } }, r.dir === 'in' && r.partner ? pick('order', () => ({ partner: r.partner })) : ''), h('td', { data: { l: 'Статья' } }, pick('article'))], h('td', { data: { l: '' } }, r.bad ? chip(r.bad, 'bad') : r.dup ? chip('уже загружен', 'mute') : r.move ? chip('между счетами', 'info') : r.req ? chip('по заявке', 'ok') : !r.partner ? r.create ? chip('новый', 'warn') : chip('без контрагента', 'mute') : chip('узнан', 'ok'))); };
    put(body, h('div.fields', h('div.fld', h('span.lbl', 'Счёт, по которому пришла выписка'), acc.el), h('div.fld.ro', h('span.lbl', 'Период'), h('output', d.from ? `${fdate(d.from)} — ${fdate(d.to)}` : '—')), h('div.fld.ro', h('span.lbl', 'В файле'), h('output', count(d.stats.all, 'платёж', 'платежа', 'платежей') + (d.stats.dup ? `, уже загружены ${d.stats.dup}` : '')))), h('div.scroll', h('table.grid.edit.bank-t', h('thead', h('tr', h('th.lead'), ['Дата', 'Сумма, ₸', 'Из выписки', 'Контрагент', 'Заказ', 'Статья', ''].map((x, i) => h('th', { class: i === 1 ? 'r' : '' }, x)))), h('tbody', d.rows.map(line)))), foot); total();
  }
  async function save() {
    try { const r = await call('work', { name: 'bankimport', account: d.account, rows: d.rows.filter(x => x.take), fmt: d.fmt }, newKey()); toast(r.closed ? `Загружено платежей: ${r.made}, закрыто заявок: ${r.closed}` : `Загружено платежей: ${r.made}`); if (r.errors.length) { for (const e of r.errors) { const x = d.rows.find(y => y.n === e.n); if (x) x.bad = e.msg; } d.rows = d.rows.filter(x => !x.take || x.bad); paint(); toast(`Не загружены: ${r.errors.length}. Причины — в последней колонке.`, 'bad'); } else { d = null; intro(); open({ list: 'payin' }); } } catch (e) { oops(e); }
  }
  intro();
}

// ————— быстрая продажа —————
async function sale(tab) {
  const canPay = can(S.user, 'payin', 'p'), canShip = can(S.user, 'shipment', 'p'); let o, st, items = [], key; const goods = h('div.shop'), cart = h('section.block.cart');
  const reset = () => { o = { ...defaults('order', ctx, S.user), how: 'self', withPal: true, lines: [] }; st = { partner: null, who: '', phone: '', pay: canPay, got: null, ship: canShip, car: '', account: (S.look.account || []).find(a => a.type === 'cash')?.id || S.org.acc || S.look.account?.[0]?.id }; key = newKey(); };
  const re = () => { calc('order', o, ctx); };
  const load = async () => { items = (await call('list', { kind: 'item', where: { type: ['product', 'goods', 'service'] }, limit: 300 })).rows.filter(i => !i.off).sort((a, b) => ['product', 'goods', 'service'].indexOf(a.type) - ['product', 'goods', 'service'].indexOf(b.type)); shelf(); };
  const add = i => { const l = o.lines.find(x => x.item === i.id), q = isM3(i) && i.n ? i.n : 1; if (l) l.qty = r3((l.qty || 0) + q); else o.lines.push({ item: i.id, qty: q }); re(); paint(); shelf(); };
  const shelf = () => put(goods, items.map(i => { const free = i['@have'] || 0, svc = i.type === 'service'; return h('button', { type: 'button', onclick: () => add(i) }, h('b', i.name), h('span', money(listPrice(ctx, i.id, o.vol, o.date)), ' / ', i.unit), h('small', { class: !svc && free <= 0 ? 't-bad' : '' }, svc ? 'услуга' : free > 0 ? `на складе ${qty(free)} ${i.unit}` : 'нет на складе')); }));
  const num = (label, v, on, F = { t: 'm' }) => { const e = editor({ label, ...F }, { value: v, onchange: on, small: true }); return e.el; };
  function paint() {
    const line = (l, i) => { const it = ctx.get('item', l.item), step = isM3(it) && it.n ? it.n : 1, set = q => { l.qty = r3(Math.max(0, q)); if (!l.qty) o.lines.splice(i, 1); re(); paint(); shelf(); }; return h('li', h('div', h('b', it?.name), h('small', `${money(l.price)} × ${qty(l.qty)} ${it?.unit}${l.pal ? ` · ${l.pal} подд.` : ''}`)), h('div.step', btn('', () => set(l.qty - step), { cls: 'icon', ic: 'minus', title: 'Меньше' }), num('Количество', l.qty, later(v => set(v || 0), 700), { t: 'n' }), btn('', () => set(l.qty + step), { cls: 'icon', ic: 'plus', title: 'Больше' })), h('b.r', money(l.sum))); };
    const rest = r2((st.got ?? o.pay) - o.pay), pick = btn(st.partner ? nameOf('partner', st.partner) : 'Выбрать из базы', () => pickPop(pick, { t: 'r', ref: 'partner', label: 'Клиент', filter: { role: ['client', 'both', 'other'] } }, async v => { st.partner = v; if (v) { await card('partner', v); o.partner = v; } else o.partner = null; re(); paint(); }, { value: st.partner }), { ic: 'person', cls: 'small' });
    const phoneIn = h('input.inp', { type: 'tel', value: st.phone, placeholder: '+7', oninput: e => { st.phone = e.target.value; } }), whoIn = h('input.inp', { type: 'text', value: st.who, autocomplete: 'off', oninput: e => { st.who = e.target.value; } });
    const check = (label, k, on = () => {}) => h('label.fld.check', h('span.sw', h('input', { type: 'checkbox', role: 'switch', checked: !!st[k], onchange: e => { st[k] = e.target.checked; on(); paint(); } }), h('i')), h('span', label));
    put(cart, h('h3', 'Продажа'), !o.lines.length ? h('p.none', 'Нажмите на товар, чтобы добавить его. Блоки считаются целыми поддонами.') : h('ul.lines', o.lines.map(line)),
      h('div.fields', h('div.fld.wide', h('span.lbl', 'Покупатель'), h('div.row', pick, !st.partner && h('small', 'или впишите телефон и имя — можно и без них'))), !st.partner && [field('Телефон', phoneIn), field('Имя', whoIn)],
        h('label.fld.check', h('span.sw', h('input', { type: 'checkbox', role: 'switch', checked: o.withPal, onchange: e => { o.withPal = e.target.checked; re(); paint(); } }), h('i')), h('span', `Залог за поддоны${o.pal ? `: ${o.pal} × ${money(o.palPrice)}` : ''}`)),
        h('label.fld.check', h('span.sw', h('input', { type: 'checkbox', role: 'switch', checked: o.how === 'deliv', onchange: e => { o.how = e.target.checked ? 'deliv' : 'self'; if (o.how === 'deliv') { o.deliv = r2((S.org.m3Price || 0) * (o.vol || 0)); st.ship = false; } re(); paint(); } }), h('i')), h('span', 'Доставка')), o.how === 'deliv' && [field('Адрес', h('input.inp', { type: 'text', value: o.object || '', oninput: e => { o.object = e.target.value; } }), { wide: 1 }), field('Стоимость доставки', num('Стоимость доставки', o.deliv, v => { o.deliv = v || 0; re(); tot(); }))]),
      h('div.pay-box', h('div.total', h('span', 'К оплате'), h('b.big')), canPay ? [check('Деньги получены', 'pay'), st.pay && h('div.fields', field('Куда', editor({ t: 'r', ref: 'account', label: 'Счёт', req: 1 }, { value: st.account, onchange: v => { st.account = v; }, nolink: true, nonew: true }).el), field('Получено, ₸', num('Получено', st.got, v => { st.got = v; tot(); })))] : h('p.hint', 'Оплату отметит бухгалтерия, когда придут деньги.'), h('p.change'), canShip ? [check('Отгрузить сейчас', 'ship'), st.ship && field('Номер машины', h('input.inp', { type: 'text', value: st.car, placeholder: 'можно не заполнять', oninput: e => { st.car = e.target.value; } }))] : h('p.hint', 'Отгрузка попадёт в план склада на сегодня.'), btn('Оформить продажу', sell, { cls: 'main wide', ic: 'bolt', disabled: !o.lines.length })));
    tot(); void rest;
  }
  const tot = () => { const b = cart.querySelector('.big'), c = cart.querySelector('.change'); if (b) b.textContent = money(o.pay || 0); if (c) { const d = st.pay && st.got != null ? r2(st.got - o.pay) : 0; c.textContent = d > 0 ? `Сдача ${money(d)}` : d < 0 ? `Не хватает ${money(-d)}` : ''; c.className = 'change ' + (d < 0 ? 't-bad' : ''); } };
  async function sell() {
    const got = st.pay ? Math.min(st.got ?? o.pay, o.pay) : 0;
    try {
      const r = await call('work', { name: 'sale', partner: st.partner, who: st.who, phone: st.phone, lines: o.lines.map(l => ({ item: l.item, qty: l.qty, price: l.price })), byList: o.byList, how: o.how, object: o.object, deliv: o.deliv, withPal: o.withPal, account: st.account, pay: st.pay, sum: got, ship: st.ship, car: st.car.trim() }, key);
      put(cart, h('div.done', icon('ok'), h('h3', 'Продажа оформлена'), h('p', `${r.partner.name}, ${money(r.total)}. Заказ ${r.order.no}${r.payin ? `, оплата ${r.payin.no}` : ', не оплачен'}${r.shipment ? `, отгрузка ${r.shipment.no}${r.shipment.posted ? '' : ' — в плане'}` : ''}.`), h('div.row', btn('Следующая продажа', () => { reset(); re(); paint(); load(); }, { cls: 'main' }), r.shipment?.posted && btn('Накладная', () => printForm('waybill', { kind: 'shipment', id: r.shipment.id }), { ic: 'print' }), !r.payin && btn('Счёт', () => printForm('invoice', { kind: 'order', id: r.order.id }), { ic: 'print' }), btn('Открыть заказ', () => open({ kind: 'order', id: r.order.id }))))); load();
    } catch (e) { key = newKey(); oops(e); }
  }
  reset(); put(tab.el, h('div.page.wide', h('div.bar', h('div', h('h1', 'Быстрая продажа'), h('p.hint', 'Клиент приехал сам: заказ, оплата и отгрузка оформятся одной кнопкой'))), h('div.sale', goods, cart))); re(); paint(); await load(); tab.refresh = () => { load().catch(() => {}); };
}

// ————— реестр платежей —————
async function pays(tab) {
  let account = tab.opts?.account || null, off = new Set(), D = null; const tools = h('div.row'), CP = can(S.user, 'payout', 'p');
  put(tools, can(S.user, 'payout', 'w') && btn('Новая заявка', () => create('payout'), { ic: 'plus' }), can(S.user, 'payin', 'p') && btn('Загрузить выписку', () => go('w-bank'), { ic: 'upload' }));
  const run = frame(tab, 'Реестр платежей', 'Согласовать, собрать файл для банка, отметить оплату', tools, () => work('payreg', { account }), d => {
    D = d; account = d.account; if (!d.accounts.length) return empty('Сначала заведите счёт или кассу', btn('Создать счёт', () => create('account'), { cls: 'main' }));
    const req = d.rows.filter(x => x.state === 'req'), ok = d.rows.filter(x => x.state === 'ok'), can1 = x => x.state === 'req' ? d.boss : d.pay, on = list => list.filter(x => can1(x) && !off.has(x.id));
    const foot = h('div.sum-line'), T = h('div');
    const paint = () => {
      const o = on(ok), good = o.filter(x => !x.lacks.length), bad = o.filter(x => x.lacks.length && !x.list), S1 = sum(o, x => x.sum), left = r2(d.bal - S1);
      put(T, tiles([{ label: d.bank ? 'Сейчас на счёте' : 'Сейчас в кассе', v: d.bal, t: 'm' }, { label: 'Выбрано к оплате', v: S1, t: 'm', sub: count(o.length, 'платёж', 'платежа', 'платежей') }, { label: 'Останется', v: left, t: 'm', tone: left < 0 ? 'bad' : null, sub: left < 0 ? 'денег не хватает' : '' }, { label: 'Ждут согласования', v: sum(req, x => x.sum), t: 'm', sub: req.length ? count(req.length, 'заявка', 'заявки', 'заявок') : 'заявок нет', tone: req.length ? 'warn' : null }]));
      put(foot, h('span', 'Отмечено: ', h('b', count(o.length, 'платёж', 'платежа', 'платежей')), ` на ${money(S1)}`, bad.length > 0 && h('small.t-warn', ` · не хватает реквизитов: ${bad.length}`)), h('div.row', d.bank && btn('Файл для банка', () => file(o), { ic: 'download', cls: 'main', disabled: !good.length }), btn('Отметить оплаченными', () => done(o), { ic: 'ok', cls: d.bank ? '' : 'main', disabled: !o.length })));
    };
    const line = x => { const c = h('input', { type: 'checkbox', checked: !off.has(x.id), 'aria-label': `Выбрать платёж ${x.no}`, onclick: e => e.stopPropagation(), onchange: () => { c.checked ? off.delete(x.id) : off.add(x.id); paint(); if (x.state === 'req') head2(); } });
      return h('tr.go', { class: x.late ? 'row-warn' : '', onclick: () => open({ kind: 'payout', id: x.id }) }, h('td.lead', { onclick: e => e.stopPropagation() }, can1(x) && c), h('td', { data: { l: 'Оплатить до' }, class: x.late ? 't-bad' : '' }, fdate(x.due), h('small', x.no)), h('td.key', { data: { l: 'Кому' } }, x.name, x.sub && h('small', x.sub)), h('td', { data: { l: 'За что' } }, x.purpose || x.article, h('small', [x.article, x.knp && 'КНП ' + x.knp, x.who && 'просит ' + x.who].filter(Boolean).join(' · '))), h('td.r', { data: { l: 'Сумма, ₸' } }, h('b', money(x.sum, false))),
        h('td', { data: { l: '' } }, x.list && d.bank ? h('button.link', { type: 'button', onclick: e => { e.stopPropagation(); list(x); } }, 'Список в Excel') : x.sent ? chip('в файле ' + fdt(x.sent).slice(0, 5) + (x.doc ? ' · № ' + x.doc : ''), 'info') : x.lacks.length ? h('small.t-warn', x.lacks.join(', ')) : d.bank && x.state === 'ok' ? chip('готов', 'ok') : '')); };
    const table = list => h('div.scroll', h('table.grid.pays-t', h('thead', h('tr', h('th.lead'), ['Оплатить до', 'Кому', 'За что', 'Сумма, ₸', ''].map((x, i) => h('th', { class: i === 3 ? 'r' : '' }, x)))), h('tbody', list.map(line))));
    const h2 = h('header'), head2 = () => { const o = on(req); put(h2, h('h3', 'Ждут согласования'), d.boss && btn(o.length === req.length ? 'Согласовать все' : `Согласовать: ${o.length}`, () => approve(o), { cls: 'main small', ic: 'ok', disabled: !o.length })); };
    head2(); paint();
    const ask1 = () => req.length > 0 && h('section.block', h2, !d.boss && h('p.hint', 'Согласует директор. Уведомление ему уже пришло.'), table(req)), pay1 = () => h('section.block', h('h3', 'Согласованы, можно платить'), ok.length ? [table(ok), CP && foot] : h('p.none', 'Согласованных платежей по этому счёту нет'));
    return [d.accounts.length > 1 && h('div.pills', d.accounts.map(a => pill(a.name + (a.n ? ` · ${a.n}` : ''), a.id === d.account, () => { account = a.id; off = new Set(); run(); }))), T,
      ...(d.boss ? [ask1(), pay1()] : [pay1(), ask1()]),
      d.bank && CP && h('details.more', h('summary', 'Как отправить файл в банк'), h('ol', h('li', 'Отметьте платежи и нажмите «Файл для банка». Каждой платёжке программа даст номер.'), h('li', 'В интернет-банке найдите загрузку платёжных поручений из 1С и выберите этот файл. Подпишите платежи там же.'), h('li', 'Когда банк их исполнит, загрузите выписку. Заявки закроются сами, второй раз ничего вносить не нужно.')), h('p.hint', d.learned ? `Названия полей в файле — такие же, как в выписке этого банка (загружали ${fdate(d.learned)}).` : 'Выписку этого банка сюда ещё не загружали, поэтому названия полей в файле — привычные для 1С. У каждого банка они свои: сначала загрузите одну выписку, и программа запомнит, как принято у вашего. Первый файл проверьте на одном небольшом платеже.'), !d.iik && h('p.t-warn', 'Проверьте ИИК в карточке счёта: без верного номера файл не собрать.'))];
  });
  const again = async f => { try { await f(); } catch (e) { oops(e); } await run('live'); };
  const approve = o => again(async () => { const r = await call('work', { name: 'payapprove', ids: o.map(x => x.id) }, newKey()); toast(`Согласовано платежей: ${r.n} на ${money(r.sum)}`); });
  async function file(o) {
    const good = o.filter(x => !x.lacks.length), rest = o.filter(x => x.lacks.length), sent = good.filter(x => x.sent);
    if ((rest.length || sent.length) && !(await ask('Собрать файл?', [`В файл попадут платежи: ${good.length} на ${money(sum(good, x => x.sum))}.`, rest.length ? `Не попадут: ${rest.map(x => x.name).slice(0, 4).join(', ')}${rest.length > 4 ? ` и ещё ${rest.length - 4}` : ''} — не хватает реквизитов или нужен список сотрудников.` : '', sent.length ? `Уже были в файле раньше: ${sent.length}. Проверьте, что банк их ещё не исполнил.` : ''].filter(Boolean).join(' '), 'Собрать'))) return;
    await again(async () => { const r = await call('work', { name: 'bankfile', account, ids: good.map(x => x.id) }, newKey()); await saveText(r.name, r.text); toast(`В файле платежей: ${r.n} на ${money(r.sum)}. Загрузите его в интернет-банк.`, 'ok', { ms: 8000 }); });
  }
  async function done(o) {
    const day = h('input.inp', { type: 'date', value: today(), max: today() }), date = await dialog({ title: 'Банк исполнил платежи?', body: [h('p', `${count(o.length, 'Платёж', 'Платежа', 'Платежей')} на ${money(sum(o, x => x.sum))}. Если будете загружать выписку банка, отмечать не нужно: она закроет заявки сама.`), field('Дата оплаты', day)], buttons: [{ label: 'Отмена' }, { label: 'Да, оплачены', main: true, run: () => day.value || undefined }] }); if (!date) return;
    await again(async () => { const r = await call('work', { name: 'paydone', account, ids: o.map(x => x.id), date }, newKey()); toast(`Проведено платежей: ${r.n} на ${money(r.sum)}`); for (const x of r.errors.slice(0, 3)) toast(`${x.no}: ${x.msg}`, 'bad', { ms: 9000 }); });
  }
  /** Список сотрудников к платежу: зарплата или взносы. Банк принимает его отдельно от платёжки. */
  async function list(x) {
    try {
      const { obj: o } = await call('get', { kind: 'payout', id: x.id }), pay = !!o.staff?.length, doc = pay ? null : (await call('get', { kind: 'salary', id: o.salary })).obj, L = pay ? o.staff.map(l => [l.employee, l.sum]) : doc.lines.map(l => [l.employee, l[o.tax]]).filter(l => l[1] > 0);
      const rows = [pay ? ['№', 'Сотрудник', 'ИИН', 'Счёт (ИИК)', 'Сумма, ₸'] : ['№', 'Сотрудник', 'ИИН', 'Дата рождения', 'За месяц', 'Сумма, ₸']]; let n = 0; const miss = [];
      for (const [id, v] of L) { const e = await card('employee', id) || {}; if (!e.iin || pay && !e.iik) miss.push(e.name); rows.push([++n, e.name || '', e.iin || '', ...(pay ? [e.iik || ''] : [e.born ? fdate(e.born) : '', monthOf(doc.date).split('-').reverse().join('.')]), v]); }
      await saveTable(`Список к платежу ${o.no}`, rows); if (miss.length) toast(`Заполните ИИН${pay ? ' и ИИК' : ''} в карточках: ${miss.slice(0, 4).join(', ')}${miss.length > 4 ? ` и ещё ${miss.length - 4}` : ''}`, 'info', { ms: 9000 });
    } catch (e) { oops(e); }
  }
  tab.reopen = o => { if (o.account) { account = o.account; run(); } }; await run();
}

const VIEWS = { funnel, ship, plan, supply, bank, pays, sale, close: closeView };
export const workView = tab => VIEWS[tab.name] ? VIEWS[tab.name](tab) : put(tab.el, empty('Такой страницы нет'));
