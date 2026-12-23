// Каркас программы: меню разделов, вкладки, поиск, адреса страниц.
import { h, icon, put, btn, menu, toast, oops, $, $$, local, later, spinner, dialog, ask, popup, closePop } from './dom.js';
import { S, T, call, on, emit, boot } from './api.js';
import { KINDS } from '../core/schema.js';
import { can, canReport, isBoss, baseOf, ROLES } from '../core/rights.js';
import { CUBES, allowed } from '../core/cube.js';
import { REPORTS } from '../core/reports.js';
import { count, norm } from '../core/util.js';
import { BRAND, logo, mark } from './brand.js';

// ————— меню: раздел → страницы. l — список, r — отчёт, w — рабочее место, s — служебная —————
export const WORK = { funnel: ['Воронка продаж', 'funnel', 'deal'], ship: ['Доска отгрузок', 'truck', 'shipment'], plan: ['План и автоклавы', 'calendar', 'plan'], supply: ['Что закупить', 'cart', 'purchase'], bank: ['Выписка банка', 'bank', 'payin', 'p'], pays: ['Реестр платежей', 'moneyout', 'payout'], sale: ['Быстрая продажа', 'bolt', 'order', 'w'], close: ['Закрытие месяца', 'lock', 'opening', 'p'] };
export const ADMIN = { roles: ['Роли и права', 'key', isBoss], import: ['Загрузка из Excel', 'excel', u => can(u, 'partner', 'w') || can(u, 'item', 'w')], fields: ['Свои поля', 'edit', isBoss], log: ['Журнал действий', 'history', isBoss], dupes: ['Объединение дублей', 'people', u => isBoss(u) || baseOf(u) === 'accountant'], backup: ['Резервные копии', 'db', u => u.role === 'admin' && S.mode === 'server'], help: ['Как пользоваться', 'info', () => true] };
export const MENU = [
  ['Главное', 'home', ['home', 'l-task', 'c-new', 'r-top10']],
  ['Продажи', 'order', ['w-funnel', 'w-sale', 'l-deal', 'l-order', 'l-partner', 'l-contract', 'l-price', 'l-claim', 'r-debts', 'r-recon', 'r-sales', 'r-portfolio', 'r-funnel', 'r-clients', 'r-abc', 'r-planfact', 'r-claims']],
  ['Склад и отгрузка', 'truck', ['w-ship', 'l-shipment', 'r-stock', 'r-stale', 'r-moves', 'l-return', 'l-palret', 'r-pallets', 'r-trips', 'l-inventory', 'l-transfer', 'l-writeoff', 'l-vehicle', 'l-warehouse']],
  ['Производство', 'factory', ['w-plan', 'l-plan', 'l-batch', 'l-load', 'l-output', 'l-lab', 'l-downtime', 'l-repair', 'l-meter', 'r-output', 'r-lots', 'r-quality', 'r-materials', 'r-autoclaves', 'r-energy', 'r-cost', 'l-recipe', 'l-equipment']],
  ['Снабжение', 'cart', ['w-supply', 'l-purchase', 'l-receipt', 'r-suppliers']],
  ['Деньги', 'moneyin', ['w-pays', 'w-bank', 'l-payin', 'l-payout', 'l-cashmove', 'l-advrep', 'l-offset', 'r-cash', 'r-payplan', 'r-advances', 'l-account', 'l-article']],
  ['Зарплата и кадры', 'person', ['l-salary', 'l-tabel', 'r-payroll', 'l-employee']],
  ['Учёт и прибыль', 'scales', ['w-close', 'r-check', 'r-pnl', 'r-budget', 'l-budget', 'r-balance', 'r-vat', 'r-tb', 'r-entries', 'l-asset', 'l-opening']],
  ['Настройки', 'gear', ['d-org-main', 'l-user', 's-roles', 'l-item', 's-import', 's-dupes', 's-fields', 's-log', 's-backup', 's-help']],
];
export function pageInfo(route) {
  const [t, name] = route.split('-');
  if (route === 'home') return { label: 'Рабочий стол', ic: 'home', ok: true };
  if (t === 'l') return { label: KINDS[name]?.many, ic: KINDS[name]?.icon, ok: can(S.user, name) };
  if (t === 'c') return { label: route === 'c-new' ? 'Конструктор отчётов' : names()[route] || 'Мой отчёт', ic: 'chart', ok: Object.keys(CUBES).some(k => allowed(S.user, k)) };
  if (t === 'r') return { label: REPORTS[name]?.title, ic: 'chart', ok: canReport(S.user, name) };
  if (t === 'w') { const x = WORK[name]; return { label: x?.[0], ic: x?.[1], ok: x && can(S.user, x[2], x[3] || 'r') }; }
  if (t === 's') { const x = ADMIN[name]; return { label: x?.[0], ic: x?.[1], ok: x && x[2](S.user) }; }
  if (route === 'd-org-main') return { label: 'Настройки завода', ic: 'gear', ok: isBoss(S.user) };
  if (t === 'd' || t === 'n') return { label: KINDS[name]?.one, ic: KINDS[name]?.icon, ok: can(S.user, name, t === 'n' ? 'w' : 'r') };
  return { label: route, ic: 'dot', ok: true };
}
const CREATE = ['deal', 'order', 'shipment', 'payin', 'payout', 'batch', 'load', 'output', 'receipt', 'purchase', 'lab', 'palret', 'claim', 'advrep', 'task', 'partner'];

