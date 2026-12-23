// Кирпичики интерфейса: элементы, значки, окна, меню, сообщения.
import { mark } from './brand.js';

/** h('div.card', {onclick}, 'текст', узел, [ещё]) — создать элемент. Текст всегда вставляется как текст, не как разметка. */
export function h(sel, props, ...kids) {
  if (props == null || typeof props !== 'object' || props.nodeType || Array.isArray(props)) { kids.unshift(props); props = null; }
  const [tag, ...cls] = sel.split('.'), el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = (el.className + ' ' + v).trim();
    else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) a.startsWith('--') ? el.style.setProperty(a, b) : el.style[a] = b;
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected' || k === 'htmlFor') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return add(el, kids);
}
/** Число и единица не должны разрываться переносом строки. */
const glue = s => s.replace(/(\d) (?=(м³|₸|шт|т|кг|м|л|%|подд\.|масс\.|меш\.|усл\.|млн|тыс\.|дн\.)(?![а-яё]))/gi, '$1\u00a0');
export function add(el, kids) { for (const x of [].concat(kids).flat(9)) if (x != null && x !== false && x !== '') el.append(x.nodeType ? x : glue(String(x))); return el; }
export const put = (el, ...kids) => { el.replaceChildren(); return add(el, kids); };
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const later = (fn, ms = 250) => { let t; const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.now = (...a) => { clearTimeout(t); return fn(...a); }; f.stop = () => clearTimeout(t); return f; };
export const local = {
  get(k, d) { try { const v = localStorage.getItem('zp-' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem('zp-' + k) : localStorage.setItem('zp-' + k, JSON.stringify(v)); return true; } catch { return false; } },
  keys(p) { try { return Object.keys(localStorage).filter(k => k.startsWith('zp-' + p)).map(k => k.slice(3)); } catch { return []; } },
};

// ————— значки —————
const I = {
  bell: 'M12 20.5a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zM5.5 16.5h13c-1.2-1.2-1.7-2.6-1.7-4.6v-1.4a4.8 4.8 0 0 0-9.6 0v1.4c0 2-.5 3.4-1.7 4.6zM12 5.7V3.5', clip: 'M18.5 11.5l-6.8 6.8a4.2 4.2 0 0 1-6-6l7.3-7.3a2.8 2.8 0 0 1 4 4l-7.2 7.2a1.4 1.4 0 0 1-2-2l6.4-6.4', chat: 'M4 5h16v11.5h-8.5L7 20v-3.5H4zM8 9.2h8M8 12.4h5',
  home: 'M4 11 12 4.5 20 11v8a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
  people: 'M9 11.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM3.2 19.5c.2-3.2 2.6-5.2 5.8-5.2s5.6 2 5.8 5.2M15.8 5.4a3 3 0 0 1 0 5.8M17.4 14.6c2 .7 3.2 2.5 3.4 4.9',
  person: 'M12 11.5a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2zM5 20c.2-3.6 3-5.8 7-5.8s6.8 2.2 7 5.8',
  contract: 'M6 3.5h8.5L19 8v12.5H6zM14 3.5V8.5h5M9 12.5h7M9 16h4.5',
  block: 'M3.5 8.5 12 4.5l8.5 4v7l-8.5 4-8.5-4zM3.5 8.5 12 12.5l8.5-4M12 12.5v7',
  store: 'M4 9.5 12 4.5l8 5V20H4zM8 20v-7.5h8V20M8 16h8',
  flask: 'M9.5 3.5h5M10.5 3.5v6L5 18.5a1.4 1.4 0 0 0 1.2 2h11.6a1.4 1.4 0 0 0 1.2-2L13.5 9.5v-6M7.7 15h8.6',
  gear: 'M12 15.3a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6zM12 3.5v2.7M12 17.8v2.7M3.5 12h2.7M17.8 12h2.7M6 6l1.9 1.9M16.1 16.1 18 18M18 6l-1.9 1.9M7.9 16.1 6 18',
  truck: 'M2.5 6.5h11v10h-11zM13.5 10h4l3.5 3.5v3h-7.5M7 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  bank: 'M4 9.5 12 4.5l8 5zM5.5 9.5v7M10 9.5v7M14 9.5v7M18.5 9.5v7M4 19.5h16M5 16.5h14',
  tag: 'M4 4h7.5L20 12.5 12.5 20 4 11.5zM8.2 8.2h.01',
  factory: 'M3.5 20V10l5.5 3.5V10l5.5 3.5V5h5v15zM7.5 16.8h.01M11.5 16.8h.01M15.5 16.8h.01',
  key: 'M8.5 15.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12.5 11.5h8M17.5 11.5v3.5M20 11.5v2.5',
  funnel: 'M4 5h16l-6.2 7.5V19l-3.6-2v-4.5z',
  check: 'M4.5 4.5h15v15h-15zM8 12.2l2.8 2.8L16 9.5',
  order: 'M6 4h12v16.5l-3-1.8-3 1.8-3-1.8-3 1.8zM9 8.5h6M9 12h6',
  undo: 'M8.5 5 4.5 9l4 4M4.5 9H15a5 5 0 0 1 0 10H9',
  pallet: 'M4 5h16v7H4zM12 5v7M3 15.5h18M4 15.5V19M12 15.5V19M20 15.5V19',
  cart: 'M3 5h2.5l2.2 10.5h10L20 8.5H6.3M9 19.5h.01M16.5 19.5h.01',
  inbox: 'M12 3.5v8.5M8.5 8.8 12 12.2l3.5-3.4M4 13.5h4.5l1.2 2.5h4.6l1.2-2.5H20V20H4z',
  swap: 'M4 8.5h14M14.5 5 18 8.5 14.5 12M20 15.5H6M9.5 12 6 15.5 9.5 19',
  trash: 'M4.5 6.5h15M9 6.5V4h6v2.5M6.5 6.5 7.3 20h9.4l.8-13.5M10.2 10.5v6M13.8 10.5v6',
  clipboard: 'M6 5h12v15.5H6zM9.5 3.5h5V7h-5zM9 11h6M9 14.5h6',
  flag: 'M6 20.5V4.5h11l-2 3.8 2 3.8H6',
  calendar: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5V7.5M15.5 3.5V7.5',
  drop: 'M12 3.5c3.6 4.3 5.7 7 5.7 10a5.7 5.7 0 0 1-11.4 0c0-3 2.1-5.7 5.7-10z',
  steam: 'M3.5 14h17v5h-17zM8 10.5c-1.5-1.5 1.5-3 0-5M12.5 10.5c-1.5-1.5 1.5-3 0-5M17 10.5c-1.5-1.5 1.5-3 0-5',
  pause: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM10 9v6M14 9v6',
  wrench: 'M14.8 6.2a4 4 0 0 1 5-1.2l-2.6 2.6.9 2.3 2.3.9L20.5 9a4 4 0 0 1-5.7 3.9L8 19.7a2 2 0 0 1-2.9-2.9L12 10a4 4 0 0 1 2.8-3.8z',
  bolt: 'M13 3.5 5.5 13.5h5.5l-1 7 7.5-10H12z',
  moneyin: 'M3.5 7h17v11h-17zM12 15a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6.5 12.5h.01M17.5 12.5h.01M12 2v2.5',
  moneyout: 'M3.5 6h17v11h-17zM12 14a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6.5 11.5h.01M17.5 11.5h.01M12 19.5V22',
  scales: 'M12 4v16M7.5 20h9M5 7h14M5 7l-2.5 6.5h5zM19 7l-2.5 6.5h5z',
  chart: 'M4 20h16M6.5 20v-7M11 20V6M15.5 20V10M19.5 20v-4.5',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', x: 'M6 6l12 12M18 6 6 18', search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3 20 20',
  down: 'M6.5 9.5 12 15l5.5-5.5', right: 'M9.5 6.5 15 12l-5.5 5.5', left: 'M14.5 6.5 9 12l5.5 5.5', up: 'M6.5 14.5 12 9l5.5 5.5',
  menu: 'M4 7h16M4 12h16M4 17h16', more: 'M6 12h.01M12 12h.01M18 12h.01',
  print: 'M7 8.5V4h10v4.5M7 17H4V8.5h16V17h-3M7 14h10v6H7z', download: 'M12 4v11M7.5 10.8 12 15.2l4.5-4.4M4.5 19.5h15', upload: 'M12 15.5v-11M7.5 8.8 12 4.3l4.5 4.5M4.5 19.5h15',
  copy: 'M8.5 8.5H20V20H8.5zM15.5 8.5V4H4v11.5h4.5', history: 'M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5M12 7.5V12l3 2', chain: 'M5 5h5v5H5zM14 14h5v5h-5zM7.5 10v6.5H14',
  eye: 'M2.8 12C5 8 8.2 6 12 6s7 2 9.2 6c-2.2 4-5.4 6-9.2 6s-7-2-9.2-6zM12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4', moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z',
  out: 'M10 4H5v16h5M14.5 8l4 4-4 4M18.5 12H9.5', refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4v5h-5', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  edit: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3', filter: 'M4 6h16M7 12h10M10 18h4', warn: 'M12 4 3 19.5h18zM12 10v4.5M12 17h.01', info: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 11v5.5M12 8h.01', ok: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM8.3 12.2l2.6 2.6 4.8-5',
  tick: 'M5 12.5l4.5 4.5L19 7.5', phone: 'M7 4h3l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 5 6a2 2 0 0 1 2-2z', table: 'M4 5h16v14H4zM4 10h16M10 5v14', open: 'M9 6H5v13h13v-4M13 5h6v6M19 5l-8 8',
  excel: 'M5 4h14v16H5zM9 9l6 6M15 9l-6 6', db: 'M12 9c4 0 7-1.1 7-2.5S16 4 12 4 5 5.1 5 6.5 8 9 12 9zM5 6.5v11C5 18.9 8 20 12 20s7-1.1 7-2.5v-11M5 12c0 1.4 3 2.5 7 2.5s7-1.1 7-2.5', dot: 'M12 12h.01', star: 'M12 4.5l2.3 4.8 5.2.7-3.8 3.6.9 5.2L12 16.3l-4.6 2.5.9-5.2L4.5 10l5.2-.7z',
  posted: 'M6 3.5h8.5L19 8v12.5H6zM9 13.2l2.4 2.4 4.3-4.6', draft: 'M6 3.5h8.5L19 8v12.5H6z', deleted: 'M6 3.5h8.5L19 8v12.5H6zM9.5 11l6 6M15.5 11l-6 6', spark: 'M12 4v4M12 16v4M4 12h4M16 12h4M7 7l2 2M15 15l2 2M17 7l-2 2M9 15l-2 2', grip: 'M9 7h.01M15 7h.01M9 12h.01M15 12h.01M9 17h.01M15 17h.01',
};
export function icon(name, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i ' + cls); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', I[name] || I.dot); s.append(p); return s;
}
export const btn = (label, onclick, { ic, cls = '', title, ...p } = {}) => h('button', { type: 'button', class: 'btn ' + cls, onclick, title: title || (label ? null : ''), 'aria-label': label ? null : title, ...p }, ic && icon(ic), label && h('span', label));
export const chip = (label, tone = '') => h('span', { class: 'chip ' + (tone || '') }, label);
export const empty = (text, ...more) => h('div.empty', mark('pale'), h('p', text), more);
export const spinner = () => h('div.spin', { role: 'status', 'aria-label': 'Загружаю' }, mark());

