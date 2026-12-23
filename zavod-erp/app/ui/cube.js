// Конструктор отчётов: выбираем данные, строки, колонки и показатели — таблица и график строятся сразу.
import { h, put, btn, icon, empty, spinner, oops, toast, dialog, field, menu, popup, closePop, later, local, ask, $ } from './dom.js';
import { call } from './api.js';
import { open, close } from './shell.js';
import { block, tableBlock } from './blocks.js';
import { periodPick, periodText, saveXlsx } from './report.js';
import { printForm } from './print.js';
import { norm, fmt, plural } from '../core/util.js';

export async function cubeView(tab) {
  const wrap = h('div.page.wide'); put(tab.el, wrap); let V = await call('views'), id = tab.name === 'new' ? null : tab.name, cur = null, seq = 0, last = null; const names = new Map();
  if (id) { cur = V.rows.find(v => v.id === id); if (!cur) return put(wrap, empty('Этот отчёт удалён или закрыт для вас', btn('Собрать новый', () => open({ page: 'c-new' }), { cls: 'main' }))); }
  let p = structuredClone(cur?.spec || tab.opts?.spec || local.get('cube') || V.samples[0]?.spec || {}); if (!V.menu.length) return put(wrap, empty('Для вашей роли нет данных, из которых можно собрать отчёт'));
  const src = () => V.menu.find(m => m.id === p.src) || V.menu[0], dim = k => src().dims.find(d => d.id === k), meas = k => src().meas.find(m => m.id === k), out = h('div.report'), bar = h('div.cube'), title = h('h1'), mine = h('div.views');
  const set = patch => { Object.assign(p, patch); draw(); load(); };
  /** Выбор разреза: сначала свои, ниже — по времени. */
  const dimSel = (val, onpick, label, no) => { const used = [...p.rows, p.col].filter(k => k && k !== val), O = d => h('option', { value: d.id, disabled: used.includes(d.id) }, d.name), s = h('select.inp', { 'aria-label': label, onchange: () => onpick(s.value || null) }, no && h('option', { value: '' }, no), h('optgroup', { label: 'По содержанию' }, src().dims.filter(d => !d.time).map(O)), h('optgroup', { label: 'По времени' }, src().dims.filter(d => d.time).map(O))); s.value = val || ''; return s; };
  const box = (label, ...kids) => h('div.fld', h('span.lbl', label), kids);

  function measures(b) {
    const list = () => put(el, src().meas.map(m => { const at = p.meas.indexOf(m.id); return h('label.pick', h('input', { type: 'checkbox', checked: at >= 0, onchange: e => { p.meas = e.target.checked ? [...p.meas, m.id] : p.meas.filter(x => x !== m.id); if (!p.meas.length) p.meas = [m.id]; if (p.sort && !p.meas.includes(p.sort.by)) p.sort = null; list(); draw(); load(); } }), h('span', m.name), at === 0 ? h('small', 'главный') : at > 0 && h('button.link', { type: 'button', onclick: e => { e.preventDefault(); p.meas = [m.id, ...p.meas.filter(x => x !== m.id)]; p.sort = null; list(); draw(); load(); } }, 'сделать главным')); })), el = h('div.checks.in'); list();
    popup($('[data-m]', bar) || b, h('div.checks', h('p.hint', 'Главный показатель — в графике и в сортировке.'), el), { width: 330 });
  }
  async function values(b, d) {
    const had = new Set(p.filt[d.id] || []), el = h('div.checks.in', spinner()), q = h('input.inp', { type: 'search', placeholder: 'Найти…', 'aria-label': 'Найти', oninput: () => list() }); let all = [];
    const apply = () => { closePop(); const v = [...had]; if (v.length) p.filt[d.id] = v; else delete p.filt[d.id]; draw(); load(); };
    const list = () => put(el, all.filter(x => !q.value || norm(x.name).includes(norm(q.value))).slice(0, 300).map(x => h('label.pick', h('input', { type: 'checkbox', checked: had.has(x.id), onchange: e => { e.target.checked ? had.add(x.id) : had.delete(x.id); } }), h('span', x.name))), !all.length && h('p.none', 'За этот период значений нет'));
    popup(b, h('div.checks', h('p.hint', d.name + ': что показывать'), q, el, h('div.row', btn('Показать', apply, { cls: 'main small' }), btn('Сбросить', () => { had.clear(); apply(); }, { cls: 'small' }))), { width: 330 });
    try { all = (await call('cubevals', { spec: p, dim: d.id })).rows; for (const x of all) names.set(d.id + ':' + x.id, x.name); list(); } catch (e) { oops(e); closePop(); }
  }
  const filtText = (k, v) => v.length > 2 ? `${v.length} ${plural(v.length, 'значение', 'значения', 'значений')}` : v.map(x => names.get(k + ':' + x) || '…').join(', ');

  function draw() {
    const M = src(); p.src = M.id; p.rows = (p.rows || []).filter(dim); if (!p.rows.length) p.rows = [M.dims[0].id]; if (p.col && !dim(p.col)) p.col = null; p.meas = (p.meas || []).filter(meas); if (!p.meas.length) p.meas = [M.meas[0].id]; p.filt = Object.fromEntries(Object.entries(p.filt || {}).filter(([k]) => dim(k)));
    const s = h('select.inp', { 'aria-label': 'Данные', onchange: () => { const m = V.menu.find(x => x.id === s.value), sample = V.samples.find(x => x.spec.src === s.value)?.spec || {}; p = { period: p.period, from: p.from, to: p.to, src: m.id, rows: sample.rows || [m.dims[0].id], col: sample.col || null, meas: sample.meas || [m.meas[0].id], filt: {}, top: 0 }; draw(); load(); } }, V.menu.map(m => h('option', { value: m.id }, m.name))); s.value = M.id;
    const rows = p.rows.map((k, i) => dimSel(k, v => set({ rows: v ? p.rows.map((x, j) => j === i ? v : x) : p.rows.filter((_, j) => j !== i), sort: null }), ['Строки', 'Внутри', 'И ещё внутри'][i], i ? 'убрать' : null));
    const more = p.rows.length < 3 && dimSel(null, v => v && set({ rows: [...p.rows, v] }), 'Добавить вложенность', '+ разбить ещё');
    const top = h('select.inp', { 'aria-label': 'Сколько строк', onchange: () => set({ top: Number(top.value) }) }, [[0, 'все'], [10, 'первые 10'], [20, 'первые 20'], [50, 'первые 50']].map(([v, l]) => h('option', { value: v }, l))); top.value = p.top || 0;
    const mb = h('button.inp.like', { type: 'button', data: { m: 1 }, 'aria-haspopup': 'true', onclick: () => measures(mb) }, h('span', p.meas.map(k => meas(k).name).join(', ')), icon('down'));
    const plus = h('button.pill', { type: 'button', onclick: () => menu(plus, M.dims.filter(d => !p.filt[d.id]).map(d => ({ label: d.name, ic: 'filter', run: () => values(plus, d) })), { align: 'left' }) }, '+ условие');
    put(bar, box('Данные', s), box('Период', periodPick(p, set)), box('Строки', rows[0]), rows[1] && box('Внутри', rows[1]), rows[2] && box('И ещё внутри', rows[2]), more && box(p.rows.length > 1 ? 'И ещё внутри' : 'Внутри', more), box('Колонки', dimSel(p.col, v => set({ col: v }), 'Колонки', 'без колонок')), box('Показатели', mb), box('Сколько строк', top),
      h('div.fld.wide', h('span.lbl', 'Условия'), h('div.pills', Object.entries(p.filt).map(([k, v]) => { const b = h('button.pill.on', { type: 'button', onclick: () => values(b, dim(k)) }, `${dim(k).name}: ${filtText(k, v)}`, h('span.x', { role: 'button', 'aria-label': 'Убрать условие', onclick: e => { e.stopPropagation(); delete p.filt[k]; draw(); load(); } }, icon('x'))); return b; }), plus)));
    put(title, cur?.name || 'Конструктор отчётов'); tab.setTitle(cur?.name || 'Конструктор отчётов', 'chart');
    put(mine, V.rows.length > 0 && [h('span.lbl', 'Мои отчёты:'), V.rows.map(v => h('button', { type: 'button', class: 'pill' + (v.id === id ? ' on' : ''), title: v.all ? `Общий, составил: ${v.by}` : 'Виден только вам', onclick: () => open({ page: 'c-' + v.id }) }, v.name))]);
    // названия значений в условиях могли прийти из сохранённого отчёта — узнаём их один раз
    for (const [k, v] of Object.entries(p.filt)) if (v.some(x => !names.has(k + ':' + x))) { v.forEach(x => names.set(k + ':' + x, '…')); call('cubevals', { spec: { ...p, period: 'all', from: undefined, to: undefined }, dim: k }).then(r => { for (const x of r.rows) names.set(k + ':' + x.id, x.name); v.forEach(x => { if (names.get(k + ':' + x) === '…') names.set(k + ':' + x, x || 'Не указано'); }); draw(); }).catch(() => {}); }
  }
  const load = later(async () => {
    const my = ++seq; if (!last) put(out, spinner()); else out.classList.add('wait'); if (!id) local.set('cube', p);
    try { const r = await call('cube', { spec: p }); if (my !== seq) return; last = r; p.sort = r.spec.sort; const T = r.blocks.at(-1); put(out, r.facts ? r.blocks.map(b => b === T ? tableBlock(b, { onrow: x => why(x), onsort: c => set({ sort: p.sort?.by === c.sort ? (p.sort.dir === -1 ? { by: c.sort, dir: 1 } : null) : { by: c.sort, dir: c.sort === 'name' ? 1 : -1 } }) }) : block(b)) : empty('За этот период и с этими условиями данных нет')); }
    catch (e) { if (my === seq) { last = null; put(out, empty(e.message)); } } finally { if (my === seq) out.classList.remove('wait'); }
  }, 60);
  /** Документы, из которых сложилась строка. */
  async function why(row) {
    try { const r = await call('cubedocs', { spec: p, path: row._path || [] }); let shut; dialog({ title: r.title, cls: 'wide', body: [h('p.hint', `${fmt(r.total)} ${plural(r.total, 'документ', 'документа', 'документов')}${r.total > r.rows.length ? `, показаны последние ${r.rows.length}` : ''}. Щёлкните, чтобы открыть.`), tableBlock({ cols: r.cols, rows: r.rows }, { onrow: x => { if (!x._open) return toast('Эту запись создала сама программа', 'info'); shut(null); open(x._open); } })], buttons: [{ label: 'Закрыть' }], onopen: (d, c) => { shut = c; } }); } catch (e) { oops(e); }
  }
  async function save(copy) {
    const own = cur?.mine && !copy, nm = h('input.inp', { type: 'text', maxlength: 80, value: own ? cur.name : cur ? cur.name + ' (копия)' : suggest() }), all = h('input', { type: 'checkbox', role: 'switch', checked: own ? cur.all : false });
    const r = await dialog({ title: own ? 'Сохранить отчёт' : 'Новый отчёт', body: [field('Название', nm), h('label.fld.check', h('span.sw', all, h('i')), h('span', 'Показывать всем сотрудникам (каждый увидит только то, что разрешено его роли)'))], onopen: () => nm.select(), buttons: [{ label: 'Отмена' }, { label: 'Сохранить', main: true, run: async () => (await call('viewsave', { id: own ? cur.id : null, name: nm.value, spec: p, all: all.checked })).id }] });
    if (!r) return; toast('Отчёт сохранён'); V = await call('views'); if (r !== id) return open({ page: 'c-' + r }); cur = V.rows.find(v => v.id === id); draw();
  }
  const suggest = () => `${src().name}: ${p.rows.map(k => dim(k).name.toLowerCase()).join(', ')}${p.col ? ' по колонкам «' + dim(p.col).name.toLowerCase() + '»' : ''}`.slice(0, 80);
  const flat = () => last.blocks.map(b => b.type === 'table' ? { ...b, rows: b.rows.map(r => ({ ...r, name: '\u00a0\u00a0\u00a0\u00a0'.repeat(r._lvl || 0) + r.name })) } : b), about = () => [src().name, periodText(p), ...Object.entries(p.filt).map(([k, v]) => `${dim(k).name}: ${filtText(k, v)}`)].join('. ');
  const ex = btn('Примеры', () => menu(ex, V.samples.map(x => ({ label: x.name, ic: 'spark', run: () => { if (id) return open({ page: 'c-new', spec: x.spec }); p = structuredClone({ ...x.spec, period: p.period || 'year', from: p.from, to: p.to }); draw(); load(); } }))), { ic: 'spark' });
  const more = btn('', () => menu(more, [cur && { label: 'Сохранить как новый', ic: 'copy', run: () => save(true) }, cur && { label: 'Собрать новый с нуля', ic: 'plus', run: () => open({ page: 'c-new' }) }, cur?.mine && '-', cur?.mine && { label: 'Удалить отчёт', ic: 'trash', danger: true, run: async () => { if (!(await ask('Удалить отчёт?', `«${cur.name}» пропадёт из списка${cur.all ? ' у всех' : ''}. Данные завода не изменятся.`, 'Удалить', { danger: true }))) return; try { await call('viewdel', { id }); toast('Отчёт удалён'); close(tab, true); } catch (e) { oops(e); } } }].filter(Boolean)), { ic: 'more', title: 'Ещё' });
  put(wrap, h('div.bar', h('div.head', title, h('p.hint', 'Выберите, что посчитать и как разложить. Щелчок по строке покажет документы, из которых сложилась цифра.')), ex, btn('Сохранить', () => save(), { cls: 'main', ic: 'tick' }), btn('Печать', () => last?.facts && printForm('report', { data: { title: cur?.name || suggest(), sub: about(), blocks: flat() } }), { ic: 'print' }), btn('Excel', () => last?.facts && saveXlsx(cur?.name || suggest(), flat()), { ic: 'excel' }), cur && more), mine, bar, out);
  tab.keys.save = () => save(); tab.refresh = async () => { V = await call('views'); draw(); load(); }; tab.reopen = o => { if (o?.spec) { p = structuredClone(o.spec); last = null; draw(); load(); } }; draw(); load.now();
}
