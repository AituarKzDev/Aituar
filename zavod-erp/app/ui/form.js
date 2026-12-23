// Карточка: одна страница на все справочники и документы. Поля, таблицы и кнопки берутся из описания.
import { h, icon, put, btn, chip, menu, toast, oops, $, $$, later, local, spinner, dialog, ask, field } from './dom.js';
import { S, T, call, ctx, card, nameOf, newKey, on } from './api.js';
import { editor, show, isNum, numText, find, setMaker } from './fields.js';
import { go, create, open, close, current, keep } from './shell.js';
import { panelBlock, stateChip, val, pallets } from './blocks.js';
import { mark } from './list.js';
import { PRINTS, printForm, printsFor } from './print.js';
import { writeTo, mayWrite } from './message.js';
import { talkPart } from './talk.js';
import { tabelGrid } from './tabel.js';
import { budgetSheet } from './budget.js';
import { joinDialog, canMerge } from './dupes.js';
import { MERGE } from '../core/merge.js';
import { KINDS, opt, titleOf, docTitle, LOST } from '../core/schema.js';
import { calc, cellChange, isM3, palletsFor } from '../core/rules.js';
import { can, sees } from '../core/rights.js';
import { clone, r3, sum, fdate, fdt, fmt, money, qty, norm, parseNum, parseDate, today, count } from '../core/util.js';

const SELL = ['deal', 'order', 'shipment', 'return'];
let uidn = 0;

export async function formView(tab) {
  const kind = tab.name; if (!KINDS[kind]) throw Object.assign(new Error('Такой страницы нет'), { user: true });
  const { draft, ...o } = tab.opts, make = x => call('make', { kind, ...x });
  const pack = tab.type !== 'n' ? await call('get', { kind, id: tab.id }) : draft ? await make(o).catch(() => make()) : await make(o);
  mountForm(tab.el, kind, pack, { tab });
}
/** Создать запись в окне, не уходя с текущего документа. */
export async function formDialog(kind, preset) {
  let pack; try { pack = await call('make', { kind, preset }); } catch (e) { oops(e); return null; }
  const host = h('div'); let f;
  return dialog({ title: KINDS[kind].one + ' — создание', cls: 'wide', body: host, buttons: [{ label: 'Отмена' }, { label: 'Записать', main: true, run: async () => (await f.save()) ? f.obj() : undefined }], onopen: () => { f = mountForm(host, kind, pack, { mini: true }); $('input:not([type=radio]):not([type=checkbox])', host)?.focus(); } });
}
setMaker(formDialog);

const ACTION = { create: 'Создание', edit: 'Изменение', post: 'Проведение', unpost: 'Отмена проведения', delete: 'Пометка на удаление', restore: 'Снятие пометки', bulk: 'Массовая загрузка', state: 'Смена состояния', merge: 'Объединение дублей', note: 'Сообщение', unnote: 'Удалено сообщение', file: 'Прикреплён файл', unfile: 'Удалён файл', login: 'Вход', password: 'Пароль', backup: 'Копия базы' };

