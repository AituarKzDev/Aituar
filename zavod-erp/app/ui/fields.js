// Поля ввода и показ значений. Тип поля берётся из описания в core/schema.js.
import { pictureEditor } from './picture.js';
import { h, icon, put, popup, closePop, chip, later, oops } from './dom.js';
import { S, call, nameOf } from './api.js';
import { KINDS, LOOKUPS, opt, titleOf } from '../core/schema.js';
import { can } from '../core/rights.js';
import { fmt, money, qty, fdate, fdt, parseNum, norm, digits, phone, phoneKey, isDate, cmp } from '../core/util.js';

const NUM = { n: F => F.dec ?? 3, m: () => 2, i: () => 0, p: () => 2 };
export const isNum = F => !!NUM[F.t];
export const numText = (F, v) => v == null || v === '' ? '' : F.t === 'm' ? money(v, false) : fmt(v, NUM[F.t](F));

/** Значение поля для показа: текст или узел. */
export function show(F, v, { link, sign } = {}) {
  if (v == null || v === '') return '';
  switch (F.t) {
    case 'm': return money(v, !!sign);
    case 'n': return qty(v) === '' ? '' : fmt(v, F.dec ?? 3);
    case 'i': return fmt(v);
    case 'p': return fmt(v, 1) + '\u00a0%';
    case 'd': return fdate(v);
    case 'dt': return fdt(v);
    case 'b': return v ? 'Да' : '';
    case 'e': { const x = opt(F, v); return !x ? String(v) : x[2] != null ? chip(x[1], x[2]) : x[1]; }
    case 'r': return link && can(S.user, F.ref) ? h('a.ref-link', { href: `#d-${F.ref}-${v}` }, nameOf(F.ref, v)) : nameOf(F.ref, v);
    case 'ph': return link && phoneKey(v) ? h('a', { href: 'tel:' + phoneKey(v) }, phone(v)) : phone(v);
    case 'img': return h('span.pic-in', h('img', { src: v, alt: F.label }));
    default: return String(v);
  }
}

/** Число или простое выражение: «28*1,2», «1500+300». */
export function calcNum(text) {
  const v = parseNum(text); if (v != null) return v;
  const t = String(text).replace(/[\s\u00a0\u202f=₸]/g, '').replace(/,/g, '.').replace(/[×xх]/gi, '*').replace(/[÷:]/g, '/').replace(/−/g, '-');
  if (!t || !/^[\d.+\-*/()]+$/.test(t)) return null;
  let i = 0; const peek = () => t[i];
  const num = () => { if (peek() === '(') { i++; const r = sum(); if (peek() !== ')') throw 0; i++; return r; } if (peek() === '-') { i++; return -num(); } const m = /^\d*\.?\d+|^\d+\.?/.exec(t.slice(i)); if (!m) throw 0; i += m[0].length; return Number(m[0]); };
  const mul = () => { let r = num(); while (peek() === '*' || peek() === '/') { const o = t[i++], b = num(); r = o === '*' ? r * b : r / b; } return r; };
  const sum = () => { let r = mul(); while (peek() === '+' || peek() === '-') { const o = t[i++], b = mul(); r = o === '+' ? r + b : r - b; } return r; };
  try { const r = sum(); return i === t.length && Number.isFinite(r) ? r : null; } catch { return null; }
}

/** Поиск по справочнику: небольшие лежат под рукой, большие спрашиваем у программы. */
export async function find(ref, q, filter = {}, limit = 30) {
  if (LOOKUPS.includes(ref) && ref !== 'item') {
    const t = norm(q).split(' ').filter(Boolean), W = Object.entries(filter).filter(([, v]) => v != null && v !== '');
    const all = (S.look[ref] || []).filter(o => !o.off && !o.fired && W.every(([k, v]) => Array.isArray(v) ? v.includes(o[k]) : o[k] === v) && t.every(x => norm([o.name, o.model, o.driver, o.post, o.sku].filter(Boolean).join(' ')).includes(x) || (digits(x).length > 3 && digits(o.phone).includes(digits(x))))).sort((a, b) => cmp(a.name, b.name));
    return { total: all.length, rows: all.slice(0, limit).map(o => ({ id: o.id, name: o.name, sub: ref === 'vehicle' ? [o.model, o.driver].filter(Boolean).join(' · ') : ref === 'employee' ? o.post || '' : ref === 'account' ? o.bank || '' : '' })) };
  }
  return call('pick', { kind: ref, q, filter, limit });
}

let maker = null; export const setMaker = fn => { maker = fn; };

