// Интерфейсные компоненты: иконки, кнопки, таблицы, окна, уведомления, графики, файлы.
const Caps = { sample: null, downloads: null, tools: false };
const UI = {
  dealFilter: 'work', dealQuery: '', dealLimit: 60, clientQuery: '', clientSort: 'debt',
  chat: null, drafts: {}, draftFromAi: null, prodAll: false, reportTab: 'day', reportDate: null, reportMonth: '', configTab: 'plant', aiAnalysis: '',
};

const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',
  pulse: 'M3 12h4l3-7 4 14 3-7h4',
  deals: 'M14 3H6v18h12V7z M14 3v4h4 M9 12h6 M9 16h6',
  clients: 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1 M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7 M22 20v-1a4 4 0 0 0-3-3.9 M16 4.1a3.5 3.5 0 0 1 0 6.8',
  chat: 'M21 12a8 8 0 0 1-11.7 7.1L4 20l1.1-4.7A8 8 0 1 1 21 12z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2',
  factory: 'M3 21V10l6 4V10l6 4V5h6v16z M7 17h2 M12 17h2 M17 17h2',
  box: 'M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z M3 7.5 12 12l9-4.5 M12 12v9',
  supply: 'M12 3v11 M7.5 9.5 12 14l4.5-4.5 M4 17v3h16v-3',
  truck: 'M2 6h11v10H2z M13 9h4l4 4v3h-8 M6 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M17 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  wallet: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 7V6a2 2 0 0 1 2-2h11v3 M16 13.5h2',
  chart: 'M3 20h18 M6 16v-4 M11 16V8 M16 16v-6 M21 16V5',
  badge: 'M3 5h18v14H3z M8.5 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M5.5 16.5a3 3 0 0 1 6 0 M14 9h4 M14 13h4',
  report: 'M9 3h6v3H9z M9 4.5H6V21h12V4.5h-3 M9 11h6 M9 15h4',
  sliders: 'M4 6h9 M17 6h3 M4 12h3 M11 12h9 M4 18h11 M19 18h1 M15 4v4 M9 10v4 M17 16v4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20.5 20.5 16 16',
  plus: 'M12 5v14 M5 12h14',
  undo: 'M9 14 4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z M19 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z',
  x: 'M6 6l12 12 M18 6 6 18',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  check: 'M5 12.5 10 17 19 7',
  alert: 'M12 4 2.5 20h19z M12 10v4.5 M12 17.6v.4',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  pallet: 'M3 15h18 M3 19h18 M5 15v4 M12 15v4 M19 15v4 M6 6h12v9H6z M6 10.5h12',
  print: 'M6 9V3h12v6 M6 18H4v-7h16v7h-2 M6 14h12v7H6z',
  copy: 'M8 8h12v12H8z M4 16V4h12',
  send: 'M4 12 20 4l-6 16-3-7z',
  edit: 'M4 20h4L19 9l-4-4L4 16z M14 6l4 4',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 20h16',
  upload: 'M12 20V8 M7 13l5-5 5 5 M4 4h16',
  stop: 'M7 7h10v10H7z',
  calendar: 'M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5',
  out: 'M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6',
  flame: 'M12 21a6 6 0 0 0 6-6c0-4-3-6-4-9-2 2-2.5 4-2.5 6C10 11 9 10 9 8c-2 2-3 4.5-3 7a6 6 0 0 0 6 6z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21a8 8 0 0 1 16 0',
};
function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ICONS[name] || ICONS.box}"/></svg>`;
}