// ————— сообщения внизу экрана —————
let tray;
export function toast(text, tone = 'ok', { action, onaction, ms } = {}) {
  tray ??= document.body.appendChild(h('div.tray', { role: 'status', 'aria-live': 'polite' }));
  if (document.querySelector('dialog[open]')) [...document.querySelectorAll('dialog[open]')].at(-1).append(tray); else if (tray.parentNode !== document.body) document.body.append(tray);
  const t = h('div', { class: 'toast ' + tone }, icon(tone === 'ok' ? 'ok' : tone === 'bad' ? 'warn' : 'info'), h('span', text), action && h('button.link', { type: 'button', onclick: () => { kill(); onaction(); } }, action), h('button.tx', { type: 'button', 'aria-label': 'Закрыть', onclick: () => kill() }, icon('x')));
  const kill = () => { clearTimeout(tm); t.remove(); }; const tm = setTimeout(kill, ms || (tone === 'bad' ? 9000 : action ? 7000 : 3200));
  tray.append(t); while (tray.children.length > 4) tray.firstChild.remove(); return kill;
}
export const oops = e => { if (e?.silent) return; if (!e?.user) console.error(e); toast(e?.message || 'Что-то пошло не так', 'bad'); };

// ————— окна —————
/** Окно с кнопками. Возвращает то, что вернула кнопка (или null, если закрыли). */
export function dialog({ title, body, buttons = [], cls = '', onopen, sticky }) {
  return new Promise(done => {
    const d = h('dialog', { class: 'dlg ' + cls, 'aria-label': title }), foot = h('footer'); let res = null, busy = false;
    const close = v => { res = v; d.close(); };
    for (const b of buttons) foot.append(btn(b.label, async ev => {
      if (busy) return; if (!b.run) return close(b.value ?? null);
      busy = true; ev.currentTarget.disabled = true; const t = ev.currentTarget;
      try { const v = await b.run(close); if (v !== undefined) close(v); } catch (e) { oops(e); } finally { busy = false; t.disabled = false; }
    }, { ic: b.ic, cls: b.danger ? 'danger' : b.main ? 'main' : '', ...(b.main ? { data: { main: 1 } } : {}) }));
    add(d, [h('header', h('h2', title), h('button.x', { type: 'button', 'aria-label': 'Закрыть', onclick: () => close(null) }, icon('x'))), h('div.dlg-body', body), buttons.length ? foot : null]);
    d.addEventListener('close', () => { if (tray && d.contains(tray)) document.body.append(tray); d.remove(); done(res); });
    if (!sticky) d.addEventListener('pointerdown', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(null); } });
    d.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.tagName === 'INPUT' && !e.defaultPrevented) { e.preventDefault(); $('[data-main]', d)?.click(); } });
    document.body.append(d); d.showModal(); onopen?.(d, close);
  });
}
export const ask = (title, text, yes = 'Да', { danger, no = 'Отмена' } = {}) => dialog({ title, body: h('p', text), buttons: [{ label: no }, { label: yes, main: !danger, danger, value: true }] });