/** Редактор поля. o: value, onchange(v), filter() для ссылок, small — для ячейки таблицы, id. Возвращает {el, set, focus, input}. */
export function editor(F, o) {
  const fire = v => o.onchange?.(v), at = { id: o.id, name: F.name || null, autocomplete: 'off', 'aria-label': o.small ? F.label : null };
  if (isNum(F)) {
    let val = o.value ?? null;
    const el = h('input.inp.num', { ...at, type: 'text', inputmode: F.t === 'i' ? 'numeric' : 'decimal', value: numText(F, val), placeholder: o.hint || null,
      onfocus: () => { el.value = val == null ? '' : String(val).replace('.', ','); el.select(); },
      oninput: () => { const v = el.value.trim() ? calcNum(el.value) : null; el.classList.toggle('bad', !!el.value.trim() && v == null); if (v !== val) { val = v; fire(v); } },
      onblur: () => { if (!el.classList.contains('bad')) el.value = numText(F, val); } });
    return { el, input: el, focus: () => el.focus(), set(v) { val = v ?? null; if (document.activeElement !== el) { el.value = numText(F, val); el.classList.remove('bad'); } } };
  }
  switch (F.t) {
    case 'tx': { const el = h('textarea.inp', { ...at, rows: o.small ? 1 : 2, value: o.value || '', oninput: () => { size(); fire(el.value); } }); const size = () => { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 320) + 'px'; }; requestAnimationFrame(size); return { el, input: el, focus: () => el.focus(), set(v) { if (document.activeElement !== el) { el.value = v || ''; requestAnimationFrame(size); } } }; }
    case 'd': case 'dt': case 'tm': {
      const el = h('input.inp.date', { ...at, type: F.t === 'd' ? 'date' : F.t === 'dt' ? 'datetime-local' : 'time', value: o.value || '', max: F.t === 'd' ? '2099-12-31' : null, onchange: () => { if (F.t !== 'd' || !el.value || isDate(el.value)) fire(el.value || null); } });
      return { el, input: el, focus: () => el.focus(), set(v) { if (el.value !== (v || '')) el.value = v || ''; } };
    }
    case 'b': { const inp = h('input', { ...at, type: 'checkbox', role: 'switch', checked: !!o.value, onchange: () => fire(inp.checked) }); return { el: h('span.sw', inp, h('i')), input: inp, focus: () => inp.focus(), set(v) { inp.checked = !!v; } }; }
    case 'e': {
      const few = !o.small && F.opts.length <= 3 && F.opts.length > 1 && F.opts.reduce((a, x) => a + x[1].length, 0) <= (F.span > 1 ? 48 : 20) && (F.opts.length < 3 || F.span > 1 || F.opts.every(x => x[1].length <= 6));
      if (few) {
        const name = 'seg' + Math.random().toString(36).slice(2), box = h('div.seg', { role: 'radiogroup', 'aria-label': F.label }, F.opts.map(([v, t]) => h('label', h('input', { type: 'radio', name, value: v, checked: o.value === v, onchange: () => fire(v) }), h('span', t))));
        return { el: box, input: box, focus: () => box.querySelector('input:checked, input')?.focus(), set(v) { for (const r of box.querySelectorAll('input')) r.checked = r.value === v; } };
      }
      const el = h('select.inp', { ...at, onchange: () => fire(el.value || null) }, (!F.req || !o.value) && h('option', { value: '' }, F.req ? '— выберите —' : ''), F.opts.map(([v, t]) => h('option', { value: v }, t))); el.value = o.value ?? '';
      return { el, input: el, focus: () => el.focus(), set(v) { el.value = v ?? ''; } };
    }
    case 'r': return refEditor(F, o, at, fire);
    case 'ph': { const el = h('input.inp', { ...at, type: 'tel', value: phone(o.value), placeholder: '+7', oninput: () => fire(el.value), onblur: () => { el.value = phone(el.value); } }); return { el, input: el, focus: () => el.focus(), set(v) { if (document.activeElement !== el) el.value = phone(v); } }; }
    case 'img': return pictureEditor(F, o, fire);
    default: {
      const email = F.name === 'email', el = h('input.inp', { ...at, type: 'text', inputmode: email ? 'email' : F.max === 12 ? 'numeric' : null, maxlength: F.max || 500, value: o.value || '', oninput: () => fire(el.value) });
      return { el, input: el, focus: () => el.focus(), set(v) { if (document.activeElement !== el) el.value = v || ''; } };
    }
  }
}