const readOnly = () => !Store.canWrite;
const dis = () => (readOnly() ? ' disabled title="Только просмотр"' : '');
function btn(label, act, o = {}) {
  const attrs = Object.entries(o.data || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  const off = o.write !== false && o.write !== undefined ? dis() : o.disabled ? ' disabled' : '';
  return `<button type="button" class="btn ${o.cls || ''}" data-act="${act}"${o.id ? ` data-id="${esc(o.id)}"` : ''}${attrs}${off}${o.title ? ` title="${esc(o.title)}"` : ''}>${o.icon ? icon(o.icon) : ''}<span>${label}</span></button>`;
}
const wbtn = (label, act, o = {}) => btn(label, act, { ...o, write: true });

function pageHead(title, sub, actions = '', kicker = '') {
  return `<header class="ph"><div class="ph-t">${kicker ? `<p class="kicker">${kicker}</p>` : ''}<h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${actions ? `<div class="acts">${actions}</div>` : ''}</header>`;
}
function fig(label, value, note = '', tone = '') {
  return `<div class="fig"><div class="fig-l">${label}</div><div class="fig-v ${tone}">${value}</div>${note ? `<div class="fig-n">${note}</div>` : ''}</div>`;
}
function section(title, body, o = {}) {
  return `<section class="blk${o.cls ? ' ' + o.cls : ''}"${o.id ? ` id="${o.id}"` : ''}><div class="blk-h"><h2>${title}</h2>${o.actions ? `<div class="acts">${o.actions}</div>` : ''}</div>${o.sub ? `<p class="hint">${o.sub}</p>` : ''}${body}</section>`;
}
const empty = (text) => `<p class="empty">${text}</p>`;
const badge = (text, cls = 'gray') => `<span class="badge ${cls}">${text}</span>`;
const statusBadge = (o) => { const s = STATUSES[o.status]; return s ? badge(s.label, s.cls) : badge(esc(o.status)); };
function payBadge(o) {
  const st = payState(o);
  if (st === 'paid') return badge('Оплачен', 'teal');
  if (isShipped(o) && overdueDays(o) > 0) return badge(`Просрочка ${overdueDays(o)} дн.`, 'red');
  if (st === 'partial') return badge(`Оплачено ${pct(orderPaid(o) / total(o))}`, 'amber');
  return isShipped(o) ? badge('Ждём оплату', 'amber') : badge('Без оплаты', 'gray');
}

// cols: строки или {t, num:true}; rows: массивы ячеек (html)
function table(cols, rows, o = {}) {
  if (!rows.length) return empty(o.empty || 'Пока пусто');
  const c = cols.map((x) => (typeof x === 'string' ? { t: x } : x));
  return `<div class="tw${o.scroll ? ' scroll' : ''}"><table class="${o.stack === false ? '' : 'stack'} ${o.cls || ''}"><thead><tr>${c.map((x) => `<th class="${x.num ? 'n' : ''}">${x.t}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr${r.cls ? ` class="${r.cls}"` : ''}${r.href ? ` data-href="${esc(r.href)}"` : ''}>${(r.cells || r).map((v, i) => `<td class="${c[i] && c[i].num ? 'n' : ''}">${v ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function meter(value, max, tone = '') {
  const w = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return `<span class="meter ${tone}"><span style="width:${w.toFixed(1)}%"></span></span>`;
}
const toneDays = (d) => (d < 7 ? 'red' : d < 14 ? 'amber' : '');

// ---------- окна ----------
const MODALS = [];
function openModal({ title, body, submit = 'Сохранить', onSubmit, wide = false, danger = false, footer = '', onMount }) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<form class="modal${wide ? ' wide' : ''}" novalidate role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="m-h"><h2>${title}</h2><button type="button" class="icon-btn" data-close aria-label="Закрыть">${icon('x')}</button></div>
    <div class="m-b">${body}</div>
    <div class="m-f">${footer}<span class="grow"></span><button type="button" class="btn" data-close>${onSubmit ? 'Отмена' : 'Закрыть'}</button>${onSubmit ? `<button class="btn ${danger ? 'danger' : 'primary'}" type="submit">${submit}</button>` : ''}</div>
  </form>`;
  const prev = document.activeElement;
  document.body.appendChild(bg);
  const form = bg.querySelector('form');
  const m = { el: bg, form, close: () => { bg.remove(); const i = MODALS.indexOf(m); if (i >= 0) MODALS.splice(i, 1); if (prev && prev.focus && document.contains(prev)) prev.focus(); } };
  MODALS.push(m);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) m.close(); });
  bg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', m.close));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!onSubmit) return m.close();
    const res = onSubmit(new FormData(form), form, m);
    if (res !== false) m.close();
  });
  if (onMount) onMount(form, m);
  setTimeout(() => { const f = form.querySelector('[autofocus]') || form.querySelector('.m-b input:not([type=hidden]):not([readonly]), .m-b select, .m-b textarea'); if (f) f.focus(); }, 0);
  return m;
}
function confirmBox(text, onYes, o = {}) {
  return openModal({ title: o.title || 'Подтвердите', body: `<p class="confirm-text">${esc(text)}</p>`, submit: o.yes || 'Да', danger: !!o.danger, onSubmit: () => { onYes(); } });
}
const field = (label, html, o = {}) => `<label class="field${o.cls ? ' ' + o.cls : ''}"><span>${label}</span>${html}${o.hint ? `<small>${o.hint}</small>` : ''}</label>`;
const opt = (value, label, sel) => `<option value="${esc(value)}"${sel ? ' selected' : ''}>${esc(label)}</option>`;