export function mountForm(host, kind, pack, { tab, mini } = {}) {
  const K = KINDS[kind]; let o, P, isNew, ro, dirty = false, ver = 0, key = newKey(), sub = 'doc', busy = false, stale = false;
  let ctl = [], tbls = [], after = [], chat = null;
  const full = o => (kind === 'contract' ? 'Договор ' : '') + titleOf(kind, o);
  const extra = () => (S.org.extra?.[kind] || []).map(x => ({ ...x, name: x.key }));

  function apply(p, keepSub) { P = p; o = p.obj; isNew = !o.rev; ro = !P.can.w || !!o._del || (!!o.posted && !P.can.p); dirty = stale = false; ver++; key = newKey(); if (!keepSub) sub = 'doc'; tab?.setDirty(false); tab?.setTitle(isNew ? K.one + ' — создание' : full(o)); draw(); if (o.partner && SELL.includes(kind)) card('partner', o.partner); }
  const touch = () => { ver++; if (!dirty) { dirty = true; tab?.setDirty(true); actions(); } if (tab) keep(); };
  const recalc = () => { calc(kind, o, ctx); sync(); };
  const sync = () => { for (const c of ctl) c.sync(); for (const t of tbls) t.sync(); for (const f of after) f(); };

  async function change(name, v) {
    o[name] = v; touch(); if (P.refill?.includes(name)) { await refill(name); } else recalc();
    if (kind === 'org' && name === 'vat') sync();
  }
  async function refill(name) {
    const my = ver; try { const r = await call('refill', { kind, obj: o, field: name }); if (o.partner && SELL.includes(kind)) await card('partner', o.partner); if (my !== ver) return refill(name); for (const k of Object.keys(r.obj)) o[k] = r.obj[k]; recalc(); } catch (e) { oops(e); recalc(); }
  }
  const lineRefill = later(() => { if (kind === 'shipment' && o.order && o.how === 'deliv' && !ro) refill('lines'); }, 500);

  // ————— поля —————
  function box(name, F, get = () => o, set = change) {
    const id = 'f' + ++uidn, x = get(); if (F.t === 'j' || !sees(S.user, F.mask)) return null;
    if (F.hideEmpty && (x[name] == null || x[name] === '' || x[name] === false)) return null;
    const lock = ro || F.ro, err = h('small.err-text'), wide = F.span > 1 || F.t === 'tx'; let c;
    if (lock) {
      const out = h('output', { id }), w = h('div', { class: 'fld ro' + (wide ? ' wide' : '') }, h('span.lbl', F.label), out), draw = () => { const v = get()[name]; put(out, v == null || v === '' ? h('span.nil', '—') : F.t === 'b' ? (v ? 'Да' : 'Нет') : show(F, v, { link: true, sign: true })); }; draw(); c = { name, w, sync: () => { draw(); vis(); } };
    } else {
      const ed = editor(F, { id, value: x[name], onchange: v => set(name, v), filter: F.t === 'r' ? () => ({ ...(F.filter || {}), ...(F.dep ? { partner: get()[F.dep] || undefined } : {}) }) : null });
      const w = F.t === 'b' ? h('label', { class: 'fld check' }, ed.el, h('span', F.label, F.hint && h('small.hint', F.hint)), err)
        : h('div', { class: 'fld' + (wide ? ' wide' : '') }, h('label.lbl', { for: id }, F.label, F.req && h('b.req', { title: 'Обязательно' }, '*')), ed.el, F.hint && h('small.hint', F.hint), err);
      c = { name, w, ed, err, sync: () => { ed.set(get()[name]); vis(); } };
    }
    const vis = () => { if (F.show) c.w.hidden = !F.show(get()); }; vis(); ctl.push(c); return c.w;
  }
  const known = n => K.fields[n] && !(K.fields[n].ro && (K.totals || []).includes(n)) && n !== K.stateField ? box(n, K.fields[n]) : n === K.stateField && !K.fields[n].ro ? box(n, K.fields[n]) : null;
  function group(g) {
    const b = Array.isArray(g) ? { f: g } : g, list = b.f.map(known).filter(Boolean); if (!list.length) return null;
    const grid = h('div.fields', list); if (!b.t) return h('section.grp', grid);
    const k = 'fold-' + kind + '-' + b.f[0], filled = b.f.filter(n => o[n] != null && o[n] !== '' && o[n] !== false).length;
    const el = b.fold || mini ? h('details.grp', { open: !mini && local.get(k, false), ontoggle: () => mini || local.set(k, el.open) }, h('summary', icon('down'), h('h3', b.t), h('small', filled ? `заполнено ${filled} из ${b.f.length}` : 'не заполнено')), grid) : h('section.grp', h('h3', b.t), grid);
    if (b.show) { const v = () => { el.hidden = !b.show(o); }; v(); after.push(v); } return el;
  }

  // ————— таблицы —————
  function table(t, X) {
    if (X.ui) return grid(t, X, { tabel: tabelGrid, budget: budgetSheet }[X.ui]);
    const cols = Object.entries(X.cols).filter(([, F]) => !F.hide && sees(S.user, F.mask) && (!F.opt || S.org?.[F.opt])), lock = ro || X.ro, tb = h('tbody'), foot = h('tfoot'), rows = [], ths = cols.map(([, F]) => h('th', { class: isNum(F) ? 'r' : '', style: F.w ? { minWidth: F.w + 'px' } : null }, F.label, F.req && !lock && h('b.req', '*')));
    const hasTot = cols.some(([, F]) => F.tot), err = h('small.err-text'), info = h('small.cnt');
    o[t] ||= [];
    const cell = (i, c, v) => { const row = o[t][i]; row[c] = v; touch(); cellChange(kind, t, row, c, o, ctx); recalc(); if (t === 'lines') lineRefill(); };
    const rowEl = i => {
      const cells = {}, tr = h('tr', cols.map(([c, F]) => {
        const td = h('td', { class: isNum(F) ? 'r' : '', data: { l: F.label } }), blank = v => v === 0 && !o[t][i]?.item && isNum(F) ? null : v;
        if (lock || F.ro) { cells[c] = { td, set: v => put(td, h('output', { class: v == null || v === '' ? 'nil' : '' }, v == null || v === '' ? '' : show(F, blank(v), { link: true }))) }; return td; }
        const err = h('small.err-text'), note = h('span'), ed = editor(F, { small: true, value: blank(o[t][i][c]), onchange: v => cell(i, c, v), filter: F.t === 'r' ? () => ({ ...(F.filter || {}), ...(F.dep ? { partner: o[t][i]?.[F.dep] || o[F.dep] || undefined } : {}), ...(F.lot ? { lotOf: o[t][i]?.item || '-', wh: o.wh } : {}) }) : null });
        add(td, ed.el, c === 'qty' && SELL.includes(kind) ? note : null, err); cells[c] = { td, ed, err, note, set: v => ed.set(blank(v)) }; return td;
      }), !lock && h('td.act', h('button.icon', { type: 'button', title: 'Удалить строку', 'aria-label': 'Удалить строку', tabindex: -1, onclick: () => { o[t].splice(i, 1); touch(); recalc(); lineRefill(); } }, icon('x'))));
      return { tr, cells };
    };
    const add = (el, ...k) => { for (const x of k) if (x) el.append(x); }, some = cols.some(([, F]) => F.show);
    const syncT = () => {
      const L = o[t] || []; while (rows.length > L.length) rows.pop().tr.remove(); while (rows.length < L.length) { const r = rowEl(rows.length); rows.push(r); tb.append(r.tr); }
      L.forEach((x, i) => { for (const [c] of cols) rows[i].cells[c].set(x[c]); if (kind === 'salary') for (const c of ['opv', 'vosms', 'ipn']) { const td = rows[i].cells[c]?.td; if (td) { td.classList.toggle('own', !!x.own); td.title = x.own ? 'Вписано вручную. Сотрите сумму — программа посчитает сама.' : ''; } } if (SELL.includes(kind) && rows[i].cells.qty?.note) { const it = ctx.get('item', x.item), full = isM3(it) && it.n && x.qty ? r3(palletsFor(it, x.qty) * it.n) : 0; put(rows[i].cells.qty.note, full > 0 && Math.abs(full - x.qty) > 0.0005 && h('button.link.tiny', { type: 'button', title: 'Округлить до целого числа поддонов', onclick: () => { cell(i, 'qty', full); } }, 'до поддона: ' + qty(full))); } });
      if (hasTot) put(foot, L.length > 1 && h('tr', cols.map(([c, F], k) => { const v = F.tot === 1 ? sum(L, x => x[c]) : F.tot ? o[F.tot] : null; return h('td', { class: isNum(F) ? 'r' : '', data: { l: F.label } }, F.tot && v ? numText({ ...F, t: F.t }, v) : k === 0 ? 'Итого' : ''); }), !lock && h('td')));
      if (kind === 'price') cols.forEach(([c], k) => { if (/^p\d$/.test(c)) ths[k].textContent = c === 'p0' ? `до ${qty(o.m1) || '…'} м³` : `от ${qty(o['m' + c[1]]) || '…'} м³`; });
      info.textContent = L.length > 7 ? count(L.length, 'строка', 'строки', 'строк') : '';
      if (some) cols.forEach(([c, F], k) => { if (!F.show) return; const off = !F.show(o); ths[k].hidden = off; for (const r of rows) r.cells[c].td.hidden = off; if (foot.firstChild) foot.firstChild.children[k].hidden = off; });
      if (X.show) el.hidden = !X.show(o) || (lock && !L.length);
    };
    const more = () => { o[t].push({}); syncT(); }, first = i => { const c = cols.find(([, F]) => !F.ro); rows[i]?.cells[c[0]].ed?.focus(); };
    tb.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.defaultPrevented || lock || e.target.tagName === 'BUTTON' || e.target.tagName === 'TEXTAREA') return; e.preventDefault(); if (e.ctrlKey || e.metaKey) return;
      const inp = $$('input, select', tb).filter(x => x.tabIndex >= 0), i = inp.indexOf(e.target); if (i < inp.length - 1) return inp[i + 1].focus(); more(); first(rows.length - 1);
    });
    if (!lock) tb.addEventListener('paste', e => { const txt = e.clipboardData?.getData('text/plain') || ''; if (!/[\t\n]/.test(txt.trim())) return; e.preventDefault(); const tr = e.target.closest('tr'), td = e.target.closest('td'); paste(txt, rows.findIndex(r => r.tr === tr), [...tr.children].indexOf(td)); });
    async function paste(txt, at, from) {
      const lines = txt.replace(/\r/g, '').split('\n').filter(x => x.trim()).map(x => x.split('\t')), miss = [];
      for (const [i, vals] of lines.entries()) {
        const row = o[t][at + i] || (o[t][at + i] = {});
        for (const [j, raw] of vals.entries()) {
          const c = cols[from + j]; if (!c || c[1].ro) continue; const [n, F] = c, s = raw.trim(); let v = s || null;
          if (s && isNum(F)) v = parseNum(s); else if (s && F.t === 'd') v = parseDate(s); else if (s && F.t === 'b') v = /^(да|1|x|\+|true)$/i.test(s); else if (s && F.t === 'e') v = F.opts.find(x => norm(x[1]) === norm(s) || x[0] === s)?.[0] || null;
          else if (s && F.t === 'r') { const r = await find(F.ref, s, F.filter || {}, 10).catch(() => ({ rows: [] })), hit = r.rows.find(x => norm(x.name) === norm(s)) || (r.rows.length === 1 ? r.rows[0] : null); if (hit) { S.names.set(F.ref + ':' + hit.id, hit.name); v = hit.id; } else { miss.push(s); v = null; } }
          row[n] = v; cellChange(kind, t, row, n, o, ctx);
        }
      }
      touch(); recalc(); toast(miss.length ? `Вставлено строк: ${lines.length}. Не найдены в справочнике: ${[...new Set(miss)].slice(0, 5).join(', ')}` : `Вставлено строк: ${lines.length}`, miss.length ? 'warn' : 'ok', { ms: miss.length ? 9000 : 0 });
    }
    if (!lock && !o[t].length && !X.show && (X.req || (t === 'lines' && kind !== 'repair' && kind !== 'payin')) && isNew) o[t].push({});
    const el = h('section.grp.tbl', h('header', h('h3', X.label), info, !lock && (X.fills || []).map(([w, l]) => btn(l, () => fill(w), { cls: 'small', ic: 'spark' }))), X.about && h('p.hint', X.about), h('div.scroll', h('table.grid.edit', h('thead', h('tr', ths, !lock && h('th.act'))), tb, foot)), err, !lock && h('div.row', btn('Добавить строку', () => { more(); first(rows.length - 1); }, { ic: 'plus', cls: 'small ghost' })));
    tbls.push({ t, sync: syncT, rows, err, el }); syncT(); return el;
  }
  /** Табель и бюджет: вместо строк с полями — своя сетка. */
  function grid(t, X, make) {
    const lock = ro || X.ro, err = h('small.err-text'); o[t] ||= []; const g = make({ doc: () => o, lock, onchange: () => { touch(); recalc(); } });
    const el = h('section.grp.tbl', h('header', h('h3', X.label), h('small.cnt'), !lock && (X.fills || []).map(([w, l]) => btn(l, () => fill(w), { cls: 'small', ic: 'spark' }))), g.el, err); if (g.empty) el.classList.add('nocnt'); tbls.push({ t, sync: g.sync, rows: [], err, el }); return el;
  }
  async function fill(what) { try { const r = await call('fill', { kind, obj: o, what }); for (const k of Object.keys(r.obj)) o[k] = r.obj[k]; touch(); recalc(); toast('Заполнено'); } catch (e) { oops(e); } }

  // ————— итоги —————
  function totals() {
    const list = (K.totals || []).filter(n => sees(S.user, K.fields[n].mask)); if (!list.length) return null; const el = h('dl.totals');
    const put1 = () => { const last = list.at(-1); put(el, list.map(n => { const F = K.fields[n], v = o[n]; if (!v && n !== last) return null; return h('div', { class: n === last && list.length > 1 ? 'main' : '' }, h('dt', F.label.replace(/, (₸|м³|кг)$/, '')), h('dd', show(F, v || 0, { sign: true }) + (/м³$/.test(F.label) ? ' м³' : /кг$/.test(F.label) ? ' кг' : ''))); }), ['order', 'shipment'].includes(kind) && o.pal ? truck() : null); }; put1(); after.push(put1); return el;
  }
  function truck() { const v = ctx.get('vehicle', o.vehicle), cap = v?.pal || S.org.minTruck || 28; return h('div.truck', kind === 'order' ? [h('dt', 'Машин'), h('dd', `${Math.ceil(o.pal / cap)} по ${cap} подд.`)] : [pallets(o.pal, cap), h('small', o.pal > cap ? `Перегруз: в машину входит ${cap}` : o.pal === cap ? 'Полная машина' : `Ещё войдёт ${cap - o.pal}`)]); }

  // ————— кнопки —————
  const bar = h('div.cmd');
  function actions() {
    if (mini) return; const w = P.can.w && !o._del, a = [], more = [], prints = isNew ? [] : printsFor(kind, o);
    if (o._del) { if (P.can.d) a.push(btn('Снять пометку удаления', () => run('restore', 'Восстановлено'), { cls: 'main', ic: 'undo' })); }
    else if (K.posts) {
      if (!o.posted && w && P.can.p) a.push(btn('Провести', () => save(true), { cls: 'main', ic: 'posted', title: 'Ctrl + Enter' }));
      if (w && !o.posted) a.push(btn('Записать', () => save(), { title: 'Ctrl + S' })); if (w && o.posted && P.can.p && dirty) a.push(btn('Сохранить изменения', () => save(), { cls: 'main', title: 'Ctrl + S' }));
    } else if (w && (dirty || isNew)) a.push(btn('Записать', () => save(), { cls: 'main', title: 'Ctrl + S' }));
    const acts = [...(P.acts || [])].sort((x, y) => (y.main || 0) - (x.main || 0)); acts.forEach((x, i) => { const b = btn(x.label, () => act(x), { cls: (x.main && !dirty && !a.some(y => y.classList.contains('main')) ? 'main' : '') + (i > 1 ? ' hide-s' : '') }); if (i < 3) a.push(b); if (i > 0) more.push({ label: x.label, ic: 'dot', run: () => act(x) }); });
    if (kind === 'user' && S.user.role === 'admin' && !isNew && S.mode === 'server') a.push(btn('Задать пароль', () => setPass(o), { ic: 'lock' }));
    if (prints.length) { const b = btn('Печать', () => prints.length === 1 ? print(prints[0]) : menu(b, prints.map(p => ({ label: PRINTS[p], ic: 'print', run: () => print(p) }))), { ic: 'print' }); a.push(b); }
    if (!isNew && mayWrite(kind, o)) a.push(btn('Написать', async () => { if (dirty && !(await save())) return; try { if (await writeTo(kind, o.id)) apply(await call('get', { kind, id: o.id })); } catch (e) { oops(e); } }, { ic: 'chat', title: 'Готовое сообщение в WhatsApp' }));
    const bases = (K.base || []).filter(k => can(S.user, k, 'w')); if (bases.length && !isNew && !o._del) { const b = btn('Создать', () => menu(b, [{ head: 'На основании этой записи' }, ...bases.map(k => ({ label: KINDS[k].one, ic: KINDS[k].icon, run: async () => { if (dirty && !(await save())) return; create(k, { base: { kind, id: o.id } }); } }))]), { ic: 'plus' }); a.push(b); }
    if (!isNew) { if (w && !K.single) more.push({ label: 'Скопировать', ic: 'copy', run: () => create(kind, { copy: o.id }) }); if (P.can.d && !o._del && MERGE.includes(kind) && canMerge(S.user, kind)) more.push({ label: 'Объединить с дублем', ic: 'people', run: async () => { if (dirty && !(await save())) return; if (await joinDialog(kind, o, full(o))) apply(await call('get', { kind, id: o.id }), true); } }); if (o.posted && P.can.p) more.push({ label: 'Отменить проведение', ic: 'undo', run: () => run('unpost', 'Проведение отменено') }); if (P.can.d && !o._del && !K.single) more.push('-', { label: 'Пометить на удаление', ic: 'trash', danger: true, run: async () => { if (await ask('Пометить на удаление?', `«${titleOf(kind, o)}» исчезнет из списков и отчётов. Вернуть можно: в списке «Ещё → Показать удалённые».`, 'Пометить', { danger: true })) run('remove', 'Помечено на удаление'); } }); }
    const m = more.length ? btn('', () => menu(m, more), { ic: 'more', cls: 'icon', title: 'Ещё' }) : null; put(bar, a, m, dirty && h('small.unsaved', 'Не записано'));
  }
  async function print(p) { if (dirty && !(await save())) return; printForm(p, { kind, id: o.id }); }

  async function save(post, force, over) {
    if (busy) return false; busy = true; bar.classList.add('busy'); errors({});
    try { const was = isNew, r = await call('save', { kind, obj: o, rev: over ? undefined : o.rev, post: K.posts && post ? true : undefined, force }, key); apply(r, true); if (tab && was) tab.rename(`d-${kind}-${r.obj.id}`); if (!mini) toast(post || (K.posts && r.obj.posted) ? 'Проведено' : 'Записано'); for (const w of r.warn || []) toast(w, 'warn', { ms: 8000 }); return true; }
    catch (e) { busy = false; return await fault(e, f => save(post, f), () => save(post, force, true)); }
    finally { busy = false; bar.classList.remove('busy'); }
  }
  async function fault(e, again, over) {
    if (e.code === 'fields') { errors(e.fields || {}); toast(e.message, 'bad'); return false; }
    if (e.code === 'conflict') { const r = await dialog({ title: 'Запись изменилась', body: h('p', e.message), buttons: [{ label: 'Оставить как есть' }, { label: 'Записать мою версию', value: 'over' }, { label: 'Показать свежую', main: true, value: 'fresh' }] }); if (r === 'over') return over(); if (r === 'fresh') apply(await call('get', { kind, id: o.id }), true); return false; }
    if (e.canForce) { const r = await dialog({ title: e.code === 'dupe' ? 'Похоже на дубль' : 'Нужно ваше решение', body: [h('p', e.message), e.list && h('ul.dupes', e.list.map(x => h('li', h('a', { href: `#d-${x.kind || kind}-${x.id}` }, x.name || x.text || titleOf(kind, x)))))], buttons: [{ label: 'Отмена' }, { label: e.code === 'dupe' ? 'Это другая запись, сохранить' : 'Разрешить и продолжить', main: true, value: true }] }); return r ? again(true) : false; }
    oops(e); return false;
  }
  function errors(m) {
    for (const c of ctl) if (c.err) { c.err.textContent = m[c.name] || ''; c.w.classList.toggle('err', !!m[c.name]); }
    for (const t of tbls) { t.err.textContent = m[t.t] || ''; t.rows.forEach((r, i) => { for (const [c, x] of Object.entries(r.cells)) if (x.err) { const e = m[`${t.t}.${i}.${c}`]; x.err.textContent = e ? e.split(': ').pop() : ''; x.td.classList.toggle('err', !!e); } }); }
    const f = $('.err', host); if (f) { f.closest('details')?.setAttribute('open', ''); f.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  async function run(m, text) { if (busy) return; busy = true; try { apply(await call(m, { kind, id: o.id }, newKey()), true); toast(text); } catch (e) { busy = false; await fault(e, async f => { try { apply(await call(m, { kind, id: o.id, force: f }, newKey()), true); toast(text); return true; } catch (x) { oops(x); return false; } }); } finally { busy = false; } }
  async function act(a) {
    if (dirty && !(await save())) return; let args = {};
    if (a.ask === 'why') { const inp = h('textarea.inp', { rows: 2 }); args = await dialog({ title: a.label, body: field('Почему — человек увидит это в уведомлении', inp, { wide: true }), buttons: [{ label: 'Отмена' }, { label: a.label, main: true, run: () => ({ text: inp.value.trim() || null }) }] }); if (!args) return; } else if (a.ask === 'lost') { args = await askLost(); if (!args) return; } else if (a.id === 'deliv') { const inp = h('input.inp', { type: 'text', value: o.taker || '' }); args = await dialog({ title: 'Груз доставлен', body: field('Кто получил (ФИО) — можно не заполнять', inp, { wide: true }), buttons: [{ label: 'Отмена' }, { label: 'Доставлена', main: true, run: () => ({ taker: inp.value.trim() || null }) }] }); if (!args) return; }
    if (a.confirm && !(await ask(a.label + '?', a.confirm.replace(/^[^?]*\?\s*/, ''), a.label, { no: 'Нет' }))) return;
    try { const r = await call('act', { kind, id: o.id, act: a.id, args }, newKey()); if (r.open) return create(r.open.kind, { base: r.open.base }); apply(r, true); if (r.warn?.length) for (const w of r.warn) toast(w, 'warn', { ms: 10000 }); else toast(a.label + ' — готово'); } catch (e) { await fault(e, () => false); }
  }

  // ————— части карточки: документ, проводки, цепочка, история —————
  const body = h('div.doc'), side = h('aside.panel'), head = h('header.doc-head');
  function draw() {
    ctl = []; tbls = []; after = [];
    if (mini) { put(host, h('div.form.mini', K.form.map(group), extra().length ? h('section.grp', h('div.fields', extra().map(x => box(x.key, x)))) : null)); return; }
    const st = K.stateField && o[K.stateField] ? stateChip([kind, o[K.stateField]]) : null, subs = [['doc', K.type === 'doc' ? 'Документ' : 'Карточка']]; if (!isNew) { if (K.posts && sees(S.user, 'cost')) subs.push(['entries', 'Проводки']); if (K.type === 'doc') subs.push(['links', 'Цепочка']); subs.push(['talk', 'Обсуждение и файлы' + (P.talk?.n + P.talk?.f ? ` · ${P.talk.n + P.talk.f}` : '')], ['history', 'История']); }
    put(head, h('div.doc-title', K.type === 'doc' && !isNew ? mark(kind, o) : h('span.st', icon(K.icon)), h('h1', isNew ? K.one : full(o)), K.type === 'doc' && !isNew && !K.title && h('span.when', 'от ' + fdate(o.date)), isNew ? chip('Новый', 'info') : st, K.posts && !isNew && !o._del && chip(o.posted ? 'Проведён' : 'Не проведён', o.posted ? 'ok' : 'warn'), o._del && chip('Удалён', 'bad')), subs.length > 1 && h('nav.subs', { 'aria-label': 'Части карточки' }, subs.map(([v, l]) => h('button', { type: 'button', class: v === sub ? 'on' : '', 'aria-pressed': v === sub ? 'true' : 'false', onclick: () => { if (sub === 'talk' && v === 'talk') return; if (v === 'talk' && chat) chat.load(); sub = v; draw(); } }, l, v === 'talk' && P.talk?.un > 0 && h('i.un', { title: 'Есть новое' })))));
    actions(); put(side); if (sub === 'doc') doc(); else part();
    put(host, h('div.page.form', head, bar, h('div.cols', { class: K.broad ? 'broad' : '' }, body, side))); if (sub === 'doc') pan();
  }
  function doc() {
    const pre = [], post = []; for (const g of K.form) (g.after ? post : pre).push(group(g)); const own = extra();
    const Ts = Object.entries(K.tables).filter(([, X]) => !X.side).map(([t, X]) => table(t, X));
    put(body, o.rev && ro && !o._del && P.can.w === false && h('p.note', 'Только просмотр: менять этот раздел может другая роль.'), pre, own.length ? h('section.grp', h('h3', 'Свои поля'), h('div.fields', own.map(x => box(x.key, x)))) : null, Ts, post.filter(Boolean).length || K.totals ? h('div.after', h('div', post), totals()) : null, !isNew && h('p.stamp', `${o._at ? 'Создано ' + fdt(o._at) : ''}${o._by ? ' · ' + nameOf('user', o._by) : ''}${o.rev > 1 && o._upd ? ` · изменено ${fdt(o._upd)}${o._updBy ? ' · ' + nameOf('user', o._updBy) : ''}` : ''}`));
  }
  const pan = () => put(side, (P.panel || []).map(panelBlock), K.tables.log && !isNew ? talk() : null);
  const fromTalk = d => { P.talk = { n: d.notes.length, f: d.files.length, un: 0 }; const b = $('nav.subs button.on', head); if (b && sub === 'talk') b.textContent = 'Обсуждение и файлы' + (P.talk.n + P.talk.f ? ` · ${P.talk.n + P.talk.f}` : ''); };
  async function part() {
    if (sub === 'talk') { chat ||= talkPart(kind, o.id, fromTalk); return put(body, chat.el); }
    put(body, spinner()); const my = sub;
    try {
      if (sub === 'entries') { const { rows } = await call('entries', { kind, id: o.id }); if (my !== sub) return; put(body, h('p.hint', 'Как документ отразился в учёте. Проводки создаются сами, менять их руками не нужно.'), !rows.length ? h('p.none', o.posted ? 'Этот документ проводок не создаёт' : 'Проводки появятся, когда документ проведут') : h('div.scroll', h('table.grid', h('thead', h('tr', ['Дебет', 'Кредит', 'Кол-во', 'Сумма'].map((x, i) => h('th', { class: i > 1 ? 'r' : '' }, x)))), h('tbody', rows.map(x => h('tr', h('td', { data: { l: 'Дебет' } }, h('b', x.dr), ' ', x.drName, h('small', x.drAn)), h('td', { data: { l: 'Кредит' } }, h('b', x.cr), ' ', x.crName, h('small', x.crAn)), h('td.r', { data: { l: 'Кол-во' } }, x.q ? qty(x.q) : ''), h('td.r', { data: { l: 'Сумма' } }, money(x.v, false)))))))); }
      if (sub === 'links') { const { rows } = await call('links', { kind, id: o.id }); if (my !== sub) return; put(body, h('p.hint', 'Что было до этого документа и что создано на его основании.'), h('ul.tree', rows.map(x => h('li', { style: { '--d': x.depth }, class: x.cur ? 'cur' : '' }, h('button', { type: 'button', onclick: () => !x.cur && open({ kind: x.kind, id: x.id }) }, icon(KINDS[x.kind].icon), h('span', x.text, x.sub && h('small', x.sub)), x.state && stateChip(x.state), x.posted === false && chip('не проведён', 'warn')))))); }
      if (sub === 'history') { const { rows } = await call('history', { kind, id: o.id, limit: 200 }); if (my !== sub) return; put(body, historyList(rows)); }
    } catch (e) { put(body, h('p.none', e.message)); }
  }

  // ————— история общения с клиентом (заявка) —————
  function talk() {
    const log = o.log || [], text = h('textarea.inp', { rows: 2, placeholder: 'О чём договорились', 'aria-label': 'О чём договорились' }), type = h('select.inp', { 'aria-label': 'Как общались' }, KINDS.deal.tables.log.cols.type.opts.filter(x => x[0] !== 'stage').map(([v, l]) => h('option', { value: v }, l))), next = h('input.inp', { type: 'date', 'aria-label': 'Когда связаться снова' }), step = h('input.inp', { type: 'text', placeholder: 'Что сделать дальше', 'aria-label': 'Что сделать дальше' });
    return h('section.pan', h('header', h('h3', 'Общение с клиентом')), P.can.w && !o._del && h('div.talk', h('div.two', type, next), text, step, btn('Записать разговор', async () => { if (!text.value.trim()) return text.focus(); if (dirty && !(await save())) return; try { apply(await call('act', { kind, id: o.id, act: 'note', args: { type: type.value, text: text.value.trim(), next: next.value || undefined, step: step.value.trim() || undefined } }, newKey()), true); toast('Записано'); } catch (e) { oops(e); } }, { cls: 'small' })), log.length ? h('ol.log', log.map(x => h('li', h('small', fdt(x.at), x.by && ' · ' + nameOf('user', x.by), ' · ', opt(KINDS.deal.tables.log.cols.type, x.type)?.[1]), h('p', x.text)))) : h('p.none', 'Записей пока нет'));
  }

  apply(pack); if (tab?.opts.sub && !isNew) { sub = tab.opts.sub; delete tab.opts.sub; draw(); }
  if (tab) {
    tab.keys = { save: () => { if (P.can.w && !o._del && !ro) return save(); }, post: () => { if (K.posts && !o.posted && P.can.p) return save(true); return P.can.w && !ro ? save() : null; } };
    const again = async () => { if (isNew) return; let r; try { r = await call('get', { kind, id: o.id }); } catch { return; } if (r.obj.rev !== o.rev) { if (!dirty) { apply(r, true); return; } if (!stale) { stale = true; toast(`Запись «${titleOf(kind, o)}» изменил другой пользователь`, 'warn', { action: 'Показать свежую', onaction: () => apply(r, true), ms: 20000 }); } } else if (!dirty && sub === 'doc') { P.panel = r.panel; P.acts = r.acts; if (P.talk?.n !== r.talk?.n || P.talk?.f !== r.talk?.f || P.talk?.un !== r.talk?.un) { P.talk = r.talk; draw(); } else { pan(); actions(); } } };
    tab.refresh = again; tab.reopen = x => { if (x.sub && !isNew && x.sub !== sub) { sub = x.sub; draw(); } chat?.load(); }; tab.onchange = c => { if (c.of === kind + ':' + o.id) chat && sub === 'talk' ? chat.load() : again(); }; tab.draft = () => ({ obj: o, key });
    // не успели записать до обновления страницы: возвращаем как было и сверяем, не изменил ли запись кто-то другой
    const d = tab.opts.draft; if (d) { delete tab.opts.draft; if (ro) toast(`«${titleOf(kind, o)}» больше нельзя изменить, незаписанные правки не вернулись`, 'warn'); else { o = d.obj; key = d.key || key; isNew = !o.rev; draw(); touch(); recalc(); again(); } }
  }
  return { save, obj: () => o };
}

export function historyList(rows, withDoc) {
  if (!rows.length) return h('p.none', 'Изменений пока не было');
  return h('ol.hist', rows.map(x => h('li', h('div', h('b', ACTION[x.action] || x.action), withDoc && x.title && (x.kind ? h('a', { href: `#d-${x.kind}-${x.id}` }, x.title) : h('span', x.title)), h('small', fdt(x.at), ' · ', x.userName)), x.diff?.length ? h('ul', x.diff.map(d => h('li', h('span', d.f), d.a !== '' && d.a != null && h('s', String(d.a)), h('span.to', d.b === '' || d.b == null ? 'пусто' : String(d.b))))) : null)));
}
export async function askLost() {
  const why = h('select.inp', LOST.map(([v, l]) => h('option', { value: v }, l))), text = h('textarea.inp', { rows: 2 });
  return dialog({ title: 'Почему отказ?', body: [field('Причина', why), field('Подробности', text, { wide: true })], buttons: [{ label: 'Отмена' }, { label: 'Записать отказ', main: true, run: () => ({ lost: why.value, text: text.value.trim() || null }) }] });
}
export async function setPass(u) {
  const p = h('input.inp', { type: 'text', autocomplete: 'off', value: Math.random().toString(36).slice(2, 6) + Math.random().toString(36).slice(2, 6) });
  const r = await dialog({ title: 'Пароль для «' + u.name + '»', body: [h('p', `Логин: ${u.login}. Передайте пароль человеку лично — при первом входе программа попросит придумать свой.`), field('Новый пароль', p, { wide: true })], buttons: [{ label: 'Отмена' }, { label: 'Задать', main: true, run: async () => { await T.raw('setpass', { id: u.id, password: p.value }); return true; } }] }); if (r) toast('Пароль задан');
}
