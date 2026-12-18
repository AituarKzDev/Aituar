// Запуск: общая база команды (в Claude) или этот браузер, маршруты, отрисовка, поиск и события.
let RENDER_PENDING = false, RAF = 0, LAST_HOUR = new Date().getHours();

function parseHash() {
  const h = decodeURIComponent(location.hash.replace(/^#/, '')) || 'home';
  const m = h.match(/^(deal|client)-(.+)$/);
  if (m) return { page: m[1], id: m[2], nav: m[1] === 'deal' ? 'deals' : 'clients' };
  return VIEWS[h] ? { page: h, nav: h } : { page: 'home', nav: 'home' };
}
function navigate(hash) { if (location.hash === hash) render(); else location.hash = hash; }
const pageTitle = (r) => {
  if (r.page === 'deal') { const o = order(r.id); return o ? o.num : 'Сделка'; }
  if (r.page === 'client') { const c = client(r.id); return c ? c.name : 'Клиент'; }
  for (const g of NAV) for (const [id, label] of g.items) if (id === r.page) return label;
  return 'Главная';
};

function sideHtml(active) {
  let counts = {};
  try { counts = navCounts(); } catch (e) { counts = {}; }
  return `<a class="brand" href="#home"><span class="logo">${icon('factory')}</span><span><b>ЗаводПульт</b><small>${esc(S.settings.company)}</small></span></a>
    <nav aria-label="Разделы">${NAV.map((g) => `<div class="ln${g.line ? ' ' + g.line : ''}">${g.group ? `<div class="ng">${g.group}</div>` : ''}${g.items.map(([id, label, ic]) => `<a href="#${id}" class="ni${id === active ? ' on' : ''}"${id === active ? ' aria-current="page"' : ''}>${icon(ic)}<span>${label}</span>${counts[id] ? `<span class="count" aria-label="${counts[id]} требуют внимания">${counts[id]}</span>` : ''}</a>`).join('')}</div>`).join('')}</nav>
    <div class="side-foot" id="sync"></div>`;
}

function renderSync() {
  const el = document.getElementById('sync');
  if (!el) return;
  const map = { local: [Store.guest ? 'Демо-копия' : 'Данные в этом браузере', 'loc'], ok: ['Все изменения сохранены', 'ok'], saving: [`Сохраняю… ${pendingWrites() || ''}`, 'busy'], readonly: ['Только просмотр', 'loc'], error: ['Нет связи с базой', 'err'], boot: ['Загрузка…', 'busy'] };
  const [t, cls] = map[Store.sync] || map.ok;
  el.className = 'side-foot sync ' + cls;
  el.innerHTML = `<span class="dot" aria-hidden="true"></span><span>${esc(t)}${Store.meName ? `<small>${esc(Store.meName)}${Store.mode === 'db' ? (Store.canAdmin ? ' · администратор' : Store.canWrite ? ' · участник' : ' · просмотр') : ''}</small>` : ''}</span>`;
  const u = document.getElementById('undo-btn');
  if (u) u.hidden = !Store.undo.length || !Store.canWrite;
}

function banners() {
  const b = [];
  if (Store.note) b.push(`<p class="banner warn">${icon('alert')}<span>${esc(Store.note)}</span></p>`);
  if (Store.mode === 'db' && !Store.canWrite && Store.sync !== 'error') b.push(`<p class="banner">${icon('alert')}<span>Только просмотр. Чтобы вести сделки и склад, попросите владельца дать вам доступ участника.</span></p>`);
  if (Store.guest) b.push(`<p class="banner">${icon('alert')}<span>Это демо-копия с вымышленными данными: всё можно пробовать, изменения видны только вам. Общая база завода открыта только команде — чтобы работать в ней, попросите владельца пригласить вас с правом редактирования.</span></p>`);
  return b.join('');
}
const bootScreen = () => `<div class="boot"><span class="spin" aria-hidden="true"></span><p>Загружаю данные завода…</p></div>`;
function emptyDbScreen() {
  const can = Store.canWrite && Store.canAdmin;
  return pageHead('ЗаводПульт', 'Общая база команды пока пустая')
    + `<div class="lead"><p class="headline">С чего начнём?</p><p class="lede">Загрузите демо-данные завода газоблока, чтобы посмотреть, как всё работает, или начните сразу со своих данных: продукция, сырьё и сотрудники останутся как образец.</p></div>
    <div class="btn-row">${can ? btn('Загрузить демо-данные', 'db-seed', { cls: 'primary', icon: 'spark' }) + btn('Начать с чистого листа', 'db-blank', { icon: 'plus' }) : ''}${can && Store.localFound ? btn('Перенести из этого браузера', 'data-transfer', { icon: 'upload' }) : ''}</div>
    ${can ? '' : '<p class="hint">Данные внесёт владелец или администратор.</p>'}`;
}
function blankState() {
  const st = seedData();
  ['clients', 'orders', 'receipts', 'shipments', 'production', 'purchases', 'returns', 'adjustments', 'payments', 'chats', 'history'].forEach((c) => (st[c] = []));
  st.products.forEach((p) => (p.stock0 = 0));
  st.materials.forEach((m) => (m.stock0 = 0));
  st.settings.cash0 = 0;
  return st;
}
ACT['db-seed'] = () => { if (!needAdmin()) return; replaceAll(seedData(), 'Демо-данные'); Store.empty = false; toast('Демо-данные загружены'); navigate('#home'); };
ACT['db-blank'] = () => { if (!needAdmin()) return; replaceAll(blankState(), 'Начало работы'); Store.empty = false; UI.configTab = 'plant'; toast('Готово. Начните с реквизитов завода и остатков.'); navigate('#config'); };
ACT['nav-toggle'] = () => document.body.classList.toggle('nav-open');

function labelTables(root) {
  root.querySelectorAll('table.stack').forEach((t) => {
    const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    t.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => { if (heads[i]) td.setAttribute('data-label', heads[i]); }));
  });
}