// ---------- уведомления ----------
function toast(text, o = {}) {
  const box = $('#toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(text)}</span>${o.undo && Store.undo.length ? `<button type="button" class="link" data-act="undo">Отменить</button>` : ''}`;
  box.appendChild(el);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => el.remove(), o.undo ? 7000 : 4000);
}

// ---------- копирование и файлы ----------
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Скопировано'); }
  catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove();
    toast(ok ? 'Скопировано' : 'Не удалось скопировать: выделите текст и скопируйте вручную');
  }
}
const canDownload = () => !!Caps.downloads || !window.claude;
async function saveFile(filename, data, mime = 'application/octet-stream') {
  if (Caps.downloads) {
    try { const r = await Caps.downloads.save({ filename, data }); if (r && r.status === 'saved') toast('Файл сохранён: ' + filename); }
    catch (e) {
      const code = e && e.code;
      if (code === 'declined') return;
      toast(code === 'rate_limited' ? 'Подождите и попробуйте ещё раз' : 'Не удалось сохранить файл');
    }
    return;
  }
  if (window.claude) { toast('Скачивание файлов здесь недоступно. Откройте программу в Claude на компьютере.'); return; }
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
let xlsxPromise = null;
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!xlsxPromise) {
    xlsxPromise = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
      s.onload = () => (window.XLSX ? res(window.XLSX) : rej(new Error('xlsx')));
      s.onerror = () => { xlsxPromise = null; rej(new Error('xlsx')); };
      document.head.appendChild(s);
    });
  }
  return xlsxPromise;
}

// ---------- графики (SVG рисуется по ширине контейнера) ----------
const CHARTS = new Map();
// Таблица, которая не помещается по ширине, показывается карточками; на телефоне карточками все таблицы
let fitRO = null, fitW = 0;
function fitTables(root) {
  const ts = [...root.querySelectorAll('table.stack')];
  if (!ts.length) return;
  const phone = window.matchMedia('(max-width:600px)').matches;
  ts.forEach((t) => t.classList.toggle('cards', phone));
  if (phone) return;
  // таблицы с одинаковыми столбцами (например, отгрузки по дням) переключаются вместе
  const key = (t) => t.tHead ? t.tHead.textContent : '';
  const wide = new Set(ts.filter((t) => t.parentElement.scrollWidth > t.parentElement.clientWidth + 1).map(key));
  ts.forEach((t) => { if (wide.has(key(t))) t.classList.add('cards'); });
}
function watchTables(main) {
  if (fitRO || !window.ResizeObserver) return;
  fitRO = new ResizeObserver(() => { if (main.clientWidth !== fitW) { fitW = main.clientWidth; fitTables(main); } });
  fitRO.observe(main);
}