// ————— вкладки —————
export const tabs = []; let cur = null, views = {}, root, bar, main, side, bell, star;
export const setViews = (v, b) => { views = v; ringer = b; }; let ring = null, ringer = null;
const parse = route => { const m = /^([a-z]+)(?:-([a-z0-9]+))?(?:-(.+))?$/i.exec(route) || []; return { type: m[1] || 'home', name: m[2], id: m[3] }; };
const MAX = 14;

/** Открыть страницу: адрес + данные, которые не поместились в адрес (фильтр, основание). */
export function go(route, opts) {
  route = route || 'home'; let t = tabs.find(x => x.route === route);
  if (t && opts && t.reopen) t.reopen(opts);
  if (!t) t = add(route, opts); show(t); return t;
}
/** Ссылка из отчёта или рабочего стола: {kind,id} | {list,where} | {report,params} | {work}. */
export function open(x) {
  if (!x) return; if (x.kind === 'close') return go('r-entries', { params: { from: x.id + '-01', to: x.id + '-31' } });
  if (x.page) return go(x.page, x.spec ? { spec: x.spec } : undefined); if (x.kind) { if (!can(S.user, x.kind)) return toast('Нет доступа к этому документу', 'info'); return go(`d-${x.kind}-${x.id}`, x.sub ? { sub: x.sub } : undefined); }
  if (x.list) return go('l-' + x.list, { where: x.where, from: x.from, to: x.to, all: true }); if (x.report) return go('r-' + x.report, { params: x.params || {} }); if (x.work) return go('w-' + x.work);
}
let seq = 0;
/** Новый документ: base — «на основании», copy — копия, preset — заполненные поля. */
export const create = (kind, opts = {}) => go(`n-${kind}-${Date.now().toString(36)}${seq++}`, opts);