function render() {
  RENDER_PENDING = false;
  const main = document.getElementById('main');
  if (!Store.ready || !S) { main.innerHTML = bootScreen(); return; }
  const r = parseHash();
  document.getElementById('side').innerHTML = sideHtml(r.nav);
  const ae = document.activeElement;
  const keep = ae && main.contains(ae) && ae.dataset && (ae.dataset.filter || ae.dataset.edit)
    ? { sel: ae.dataset.filter ? `[data-filter="${ae.dataset.filter}"]` : `[data-edit="${CSS.escape(ae.dataset.edit)}"]`, s: ae.selectionStart, e: ae.selectionEnd } : null;
  CHARTS.clear();
  let html;
  try {
    if (Store.mode === 'db' && Store.empty) html = emptyDbScreen();
    else if (r.page === 'deal') html = viewDeal(r.id);
    else if (r.page === 'client') html = viewClient(r.id);
    else html = VIEWS[r.page]();
  } catch (e) {
    console.error(e);
    html = pageHead('Не получилось показать раздел', 'Похоже, в данных что-то необычное.') + `<p class="banner warn">${esc(String((e && e.message) || e))}</p><p class="btn-row"><a class="btn" href="#home">На главную</a></p>`;
  }
  main.innerHTML = banners() + html;
  labelTables(main);
  fitTables(main);
  watchTables(main);
  mountCharts();
  renderSync();
  document.title = `${pageTitle(r)} — ЗаводПульт`;
  if (keep) { const el = main.querySelector(keep.sel); if (el) { el.focus(); try { if (keep.s != null) el.setSelectionRange(keep.s, keep.e); } catch (e) { /* не текстовое поле */ } } }
}

function isTyping() {
  const ae = document.activeElement;
  if (!ae || ae === document.body) return false;
  if (ae.tagName === 'TEXTAREA') return true;
  return ae.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'file', 'submit'].includes(ae.type);
}
// Изменения от других людей: перерисовка, но не пока человек печатает на странице
function scheduleRender() {
  const main = document.getElementById('main');
  if (isTyping() && main.contains(document.activeElement)) { RENDER_PENDING = true; renderSync(); return; }
  if (!RAF) RAF = requestAnimationFrame(() => { RAF = 0; render(); });
}

