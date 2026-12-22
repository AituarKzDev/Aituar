// Список: одна страница на все справочники и журналы документов.
import { h, icon, put, btn, chip, menu, toast, oops, $, $$, local, later, spinner, empty, popup, closePop } from './dom.js';
import { S, call, nameOf } from './api.js';
import { show, isNum, pickPop } from './fields.js';
import { go, create, current } from './shell.js';
import { saveTable } from './xlsx.js';
import { KINDS, opt, titleOf } from '../core/schema.js';
import { can, sees } from '../core/rights.js';
import { today, addDays, monthStart, addMonths, monthEnd, weekStart, quarterStart, quarterEnd, fdate, fmt, count, money, qty } from '../core/util.js';

const PERIODS = [['all', 'За всё время'], ['today', 'Сегодня'], ['week', 'Эта неделя'], ['month', 'Этот месяц'], ['prev', 'Прошлый месяц'], ['quarter', 'Этот квартал'], ['90', '90 дней'], ['year', 'Этот год'], ['own', 'Свой период…']];
export function periodDates(id) {
  const t = today();
  switch (id) { case 'today': return [t, t]; case 'yest': return [addDays(t, -1), addDays(t, -1)]; case 'week': return [weekStart(t), t]; case 'pweek': return [addDays(weekStart(t), -7), addDays(weekStart(t), -1)]; case 'month': return [monthStart(t), monthEnd(t)]; case 'prev': { const m = addMonths(t.slice(0, 7), -1); return [m + '-01', monthEnd(m + '-01')]; } case '30': return [addDays(t, -29), t]; case '90': return [addDays(t, -89), t]; case 'quarter': return [quarterStart(t), quarterEnd(t)]; case 'pquarter': { const q = addDays(quarterStart(t), -1); return [quarterStart(q), q]; } case 'year': return [t.slice(0, 4) + '-01-01', t.slice(0, 4) + '-12-31']; default: return [null, null]; }
}
export const col = (K, name) => name[0] === '@' ? { ...K.vcols[name.slice(1)], v: 1 } : K.fields[name];
/** Значок состояния документа, как в 1С: проведён, записан, помечен на удаление. */
export const mark = (kind, o) => o._del ? h('span.st.del', { title: 'Помечен на удаление' }, icon('deleted')) : KINDS[kind].posts ? h('span', { class: 'st ' + (o.posted ? 'ok' : 'no'), title: o.posted ? 'Проведён' : 'Записан, но не проведён' }, icon(o.posted ? 'posted' : 'draft')) : null;