/** Выполнить команду; если программа сомневается (долг, нет номера машины) — показать почему и, если человек разрешит, повторить. */
export async function insist(fn) { try { return await fn(); } catch (e) { if (!e.canForce) throw e; return await ask('Нужно ваше решение', e.message, 'Разрешить и продолжить') ? fn(true) : null; } }

// ————— всплывающие списки —————
let pop = null;
export function closePop() { pop?.kill(); }
export function popup(anchor, el, { width, onclose, align = 'left', beside } = {}) {
  closePop(); el.classList.add('pop'); const host = anchor.closest('dialog') || document.body; host.append(el);
  const place = () => {
    const a = anchor.getBoundingClientRect(), W = document.documentElement.clientWidth, H = window.innerHeight, w = Math.min(width || Math.max(a.width, 200), W - 16);
    el.style.minWidth = w + 'px'; el.style.maxWidth = Math.min(W - 16, Math.max(w, 460)) + 'px';
    if (beside) { el.style.maxHeight = H - 16 + 'px'; el.style.left = a.right + 6 + 'px'; el.style.top = Math.max(8, Math.min(a.top, H - Math.min(el.scrollHeight + 2, H - 16) - 8)) + 'px'; return; }
    const b = el.getBoundingClientRect(), below = H - a.bottom - 12, above = a.top - 12, up = b.height > below && above > below; el.style.maxHeight = Math.max(140, Math.min(up ? above : below, 460)) + 'px';
    const hh = Math.min(el.scrollHeight + 2, Math.max(140, Math.min(up ? above : below, 460)));
    el.style.top = (up ? Math.max(8, a.top - hh - 4) : a.bottom + 4) + 'px'; el.style.left = Math.max(8, Math.min(align === 'right' ? a.right - b.width : a.left, W - b.width - 8)) + 'px';
  };
  const away = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) self.kill(); }, esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); self.kill(); anchor.focus?.(); } }, move = e => { if (!el.contains(e.target)) place(); };
  const self = { place, kill() { if (pop === self) pop = null; el.remove(); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc, true); window.removeEventListener('scroll', move, true); window.removeEventListener('resize', place); onclose?.(); } };
  document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', esc, true); window.addEventListener('scroll', move, true); window.addEventListener('resize', place);
  pop = self; place(); return self;
}
/** Меню: [{label, ic, sub, run, danger, off} | '-' | {head}] */
export function menu(anchor, items, opt) {
  if (pop?.anchor === anchor) return closePop();
  const list = items.filter(Boolean), el = h('div.menu', { role: 'menu' }, list.map(x => x === '-' ? h('hr') : x.head ? h('div.mhead', x.head) : h('button', { type: 'button', role: 'menuitem', class: x.danger ? 'danger' : '', disabled: !!x.off, onclick: () => { closePop(); x.run(); } }, icon(x.ic || 'dot', x.ic ? '' : 'none'), h('span', x.label, x.sub && h('small', x.sub)), x.on && icon('tick', 'on'))));
  el.addEventListener('keydown', e => { const b = $$('button:not(:disabled)', el), i = b.indexOf(document.activeElement); if (e.key === 'ArrowDown') { e.preventDefault(); b[(i + 1) % b.length]?.focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); b[(i - 1 + b.length) % b.length]?.focus(); } });
  anchor.setAttribute('aria-expanded', 'true'); const p = popup(anchor, el, { align: 'right', ...opt, onclose: () => anchor.setAttribute('aria-expanded', 'false') }); p.anchor = anchor; $('button:not(:disabled)', el)?.focus({ preventScroll: true }); return p;
}
/** Поле с подписью для окон. */
export const field = (label, control, { hint, req, wide } = {}) => h('label', { class: 'fld' + (wide ? ' wide' : '') }, h('span.lbl', label, req && h('b.req', '*')), control, hint && h('small.hint', hint));
