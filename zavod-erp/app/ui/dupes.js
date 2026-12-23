// Объединение дублей: группы похожих карточек, в каждой выбирают главную.
import { h, put, btn, chip, toast, oops, ask, dialog, field, spinner, empty } from './dom.js';
import { call, newKey } from './api.js';
import { editor } from './fields.js';
import { KINDS } from '../core/schema.js';
import { baseOf } from '../core/rights.js';
import { fdate, money, count } from '../core/util.js';

const ROLE = { client: 'клиент', supplier: 'поставщик', both: 'клиент и поставщик', other: 'другое' };
export async function join(kind, from, to, names) {
  const run = force => call('merge', { kind, from, to, force }, newKey());
  try {
    let r; try { r = await run(); } catch (e) { if (!e.canForce) throw e; if (!await ask('Точно объединить?', e.message.replace(/ Всё равно объединить\?$/, ''), 'Всё равно объединить', { danger: true })) return null; r = await run(true); }
    toast(`Объединено в «${r.name || names}». Перенесено записей: ${r.docs}`); return r;
  } catch (e) { oops(e); return null; }
}
/** Выбрать дубль вручную — из карточки. */
export async function joinDialog(kind, o, title) {
  let v = null; const ed = editor({ t: 'r', ref: kind, label: 'Лишняя карточка' }, { onchange: x => { v = x; } });
  const ok = await dialog({ title: 'Объединить с дублем', body: [h('p', `Останется «${title}». Все документы, долги и файлы лишней карточки перейдут сюда, а сама она исчезнет из списков.`), field('Какую карточку присоединить', ed.el, { wide: 1 })], buttons: [{ label: 'Отмена' }, { label: 'Объединить', main: true, run: () => { if (!v || v === o.id) { toast('Выберите другую карточку', 'warn'); return undefined; } return v; } }] });
  return ok ? join(kind, ok, o.id, title) : null;
}
export async function dupesView(tab) {
  const body = h('div.wp', spinner());
  const card = g => {
    let main = g.list[0].id; const off = new Set(), box = h('section.block'), name = `g${Math.random().toString(36).slice(2, 8)}`;
    const cell = (l, v, c = '') => h('td', { class: c, data: { l } }, v);
    const paint = () => put(box, h('header', h('h3', g.list.find(x => x.id === main).name), chip(g.why, 'warn')), h('div.scroll', h('table.grid', h('thead', h('tr', ['Главная', 'Название', 'Кто это', 'БИН', 'Телефон', 'Документов', 'Последний', 'Долг', 'Аванс', ''].map((x, i) => h('th', { class: [5, 7, 8].includes(i) ? 'r' : '' }, x)))), h('tbody', g.list.map(x => h('tr', { class: off.has(x.id) ? 'draft' : '' },
      cell('Главная', h('input', { type: 'radio', name, checked: x.id === main, 'aria-label': 'Главная карточка: ' + x.name, onchange: () => { main = x.id; off.delete(x.id); paint(); } })), h('td.key', h('a', { href: '#d-partner-' + x.id }, x.name)), cell('Кто это', ROLE[x.role] || ''), cell('БИН', x.bin || '—'), cell('Телефон', x.phone || '—'), cell('Документов', x.docs, 'r'), cell('Последний', x.last ? fdate(x.last) : '—'), cell('Долг', x.debt ? money(x.debt) : '', 'r'), cell('Аванс', x.adv ? money(x.adv) : '', 'r'),
      cell('', x.id === main ? '' : h('label.mini-check', h('input', { type: 'checkbox', checked: !off.has(x.id), onchange: e => { e.target.checked ? off.delete(x.id) : off.add(x.id); paint(); } }), 'присоединить'))))))),
      h('div.sum-line', h('span'), btn('Это разные компании', async () => { try { await call('notdupes', { ids: g.list.map(x => x.id) }, newKey()); toast('Больше не будем предлагать'); load(); } catch (e) { oops(e); } }), btn('Объединить', async () => { const from = g.list.filter(x => x.id !== main && !off.has(x.id)); if (!from.length) return toast('Отметьте, кого присоединить', 'warn'); const m = g.list.find(x => x.id === main); if (await ask('Объединить карточки?', `Останется «${m.name}». Документы и долги ${from.map(x => `«${x.name}»`).join(', ')} перейдут к ней. Отменить это одной кнопкой нельзя.`, 'Объединить') && await join('partner', from.map(x => x.id), main, m.name)) load(); }, { cls: 'main', disabled: g.list.length - off.size < 2 })));
    paint(); return box;
  };
  const load = async () => { try { const { groups } = await call('dupes'); put(body, groups.length ? [h('p.hint', `Найдено: ${count(groups.length, 'группа', 'группы', 'групп')}. Выберите главную карточку — остальные вольются в неё вместе с документами и долгами.`), groups.map(card)] : empty('Похожих карточек нет. Если дубль всё же есть, откройте нужного клиента и выберите «Ещё → Объединить с дублем».')); } catch (e) { put(body, empty(e.message)); } };
  put(tab.el, h('div.page.wide', h('div.bar', h('div', h('h1', 'Объединение дублей'), h('p.hint', 'Один клиент — одна карточка: тогда долги и продажи считаются верно')), h('div.grow')), body)); tab.refresh = load; await load();
}
export const canMerge = (user, kind) => ['admin', 'director', 'accountant'].includes(baseOf(user)) && !!KINDS[kind];
