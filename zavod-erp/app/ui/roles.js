// Роли и права: кто что видит и делает. Меняет администратор, директор смотрит.
import { h, icon, put, btn, chip, toast, oops, ask, dialog, field } from './dom.js';
import { S, call, newKey, emit } from './api.js';
import { MENU } from './shell.js';
import { KINDS } from '../core/schema.js';
import { ROLES, AREAS, AREA_KINDS, FIXED, ALLCLIENTS, ops, stdRole, applyRights } from '../core/rights.js';
import { MASKS, blind } from '../core/roles.js';
import { REPORTS } from '../core/reports.js';
import { count } from '../core/util.js';

const OPS = [['r', 'Видит', 'eye'], ['w', 'Создаёт и меняет', 'edit'], ['p', 'Проводит', 'posted'], ['d', 'Удаляет', 'trash']], has = (R, n) => R.rep?.[n] ?? (R.reports === '*' || R.reports.includes(n));
const people = k => (S.look.user || []).filter(u => u.role === k && !u.off);
const apply = rights => { S.org.rights = rights; applyRights(rights); emit('look'); };

export async function rolesView(tab) {
  const admin = S.user.role === 'admin', nav = h('nav', { 'aria-label': 'Роли' }), box = h('div.role'), foot = h('div.sum-line'), warn = h('div'); let cur = 'sales', F = null, B = null, rows = [];
  const own = () => !stdRole(cur), diffs = () => AREA_KINDS.filter(k => F.can[k] !== ops(k, B.can[k])).length + Object.keys(MASKS).filter(m => F.see[m] !== B.see.includes(m)).length + Object.keys(REPORTS).filter(n => F.reports[n] !== has(B, n)).length + (F.own ? 1 : 0);
  const load = k => {
    const R = ROLES[k] || ROLES[k = 'sales']; cur = k; B = stdRole(k) || stdRole(R.base);
    F = { name: R.name, about: R.about, own: !!R.own, can: Object.fromEntries(AREA_KINDS.map(x => [x, ops(x, R.can[x])])), see: Object.fromEntries(Object.keys(MASKS).map(m => [m, R.see.includes(m)])), reports: Object.fromEntries(Object.keys(REPORTS).map(n => [n, has(R, n)])) }; tab.setDirty(false); paint();
  };
  const go = async k => { if (k === cur || (tab.dirty && !await ask('Уйти без сохранения?', `Права роли «${ROLES[cur].name}» изменены, но не записаны.`, 'Уйти'))) return; load(k); tab.el.closest('main')?.scrollTo?.({ top: 0 }); };
  const list = () => put(nav, Object.entries(ROLES).map(([k, R]) => { const n = people(k).length; return h('button', { type: 'button', class: k === cur ? 'on' : '', 'aria-current': k === cur ? 'true' : null, onclick: () => go(k) }, h('b', R.name), h('small', n ? count(n, 'человек', 'человека', 'человек') : 'никого', S.org.rights?.[k] && stdRole(k) ? ', права изменены' : '')); }));
  // подсказка и кнопки внизу обновляются при каждой галочке
  const touch = () => { tab.setDirty(true); sum(); };
  const sum = () => {
    const n = diffs(), lost = n ? blind(F.can) : [];
    put(warn, lost.length > 0 && h('div.note', h('p', 'С такими правами работать не получится: ', lost.map(x => `«${KINDS[x.from[0]].many}» заполняются из справочника «${KINDS[x.kind].many}»`).join('; '), ', а он закрыт.'), admin && btn('Открыть для просмотра', () => { for (const x of lost) F.can[x.kind] = 'r'; rows.forEach(f => f()); touch(); }, { cls: 'small' })));
    put(foot, h('span.hint', n ? `Отличий от ${own() ? `роли «${B.name}»` : 'обычных прав'}: ${n}` : own() ? `Всё как у роли «${B.name}»` : 'Обычные права этой роли'), admin && h('div.row', own() ? btn('Удалить роль', drop, { ic: 'trash', disabled: people(cur).length > 0, title: people(cur).length ? 'Сначала дайте этим людям другую роль' : '' }) : btn('Вернуть обычные', reset, { disabled: !n }), btn('Сохранить', save, { cls: 'main', disabled: !tab.dirty })));
  };
  const save = async () => { try { const r = await call('rightsave', { role: cur, ...F }, newKey()); apply(r.rights); toast(people(cur).length ? 'Сохранено. Новые права уже действуют.' : 'Сохранено'); load(r.role); return true; } catch (e) { oops(e); return false; } };
  const reset = async () => { if (!await ask('Вернуть обычные права?', `Роль «${ROLES[cur].name}» станет такой, как в программе изначально.`, 'Вернуть')) return; try { apply((await call('rightdel', { role: cur }, newKey())).rights); toast('Права как изначально'); load(cur); } catch (e) { oops(e); } };
  const drop = async () => { if (!await ask('Удалить роль?', `«${ROLES[cur].name}» исчезнет из списка ролей.`, 'Удалить', { danger: true })) return; try { apply((await call('rightdel', { role: cur }, newKey())).rights); toast('Роль удалена'); load('sales'); } catch (e) { oops(e); } };
  const sw = (label, on, set, hint) => h('label.fld.check', h('span.sw', h('input', { type: 'checkbox', role: 'switch', checked: on, disabled: !admin, onchange: e => { set(e.target.checked); touch(); } }), h('i')), h('span', label, hint && h('small.hint', hint)));
  const line = k => {
    const bx = OPS.map(([o, l]) => o === 'p' && !KINDS[k].posts ? null : h('input', { type: 'checkbox', disabled: !admin, 'aria-label': `${KINDS[k].many}: ${l.toLowerCase()}`, onchange: e => { F.can[k] = e.target.checked ? ops(k, F.can[k] + o) : o === 'r' ? '' : ops(k, F.can[k].replace(o, '')); draw(); touch(); } })), was = ops(k, B.can[k]);
    const tr = h('tr', h('th', { scope: 'row' }, icon(KINDS[k].icon), h('span', KINDS[k].many)), bx.map((x, i) => h('td', x && h('label', { title: OPS[i][1] }, x)))), draw = () => { bx.forEach((x, i) => { if (x) x.checked = F.can[k].includes(OPS[i][0]); }); tr.classList.toggle('ch', F.can[k] !== was); }; draw(); rows.push(draw); return tr;
  };
  const paint = () => {
    list(); rows = []; const R = ROLES[cur], who = people(cur), fixed = FIXED.includes(cur);
    const reps = MENU.map(([name, , l]) => [name, l.filter(r => r.startsWith('r-')).map(r => r.slice(2))]).filter(x => x[1].length);
    put(box, h('header', h('h2', R.name), own() && chip(`своя роль, как «${B.name}»`)), h('p.hint', R.about),
      h('p.whose', who.length ? ['С этой ролью: ', who.map((u, i) => [i > 0 && ', ', h('a', { href: '#d-user-' + u.id }, u.name)])] : 'С этой ролью пока никого.'),
      fixed ? h('p.note', cur === 'admin' ? 'Администратор может всё. Урезать эту роль нельзя: иначе программу можно закрыть от самих себя.' : 'Директор видит всё и согласует заказы и платежи. Нужен заместитель с меньшими правами — создайте новую роль, похожую на директора.') : [
        own() && h('div.fields', field('Название роли', h('input.inp', { type: 'text', value: F.name, maxlength: 40, disabled: !admin, oninput: e => { F.name = e.target.value; touch(); } })), field('Чем занимается', h('input.inp', { type: 'text', value: F.about, maxlength: 160, disabled: !admin, oninput: e => { F.about = e.target.value; touch(); } }), { wide: 1 })),
        warn, h('section.block', h('h3', 'Что ещё видно'), h('div.sees', sw('Только свои клиенты', F.own, v => { F.own = v; paint(); }, 'Чужие карточки, заявки, заказы, отгрузки и долги скрыты. Клиента без менеджера видят все'), Object.entries(MASKS).map(([m, l]) => sw(l, F.see[m], v => { F.see[m] = v; })))),
        h('section.block', h('h3', 'Разделы'), h('table.rights', h('thead', h('tr', h('td'), OPS.map(([, l, ic]) => h('th', { scope: 'col', title: l }, icon(ic), h('span', l))))), AREAS.map(([name, ks]) => h('tbody', h('tr.grp', h('th', { colspan: 5, scope: 'rowgroup' }, name)), ks.map(line))))),
        h('section.block', h('h3', 'Отчёты'), F.own && h('p.hint', 'Отчёты сразу по всем клиентам закрыты, пока роль видит только своих.'), h('div.reps', reps.map(([name, l]) => h('fieldset', h('legend', name), l.map(n => { const no = F.own && ALLCLIENTS.includes(n); return h('label', h('input', { type: 'checkbox', checked: F.reports[n] && !no, disabled: !admin || no, onchange: e => { F.reports[n] = e.target.checked; touch(); } }), h('span', REPORTS[n].title)); }))))), foot]);
    if (!fixed) sum();
  };
  const fresh = () => {
    const name = h('input.inp', { type: 'text', maxlength: 40, placeholder: 'Например: Логист' }), base = h('select.inp', Object.keys(ROLES).filter(k => stdRole(k) && k !== 'admin').map(k => h('option', { value: k, selected: k === 'warehouse' }, ROLES[k].name)));
    dialog({ title: 'Новая роль', body: [h('div.fields', field('Название', name), field('На какую роль похожа', base)), h('p.hint', 'Права скопируются, потом поправите галочками. Дать роль человеку можно в его карточке пользователя.')], onopen: () => name.focus(), buttons: [{ label: 'Создать', main: true, run: async close => { try { const r = await call('rightsave', { name: name.value, base: base.value }, newKey()); apply(r.rights); close(true); load(r.role); toast('Роль создана'); } catch (e) { oops(e); } } }] });
  };
  put(tab.el, h('div.page', h('div.bar', h('div', h('h1', 'Роли и права'), h('p.hint', admin ? 'Кто что видит и делает. Новые права действуют сразу, перезаходить не нужно.' : 'Кто что видит и делает. Меняет администратор.')), h('div.grow'), admin && btn('Новая роль', async () => { if (!tab.dirty || await ask('Уйти без сохранения?', `Права роли «${ROLES[cur].name}» изменены, но не записаны.`, 'Уйти')) fresh(); }, { ic: 'plus' })), h('div.roles', nav, box)));
  tab.keys.save = () => admin && tab.dirty ? save() : true; tab.refresh = () => { if (!tab.dirty) load(cur); }; load(cur);
}