function add(route, opts = {}, lazy) {
  const p = parse(route), info = pageInfo(route), card = p.type === 'd' || p.type === 'n', el = h('section.view', { hidden: true, 'aria-label': info.label });
  const t = { route, ...p, opts, el, title: names()[route] || (card ? KINDS[p.name]?.one : info.label) || '…', ic: card ? KINDS[p.name]?.icon : info.ic, dirty: false, stale: false, used: 0, scroll: 0, keys: {} };
  t.setTitle = (title, ic) => { t.title = title; if (ic) t.ic = ic; if (t.type === 'd' || t.type === 'c') keepTitle(t.route, title); paint(); }; t.setDirty = d => { if (t.dirty !== !!d) { t.dirty = !!d; paint(); } keep(); };
  /** Новый документ записан — вкладка получает постоянный адрес. */
  t.rename = r => { const old = tabs.find(x => x.route === r && x !== t); if (old) drop(old); t.route = r; Object.assign(t, parse(r)); if (cur === t) history.replaceState(null, '', '#' + r); save(); };
  /** Содержимое. Вкладки, оставшиеся с прошлого раза, загружаются, только когда на них перейдут. */
  t.load = () => {
    t.load = null; put(el, spinner()); const v = views[t.type];
    Promise.resolve().then(() => v ? v(t) : put(el, h('div.empty', h('p', 'Такой страницы нет')))).catch(e => { oops(e); put(el, h('div.empty', h('p', e.message), btn('Закрыть вкладку', () => close(t, true)))); });
  };
  tabs.push(t); main.append(el); if (!lazy) t.load();
  const free = tabs.filter(x => x !== t && !x.dirty && x.route !== 'home').sort((a, b) => a.used - b.used); if (tabs.length > MAX && free[0]) drop(free[0]);
  return t;
}
/** Раздел меню, к которому относится страница: у документа — его список. */
const nearest = t => (t.type === 'd' || t.type === 'n') && t.route !== 'd-org-main' ? 'l-' + t.name : t.type === 'c' ? 'c-new' : t.route;
function show(t) {
  closePop(); if (cur && cur !== t) { cur.scroll = main.scrollTop; cur.el.hidden = true; } const same = cur === t; cur = t; t.used = ++seq; t.el.hidden = false; t.load?.(); if (!same) main.scrollTop = t.scroll;
  if (location.hash.slice(1) !== t.route) history.pushState(null, '', '#' + t.route);
  if (!same) { const near = nearest(t), d = $$('.side details:not(.favs) a[data-r]').find(a => a.dataset.r === near)?.closest('details'); if (d && !favOf(t.route)) d.open = true; }
  if (t.type === 'd' && t.route !== 'd-org-main') { const k = 'recent-' + S.user.id; local.set(k, [t.route, ...(local.get(k) || []).filter(r => r !== t.route)].slice(0, 20)); }
  document.title = t.title + ' — ' + BRAND; document.body.classList.remove('nav'); if (t.stale) { t.stale = false; t.refresh?.(); } t.onshow?.(); paint(); save();
}
export async function close(t = cur, force) {
  if (!force && t.dirty) { const r = await dialog({ title: 'Сохранить изменения?', body: h('p', `«${t.title}» изменён, но не записан.`), buttons: [{ label: 'Не сохранять', value: 'no' }, { label: 'Записать', main: true, value: 'yes' }] }); if (!r) return false; if (r === 'yes' && !(await t.keys.save?.())) return false; }
  const i = tabs.indexOf(t); drop(t); if (cur === t) { cur = null; const n = tabs.slice().sort((a, b) => b.used - a.used)[0]; n ? show(n) : go('home'); } else paint(); return i >= 0;
}
function drop(t) { const i = tabs.indexOf(t); if (i >= 0) tabs.splice(i, 1); t.ondrop?.(); t.el.remove(); save(); keep(); }
export const current = () => cur;
const save = later(() => local.set('tabs', { user: S.user?.id, cur: cur?.route, list: tabs.filter(t => t.type !== 'n').map(t => t.route) }), 200);

// ————— незаписанное: переживает обновление страницы, сбой браузера и новый вход —————
export const drafts = () => tabs.filter(t => t.dirty && t.draft).map(t => ({ route: t.route, opts: { ...t.opts, draft: undefined }, draft: t.draft() }));
export const keep = later(() => { if (!root) return; const list = drafts(); local.set('draft-' + S.user.id, list.length ? list : null); }, 700);
/** Вернуть незаписанное на экран. Вкладки, которые человек уже правит, не трогаем. */
export function restore(list, now) {
  const back = (list || []).filter(x => pageInfo(x.route).ok && !tabs.some(t => t.dirty && t.route === x.route)); if (!root || !back.length) return;
  for (const x of back) { const old = tabs.find(t => t.route === x.route), on = old && old === cur; if (old) { drop(old); if (on) cur = null; } const t = add(x.route, { ...x.opts, draft: x.draft }); t.dirty = true; t.draft = () => x.draft; if (on || x.route === now) show(t); }
  toast(back.length > 1 ? `Вернули незаписанное: ${count(back.length, 'документ', 'документа', 'документов')}` : 'Вернули документ, который вы не успели записать', 'info'); paint();
}
/** Перед выходом: по каждому незаписанному документу спросить, что с ним делать. */
export async function closeAll() { for (const t of tabs.filter(t => t.dirty)) { show(t); if (!(await close(t))) return false; } keep.now(); return true; }
/** Данные начинаются заново: незаписанное от прежних не нужно. */
export function forget() { for (const t of tabs) t.dirty = false; for (const k of ['tabs', ...local.keys('draft-')]) local.set(k, null); }