let chartRO = null;
function chartSlot(id, draw, cls = '') {
  CHARTS.set(id, draw);
  return `<div class="chart ${cls}" id="${id}"></div>`;
}
function mountCharts() {
  if (!window.ResizeObserver) { CHARTS.forEach((d, id) => { const el = document.getElementById(id); if (el) d(el); }); return; }
  if (!chartRO) chartRO = new ResizeObserver((entries) => entries.forEach((e) => { const d = CHARTS.get(e.target.id); if (d) d(e.target); }));
  chartRO.disconnect();
  CHARTS.forEach((d, id) => { const el = document.getElementById(id); if (el) chartRO.observe(el); });
}
const svgEl = (w, h, inner, label) => `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">${inner}</svg>`;
const shortMln = (v) => (Math.abs(v) >= 1e6 ? num(v / 1e6, Math.abs(v) >= 1e7 ? 0 : 1) + ' млн' : Math.abs(v) >= 1e3 ? num(v / 1e3) + ' тыс' : num(v));
function niceStep(max, n = 3) {
  const raw = max / n, p = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw)))), m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

// Выручка месяца нарастающим итогом против плана
function drawMonthChart(el) {
  const W = el.clientWidth, H = el.clientHeight || 260;
  if (W < 60) return;
  const m = monthStats(), c = monthCurve(), plan = S.settings.monthPlan || 0;
  const pad = { l: 8, r: 92, t: 18, b: 26 };
  const maxV = Math.max(plan, m.forecast, c.cum[m.dom] || 0, 1) * 1.08;
  const x = (d) => pad.l + (d / c.dim) * (W - pad.l - pad.r);
  const y = (v) => H - pad.b - (v / maxV) * (H - pad.t - pad.b);
  const step = niceStep(maxV, 3);
  let g = '';
  for (let v = step; v < maxV; v += step) g += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${pad.l + 2}" y="${y(v) - 5}">${shortMln(v)}</text>`;
  [1, 5, 10, 15, 20, 25].filter((d) => d < c.dim - 1).concat([c.dim]).forEach((d) => { g += `<text class="tick" x="${x(d)}" y="${H - 8}" text-anchor="middle">${d}</text>`; });
  const pts = [];
  for (let d = 0; d <= m.dom; d++) pts.push(`${x(d).toFixed(1)},${y(c.cum[d] || 0).toFixed(1)}`);
  const area = `M${x(0)},${y(0)} L${pts.join(' L')} L${x(m.dom)},${y(0)} Z`;
  const last = c.cum[m.dom] || 0;
  let s = g;
  if (plan) s += `<line class="plan" x1="${x(0)}" y1="${y(0)}" x2="${x(c.dim)}" y2="${y(plan)}"/>`;
  s += `<path class="area" d="${area}"/><polyline class="line" points="${pts.join(' ')}"/>`;
  if (m.dom < c.dim) s += `<line class="fc" x1="${x(m.dom)}" y1="${y(last)}" x2="${x(c.dim)}" y2="${y(m.forecast)}"/>`;
  s += `<circle class="dot" cx="${x(m.dom)}" cy="${y(last)}" r="4.5"/>`;
  const lx = x(m.dom), ly = y(last) - 12;
  s += `<text class="lbl strong" x="${Math.min(lx, W - pad.r - 4)}" y="${Math.max(14, ly)}" text-anchor="${lx > W - pad.r - 60 ? 'end' : 'middle'}">${shortMln(last)}</text>`;
  let yp = y(plan), yf = y(m.forecast);
  if (plan && Math.abs(yp - yf) < 16) { if (yp < yf) { yp -= 8; yf += 8; } else { yp += 8; yf -= 8; } }
  if (plan) s += `<text class="lbl muted" x="${W - pad.r + 8}" y="${yp + 4}">план ${shortMln(plan)}</text>`;
  if (m.dom < c.dim) s += `<text class="lbl acc" x="${W - pad.r + 8}" y="${yf + 4}">прогноз ${shortMln(m.forecast)}</text>`;
  el.innerHTML = svgEl(W, H, s, `Выручка с начала месяца ${money(last)}, прогноз ${money(m.forecast)}, план ${money(plan)}`);
}