export async function listView(tab) {
  const kind = tab.name, K = KINDS[kind], el = tab.el, doc = K.type === 'doc'; if (!K || !can(S.user, kind)) return put(el, empty('Нет доступа к этому разделу'));
  const cols = [...K.list.filter(c => sees(S.user, col(K, c).mask)), ...(S.org.extra?.[kind] || []).filter(x => x.list).map(x => x.key)];
  const F = c => col(K, c) || S.org.extra?.[kind]?.find(x => x.key === c);
  const st = { q: '', where: {}, per: 'all', from: null, to: null, sort: null, del: false, mine: false, limit: 60, ...(tab.opts.where || tab.opts.all ? {} : local.get('list-' + kind, {})) };
  const preset = o => { st.where = { ...(o.where || {}) }; st.q = ''; st.del = false; st.mine = false; if (o.from) { st.per = 'own'; st.from = o.from; st.to = o.to; } else st.per = 'all'; };
  if (tab.opts.where || tab.opts.all) preset(tab.opts);
  tab.reopen = o => { if (o.where || o.all) { preset(o); draw(); load(); } };
  let data = null, seq = 0;
  const keep = () => local.set('list-' + kind, { where: st.where, per: st.per, from: st.from, to: st.to, sort: st.sort, mine: st.mine });
  const params = () => { const [a, b] = st.per === 'own' ? [st.from, st.to] : periodDates(st.per); return { kind, q: st.q, where: st.where, from: doc && a ? a : undefined, to: doc && b ? b : undefined, sort: st.sort, del: st.del, mine: st.mine }; };
  const body = h('div.list-body'), bar = h('div.bar'), chips = h('div.filters');

  async function load(more) {
    const my = ++seq; if (!data) put(body, spinner());
    try { const r = await call('list', { ...params(), limit: st.limit }); if (my !== seq) return; data = r; paint(more); } catch (e) { if (my === seq) { oops(e); put(body, empty(e.message, btn('Повторить', () => load()))); } }
  }
  const set = (k, v) => { st[k] = v; st.limit = 60; keep(); draw(); load(); };
  const where = (k, v) => { const w = { ...st.where }; if (v == null || v === '' || (Array.isArray(v) && !v.length)) delete w[k]; else w[k] = v; set('where', w); };

  function draw() {
    const q = h('input.inp', { type: 'search', value: st.q, placeholder: 'Найти в списке', 'aria-label': 'Найти в списке', oninput: later(() => { st.q = q.value; st.limit = 60; load(); }, 200) });
    const more = btn('', () => menu(more, [
      { label: 'Сохранить в Excel', ic: 'excel', run: excel }, { label: st.del ? 'Показать рабочие записи' : 'Показать удалённые', ic: 'trash', on: st.del, run: () => set('del', !st.del) },
      kind === 'partner' || kind === 'item' || kind === 'employee' ? { label: 'Загрузить из Excel', ic: 'upload', off: !can(S.user, kind, 'w'), run: () => go('s-import') } : null,
      { label: 'Обновить', ic: 'refresh', run: () => load() }]), { ic: 'more', cls: 'icon', title: 'Ещё' });
    put(bar, h('h1', K.many), h('div.grow'), h('div.search-in', icon('search'), q), can(S.user, kind, 'w') && btn(K.type === 'cat' ? 'Добавить' : 'Создать', () => create(kind, { preset: starts() }), { ic: 'plus', cls: 'main' }), more);
    put(chips, doc && period(), K.fields.manager && doc && can(S.user, kind) && pill('Только мои', st.mine, () => set('mine', !st.mine)), K.filters.map(filter), Object.keys(st.where).filter(k => !K.filters.includes(k) && K.fields[k]).map(filter), (Object.keys(st.where).length || st.per !== 'all' || st.mine || st.del) && h('button.link', { type: 'button', onclick: () => { Object.assign(st, { where: {}, per: 'all', from: null, to: null, mine: false, del: false }); keep(); draw(); load(); } }, 'Сбросить'));
  }
  const starts = () => { const r = {}; for (const [k, v] of Object.entries(st.where)) if (K.fields[k] && !K.fields[k].ro && (!Array.isArray(v) || v.length === 1)) r[k] = Array.isArray(v) ? v[0] : v; return r; };
  const pill = (label, on, onclick) => h('button', { type: 'button', class: 'pill' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick }, label, on && icon('x'));
  function period() {
    const own = st.per === 'own', s = h('select.inp.mini', { 'aria-label': 'Период', class: st.per !== 'all' ? 'on' : '', onchange: () => { if (s.value === 'own') { const [a, b] = periodDates('month'); Object.assign(st, { from: st.from || a, to: st.to || b }); } set('per', s.value); } }, PERIODS.map(([v, l]) => h('option', { value: v }, l))); s.value = st.per;
    return [s, own && h('input.inp.mini.date', { type: 'date', value: st.from || '', 'aria-label': 'С даты', onchange: e => set('from', e.target.value || null) }), own && h('input.inp.mini.date', { type: 'date', value: st.to || '', 'aria-label': 'По дату', onchange: e => set('to', e.target.value || null) })];
  }
  function filter(k) {
    const X = K.fields[k], v = st.where[k]; if (!X) return null;
    if (X.t === 'b') return pill(k === 'done' ? (v === false ? 'Не сделаны' : v === true ? 'Сделаны' : 'Все задачи') : X.label, v != null, () => where(k, v == null ? false : v === false ? true : null));
    if (X.t === 'e') {
      const on = v == null ? [] : [].concat(v), b = h('button', { type: 'button', class: 'pill' + (on.length ? ' on' : ''), 'aria-haspopup': 'true', onclick: () => {
        const box = h('div.checks', X.opts.map(([id, l]) => { const c = h('input', { type: 'checkbox', checked: on.includes(id), onchange: () => { c.checked ? on.push(id) : on.splice(on.indexOf(id), 1); } }); return h('label', c, h('span', l)); }), h('div.row', btn('Сбросить', () => { closePop(); where(k, null); }), btn('Показать', () => { closePop(); where(k, on.slice()); }, { cls: 'main' }))); popup(b, box); } }, X.label + (on.length ? ': ' + (on.length === 1 ? opt(X, on[0])?.[1] : on.length) : ''), icon('down')); return b;
    }
    const b = h('button', { type: 'button', class: 'pill' + (v ? ' on' : ''), 'aria-haspopup': 'true', onclick: () => pickPop(b, X, x => where(k, x), { value: v }) }, X.label + (v ? ': ' + nameOf(X.ref, v) : ''), icon('down'));
    return b;
  }

  function paint() {
    const { rows, total, sums } = data, lead = !!K.posts || rows.some(r => r._del);
    if (!rows.length) return put(body, empty(st.q || Object.keys(st.where).length || st.per !== 'all' || st.del ? 'По этим условиям ничего нет' : `Здесь появятся ${K.many.toLowerCase()}.`, !st.q && !Object.keys(st.where).length && K.about && h('p.hint', K.about), can(S.user, kind, 'w') && !st.q && btn(K.type === 'cat' ? 'Добавить' : 'Создать', () => create(kind, { preset: starts() }), { ic: 'plus' })));
    const head = h('tr', lead && h('th.lead'), cols.map(c => { const X = F(c), on = st.sort?.replace('-', '') === c; return h('th', { class: isNum(X) ? 'r' : '', 'aria-sort': on ? (st.sort[0] === '-' ? 'descending' : 'ascending') : null }, h('button', { type: 'button', onclick: () => set('sort', on && st.sort[0] !== '-' ? '-' + c : on ? null : c) }, X.label, on && icon(st.sort[0] === '-' ? 'down' : 'up'))); }));
    const line = o => h('tr', { tabindex: 0, class: (o._del ? 'del ' : '') + (K.posts && !o.posted ? 'draft' : ''), data: { id: o.id }, onclick: e => { if (e.target.closest('a')) return; if (!String(getSelection())) go(`d-${kind}-${o.id}`); }, onkeydown: e => { if (e.key === 'Enter') go(`d-${kind}-${o.id}`); if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.nextElementSibling?.focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); e.currentTarget.previousElementSibling?.focus(); } } }, lead && h('td.lead', mark(kind, o)), cols.map((c, i) => { const X = F(c), v = o[c]; return h('td', { class: (isNum(X) ? 'r ' : '') + (i === (doc && cols[0] === 'no' ? 2 : 0) ? 'key ' : '') + (v == null || v === '' || v === 0 && c[0] === '@' ? 'nil ' : '') + (tone(kind, c, o) || ''), data: { l: X.label } }, c[0] === '@' && isNum(X) && !v ? '' : show(X, v)); }));
    const foot = Object.keys(sums).length && total > 1 ? h('tfoot', h('tr', lead && h('td.lead'), cols.map((c, i) => h('td', { class: isNum(F(c)) ? 'r' : '', data: { l: F(c).label } }, sums[c] != null ? show(F(c), sums[c]) : i === 0 ? count(total, 'запись', 'записи', 'записей') : '')))) : null;
    const top = body.querySelector('.scroll')?.scrollLeft || 0;
    put(body, h('div.scroll', h('table.grid.click', h('thead', head), h('tbody', rows.map(line)), foot)), h('div.more', total > rows.length ? [btn(`Показать ещё (всего ${fmt(total)})`, () => { st.limit += 200; load(true); })] : !foot && h('small', count(total, 'запись', 'записи', 'записей')))); body.querySelector('.scroll').scrollLeft = top;
  }
  async function excel() {
    const r = await call('list', { ...params(), limit: 20000 }); const X = cols.map(F);
    saveTable(K.many, [X.map(x => x.label), ...r.rows.map(o => cols.map((c, i) => X[i].t === 'r' ? r.names[X[i].ref + ':' + o[c]] || nameOf(X[i].ref, o[c]).replace('…', '') : X[i].t === 'e' ? opt(X[i], o[c])?.[1] || '' : X[i].t === 'b' ? (o[c] ? 'Да' : '') : X[i].t === 'd' ? { d: o[c] } : o[c] ?? ''))]).catch(oops);
  }
  tab.refresh = () => load(); put(el, h('div.page.wide', bar, chips, body)); draw(); await load();
}
/** Подсветка важного в списках. */
function tone(kind, c, o) {
  if (kind === 'partner' && c === '@over' && o['@over'] > 0) return 't-bad'; if (kind === 'order' && c === 'ship' && o.state === 'work' && o.ship < today() && o['@left'] !== 0) return 't-bad';
  if (kind === 'task' && c === 'due' && !o.done && o.due < today()) return 't-bad'; if (kind === 'deal' && c === 'next' && !['won', 'lost'].includes(o.stage) && o.next && o.next <= today()) return o.next < today() ? 't-bad' : 't-warn';
  if (kind === 'item' && c === '@free' && o['@free'] < 0) return 't-bad'; if (kind === 'payout' && c === 'due' && ['req', 'ok'].includes(o.state) && o.due && o.due < today()) return 't-bad'; return '';
}
