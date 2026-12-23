// Табель: сетка «люди × дни месяца». Выберите отметку и проведите мышью по дням, щёлкните одну клетку или печатайте с клавиатуры.
import { h, put, icon, menu, closePop, toast, $ } from './dom.js';
import { ctx, nameOf } from './api.js';
import { editor } from './fields.js';
import { open } from './shell.js';
import { MARKS, SCHED, parseMarks, markOf, planOf, daysOf, dayOff } from '../core/pay.js';
import { monthOf, weekday, today, DAYS_SH, fday, qty } from '../core/util.js';

const TONE = { 'О': 'vac', 'Б': 'sick', 'К': 'trip', 'С': 'free', 'Р': 'free', 'Н': 'miss' };
/** Те же клавиши при английской раскладке. */
const KEY = { KeyJ: 'О', Comma: 'Б', KeyR: 'К', KeyC: 'С', KeyY: 'Н', KeyH: 'Р' };
const TOT = [['days', 'Смен'], ['hours', 'Часов'], ['vac', 'Отпуск'], ['sick', 'Больн.'], ['miss', 'Не был']];
const shift = em => em?.hours || SCHED.find(x => x[0] === (em?.sched || '5'))[2];

export function tabelGrid({ doc, lock, onchange }) {
  let brush = null, days = [], rows = [], cur = [0, 0], drag = null, buf = '', bufAt = 0, sig = '';
  const L = () => doc().lines, em = i => ctx.get('employee', L()[i]?.employee), who = i => nameOf('employee', L()[i]?.employee);
  const head = h('thead'), body = h('tbody'), foot = h('tfoot'), wrap = h('div.tab-wrap', h('table.tabel', { role: 'grid', 'aria-label': 'Табель' }, head, body, foot)), none = h('p.none', 'Пока пусто. Нажмите «Заполнить по графику» — программа поставит смены всем сотрудникам подразделения, останется отметить отпуска и больничные.');
  const text = v => !v ? '' : TONE[v] ? v : qty(Number(v)), say = v => !v ? 'пусто' : MARKS.find(x => x[0] === v)?.[1].toLowerCase() || `${qty(Number(v))} ч`;
  const value = (b, i, d) => b === 'h' ? String(rows[i].plan[d] || shift(em(i))) : b;

  // ————— отметки —————
  const marks = i => parseMarks(L()[i].m, days.length);
  function set(list) { const by = new Map(); for (const [i, d, v] of list) { const a = by.get(i) || by.set(i, marks(i)).get(i); a[d] = v; } for (const [i, a] of by) L()[i].m = a.join(','); onchange(); }
  const palette = h('div.pal', { role: 'group', 'aria-label': 'Отметка' }), brushes = [[null, 'Выбор'], ['h', 'Смена'], ...MARKS.map(x => [x[0], x[1]]), ['', 'Стереть']];
  const paintPal = () => put(palette, brushes.map(([v, l]) => h('button', { type: 'button', class: (v === brush ? 'on ' : '') + (TONE[v] || ''), 'aria-pressed': v === brush ? 'true' : 'false', title: v == null ? 'Щелчок по клетке открывает список отметок' : 'Проведите по дням с зажатой кнопкой мыши', onclick: () => { brush = brush === v ? null : v; paintPal(); wrap.classList.toggle('paint', brush !== null); } }, TONE[v] && h('b', v), l)));

  // ————— мышь и касание —————
  const at = e => { const td = e.target.closest?.('td.d'); return td && body.contains(td) ? [Number(td.dataset.i), Number(td.dataset.d)] : null; };
  const rect = (a, b) => { const r = []; for (let i = Math.min(a[0], b[0]); i <= Math.max(a[0], b[0]); i++) for (let d = Math.min(a[1], b[1]); d <= Math.max(a[1], b[1]); d++) r.push([i, d, value(brush, i, d)]); return r; };
  if (!lock) {
    body.addEventListener('pointerdown', e => { const c = at(e); if (!c || e.button) return; if (e.pointerType !== 'mouse' || brush === null) return; e.preventDefault(); drag = { from: c, was: L().map(x => x.m) }; focus(...c); set(rect(c, c)); });
    body.addEventListener('pointerover', e => { if (!drag) return; if (!(e.buttons & 1)) { drag = null; return; } const c = at(e); if (!c) return; L().forEach((x, i) => { x.m = drag.was[i]; }); set(rect(drag.from, c)); });
    window.addEventListener('pointerup', () => { drag = null; });
    body.addEventListener('click', e => { const c = at(e); if (!c) return; if (brush !== null) { if (e.pointerType !== 'mouse') set([[...c, value(brush, ...c)]]); return; } focus(...c); choose(...c); });
    body.addEventListener('keydown', key);
  }
  function choose(i, d) {
    const td = rows[i].td[d], put1 = v => { set([[i, d, v]]); focus(i, d); }, now = marks(i)[d], hrs = String(rows[i].plan[d] || shift(em(i)));
    menu(td, [{ head: `${who(i)}, ${fday(days[d])}` }, { label: `Отработал ${qty(Number(hrs))} ч`, on: now === hrs, run: () => put1(hrs) }, ...MARKS.map(([v, l]) => ({ label: `${v} — ${l.toLowerCase()}`, on: now === v, run: () => put1(v) })), '-', { label: 'Стереть', ic: 'x', run: () => put1('') }], { align: 'left' });
    $('.pop.menu')?.addEventListener('keydown', e => { if (/^[\d.,а-яa-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey) { closePop(); focus(i, d); key(e); } });
  }

  // ————— клавиатура —————
  function focus(i, d) { const old = rows[cur[0]]?.td[cur[1]]; if (old) old.tabIndex = -1; i = Math.max(0, Math.min(rows.length - 1, i)); d = Math.max(0, Math.min(days.length - 1, d)); cur = [i, d]; const td = rows[i]?.td[d]; if (td) { td.tabIndex = 0; td.focus({ preventScroll: false }); } }
  function key(e) {
    const [i, d] = cur; if (!rows[i] || e.ctrlKey || e.metaKey || e.altKey) return; const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0], Home: [0, -99], End: [0, 99] }[e.key];
    if (step) { e.preventDefault(); buf = ''; return focus(i + step[0], d + step[1]); }
    if (e.key === 'Enter') { e.preventDefault(); return choose(i, d); }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); buf = ''; return set([[i, d, '']]); }
    if (e.key === ' ') { e.preventDefault(); return set([[i, d, value(brush ?? 'h', i, d)]]); }
    const t = Date.now(), going = buf && t - bufAt < 1500; bufAt = t;
    if (/^\d$/.test(e.key) || (going && /^[.,]$/.test(e.key))) { e.preventDefault(); buf = going ? buf + e.key : e.key; let v = markOf(buf); if (!v && /\d$/.test(e.key)) { buf = e.key; v = markOf(buf); } if (v) set([[i, d, v]]); return; }
    const v = KEY[e.code] && /^[a-z,]$/i.test(e.key) ? KEY[e.code] : /^[а-я]$/i.test(e.key) ? markOf(e.key) : ''; if (v) { e.preventDefault(); buf = ''; set([[i, d, v]]); focus(i, d + 1); }
  }

  // ————— строки —————
  function rowMenu(b, i) {
    const x = L()[i]; menu(b, [{ label: 'По графику заново', ic: 'refresh', run: () => { x.m = rows[i].plan.map(v => v ? String(v) : '').join(','); onchange(); } }, { label: 'Стереть все отметки', ic: 'x', run: () => { x.m = ''; onchange(); } }, { label: 'Открыть карточку', ic: 'open', run: () => open({ kind: 'employee', id: x.employee }) }, '-', { label: 'Убрать из табеля', ic: 'trash', danger: true, run: () => { L().splice(i, 1); onchange(); } }]);
  }
  function build() {
    const org = ctx.org || {}; days = daysOf(monthOf(doc().date || today())); const t = today(), off = days.map(d => dayOff(org, d));
    put(head, h('tr', h('th.name', { scope: 'col' }, 'Сотрудник'), days.map((d, k) => h('th', { scope: 'col', class: (off[k] ? 'off ' : '') + (d === t ? 'now' : ''), title: d === t ? 'Сегодня' : null }, h('b', k + 1), h('small', DAYS_SH[weekday(d)]))), TOT.map(([, l]) => h('th.t', { scope: 'col' }, l)), !lock && h('th.x')));
    rows = L().map((x, i) => {
      const e = em(i), td = days.map((d, k) => h('td.d', { data: { i, d: k }, role: 'gridcell', tabindex: lock ? null : -1, onfocus: () => { cur = [i, k]; } })), tot = TOT.map(() => h('td.t'));
      const b = !lock && h('button.icon', { type: 'button', title: 'Действия со строкой', 'aria-label': 'Действия со строкой', onclick: () => rowMenu(b, i) }, icon('more'));
      const tr = h('tr', h('th.name', { scope: 'row' }, h('b', who(i)), h('small', [e?.post, SCHED.find(s => s[0] === (e?.sched || '5'))[1].toLowerCase()].filter(Boolean).join(' · '))), td, tot, !lock && h('td.x', b)); return { tr, td, tot, plan: e ? planOf(e, monthOf(days[0]), org) : days.map(() => 0), m: null, off };
    });
    put(body, rows.map(r => r.tr)); if (rows[0] && !lock) { cur = [Math.min(cur[0], rows.length - 1), Math.min(cur[1], days.length - 1)]; rows[cur[0]].td[cur[1]].tabIndex = 0; }
  }
  function sync() {
    const s = monthOf(doc().date || today()) + '|' + L().map(x => x.employee).join(); if (s !== sig) { sig = s; build(); }
    const t = today(), out = days.map(() => 0);
    rows.forEach((r, i) => {
      const x = L()[i], a = marks(i); a.forEach((v, d) => { if (v && (!TONE[v] || v === 'К')) out[d]++; });
      if (r.m !== x.m) { r.m = x.m; a.forEach((v, d) => { const c = r.td[d], gap = !v && r.plan[d] > 0 && days[d] <= t; c.textContent = text(v); c.className = 'd' + (r.off[d] ? ' off' : '') + (TONE[v] ? ' ' + TONE[v] : v ? ' wk' : gap ? ' gap' : ''); c.setAttribute('aria-label', `${who(i)}, ${fday(days[d])}: ${say(v)}`); if (gap) c.title = 'По графику рабочий день, а отметки нет'; else c.removeAttribute('title'); }); }
      TOT.forEach(([k], j) => { r.tot[j].textContent = x[k] ? qty(x[k]) : ''; });
    });
    put(foot, rows.length > 1 && h('tr', h('th.name', { scope: 'row' }, 'Вышло на работу'), out.map((n, k) => h('td', { class: rows[0].off[k] ? 'off' : '' }, n || '')), TOT.map(([k]) => h('td.t', qty(L().reduce((s, x) => s + (x[k] || 0), 0)) || '')), !lock && h('td.x')));
    none.hidden = !!rows.length; wrap.hidden = !rows.length; palette.hidden = lock || !rows.length;
  }
  const adder = !lock && editor({ t: 'r', ref: 'employee', label: 'Добавить сотрудника' }, { nolink: true, small: true, onchange: id => { if (!id) return; adder.set(null); if (L().some(x => x.employee === id)) return toast('Этот сотрудник уже в табеле', 'info'); L().push({ employee: id, m: planOf(ctx.get('employee', id), monthOf(doc().date || today()), ctx.org || {}).map(v => v ? String(v) : '').join(',') }); onchange(); } });
  paintPal(); sync();
  return { el: h('div.tab-box', palette, wrap, none, !lock && h('div.row', h('label.tab-add', h('span', 'Добавить сотрудника'), adder.el), h('small.hint', 'Числа — часы работы. С клавиатуры: стрелки, цифры и буквы О, Б, К, С, Н, Р.'))), sync };
}