// ---------- поиск по всему ----------
function searchResults(q) {
  q = q.trim().toLowerCase();
  if (q.length < 2) return [];
  const res = [];
  NAV.forEach((g) => g.items.forEach(([id, label]) => { if (label.toLowerCase().includes(q)) res.push({ href: '#' + id, t: label, s: 'Раздел' }); }));
  S.clients.forEach((c) => { if ([c.name, c.contact, c.phone, c.bin].join(' ').toLowerCase().includes(q)) res.push({ href: '#client-' + c.id, t: c.name, s: 'Клиент' + (c.contact ? ', ' + c.contact : '') }); });
  for (let i = S.orders.length - 1; i >= 0 && res.length < 14; i--) {
    const o = S.orders[i];
    if ((o.num + ' ' + clientName(o.clientId)).toLowerCase().includes(q)) res.push({ href: '#deal-' + o.id, t: `${o.num} · ${clientName(o.clientId)}`, s: `${productName(o.productId)}, ${num(o.qty, 1)} ${unitOf(o.productId)} · ${(STATUSES[o.status] || {}).long || ''}` });
  }
  S.products.forEach((p) => { if ((p.name + ' ' + p.short).toLowerCase().includes(q)) res.push({ href: '#stock', t: p.name, s: `На складе ${num(productStock(p), 1)} ${p.unit}` }); });
  S.materials.forEach((m) => { if (m.name.toLowerCase().includes(q)) res.push({ href: '#supply', t: m.name, s: `Остаток ${num(materialStock(m), 1)} ${m.unit}, хватит на ${fmtDays(stockDays(m))}` }); });
  return res.slice(0, 10);
}
function wireSearch() {
  const inp = document.getElementById('gs'), box = document.getElementById('gs-res');
  const hide = () => { box.hidden = true; };
  const show = () => {
    if (!S || !Store.ready) return;
    const res = searchResults(inp.value);
    box.innerHTML = res.length ? res.map((r) => `<a href="${esc(r.href)}" class="gs-item"><b>${esc(r.t)}</b><small>${esc(r.s)}</small></a>`).join('') : (inp.value.trim().length >= 2 ? '<p class="gs-empty">Ничего не нашлось</p>' : '');
    box.hidden = !box.innerHTML;
  };
  inp.addEventListener('input', show);
  inp.addEventListener('focus', show);
  inp.addEventListener('blur', () => setTimeout(() => { if (!box.contains(document.activeElement)) hide(); }, 150));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const a = box.querySelector('a'); if (a) { navigate(a.getAttribute('href')); inp.value = ''; inp.blur(); hide(); } }
    if (e.key === 'ArrowDown') { const a = box.querySelector('a'); if (a) { e.preventDefault(); a.focus(); } }
    if (e.key === 'Escape') { inp.value = ''; inp.blur(); hide(); }
  });
  box.addEventListener('keydown', (e) => {
    const items = [...box.querySelectorAll('a')], i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && i < items.length - 1) { e.preventDefault(); items[i + 1].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? items[i - 1] : inp).focus(); }
    if (e.key === 'Escape') { inp.focus(); hide(); }
  });
  box.addEventListener('focusout', () => setTimeout(() => { if (!box.contains(document.activeElement) && document.activeElement !== inp) hide(); }, 150));
  box.addEventListener('click', () => { inp.value = ''; hide(); });
}