function paint() {
  if (!bar) return;
  put(bar, tabs.map(t => h('div', { class: 'tab' + (t === cur ? ' on' : ''), onauxclick: e => { if (e.button === 1) { e.preventDefault(); close(t); } } }, h('a', { href: '#' + t.route, 'aria-current': t === cur ? 'page' : null, title: t.title, onclick: e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); show(t); } }, icon(t.ic || 'dot'), h('span', t.title), t.dirty && h('b.dirty', { title: 'Есть несохранённые изменения' })), t.route !== 'home' && h('button', { type: 'button', 'aria-label': 'Закрыть вкладку ' + t.title, onclick: () => close(t) }, icon('x')))));
  $('.tab.on', bar)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const c = $('.crumb', root); if (c) put(c, cur?.route !== 'home' && h('button', { type: 'button', 'aria-label': 'Назад', onclick: () => close() }, icon('left')), h('strong', cur?.title || ''));
  const near = cur && nearest(cur), fav = cur && favOf(cur.route); for (const a of $$('.side a[data-r]')) { const mine = !fav || !!a.closest('.favs'); a.classList.toggle('on', mine && a.dataset.r === cur?.route); a.classList.toggle('near', mine && a.dataset.r === near && near !== cur.route); }
  for (const d of $$('.side details')) d.classList.toggle('has', !!$('a.on, a.near', d));
  if (star) { const may = cur && canFav(cur.route); star.classList.toggle('on', !!fav); star.disabled = !may; star.title = fav ? 'Убрать страницу из избранного' : 'Добавить страницу в избранное'; star.setAttribute('aria-label', star.title); star.setAttribute('aria-pressed', String(!!fav)); }
  document.title = (cur?.title || '') + ' — ' + BRAND;
}

// ————— боковое меню —————
const KEEP = ['l-user', 'l-article', 'l-account', 'l-warehouse', 'l-employee', 'l-recipe', 'l-equipment', 'l-budget'];
const inMenu = r => pageInfo(r).ok && pageInfo(r).label && (!KEEP.includes(r) || can(S.user, r.slice(2), 'w'));
const slim = () => local.get('slim', false) && matchMedia('(min-width:901px)').matches;
function drawSide() {
  const openSec = local.get('sec', 'Главное'), org = S.org?.short || S.org?.name || '', plain = s => norm(s).replace(/[^a-zа-я0-9]/g, '').replace(/^(тоо|ип|ао)/, '');
  const link = ([r, x]) => h('a', { href: '#' + r, data: { r }, onclick: e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); go(r); } }, h('span', x.label));
  // узкое меню: раздел открывается списком сбоку
  const sec = (name, ic, docs, reps, cls, open) => {
    const sum = h('summary', icon(ic), h('span', name), icon('down', 'chev')), item = ([r, x]) => ({ label: x.label, ic: x.ic, on: cur?.route === r, run: () => go(r) });
    sum.addEventListener('click', e => { if (!slim()) return; e.preventDefault(); menu(sum, [{ head: name }, ...docs.map(item), docs.length && reps.length ? '-' : null, ...reps.map(item)], { beside: true, width: 250 }); });
    return h('details', { class: ('sec ' + cls).trim(), open, title: slim() ? name : null }, sum, h('div', docs.map(link), reps.length > 0 && [docs.length > 1 && reps.length > 1 && h('small.cap', 'Отчёты'), reps.map(link)]));
  };
  const favs = (S.user.favs || []).map(x => [x.r, pageInfo(x.r), x.t]).filter(x => x[1].ok).map(([r, x, t]) => [r, /^[dc]-/.test(r) && r !== 'd-org-main' && r !== 'c-new' ? { ...x, label: names()[r] || t || x.label } : x]);
  const own = favs.length ? sec('Избранное', 'star', favs, [], 'favs', local.get('favs', true)) : null; own?.addEventListener('toggle', () => local.set('favs', own.open));
  const fold = h('button.fold', { type: 'button', onclick: () => { local.set('slim', !local.get('slim', false)); drawSide(); paint(); } });
  put(side, h('a.brand', { href: '#home', title: 'Рабочий стол', onclick: e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); go('home'); } }, logo(), mark(), org && plain(org) !== plain(BRAND) && h('small', org)),
    h('nav', { 'aria-label': 'Разделы' }, own, MENU.map(([name, ic, list]) => {
      const ok = list.filter(inMenu).map(r => [r, pageInfo(r)]); if (!ok.length) return null;
      const d = sec(name, ic, ok.filter(x => x[0][0] !== 'r'), ok.filter(x => x[0][0] === 'r'), '', name === openSec);
      d.addEventListener('toggle', () => { if (d.open) { local.set('sec', name); for (const x of $$('details.sec:not(.favs)', side)) if (x !== d) x.open = false; } }); return d;
    })), fold);
  const on = local.get('slim', false); root?.classList.toggle('slim', on); put(fold, icon(on ? 'right' : 'left'), h('span', 'Свернуть меню')); fold.title = on ? 'Развернуть меню' : ''; fold.setAttribute('aria-label', on ? 'Развернуть меню' : 'Свернуть меню');
}