// Остаток денег по дням на 2 недели
function drawCashChart(el) {
  const W = el.clientWidth, H = el.clientHeight || 220;
  if (W < 60) return;
  const fc = cashForecast(14), alert = S.settings.cashAlert || 0;
  const pad = { l: 52, r: 8, t: 22, b: 30 };
  const maxV = Math.max(...fc.map((d) => d.balance), alert, 1) * 1.1;
  const minV = Math.min(0, ...fc.map((d) => d.balance));
  const y = (v) => pad.t + ((maxV - v) / (maxV - minV)) * (H - pad.t - pad.b);
  const bw = (W - pad.l - pad.r) / fc.length;
  const step = niceStep(maxV - minV, 3);
  let s = '';
  for (let v = step; v < maxV; v += step) s += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end">${shortMln(v)}</text>`;
  s += `<line class="axis" x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}"/><text class="tick" x="${pad.l - 8}" y="${y(0) + 4}" text-anchor="end">0</text>`;
  const low = fc.reduce((a, b) => (b.balance < a.balance ? b : a));
  fc.forEach((d, i) => {
    const x0 = pad.l + i * bw + bw * 0.2, w = bw * 0.6;
    const top = y(Math.max(0, d.balance)), bot = y(Math.min(0, d.balance));
    s += `<rect class="${d.balance < alert ? 'bar red' : d === low ? 'bar' : 'bar soft-blue'}" x="${x0}" y="${Math.min(top, y(0))}" width="${w}" height="${Math.max(1.5, Math.abs(bot - top))}" rx="2"><title>${fmtDayW(d.date)}: ${money(d.balance)} (приход ${money(d.inflow)}, расход ${money(d.outflow)})</title></rect>`;
    if (bw > 40 || i % 2 === 0) s += `<text class="tick" x="${x0 + w / 2}" y="${H - 10}" text-anchor="middle">${fmtDate(d.date)}</text>`;
  });
  if (alert) s += `<line class="alert" x1="${pad.l}" x2="${W - pad.r}" y1="${y(alert)}" y2="${y(alert)}"/><text class="lbl red" x="${W - pad.r}" y="${y(alert) - 6}" text-anchor="end">порог ${shortMln(alert)}</text>`;
  const li = fc.indexOf(low);
  s += `<text class="lbl ${low.balance < alert ? 'red' : 'strong'}" x="${Math.min(W - 40, Math.max(pad.l + 30, pad.l + li * bw + bw / 2))}" y="${Math.max(14, y(Math.max(0, low.balance)) - 8)}" text-anchor="middle">мин. ${shortMln(low.balance)}</text>`;
  el.innerHTML = svgEl(W, H, s, `Минимальный остаток денег за 14 дней ${money(low.balance)}, ${fmtDayW(low.date)}`);
}