// ---------- события ----------
function wireEvents() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (a && !a.disabled) {
      const fn = ACT[a.dataset.act];
      if (fn) { e.preventDefault(); fn(a.dataset.id, a, e); return; }
    }
    if (e.target.closest('.scrim')) { document.body.classList.remove('nav-open'); return; }
    const tr = e.target.closest('tr[data-href]');
    if (tr && !e.target.closest('a,button,input,select,textarea,label') && !String(window.getSelection() || '')) navigate(tr.dataset.href);
  });
  document.addEventListener('input', (e) => {
    const t = e.target, d = t.dataset || {};
    if (d.filter) {
      UI[d.filter] = t.value;
      if (d.filter === 'dealQuery') UI.dealLimit = 60;
      if (d.filter === 'reportDate' || d.filter === 'reportMonth') UI.aiAnalysis = '';
      render();
    } else if (d.draft) {
      UI.drafts[d.draft] = t.value;
    } else if (d.whatif) {
      const v = {};
      document.querySelectorAll('[data-whatif]').forEach((x) => (v[x.dataset.whatif] = x.value));
      const out = document.getElementById('whatif-out');
      if (out) out.innerHTML = whatIfText(v);
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target, d = t.dataset || {};
    if (d.file && t.files && t.files[0]) FILE_HANDLERS[d.file](t.files[0]);
    else if (d.edit) configEdit(t);
  });
  document.addEventListener('focusout', () => setTimeout(() => { if (RENDER_PENDING && !isTyping()) scheduleRender(); }, 0));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (MODALS.length) { MODALS[MODALS.length - 1].close(); return; }
      const ai = document.getElementById('ai');
      if (ai && !ai.hidden) { aiClose(); return; }
      document.body.classList.remove('nav-open');
      return;
    }
    const typing = isTyping() || (document.activeElement && document.activeElement.tagName === 'SELECT');
    if (e.key === '/' && !typing && !MODALS.length) { e.preventDefault(); document.getElementById('gs').focus(); }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey && !typing && !MODALS.length && Store.canWrite) { e.preventDefault(); ACT.undo(); }
  });
  window.addEventListener('hashchange', () => {
    while (MODALS.length) MODALS[MODALS.length - 1].close();
    document.body.classList.remove('nav-open');
    render();
    window.scrollTo(0, 0);
    const main = document.getElementById('main');
    if (main) main.focus({ preventScroll: true });
  });
  // смена дня и часа: план автоклавов и сроки оплаты пересчитываются
  setInterval(() => {
    const t = isoDay(0), h = new Date().getHours();
    if (t !== TODAY || h !== LAST_HOUR) { TODAY = t; LAST_HOUR = h; DATA_REV++; scheduleRender(); }
  }, 60000);
  wireSearch();
}

async function loadCaps() {
  if (!window.claude || typeof window.claude.use !== 'function') return;
  const [dl, sm] = await Promise.all([
    Promise.resolve(window.claude.use('downloads')).catch(() => null),
    Promise.resolve(window.claude.use('sample')).catch(() => null),
  ]);
  Caps.downloads = dl || null;
  Caps.sample = sm || null;
  scheduleRender();
}
const withTimeout = (p, ms) => Promise.race([Promise.resolve(p), new Promise((res) => setTimeout(() => res('timeout'), ms))]);
// false — только просмотр: по правилам базы такой посетитель не видит общих данных завода
async function writeAccess() {
  try {
    const u = await withTimeout(window.claude.use('user'), 5000);
    if (!u || u === 'timeout') return null;
    const w = await withTimeout(u.can('data.write'), 5000);
    return w === 'timeout' ? null : w;
  } catch (e) { return null; }
}

// Новая версия страницы перезагружает её у всех: фильтры, черновики и вкладки возвращаются на место
const HOT = window.claude && window.claude.hot;
const hotState = () => ({ ui: { dealFilter: UI.dealFilter, dealQuery: UI.dealQuery, clientQuery: UI.clientQuery, clientSort: UI.clientSort, chat: UI.chat, drafts: UI.drafts, reportTab: UI.reportTab, reportDate: UI.reportDate, reportMonth: UI.reportMonth, configTab: UI.configTab } });
function hotSave() { try { if (HOT && HOT.snapshot) HOT.snapshot(hotState); } catch (e) { /* без снимка */ } }

async function boot() {
  wireEvents();
  hotSave();
  document.addEventListener('input', hotSave, true);
  render();
  Store.onChange = scheduleRender;
  if (window.claude && typeof window.claude.use === 'function') {
    loadCaps();
    let db = null;
    try { db = await withTimeout(window.claude.use('db'), 15000); } catch (e) { db = null; }
    if (db && db !== 'timeout') {
      if (await writeAccess() === false) { initGuest(); initUser(); render(); return; }
      initDb(db);
      initUser();
      return;
    }
    initLocal();
    if (db === 'timeout') Store.note = 'Общая база не ответила — данные сохраняются только в этом браузере. Обновите страницу, чтобы подключиться снова.';
    render();
    return;
  }
  initLocal();
  render();
}
let STARTED = false;
function start(d) {
  if (STARTED) return;
  STARTED = true;
  const ui = d && d.ui;
  if (ui && typeof ui === 'object') Object.keys(hotState().ui).forEach((k) => { if (k in ui) UI[k] = ui[k]; });
  if (!UI.drafts || typeof UI.drafts !== 'object') UI.drafts = {};
  boot();
}
try {
  if (HOT && typeof HOT.ready === 'function') { HOT.ready(start); setTimeout(() => start({}), 2500); } else start((HOT && HOT.data) || {});
} catch (e) { start({}); }