// ————— избранное: страницы, которые нужны каждый день. Хранится у пользователя, одинаково на любом компьютере —————
const favOf = r => (S.user?.favs || []).find(x => x.r === r), canFav = r => /^[lrwsdc]-/.test(r) && !r.startsWith('n-');
async function favourite(t = cur) {
  if (!t || !canFav(t.route)) return; const on = !favOf(t.route);
  try { S.user.favs = (await call('fav', { route: t.route, title: t.title, on })).favs; drawSide(); paint(); toast(on ? `«${t.title}» теперь в избранном — первая строка меню` : 'Убрали из избранного', 'info'); } catch (e) { oops(e); }
}

// ————— поиск по всей программе —————
function palette() {
  let rows = [], i = 0, n = 0; const inp = h('input.inp', { type: 'search', placeholder: 'Клиент, номер документа, БИН, телефон, раздел…', 'aria-label': 'Поиск', autocomplete: 'off' }), out = h('div.found');
  const pages = MENU.flatMap(m => m[2]).map(r => ({ r, ...pageInfo(r) })).filter(x => x.ok && x.label);
  const last = (local.get('recent-' + S.user.id) || []).filter(r => r !== cur?.route && pageInfo(r).ok && names()[r]).slice(0, 10).map(r => ({ r, name: names()[r], ic: pageInfo(r).ic, sub: pageInfo(r).label })); rows = last;
  const draw = () => put(out, rows === last && last.length > 0 && h('p.cap', 'Недавно открывали'), rows.map((x, k) => h('button', { type: 'button', class: k === i ? 'cur' : '', onclick: () => run(x) }, icon(x.ic || KINDS[x.kind]?.icon), h('span', x.name || x.label, h('small', x.r ? x.sub || 'Раздел' : [KINDS[x.kind].one, x.sub].filter(Boolean).join(' · '))))), !rows.length && h('p.none', inp.value.trim().length > 1 ? 'Ничего не нашлось' : 'Введите хотя бы две буквы или цифры'));
  let shut; const run = x => { shut(null); x.r ? go(x.r) : open(x); };
  const look = later(async () => { const q = inp.value.trim().toLowerCase(), my = ++n; if (!q) { rows = last; i = 0; return draw(); } const menuHits = pages.filter(p => q && p.label.toLowerCase().includes(q)).slice(0, 5); let r = []; if (q.length > 1) try { r = (await call('search', { q })).rows; } catch (e) { oops(e); } if (my !== n) return; rows = [...menuHits, ...r]; i = 0; draw(); }, 160);
  inp.addEventListener('input', look); inp.addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % (rows.length || 1); draw(); $('.cur', out)?.scrollIntoView({ block: 'nearest' }); } if (e.key === 'Enter') { e.preventDefault(); if (rows[i]) run(rows[i]); } });
  draw(); dialog({ title: 'Поиск', cls: 'palette', body: [inp, out], onopen: (d, c) => { shut = c; inp.focus(); } });
}

// ————— тема —————
export function theme(set) { if (set !== undefined) local.set('theme', set); const t = local.get('theme'); if (t) document.documentElement.dataset.theme = t; else if (set === null) delete document.documentElement.dataset.theme; return t; }

