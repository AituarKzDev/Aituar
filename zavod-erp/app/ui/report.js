// Отчёты: условия сверху, показатели, графики и таблицы ниже. Клик по строке открывает документы, из которых сложилась цифра.
import { h, icon, put, btn, empty, spinner, oops, closePop, later } from './dom.js';
import { S, call, nameOf } from './api.js';
import { pickPop } from './fields.js';
import { block, val } from './blocks.js';
import { printForm } from './print.js';
import { makeXlsx, download } from './xlsx.js';
import { periodDates } from './list.js';
import { REPORTS } from '../core/reports.js';
import { canReport } from '../core/rights.js';
import { KINDS, opt } from '../core/schema.js';
import { today, fdate } from '../core/util.js';

export const PERIODS = [['week', 'Эта неделя'], ['pweek', 'Прошлая неделя'], ['month', 'Этот месяц'], ['prev', 'Прошлый месяц'], ['quarter', 'Этот квартал'], ['pquarter', 'Прошлый квартал'], ['30', '30 дней'], ['90', '90 дней'], ['year', 'Этот год'], ['all', 'Всё время'], ['own', 'Свой период…']];
export async function reportView(tab) {
  const name = tab.name, R = REPORTS[name]; if (!R || !canReport(S.user, name)) return put(tab.el, empty('Нет доступа к этому отчёту'));
  let p = start(tab.opts?.params), seq = 0, last = null; const exact = ['recon', 'entries', 'tb', 'balance'].includes(name); const bar = h('div.filters'), out = h('div.report');
  function start(x = {}) { const r = {}; for (const q of R.params) if (q.def) r[q.name] = q.def; return { ...r, ...x }; }
  const set = (k, v) => { if (v == null || v === '') delete p[k]; else p[k] = v; if (k === 'partner') delete p.contract; draw(); load(); };
  function draw() {
    put(bar, R.params.map(q => {
      if (q.t === 'period') return periodPick(p, x => { Object.assign(p, x); for (const k of Object.keys(x)) if (x[k] === undefined) delete p[k]; draw(); load(); });
      if (q.t === 'e') { const s = h('select.inp.mini', { 'aria-label': q.label, onchange: () => set(q.name, s.value) }, !q.def && h('option', { value: '' }, q.label + ': всё'), q.opts.map(([v, l]) => h('option', { value: v }, l))); s.value = p[q.name] ?? ''; return s; }
      const b = h('button', { type: 'button', class: 'pill' + (p[q.name] ? ' on' : q.req ? ' need' : ''), 'aria-haspopup': 'true', onclick: () => pickPop(b, { ...q, ref: q.ref }, v => set(q.name, v), { value: p[q.name], filter: q.dep ? { partner: p[q.dep] } : q.ref === 'partner' && name === 'suppliers' ? { role: ['supplier', 'both'] } : {} }) }, q.label + (p[q.name] ? ': ' + nameOf(q.ref, p[q.name]) : ''), icon('down')); return b;
    }));
  }
  async function load() {
    const my = ++seq; if (!last) put(out, spinner()); else out.classList.add('wait');
    try {
      if (p.partner && nameOf('partner', p.partner) === '…') { const c = await call('get', { kind: 'partner', id: p.partner }); S.names.set('partner:' + p.partner, c.obj.name); draw(); }
      const r = await call('report', { name, params: p }); if (my !== seq) return; last = r; put(out, r.blocks.map(b => block(b, { exact }))); pr.hidden = xl.hidden = !r.blocks.some(b => b.type !== 'text'); if (r.blocks[0]?.act) return; const q = R.params.find(q => q.req && !p[q.name]); if (q) put(out, empty(r.blocks[0]?.text || '', btn(q.ref === 'partner' ? 'Выбрать клиента' : 'Выбрать: ' + q.label.toLowerCase(), () => bar.querySelector('.pill.need')?.click(), { cls: 'main' })));
    } catch (e) { if (my === seq) { last = null; put(out, empty(e.message)); } } finally { if (my === seq) out.classList.remove('wait'); }
  }
  const excel = () => last && saveXlsx(R.title, last.blocks);
  const pr = btn('Печать', () => last.print ? printForm(last.print.kind, { data: last.print.data }) : printForm('report', { data: { title: R.title, sub: about(), blocks: last.blocks, exact } }), { ic: 'print' }); pr.hidden = true;
  const xl = btn('Excel', excel, { ic: 'excel', title: 'Сохранить таблицы в Excel' }); xl.hidden = true;
  const about = () => R.params.map(q => q.t === 'period' ? periodText(p) : !p[q.name] ? '' : q.t === 'e' ? `${q.label}: ${opt(q, p[q.name])?.[1]}` : `${q.label}: ${nameOf(q.ref, p[q.name])}`).filter(Boolean).join('. ') || 'на ' + fdate(today());
  put(tab.el, h('div.page.wide', h('div.bar', h('div', h('h1', R.title), h('p.hint', R.about)), h('div.grow'), pr, xl), bar, out));
  tab.refresh = () => load(); tab.reopen = o => { if (o.params) { p = start(o.params); last = null; draw(); load(); } }; draw(); await load();
}
/** Выбор периода: готовые отрезки или свои даты. set получает, что изменилось. */
export function periodPick(p, set) {
  const own = !!(p.from && p.to), s = h('select.inp.mini', { 'aria-label': 'Период', onchange: () => { if (s.value !== 'own') return set({ from: undefined, to: undefined, period: s.value }); const [a, b] = periodDates(p.period === 'all' ? 'year' : p.period || 'month'); set({ from: a, to: b > today() ? today() : b }); } }, PERIODS.map(([v, l]) => h('option', { value: v }, l))); s.value = own ? 'own' : p.period || 'year';
  return [s, own && ['from', 'to'].map(k => h('input.inp.mini.date', { type: 'date', value: p[k], 'aria-label': k === 'from' ? 'С даты' : 'По дату', onchange: e => e.target.value && set({ [k]: e.target.value }) }))];
}
export const periodText = p => { const [a, b] = p.from && p.to ? [p.from, p.to] : periodDates(p.period); return a && b && p.period !== 'all' ? `с ${fdate(a)} по ${fdate(b > today() ? today() : b)}` : 'за всё время'; };
/** Таблицы отчёта — в файл Excel, каждая на своём листе. */
export async function saveXlsx(title, blocks) {
  const T = blocks.filter(b => b.type === 'table' && b.rows.length); if (!T.length) return;
  const cell = (c, v) => c.t === 'd' ? { d: v } : Array.isArray(v) ? opt(KINDS[v[0]].fields[KINDS[v[0]].stateField], v[1])?.[1] : v ?? '';
  try { await download(`${title.replace(/[\\/:*?"<>|]+/g, ' ').trim()} ${today()}.xlsx`, await makeXlsx(T.map((b, i) => ({ name: b.title || 'Таблица ' + (i + 1), rows: [b.cols.map(c => c.label), ...b.rows.map(r => b.cols.map(c => r._bold ? { b: r[c.name] ?? '' } : cell(c, r[c.name]))), ...(b.sums ? [b.cols.map((c, i) => ({ b: b.sums[c.name] ?? (i === 0 ? 'Итого' : '') }))] : [])] })))); } catch (e) { oops(e); }
}