// Выпуск блоков по дням за 2 недели; красный столбец — брак выше нормы
function drawProdChart(el) {
  const W = el.clientWidth, H = el.clientHeight || 190;
  if (W < 60) return;
  const norm = S.settings.normDefect || 0, data = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(TODAY, -i);
    const rec = S.production.filter((p) => p.date === d && unitOf(p.productId) === 'м³');
    const qty = rec.reduce((x, p) => x + (p.qty || 0), 0);
    const defect = qty ? rec.reduce((x, p) => x + (p.defect || 0) * (p.qty || 0), 0) / qty : 0;
    data.push({ d, qty, defect, n: rec.length });
  }
  const pad = { l: 52, r: 8, t: 16, b: 28 };
  const maxV = Math.max(...data.map((x) => x.qty), 1) * 1.12;
  const y = (v) => H - pad.b - (v / maxV) * (H - pad.t - pad.b);
  const bw = (W - pad.l - pad.r) / data.length;
  let svg = '';
  const step = niceStep(maxV, 3);
  for (let v = step; v < maxV; v += step) svg += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end">${num(v)} м³</text>`;
  svg += `<line class="axis" x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}"/>`;
  data.forEach((x, i) => {
    const x0 = pad.l + i * bw + bw * 0.2, w = bw * 0.6;
    if (x.qty > 0) svg += `<rect class="bar${x.defect > norm ? ' red' : ''}" x="${x0}" y="${y(x.qty)}" width="${w}" height="${Math.max(1, y(0) - y(x.qty))}" rx="2"><title>${fmtDayW(x.d)}: ${num(x.qty, 1)} м³, ${x.n} ${plural(x.n, 'загрузка', 'загрузки', 'загрузок')}, брак ${num(x.defect, 1)}%</title></rect>`;
    if (bw > 40 || i % 2 === 1) svg += `<text class="tick" x="${x0 + w / 2}" y="${H - 9}" text-anchor="middle">${fmtDate(x.d)}</text>`;
  });
  const total = data.reduce((a, x) => a + x.qty, 0);
  el.innerHTML = svgEl(W, H, svg, `Выпуск блоков за 2 недели: ${num(total)} м³`);
}

// Выручка и чистая прибыль по месяцам
function drawProfitChart(el) {
  const W = el.clientWidth, H = el.clientHeight || 260;
  if (W < 60) return;
  const m = monthStats();
  const rows = [...S.history.slice().sort((a, b) => a.month.localeCompare(b.month)).slice(-11), { month: m.key, revenue: m.revenue, profit: m.profit, current: true }];
  const pad = { l: 52, r: 8, t: 20, b: 28 };
  const maxV = Math.max(...rows.map((r) => r.revenue), 1) * 1.1;
  const minV = Math.min(0, ...rows.map((r) => r.profit)) * 1.2;
  const y = (v) => pad.t + ((maxV - v) / (maxV - minV)) * (H - pad.t - pad.b);
  const gw = (W - pad.l - pad.r) / rows.length;
  let s = '';
  const step = niceStep(maxV, 3);
  for (let v = step; v < maxV; v += step) s += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end">${shortMln(v)}</text>`;
  s += `<line class="axis" x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}"/><text class="tick" x="${pad.l - 8}" y="${y(0) + 4}" text-anchor="end">0</text>`;
  rows.forEach((r, i) => {
    const x0 = pad.l + i * gw + gw * 0.14, w = gw * 0.34;
    s += `<rect class="bar soft${r.current ? ' cur' : ''}" x="${x0}" y="${y(r.revenue)}" width="${w}" height="${Math.max(1, y(0) - y(r.revenue))}" rx="2"><title>${cap(monthName(r.month))}: выручка ${money(r.revenue)}</title></rect>`;
    const pt = y(Math.max(0, r.profit)), pb = y(Math.min(0, r.profit));
    s += `<rect class="bar${r.profit < 0 ? ' red' : ''}${r.current ? ' cur' : ''}" x="${x0 + w + 2}" y="${pt}" width="${w}" height="${Math.max(1, pb - pt)}" rx="2"><title>${cap(monthName(r.month))}: чистая прибыль ${money(r.profit)}</title></rect>`;
    s += `<text class="tick" x="${x0 + w + 1}" y="${H - 10}" text-anchor="middle">${monthShort(r.month)}</text>`;
  });
  el.innerHTML = svgEl(W, H, s, 'Выручка и чистая прибыль по месяцам');
}