function refEditor(F, o, at, fire) {
  let val = o.value || null, open = null, rows = [], cur = -1, seq = 0, typed = false;
  const inp = h('input.inp', { ...at, type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-autocomplete': 'list', value: nameOf(F.ref, val), placeholder: o.small ? '' : 'Начните вводить…', oninput: () => { typed = true; look(inp.value); }, onfocus: () => inp.select(), onclick: () => { if (!open) look(typed ? inp.value : ''); }, onblur: () => setTimeout(() => { if (!open || !open.el.contains(document.activeElement)) done(); }, 120), onkeydown: key });
  const go = h('a.go', { title: 'Открыть карточку', 'aria-label': 'Открыть карточку', tabindex: -1 }, icon('open')), wipe = h('button.go', { type: 'button', title: 'Очистить', 'aria-label': 'Очистить', tabindex: -1, onclick: () => { pick(null); inp.focus(); } }, icon('x'));
  const el = h('div.ref', inp, !F.req && wipe, can(S.user, F.ref) && !o.nolink && go);
  const paint = () => { el.classList.toggle('has', !!val); if (val) go.href = `#d-${F.ref}-${val}`; else go.removeAttribute('href'); };
  const done = () => { typed = false; closeList(); if (!inp.value.trim() && val && !F.req) pick(null); else inp.value = nameOf(F.ref, val); };
  const closeList = () => { if (open) { open = null; inp.setAttribute('aria-expanded', 'false'); closePop(); } };
  function pick(id, name) { val = id; if (id && name) S.names.set(F.ref + ':' + id, name); typed = false; inp.value = nameOf(F.ref, val); inp.classList.remove('bad'); paint(); closeList(); fire(val); }
  const ask = later(async q => {
    const my = ++seq; let r; try { r = await find(F.ref, q, o.filter?.() || F.filter || {}); } catch (e) { return oops(e); }
    if (my !== seq || (document.activeElement !== inp && !open)) return;
    rows = r.rows; cur = q ? 0 : rows.findIndex(x => x.id === val); draw(q, r.total);
  }, 120);
  const look = q => ask(q);
  function draw(q, total) {
    const box = open?.el || h('div.picks', { role: 'listbox' });
    put(box, rows.map((x, i) => h('button', { type: 'button', role: 'option', class: i === cur ? 'cur' : '', 'aria-selected': x.id === val ? 'true' : 'false', tabindex: -1, onpointerdown: e => e.preventDefault(), onclick: () => pick(x.id, x.name) }, h('span', x.name), x.sub && h('small', x.sub))),
      !rows.length && h('p.none', q ? 'Ничего не нашлось' : 'Здесь пока пусто'), total > rows.length && h('p.none', `Показано ${rows.length} из ${total} — уточните поиск`),
      maker && !o.nonew && can(S.user, F.ref, 'w') && KINDS[F.ref].type === 'cat' && F.ref !== 'user' && h('button.new', { type: 'button', tabindex: -1, onpointerdown: e => e.preventDefault(), onclick: async () => { closeList(); const r = await maker(F.ref, { ...firsts(F), ...(o.filter?.().partner ? { partner: o.filter().partner } : {}), ...(typed && inp.value.trim() ? { name: inp.value.trim() } : {}) }); if (r) pick(r.id, titleOf(F.ref, r)); inp.focus(); } }, icon('plus'), h('span', `${KINDS[F.ref].one}: создать${typed && q ? ` «${q}»` : ''}`)));
    if (!open) { open = popup(inp, box, { width: o.small ? 340 : 0, onclose: () => { open = null; inp.setAttribute('aria-expanded', 'false'); } }); open.el = box; inp.setAttribute('aria-expanded', 'true'); } else open.place();
    box.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
  }
  function key(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) return look(typed ? inp.value : ''); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % (rows.length || 1); draw(inp.value, rows.length); }
    else if (e.key === 'Enter' && open) { e.preventDefault(); e.stopPropagation(); if (rows[cur]) pick(rows[cur].id, rows[cur].name); }
    else if (e.key === 'F4') { e.preventDefault(); look(''); }
  }
  paint();
  return { el, input: inp, focus: () => inp.focus(), set(v) { val = v || null; if (document.activeElement !== inp || !typed) inp.value = nameOf(F.ref, val); paint(); } };
}
/** Что подставить в новую запись, созданную прямо из поля: подходящий вид из фильтра. */
function firsts(F) { const r = {}; for (const [k, v] of Object.entries(F.filter || {})) r[k] = Array.isArray(v) ? v[0] : v; return r; }

/** Выбор одной записи во всплывающем окошке — для фильтров. */
export function pickPop(anchor, F, onpick, { value, filter } = {}) {
  const inp = h('input.inp', { type: 'search', placeholder: 'Найти…', 'aria-label': F.label, oninput: () => look(), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); out.querySelector('button')?.click(); } } }), out = h('div.picks.in');
  const p = popup(anchor, h('div.checks', inp, out), { width: 320 }), take = v => { closePop(); onpick(v); };
  const look = later(async () => { const r = await find(F.ref, inp.value, filter || F.filter || {}).catch(e => { oops(e); return { rows: [], total: 0 }; }); if (!out.isConnected) return; put(out, r.rows.map(x => h('button', { type: 'button', class: x.id === value ? 'cur' : '', onclick: () => { S.names.set(F.ref + ':' + x.id, x.name); take(x.id); } }, h('span', x.name), x.sub && h('small', x.sub))), !r.rows.length && h('p.none', 'Ничего не нашлось'), r.total > r.rows.length && h('p.none', `Ещё ${r.total - r.rows.length} — уточните поиск`), value && h('button.new', { type: 'button', onclick: () => take(null) }, icon('x'), h('span', 'Сбросить'))); p.place(); }, 120);
  look.now(); inp.focus({ preventScroll: true });
}
