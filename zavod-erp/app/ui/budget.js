// Бюджет: лист «показатели × месяцы». Считается сразу при вводе, понимает вставку из Excel и ввод годовой суммы.
import { h, put, icon, menu, dialog, field, toast } from './dom.js';
import { ctx } from './api.js';
import { MM, SECTIONS, budgetLines, monthsOfPlan, total } from '../core/budget.js';
import { MONTHS, parseNum, fmt, r2, sum, cap } from '../core/util.js';

const SH = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
/** Суммы показываем в тысячах тенге, цены и объёмы — как есть. */
const K = x => x.t === 'm' && !x.per ? 1000 : 1, shown = (x, v) => !v ? '' : x.t === 'p' ? fmt(v, 1) : fmt(v / K(x), x.t === 'n' ? 0 : Math.abs(v / K(x)) < 10 && K(x) > 1 ? 1 : 0);
const unit = x => x.t === 'n' || x.t === 'p' ? '' : x.per ? ', ₸' : '';

export function budgetSheet({ doc, lock, onchange }) {
  const L = budgetLines(ctx.list('article')), body = h('tbody'), rows = [], open = L.filter(x => !x.calc);
  const get = key => doc().rows.find(r => r.key === key), put1 = (key, m, v) => { let r = get(key); if (!r) doc().rows.push(r = { key }); r[m] = v || null; };
  const read = s => { const v = parseNum(String(s).replace(/[₸%]/g, '')); return v == null || isNaN(v) ? null : v; };
  /** Ввели сумму за год — раскладываем по месяцам: по нынешним пропорциям, а если пусто, то поровну. */
  function spread(x, v) { const r = get(x.key) || {}, was = MM.map(m => r[m] || 0), s = sum(was, a => a); let left = v; MM.forEach((m, i) => { const z = i === 11 ? left : Math.round((s ? was[i] / s : 1 / 12) * v); left = r2(left - z); put1(x.key, m, x.per ? v : z); }); }
  function cell(x, m, i, k) {
    const inp = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': `${x.name}, ${m ? MONTHS[k] : 'за год'}`, data: { i, k }, onfocus: () => inp.select(),
      oninput: () => { const v = read(inp.value); inp.classList.toggle('bad', v == null && !!inp.value.trim()); if (v == null && inp.value.trim()) return; if (m) put1(x.key, m, r2((v || 0) * K(x))); else spread(x, r2((v || 0) * K(x))); onchange(); },
      onblur: () => { inp.classList.remove('bad'); sync(); } });
    return inp;
  }
  const at = (i, k) => rows[i]?.inp[k]; const live = () => rows.map((r, i) => r.inp ? i : -1).filter(i => i >= 0);
  function move(i, k, di, dk) { const a = live(); let p = a.indexOf(i) + di; if (p < 0 || p >= a.length) return; const el = at(a[p], Math.max(0, Math.min(12, k + dk))); el?.focus(); }
  body.addEventListener('keydown', e => {
    const t = e.target; if (t.tagName !== 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return; const i = Number(t.dataset.i), k = Number(t.dataset.k), all = t.selectionStart === 0 && t.selectionEnd === t.value.length, step = e.key === 'Enter' ? [e.shiftKey ? -1 : 1, 0] : { ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (step) { e.preventDefault(); return move(i, k, ...step); } if (e.key === 'ArrowLeft' && (all || t.selectionEnd === 0) && k) { e.preventDefault(); move(i, k, 0, -1); } if (e.key === 'ArrowRight' && (all || t.selectionStart === t.value.length) && k < 12) { e.preventDefault(); move(i, k, 0, 1); }
  });
  body.addEventListener('paste', e => {
    const t = e.target, s = e.clipboardData?.getData('text') || ''; if (t.tagName !== 'INPUT' || !/[\t\n]/.test(s.trimEnd())) return; e.preventDefault(); const a = live(), from = a.indexOf(Number(t.dataset.i)), k0 = Number(t.dataset.k); let n = 0;
    s.replace(/\r/g, '').trimEnd().split('\n').forEach((line, d) => { const x = rows[a[from + d]]?.x; if (!x) return; line.split('\t').forEach((c, j) => { const v = read(c), m = MM[k0 + j]; if (!m || (v == null && c.trim())) return; put1(x.key, m, r2((v || 0) * K(x))); n++; }); }); t.blur(); onchange(); sync(true); toast(n ? `Вставлено чисел: ${n}` : 'В буфере нет чисел', n ? 'ok' : 'info');
  });

  function percent(x) {
    const inp = h('input.inp', { type: 'text', inputmode: 'decimal', value: '5' });
    dialog({ title: `${x.name}: изменить на процент`, body: field('На сколько, % (со знаком минус — уменьшить)', inp), onopen: () => inp.select(), buttons: [{ label: 'Изменить', main: true, run: () => { const v = read(inp.value), r = get(x.key); if (v == null) throw new Error('Впишите число'); if (r) for (const m of MM) if (r[m]) r[m] = r2(r[m] * (1 + v / 100)); done(); return true; } }, { label: 'Отмена' }].reverse() });
  }
  const done = () => { onchange(); sync(true); };
  const rowMenu = (b, x) => { const r = get(x.key) || {}, first = MM.find(m => r[m]); menu(b, [{ label: first ? `Как в ${['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'][MM.indexOf(first)]} — во все месяцы` : 'Сначала впишите хотя бы один месяц', ic: 'copy', off: !first, run: () => { for (const m of MM) put1(x.key, m, r[first]); done(); } }, { label: 'Изменить на процент…', ic: 'chart', off: !first, run: () => percent(x) }, '-', { label: 'Очистить строку', ic: 'x', off: !first, run: () => { doc().rows = doc().rows.filter(y => y.key !== x.key); done(); } }]); };
  const monthMenu = (b, i) => menu(b, [{ label: 'Скопировать на все следующие месяцы', ic: 'copy', off: i === 11, run: () => { for (const r of doc().rows) for (let j = i + 1; j < 12; j++) r[MM[j]] = r[MM[i]]; done(); } }, { label: 'Очистить месяц', ic: 'x', run: () => { for (const r of doc().rows) r[MM[i]] = null; done(); } }]);

  function sync(all) {
    const P = monthsOfPlan(doc(), L), Y = total(P, L);
    for (const r of rows) if (r.x) { const x = r.x, vals = [...P.map(v => v[x.key]), Y[x.key]]; r.td.forEach((td, k) => { const v = vals[k] || 0; if (r.inp) { const el = r.inp[k]; if (all || el !== document.activeElement) el.value = shown(x, v); } else { td.textContent = shown(x, v) || '—'; td.classList.toggle('neg', v < 0); td.classList.toggle('nil', !v); } }); }
  }
  for (const [sec, name] of SECTIONS) {
    const list = L.filter(x => x.sec === sec); if (!list.length) continue; const hr = h('tr.sec', h('th.name', { scope: 'rowgroup' }, name), h('td', { colspan: 14 })); rows.push({ tr: hr });
    for (const x of list) {
      const i = rows.length, inp = x.calc || lock ? null : [...MM, null].map((m, k) => cell(x, m, i, k)), td = [...MM, 'y'].map((m, k) => h('td', { class: m === 'y' ? 'y' : '' }, inp?.[k])), b = inp && h('button.icon', { type: 'button', title: 'Действия со строкой', 'aria-label': `Действия: ${x.name}`, onclick: () => rowMenu(b, x) }, icon('more'));
      rows.push({ x, inp, td, tr: h('tr', { class: (x.calc ? 'calc ' : '') + (x.bold ? 'big' : '') }, h('th.name', { scope: 'row', title: x.name }, x.name + unit(x)), td, !lock && h('td.x', b)) });
    }
  }
  put(body, rows.map(r => r.tr));
  const table = h('table.budget', { 'aria-label': 'Бюджет по месяцам' }, h('thead', h('tr', h('th.name', { scope: 'col' }, 'Показатель'), SH.map((m, i) => { const b = lock ? m : h('button', { type: 'button', title: cap(MONTHS[i]) + ': действия с месяцем', onclick: () => monthMenu(b, i) }, m); return h('th', { scope: 'col' }, b); }), h('th.y', { scope: 'col' }, 'Год'), !lock && h('th.x'))), body);
  sync(true); return { el: h('div', h('p.hint.gap', 'Суммы — в тысячах тенге без НДС, цены за 1 м³ — в тенге. Серые строки программа считает сама. Можно вписать сумму сразу в колонку «Год» — она разложится по месяцам, и вставить таблицу из Excel.'), h('div.tab-wrap', table)), sync: () => sync(), empty: () => !open.some(x => get(x.key)) };
}