export function mount(host, actions) {
  side = h('aside.side'); bar = h('div.tabs', { role: 'navigation', 'aria-label': 'Открытые вкладки' }); main = h('main.main', { id: 'main', tabindex: -1 }); bell = h('span.net', { hidden: true }, 'Нет связи с сервером');
  star = h('button.icon.star', { type: 'button', onclick: () => favourite() }, icon('star'));
  const plus = btn('Создать', () => menu(plus, CREATE.filter(k => can(S.user, k, 'w')).map(k => ({ label: KINDS[k].one, ic: KINDS[k].icon, run: () => create(k) }))), { ic: 'plus', cls: 'dark', title: 'Создать документ' });
  const who = h('button.who', { type: 'button', 'aria-haspopup': 'menu', onclick: () => menu(who, userMenu(actions)) }, h('span.ava', { 'aria-hidden': 'true' }, (S.user.name.match(/[a-zа-яёәғқңөұүһі]+/gi) || ['•']).slice(0, 2).map(x => x[0]).join('').toUpperCase()), h('span', h('b', S.user.name), h('small', ROLES[S.user.role]?.name)));
  ring = ringer?.(); root = h('div.app', side, h('div.shade', { onclick: () => document.body.classList.remove('nav') }), h('div.work', h('header.top', h('button.icon.burger', { type: 'button', 'aria-label': 'Меню', onclick: () => document.body.classList.toggle('nav') }, icon('menu')), h('div.crumb'), h('button.search', { type: 'button', onclick: palette }, icon('search'), h('span', 'Поиск: клиент, номер, БИН'), h('kbd', 'Ctrl K')), star, bell, S.mode === 'demo' && h('span.demo', 'Демо: вымышленный завод'), plus, ring.el, who), bar, main));
  put(host, root); drawSide();
  const kept = local.get('tabs')?.user === S.user.id ? local.get('tabs') : null, want = location.hash.slice(1), may = r => r && !r.startsWith('n-') && pageInfo(r).ok;
  add('home', {}, true); for (const r of kept?.list || []) if (r !== 'home' && may(r)) add(r, {}, true);
  restore(local.get('draft-' + S.user.id)); const has = r => r && tabs.some(t => t.route === r);
  go(has(want) || may(want) ? want : has(kept?.cur) || may(kept?.cur) ? kept.cur : 'home');
}
const names = () => local.get('titles', {});
export const keepTitle = (route, title) => { const n = names(); n[route] = title; const k = Object.keys(n); if (k.length > 60) delete n[k[0]]; local.set('titles', n); };

function userMenu(a) {
  const t = theme();
  return [{ head: ROLES[S.user.role]?.about }, cur && canFav(cur.route) && matchMedia('(max-width:640px)').matches && { label: favOf(cur.route) ? 'Убрать страницу из избранного' : 'Добавить страницу в избранное', ic: 'star', run: () => favourite() }, a.password && { label: 'Сменить пароль', ic: 'lock', run: a.password }, ...(a.roles?.() || []), '-',
    { label: 'Светлая тема', ic: 'sun', on: t === 'light', run: () => theme('light') }, { label: 'Тёмная тема', ic: 'moon', on: t === 'dark', run: () => theme('dark') }, { label: 'Как в системе', ic: 'gear', on: !t, run: () => theme(null) }, '-',
    { label: 'Как пользоваться', ic: 'info', run: () => go('s-help') }, a.reset && { label: 'Вернуть демо к началу', ic: 'refresh', run: a.reset }, a.logout && { label: 'Выйти', ic: 'out', run: a.logout }];
}

// ————— клавиши и события —————
addEventListener('popstate', () => { const r = location.hash.slice(1) || 'home'; if (cur && cur.route !== r && root) go(r); });
addEventListener('hashchange', () => { const r = location.hash.slice(1) || 'home'; if (cur && cur.route !== r && root) go(r); });
addEventListener('beforeunload', e => { if (S.mode !== 'demo' && tabs.some(t => t.dirty)) e.preventDefault(); });
addEventListener('pagehide', () => keep.now());
addEventListener('keydown', e => {
  if (!root || document.querySelector('dialog[open]')) return; const c = e.ctrlKey || e.metaKey, k = e.code;
  if (c && k === 'KeyK') { e.preventDefault(); palette(); }
  else if (c && k === 'KeyS') { e.preventDefault(); document.activeElement?.blur?.(); cur?.keys.save?.(); }
  else if (c && e.key === 'Enter') { e.preventDefault(); document.activeElement?.blur?.(); cur?.keys.post?.(); }
  else if (e.altKey && k === 'KeyW') { e.preventDefault(); close(); }
});
const fresh = later(() => { for (const t of tabs) if (t.refresh) { if (t === cur) t.refresh('live'); else t.stale = true; } }, 350);
on('change', c => { for (const t of tabs) t.onchange?.(c); if (c.kind === 'note' || c.kind === '*') { if (c.kind === '*' || c.to?.includes(S.user?.id)) ring?.load(c.kind === 'note'); } if (c.kind !== 'note' && c.kind !== 'file') fresh(); }); on('look', () => { if (!side) return; drawSide(); for (const t of tabs.filter(t => !t.dirty && !pageInfo(t.route).ok)) close(t, true); }); // права урезали — открытые страницы закрываются
on('online', ok => { if (bell) bell.hidden = ok; });
export const unmount = () => { keep.now(); for (const t of tabs.splice(0)) { t.ondrop?.(); t.el.remove(); } cur = root = bar = ring = null; };
