// ЗаводПульт — система управления заводом газобетонных блоков. Данные хранятся в localStorage браузера.
const STORE_KEY = 'zavodpult-data';
let S = load();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY));
    if (raw && raw.version === DATA_VERSION) return raw;
  } catch (e) { /* пусто */ }
  return seedData();
}
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* пусто */ } }

// ---------- утилиты ----------
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => Math.round(n).toLocaleString('ru-RU') + '\u00a0₸';
const num = (n, d = 0) => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: d });
const TODAY = isoDay(0);
const fmtDate = (iso) => { const [y, m, d] = iso.split('-'); return `${d}.${m}`; };
const addDays = (iso, n) => { const x = new Date(iso + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const client = (id) => S.clients.find((c) => c.id === id);
const product = (id) => S.products.find((p) => p.id === id);
const total = (o) => o.qty * o.price;
const debt = (o) => total(o) - o.paid;
const dueDate = (o) => addDays(o.delivery, client(o.clientId).terms);
const isShipped = (o) => o.status === 'shipped' || o.status === 'paid';
const overdueDays = (o) => (isShipped(o) && debt(o) > 0 ? daysBetween(dueDate(o), TODAY) : 0);
const monthKey = TODAY.slice(0, 7);

const STATUSES = {
  offer: { label: 'КП отправлено', cls: 'gray' },
  contract: { label: 'Договор', cls: 'blue' },
  invoice: { label: 'Счёт выставлен', cls: 'violet' },
  production: { label: 'В цеху', cls: 'amber' },
  shipped: { label: 'Отгружено', cls: 'teal' },
  paid: { label: 'Оплачено', cls: 'green' },
};
const FLOW = ['offer', 'contract', 'invoice', 'production', 'shipped', 'paid'];
const badge = (st) => `<span class="badge ${STATUSES[st].cls}">${STATUSES[st].label}</span>`;

function revenueBetween(from, to) {
  return S.orders.filter((o) => isShipped(o) && o.delivery >= from && o.delivery <= to).reduce((s, o) => s + total(o), 0);
}
function materialNeed(orders) {
  const need = {};
  S.materials.forEach((m) => (need[m.id] = 0));
  orders.forEach((o) => {
    const rec = product(o.productId).recipe;
    Object.entries(rec).forEach(([k, v]) => (need[k] += v * o.qty));
  });
  return need;
}
function trend(cur, prev) {
  if (!prev) return '';
  const p = Math.round(((cur - prev) / prev) * 100);
  return `<span class="${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '↑' : '↓'} ${Math.abs(p)}%</span>`;
}
function monthStats() {
  const start = monthKey + '-01';
  const revenue = revenueBetween(start, TODAY);
  const dayOfMonth = Number(TODAY.slice(8));
  const daysInMonth = new Date(Number(TODAY.slice(0, 4)), Number(TODAY.slice(5, 7)), 0).getDate();
  const cost = revenue * S.costShare;
  const fixed = S.fixedCosts * (dayOfMonth / daysInMonth);
  const forecast = (revenue / dayOfMonth) * daysInMonth;
  return { revenue, cost, profit: revenue - cost - fixed, forecast, dayOfMonth, daysInMonth,
    forecastProfit: forecast * (1 - S.costShare) - S.fixedCosts };
}

// ---------- каркас ----------
const PAGES = [
  ['home', 'Главная', '⌂'], ['now', 'Завод сейчас', '◉'], ['deals', 'Сделки и документы', '▤'],
  ['chats', 'Чаты', '✉'], ['production', 'Производство', '⚙'], ['stock', 'Склад', '▦'],
  ['supply', 'Снабжение', '⇩'], ['shipping', 'Отгрузка', '⛟'], ['awaiting', 'Ждут оплаты', '⏱'],
  ['finance', 'Финансы', '₸'], ['profit', 'Деньги и прибыль', '▲'], ['salary', 'Зарплаты и KPI', '☺'],
  ['reports', 'Отчёты', '✎'],
];

function renderNav() {
  const unreadChats = S.chats.reduce((s, c) => s + c.unread, 0);
  const overdue = S.orders.filter((o) => overdueDays(o) > 0).length;
  const counts = { chats: unreadChats, awaiting: overdue };
  $('#nav').innerHTML = PAGES.map(([id, label, ic]) =>
    `<a href="#${id}" data-page="${id}"><span class="ic">${ic}</span>${label}${counts[id] ? `<span class="count">${counts[id]}</span>` : ''}</a>`).join('');
}

function route() {
  const page = (location.hash || '#home').slice(1);
  const fn = VIEWS[page] || VIEWS.home;
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === page));
  $('#main').innerHTML = fn();
  $('#main').scrollTop = 0;
  document.body.classList.remove('nav-open');
  (AFTER[page] || (() => {}))();
  renderNav();
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === page));
}

function header(title, sub, actions = '') {
  return `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div><div class="actions">${actions}</div></div>`;
}
function card(label, value, note = '', cls = '') {
  return `<div class="kpi ${cls}"><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div>${note ? `<div class="kpi-note">${note}</div>` : ''}</div>`;
}
function table(cols, rows, empty = 'Нет данных') {
  if (!rows.length) return `<p class="empty">${empty}</p>`;
  return `<div class="table-wrap"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function bars(items, opts = {}) {
  // items: [{label, value, value2?}] — простая столбчатая диаграмма
  const max = Math.max(1, ...items.map((i) => Math.max(i.value, i.value2 || 0, 0)));
  return `<div class="bars">${items.map((i) => `
    <div class="bar-col" title="${esc(i.title || i.label)}">
      <div class="bar-stack">
        <div class="bar ${i.cls || ''}" style="height:${Math.max(0, (i.value / max) * 100)}%"></div>
        ${i.value2 !== undefined ? `<div class="bar bar2" style="height:${Math.max(0, (i.value2 / max) * 100)}%"></div>` : ''}
      </div>
      <div class="bar-label">${i.label}</div>
    </div>`).join('')}</div>${opts.legend ? `<div class="legend">${opts.legend}</div>` : ''}`;
}

// ---------- страницы ----------
const VIEWS = {};
const AFTER = {};

VIEWS.home = () => {
  const m = monthStats();
  const today = revenueBetween(TODAY, TODAY);
  const yest = revenueBetween(addDays(TODAY, -1), addDays(TODAY, -1));
  const weekAgo = revenueBetween(addDays(TODAY, -7), addDays(TODAY, -7));
  const totalDebt = S.orders.filter(isShipped).reduce((s, o) => s + debt(o), 0);
  const overdueSum = S.orders.filter((o) => overdueDays(o) > 0).reduce((s, o) => s + debt(o), 0);
  const avgCheck = (() => { const os = S.orders.filter((o) => isShipped(o) && o.delivery.startsWith(monthKey)); return os.length ? m.revenue / os.length : 0; })();

  // Рейтинг клиентов по платёжной дисциплине
  const byClient = S.clients.map((c) => {
    const os = S.orders.filter((o) => o.clientId === c.id && isShipped(o));
    const d = os.reduce((s, o) => s + debt(o), 0);
    const late = os.filter((o) => overdueDays(o) > 0);
    const lateSum = late.reduce((s, o) => s + debt(o), 0);
    const maxLate = Math.max(0, ...late.map(overdueDays));
    const volume = os.reduce((s, o) => s + total(o), 0);
    return { c, d, lateSum, maxLate, volume, count: os.length };
  });
  const good = byClient.filter((x) => x.lateSum === 0 && x.count).sort((a, b) => b.volume - a.volume);
  const bad = byClient.filter((x) => x.lateSum > 0).sort((a, b) => b.lateSum - a.lateSum);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  const dateStr = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });

  return header(`${greet}, ${S.director}`, dateStr, `<a class="btn" href="#reports">Отчёт за день</a><button class="btn primary" data-act="new-deal">+ Новый заказ</button>`) + `
  <div class="grid kpis">
    ${card('Выручка сегодня', money(today), `${trend(today, weekAgo)} к тому же дню неделю назад`)}
    ${card('Выручка вчера', money(yest))}
    ${card('С начала месяца', money(m.revenue), `план ${money(S.monthPlan)} · ${Math.round((m.revenue / S.monthPlan) * 100)}%`)}
    ${card('Прогноз на месяц', money(m.forecast), `${Math.round((m.forecast / S.monthPlan) * 100)}% плана, если продавать так же`)}
    ${card('Средний чек, месяц', money(avgCheck))}
    ${card('Чистая прибыль, месяц', money(m.profit), `прогноз ${money(m.forecastProfit)}`, m.profit < 0 ? 'bad' : '')}
    ${card('Дебиторка', money(totalDebt), `просрочено ${money(overdueSum)}`, overdueSum ? 'warn' : '')}
    ${card('Деньги на счетах', money(S.cash), '<a href="#finance">прогноз на 14 дней →</a>')}
  </div>
  <div class="grid two">
    <section class="panel"><h2>✅ Надёжные клиенты</h2><p class="hint">Платят в срок, больше всего покупают</p>
      ${good.slice(0, 6).map((x) => `<div class="row-item"><div><b>${esc(x.c.name)}</b><small>${x.count} заказов · ${money(x.volume)}</small></div><span class="up">в срок</span></div>`).join('') || '<p class="empty">Пока нет</p>'}
    </section>
    <section class="panel"><h2>⚠️ Плохо платят</h2><p class="hint">Просроченная дебиторка — до новой отгрузки нужна предоплата</p>
      ${bad.slice(0, 6).map((x) => `<div class="row-item"><div><b>${esc(x.c.name)}</b><small>долг ${money(x.d)} · ${esc(x.c.contact)}</small></div><span class="down">просрочка ${money(x.lateSum)}<br><small>до ${x.maxLate} дн.</small></span></div>`).join('') || '<p class="empty">Должников нет 🎉</p>'}
    </section>
  </div>`;
};

VIEWS.now = () => {
  const todayOrders = S.orders.filter((o) => o.delivery === TODAY);
  const shippedToday = todayOrders.filter(isShipped);
  const volToday = shippedToday.filter((o) => product(o.productId).unit === 'м³').reduce((s, o) => s + o.qty, 0);
  const pcsToday = shippedToday.filter((o) => product(o.productId).unit === 'меш').reduce((s, o) => s + o.qty, 0);
  const inShop = S.orders.filter((o) => o.status === 'production');
  const unpaidShip = shippedToday.filter((o) => o.paid < total(o));
  const flags = [];
  S.materials.forEach((m) => { const d = stockDays(m); if (d < 7) flags.push(`Сырьё «${m.name}» закончится через ~${num(d, 1)} дн.`); });
  S.orders.filter((o) => overdueDays(o) > 14).forEach((o) => flags.push(`${client(o.clientId).name}: просрочка ${overdueDays(o)} дн., ${money(debt(o))}`));
  forecastDays().forEach((d) => { if (d.balance < S.cashAlert) flags.push(`${fmtDate(d.date)}: остаток денег опустится до ${money(d.balance)}`); });
  const unread = S.chats.filter((c) => c.unread);
  if (unread.length) flags.push(`Неотвеченных чатов: ${unread.length}`);

  return header('Завод сейчас', 'Выпуск, отгрузки, деньги и красные флаги — в реальном времени') + `
  <div class="grid kpis">
    ${card('Отгружено газоблока сегодня', num(volToday, 1) + ' м³', `${shippedToday.length} заказов · ~${Math.ceil(volToday / 1.8)} поддонов`)}
    ${card('Отгружено клея сегодня', num(pcsToday) + ' меш')}
    ${card('Готовая продукция на складе', num(fgBlocks(), 1) + ' м³', `~${Math.round(fgBlocks() / 1.8)} поддонов`)}
    ${card('В цеху сейчас', inShop.length + ' заказов', num(inShop.reduce((s, o) => s + o.qty, 0)) + ' ед.')}
    ${card('Отгрузки без оплаты сегодня', unpaidShip.length, money(unpaidShip.reduce((s, o) => s + debt(o), 0)), unpaidShip.length ? 'warn' : '')}
    ${card('Деньги на счетах', money(S.cash))}
    ${card('Алюминиевая паста', num(S.materials[3].stock) + ' кг', `хватит на ${num(stockDays(S.materials[3]), 1)} дн.`)}
  </div>
  <section class="panel"><h2>🚩 Красные флаги</h2>
    ${flags.length ? `<ul class="flags">${flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '<p class="empty">Всё спокойно</p>'}
  </section>
  <section class="panel"><h2>Отгрузки на сегодня</h2>
    ${table(['Заказ', 'Клиент', 'Продукция', 'Кол-во', 'Статус', 'Оплата'], todayOrders.map((o) => [o.num, esc(client(o.clientId).name), product(o.productId).name, `${num(o.qty)} ${product(o.productId).unit}`, badge(o.status), payCell(o)]), 'Сегодня отгрузок нет')}
  </section>`;
};
function payCell(o) {
  if (o.paid >= total(o)) return '<span class="up">оплачено</span>';
  if (o.paid > 0) return `<span class="warn-t">частично ${money(o.paid)}</span>`;
  return '<span class="down">не оплачено</span>';
}

VIEWS.deals = () => {
  const filter = sessionStorage.getItem('deal-filter') || 'all';
  const list = S.orders.filter((o) => filter === 'all' || o.status === filter).sort((a, b) => b.delivery.localeCompare(a.delivery));
  const tabs = [['all', 'Все'], ...FLOW.map((f) => [f, STATUSES[f].label])];
  return header('Сделки и документы', 'КП → договор → счёт → цех → отгрузка → оплата. Документы печатаются из сделки.', '<button class="btn primary" data-act="new-deal">+ Новая сделка</button>') + `
  <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${k === filter ? 'on' : ''}" data-act="deal-filter" data-v="${k}">${l} <small>${k === 'all' ? S.orders.length : S.orders.filter((o) => o.status === k).length}</small></button>`).join('')}</div>
  <section class="panel">${table(['Заказ', 'Дата', 'Клиент', 'Продукция', 'Сумма', 'Статус', 'Документы', ''], list.slice(0, 80).map((o) => {
    const i = FLOW.indexOf(o.status);
    const next = FLOW[i + 1];
    return [o.num, fmtDate(o.delivery), `${esc(client(o.clientId).name)}<small>${esc(o.manager)}</small>`, `${product(o.productId).name}<small>${num(o.qty)} ${product(o.productId).unit} × ${money(o.price)}</small>`, money(total(o)), badge(o.status),
      `<button class="link" data-act="doc" data-doc="offer" data-id="${o.id}">КП</button> · <button class="link" data-act="doc" data-doc="invoice" data-id="${o.id}">Счёт</button> · <button class="link" data-act="doc" data-doc="task" data-id="${o.id}">Заявка в цех</button>`,
      next ? `<button class="btn sm" data-act="advance" data-id="${o.id}">→ ${STATUSES[next].label}</button>` : ''];
  }))}</section>`;
};

VIEWS.chats = () => {
  const active = sessionStorage.getItem('chat') || S.chats[0].id;
  const ch = S.chats.find((c) => c.id === active) || S.chats[0];
  ch.unread = 0; save();
  return header('Чаты', 'Все переписки с клиентами в одном месте. ИИ-помощник предлагает ответ.') + `
  <div class="chat-layout">
    <div class="chat-list">${S.chats.map((c) => `<button class="chat-item ${c.id === ch.id ? 'on' : ''}" data-act="open-chat" data-id="${c.id}"><b>${esc(c.client)}</b><small>${c.channel} · ${esc(c.messages[c.messages.length - 1].text.slice(0, 48))}…</small>${c.unread ? `<span class="count">${c.unread}</span>` : ''}</button>`).join('')}</div>
    <div class="chat-box panel">
      <div class="chat-title"><b>${esc(ch.client)}</b> <small>${ch.channel}</small></div>
      <div class="messages">${ch.messages.map((m) => `<div class="msg ${m.from}"><div>${esc(m.text)}</div><small>${m.time}</small></div>`).join('')}</div>
      <div class="suggest"><b>💡 Подсказка ассистента:</b> <span id="suggestion">${esc(suggestReply(ch))}</span> <button class="btn sm" data-act="use-suggestion">Вставить</button></div>
      <form class="chat-form" data-form="send-msg"><input name="text" placeholder="Написать ответ…" autocomplete="off"><button class="btn primary">Отправить</button></form>
    </div>
  </div>`;
};
function suggestReply(ch) {
  const last = [...ch.messages].reverse().find((m) => m.from === 'client');
  if (!last) return 'Спасибо! Если будут вопросы — пишите.';
  const t = last.text.toLowerCase();
  if (/сколько|цен|стоим/.test(t)) {
    const grade = (t.match(/d\s?(\d{3})/) || [])[1];
    const vol = Number((t.match(/(\d+[.,]?\d*)\s*куб/) || [])[1]?.replace(',', '.')) || 0;
    const p = S.products.find((x) => x.id === 'd' + grade) || product('d500');
    const sum = vol ? ` За ${num(vol, 1)} м³ (~${Math.ceil(vol / p.perPallet)} поддонов) — ${money(vol * p.price)}.` : '';
    const stock = S.fg[p.id] >= vol ? ' Есть в наличии на складе.' : ' Под заказ — 3–4 дня (заливка и автоклав).';
    return `Здравствуйте! ${p.name} — ${money(p.price)} за м³ с НДС.${sum}${stock} Доставка фурой (до 22 поддонов) или манипулятором — подскажите адрес и дату, пришлю КП.`;
  }
  if (/сч[её]т/.test(t)) return 'Добрый день! Счёт подготовим и отправим в течение часа. Забрать можно на следующий день после оплаты, погрузка с 8:00 до 18:00.';
  if (/оплат/.test(t)) return 'Спасибо, что предупредили. Зафиксировали дату. Напоминаем: следующая отгрузка будет после погашения долга.';
  if (/подтвержда|завтра|фур|машин/.test(t)) return 'Да, подтверждаем. Поддоны уже на складе, диспетчер позвонит перед выездом.';
  return 'Здравствуйте! Спасибо за сообщение, менеджер ответит в течение 15 минут.';
}

// Сколько готовой продукции нужно выпустить: заявки минус остаток на складе
const BLOCKS = () => S.products.filter((p) => p.unit === 'м³');
function fgBlocks() { return BLOCKS().reduce((s, p) => s + (S.fg[p.id] || 0), 0); }
function toProduce(horizonDays) {
  const demand = {};
  S.orders.filter((o) => !isShipped(o) && o.status !== 'offer' && o.delivery <= addDays(TODAY, horizonDays))
    .forEach((o) => (demand[o.productId] = (demand[o.productId] || 0) + o.qty));
  return S.products.map((p) => ({ p, demand: demand[p.id] || 0, stock: S.fg[p.id] || 0, make: Math.max(0, (demand[p.id] || 0) - (S.fg[p.id] || 0)) }));
}

VIEWS.production = () => {
  const plan = toProduce(3);
  const blocksToMake = plan.filter((x) => x.p.unit === 'м³').reduce((s, x) => s + x.make, 0);
  const massifs = Math.ceil(blocksToMake / S.massifM3);
  const loads = Math.ceil(massifs / S.autoclaveLoad);
  const need = materialNeed(plan.map((x) => ({ productId: x.p.id, qty: x.make })));
  const queue = S.orders.filter((o) => ['contract', 'invoice', 'production'].includes(o.status) && o.delivery <= addDays(TODAY, 3)).sort((a, b) => a.delivery.localeCompare(b.delivery));
  const log = S.productionLog.slice(-14).reverse();
  const avgDefect = log.length ? log.reduce((s, l) => s + l.defect, 0) / log.length : 0;
  return header('Производство и качество', 'Задание на смену собирается из заявок: заявки − склад → массивы → загрузки автоклавов', `<button class="btn" data-act="print-shift">Печать задания</button><button class="btn primary" data-act="output">+ Записать выпуск</button>`) + `
  <div class="grid kpis">
    ${card('Выпустить на 3 дня', num(blocksToMake, 1) + ' м³', 'с учётом остатка на складе')}
    ${card('Массивов к заливке', massifs, `по ${S.massifM3} м³`)}
    ${card('Загрузок автоклава', loads, `по ${S.autoclaveLoad} массивов · автоклавов: ${S.autoclaves}`)}
    ${card('Брак, ср. за 14 дн.', num(avgDefect, 1) + '%', 'норма до 3%', avgDefect > 3 ? 'warn' : '')}
  </div>
  <div class="grid two">
    <section class="panel"><h2>Что выпускать (заявки на 3 дня)</h2>
      ${table(['Продукция', 'Заявки', 'На складе', 'Выпустить'], plan.filter((x) => x.demand).map((x) => [x.p.name, `${num(x.demand, 1)} ${x.p.unit}`, `${num(x.stock, 1)} ${x.p.unit}`, x.make ? `<b>${num(x.make, 1)} ${x.p.unit}</b>` : '<span class="up">хватает</span>']), 'Заявок нет')}
    </section>
    <section class="panel"><h2>Хватит ли сырья на выпуск</h2>
      ${table(['Материал', 'Нужно', 'На складе', ''], S.materials.map((m) => [m.name, `${num(need[m.id], 1)} ${m.unit}`, `${num(m.stock)} ${m.unit}`, need[m.id] > m.stock ? '<span class="down">не хватает</span>' : '<span class="up">хватает</span>']))}
    </section>
  </div>
  <section class="panel"><h2>Очередь заявок</h2>
    ${table(['Заказ', 'Отгрузка', 'Клиент', 'Продукция', 'Статус', ''], queue.map((o) => [o.num, fmtDate(o.delivery), esc(client(o.clientId).name), `${product(o.productId).name} — ${num(o.qty, 1)} ${product(o.productId).unit}`, badge(o.status), o.status !== 'production' ? `<button class="btn sm" data-act="to-shop" data-id="${o.id}">В работу</button>` : `<button class="btn sm" data-act="ship" data-id="${o.id}">Отгрузить</button>`]), 'Очередь пуста')}
  </section>
  <section class="panel"><h2>Журнал выпуска и ОТК</h2>
    ${table(['Дата', 'Продукция', 'Выпуск', 'Брак'], log.map((l) => [fmtDate(l.date), product(l.productId).name, `${num(l.qty, 1)} ${product(l.productId).unit}`, l.defect > 3 ? `<span class="down">${l.defect}%</span>` : `${l.defect}%`]))}
  </section>
  <section class="panel"><h2>Рецептуры (на 1 м³ / на 1 мешок)</h2>
    ${table(['Продукция', ...S.materials.map((m) => `${m.name}, ${m.unit}`), 'Цена'], S.products.map((p) => [p.name, ...S.materials.map((m) => (p.recipe[m.id] ? num(p.recipe[m.id], 3) : '—')), money(p.price)]))}
  </section>`;
};

function dailyUse(m) {
  // Средний расход за 14 дней по журналу выпуска
  const log = S.productionLog.filter((l) => l.date > addDays(TODAY, -15));
  return materialNeed(log)[m.id] / 14;
}
function stockDays(m) { const u = dailyUse(m); return u ? m.stock / u : 99; }

VIEWS.stock = () => header('Склад сырья и готовой продукции', 'Остатки и на сколько дней хватит — без инвентаризации', '<button class="btn primary" data-act="receive">+ Приход сырья</button>') + `
  <h2 class="section-title">Готовая продукция</h2>
  <div class="grid kpis">${S.products.map((p) => card(p.name, `${num(S.fg[p.id] || 0, 1)} ${p.unit}`, `~${Math.floor((S.fg[p.id] || 0) / p.perPallet)} поддонов · ${money((S.fg[p.id] || 0) * p.price)}`)).join('')}</div>
  <h2 class="section-title">Сырьё и упаковка</h2>
  <div class="grid kpis">${S.materials.map((m) => { const d = stockDays(m); return card(m.name, `${num(m.stock)} ${m.unit}`, `расход ~${num(dailyUse(m), 1)} ${m.unit}/день · хватит на <b>${num(d, 1)} дн.</b>`, d < 7 ? 'bad' : d < 14 ? 'warn' : ''); }).join('')}</div>
  <section class="panel"><h2>Журнал прихода сырья</h2>
    ${table(['Дата', 'Материал', 'Кол-во', 'Поставщик', 'Сумма'], S.stockLog.slice().reverse().map((l) => [fmtDate(l.date), l.name, `+${num(l.qty)} ${l.unit}`, esc(l.supplier), money(l.sum)]), 'Приходов ещё не было. Нажмите «+ Приход сырья».')}
  </section>`;

VIEWS.supply = () => {
  const plan = toProduce(10);
  const need = materialNeed(plan.map((x) => ({ productId: x.p.id, qty: x.make })));
  // плюс обычный темп выпуска на склад (10 дней по среднему расходу)
  S.materials.forEach((m) => (need[m.id] = Math.max(need[m.id], dailyUse(m) * 10)));
  const rows = S.materials.map((m) => {
    const toBuy = Math.max(0, need[m.id] + m.min - m.stock);
    return { m, need: need[m.id], toBuy, sum: toBuy * m.price };
  });
  const totalSum = rows.reduce((s, r) => s + r.sum, 0);
  return header('Снабжение', 'Что закупить на 10 дней: по заявкам и темпу выпуска, плюс страховой запас') + `
  <div class="grid kpis">
    ${card('К закупке на 10 дней', money(totalSum))}
    ${card('Алюм. паста: запас', `${num(stockDays(S.materials[3]), 1)} дн.`, '', stockDays(S.materials[3]) < 7 ? 'bad' : '')}
    ${card('Известь: запас', `${num(stockDays(S.materials[1]), 1)} дн.`, '', stockDays(S.materials[1]) < 7 ? 'bad' : '')}
    ${card('Поддоны: запас', `${num(stockDays(S.materials[5]), 1)} дн.`, '', stockDays(S.materials[5]) < 7 ? 'bad' : '')}
  </div>
  <section class="panel"><h2>Потребность на 10 дней</h2>
    ${table(['Материал', 'Нужно', 'На складе', 'Страх. запас', 'Закупить', 'Сумма', 'Поставщик', ''], rows.map((r) => [r.m.name, `${num(r.need, 1)} ${r.m.unit}`, `${num(r.m.stock)} ${r.m.unit}`, `${num(r.m.min)} ${r.m.unit}`, r.toBuy ? `<b>${num(Math.ceil(r.toBuy))} ${r.m.unit}</b>` : '<span class="up">не нужно</span>', r.sum ? money(r.sum) : '—', esc(r.m.supplier), r.toBuy ? `<button class="btn sm" data-act="order-material" data-id="${r.m.id}" data-qty="${Math.ceil(r.toBuy)}">Заказать</button>` : '']))}
  </section>`;
};

VIEWS.shipping = () => {
  const ready = S.orders.filter((o) => o.status === 'production');
  const recent = S.orders.filter(isShipped).sort((a, b) => b.delivery.localeCompare(a.delivery)).slice(0, 40);
  return header('Отгрузка', 'Каждая машина и её оплата. Должникам — только по предоплате.') + `
  <section class="panel"><h2>Готово к отгрузке</h2>
    ${table(['Заказ', 'Клиент', 'Продукция', 'Оплата', 'Риск', ''], ready.map((o) => { const risk = clientOverdue(o.clientId); return [o.num, esc(client(o.clientId).name), `${product(o.productId).name} — ${num(o.qty)} ${product(o.productId).unit}`, payCell(o), risk ? `<span class="down">долг ${money(risk)}</span>` : '<span class="up">ок</span>', `<button class="btn sm ${risk ? 'danger' : ''}" data-act="ship" data-id="${o.id}">Отгрузить</button>`]; }), 'Нечего отгружать')}
  </section>
  <section class="panel"><h2>Последние отгрузки</h2>
    ${table(['Дата', 'Заказ', 'Клиент', 'Машина', 'Сумма', 'Оплата'], recent.map((o) => { const sh = S.shipments.find((s) => s.orderId === o.id); return [fmtDate(o.delivery), o.num, esc(client(o.clientId).name), sh ? sh.truck : '—', money(total(o)), payCell(o)]; }))}
  </section>`;
};
function clientOverdue(cid) { return S.orders.filter((o) => o.clientId === cid && overdueDays(o) > 0).reduce((s, o) => s + debt(o), 0); }

VIEWS.awaiting = () => {
  const list = S.orders.filter((o) => isShipped(o) && debt(o) > 0).sort((a, b) => overdueDays(b) - overdueDays(a));
  return header('Ждут оплаты', 'Кому и когда напомнить. Текст напоминания готов — скопируйте и отправьте.') + `
  <div class="grid kpis">
    ${card('Ждём всего', money(list.reduce((s, o) => s + debt(o), 0)), list.length + ' счетов')}
    ${card('Просрочено', money(list.filter((o) => overdueDays(o) > 0).reduce((s, o) => s + debt(o), 0)), '', 'bad')}
  </div>
  ${list.map((o) => { const c = client(o.clientId); const od = overdueDays(o); const text = `Здравствуйте, ${c.contact.split(' ')[0]}! Напоминаем об оплате счёта по заказу ${o.num} на сумму ${money(debt(o))}. Срок оплаты — ${fmtDate(dueDate(o))}. Если оплата уже прошла — пришлите, пожалуйста, платёжное поручение. Спасибо!`;
    return `<section class="panel pay-card ${od > 0 ? 'late' : ''}">
      <div class="pay-head"><div><b>${money(debt(o))}</b> · ${esc(c.name)} <small>${o.num} · ${product(o.productId).name} · отгружено ${fmtDate(o.delivery)} · ${esc(c.phone)}</small></div>
      <div>${od > 0 ? `<span class="down">просрочка ${od} дн.</span>` : `<span class="muted">срок ${fmtDate(dueDate(o))}</span>`}</div></div>
      <div class="reminder">${esc(text)}</div>
      <div class="actions"><button class="btn sm" data-act="copy" data-text="${esc(text)}">Скопировать напоминание</button><button class="btn sm primary" data-act="mark-paid" data-id="${o.id}">Оплачено</button></div>
    </section>`; }).join('') || '<p class="empty">Все счета оплачены 🎉</p>'}`;
};

function forecastDays() {
  let bal = S.cash;
  const out = [];
  for (let i = 0; i < 14; i++) {
    const date = addDays(TODAY, i);
    const inflow = S.orders.filter((o) => (isShipped(o) && debt(o) > 0 && (dueDate(o) === date || (i === 0 && dueDate(o) < TODAY)) ? true : (!isShipped(o) && o.delivery === date && o.status !== 'offer'))).reduce((s, o) => s + (isShipped(o) ? debt(o) * (overdueDays(o) > 0 ? 0.3 : 0.85) : total(o) * 0.5), 0);
    const outflow = S.payments.filter((p) => p.date === date).reduce((s, p) => s + p.amount, 0);
    bal += inflow - outflow;
    out.push({ date, inflow, outflow, balance: bal });
  }
  return out;
}

VIEWS.finance = () => {
  const fc = forecastDays();
  const min = fc.reduce((a, b) => (b.balance < a.balance ? b : a));
  const receivable = S.orders.filter(isShipped).reduce((s, o) => s + debt(o), 0);
  const payable = S.payments.reduce((s, p) => s + p.amount, 0);
  return header('Финансы завода', 'Долги, прогноз денег на 14 дней и платёжный календарь — кассовый разрыв видно заранее') + `
  <div class="grid kpis">
    ${card('Деньги сейчас', money(S.cash))}
    ${card('Минимум за 14 дней', money(min.balance), fmtDate(min.date), min.balance < S.cashAlert ? 'bad' : '')}
    ${card('Нам должны', money(receivable))}
    ${card('Мы должны (14 дн.)', money(payable))}
  </div>
  <section class="panel"><h2>Прогноз остатка денег на 14 дней</h2>
    ${bars(fc.map((d) => ({ label: fmtDate(d.date), value: d.balance, cls: d.balance < S.cashAlert ? 'red' : '', title: `${fmtDate(d.date)}: остаток ${money(d.balance)}, приход ${money(d.inflow)}, расход ${money(d.outflow)}` })))}
    <p class="hint">Приход = ожидаемые оплаты по счетам (с учётом дисциплины клиента) + предоплаты по новым заказам. Расход = платёжный календарь.</p>
  </section>
  <section class="panel"><h2>Платёжный календарь</h2>
    ${table(['Дата', 'Кому', 'За что', 'Сумма', ''], S.payments.slice().sort((a, b) => a.date.localeCompare(b.date)).map((p) => [fmtDate(p.date), esc(p.to), esc(p.purpose), money(p.amount), p.approved ? '<span class="up">согласовано</span>' : `<button class="btn sm" data-act="approve" data-id="${p.id}">Согласовать</button>`]))}
  </section>`;
};

VIEWS.profit = () => {
  const m = monthStats();
  const months = [...S.history, { month: monthKey, revenue: m.revenue, profit: m.profit, current: true }];
  const mName = (k) => new Date(k + '-15').toLocaleDateString('ru-RU', { month: 'short' });
  const yearRev = months.reduce((s, x) => s + x.revenue, 0);
  const yearProfit = months.reduce((s, x) => s + x.profit, 0);
  return header('Деньги и прибыль', 'Чистая прибыль по каждому месяцу — не ждите бухгалтера') + `
  <div class="grid kpis">
    ${card('Выручка за 12 мес.', money(yearRev))}
    ${card('Чистая прибыль за 12 мес.', money(yearProfit))}
    ${card('Рентабельность', (yearProfit / yearRev * 100).toFixed(1) + '%')}
    ${card('Себестоимость, текущий месяц', money(m.cost), `${Math.round(S.costShare * 100)}% выручки`)}
  </div>
  <section class="panel"><h2>Выручка и чистая прибыль по месяцам</h2>
    ${bars(months.map((x) => ({ label: mName(x.month), value: x.revenue, value2: x.profit, cls: x.current ? 'light' : '', title: `${x.month}: выручка ${money(x.revenue)}, прибыль ${money(x.profit)}` })), { legend: '<span class="lg a"></span>Выручка <span class="lg b"></span>Чистая прибыль <span class="lg c"></span>Текущий месяц (неполный)' })}
  </section>
  <section class="panel">${table(['Месяц', 'Выручка', 'Чистая прибыль', 'Рентабельность'], months.slice().reverse().map((x) => [mName(x.month) + ' ' + x.month.slice(0, 4), money(x.revenue), money(x.profit), (x.profit / Math.max(1, x.revenue) * 100).toFixed(1) + '%']))}</section>`;
};

VIEWS.salary = () => {
  const m = monthStats();
  const workdaysPassed = Math.round(m.dayOfMonth * 22 / m.daysInMonth);
  const shippedMonth = S.orders.filter((o) => isShipped(o) && o.delivery.startsWith(monthKey));
  const vol = shippedMonth.filter((o) => product(o.productId).unit === 'м³').reduce((s, o) => s + o.qty, 0);
  const rows = S.employees.map((e) => {
    const base = e.base * workdaysPassed / 22;
    let kpi = 0, note = '—';
    if (e.kpi === 'sales') { const sales = shippedMonth.filter((o) => o.manager === e.name).reduce((s, o) => s + total(o), 0); kpi = sales * e.rate; note = `${(e.rate * 100).toFixed(1)}% от продаж ${money(sales)}`; }
    if (e.kpi === 'volume') { kpi = vol * e.rate; note = `${e.rate} ₸ × ${num(vol)} м³`; }
    const now = base + kpi;
    const forecast = now / Math.max(1, m.dayOfMonth) * m.daysInMonth;
    return { e, base, kpi, note, now, forecast };
  });
  return header('Зарплаты и KPI', 'Начислено на сегодня и прогноз на конец месяца — считается автоматически') + `
  <div class="grid kpis">
    ${card('Начислено на сегодня', money(rows.reduce((s, r) => s + r.now, 0)), `${workdaysPassed} раб. дней из 22`)}
    ${card('Прогноз фонда на месяц', money(rows.reduce((s, r) => s + r.forecast, 0)))}
  </div>
  <section class="panel">${table(['Сотрудник', 'Должность', 'Оклад (пропорц.)', 'KPI', 'Как считается', 'Начислено', 'Прогноз'], rows.map((r) => [esc(r.e.name), r.e.role, money(r.base), money(r.kpi), r.note, `<b>${money(r.now)}</b>`, money(r.forecast)]))}</section>`;
};

function dailyReport(date) {
  const os = S.orders.filter((o) => o.delivery === date && isShipped(o));
  const rev = os.reduce((s, o) => s + total(o), 0);
  const vol = os.filter((o) => product(o.productId).unit === 'м³').reduce((s, o) => s + o.qty, 0);
  const newDeals = S.orders.filter((o) => o.created === date);
  const debtNow = S.orders.filter((o) => overdueDays(o) > 0).reduce((s, o) => s + debt(o), 0);
  const low = S.materials.filter((m) => stockDays(m) < 10).map((m) => `${m.name} (${num(stockDays(m), 1)} дн.)`);
  return `Отчёт за ${new Date(date + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}

ПРОДАЖИ
• Отгружено: ${os.length} заказов, ${num(vol, 1)} м³ газоблока (~${Math.ceil(vol / 1.8)} поддонов)
• Выручка: ${money(rev)}
• Новых заявок: ${newDeals.length} на ${money(newDeals.reduce((s, o) => s + total(o), 0))}

ДЕНЬГИ
• На счетах: ${money(S.cash)}
• Просроченная дебиторка: ${money(debtNow)}

СКЛАД
• ${low.length ? 'Заканчивается: ' + low.join(', ') : 'Сырья достаточно'}

ЧТО СДЕЛАТЬ СЕГОДНЯ
${S.orders.filter((o) => overdueDays(o) > 14).slice(0, 3).map((o) => `• Позвонить ${client(o.clientId).name} — долг ${money(debt(o))}`).join('\n') || '• Критичных долгов нет'}
${S.payments.filter((p) => !p.approved && daysBetween(TODAY, p.date) <= 3).map((p) => `• Согласовать платёж: ${p.to} — ${money(p.amount)}`).join('\n')}`;
}

VIEWS.reports = () => {
  const date = sessionStorage.getItem('report-date') || addDays(TODAY, -1);
  return header('Отчёты', 'Отчёт за вчера — каждое утро, без десяти звонков', `<input type="date" class="input" value="${date}" data-act="report-date"><button class="btn" data-act="copy-report">Скопировать</button>`) + `
  <section class="panel"><pre class="report" id="report">${esc(dailyReport(date))}</pre></section>`;
};

// ---------- документы ----------
function openDoc(kind, o) {
  const c = client(o.clientId), p = product(o.productId);
  const titles = { offer: 'Коммерческое предложение', invoice: 'Счёт на оплату', task: 'Заявка в цех' };
  const rec = Object.entries(p.recipe).map(([k, v]) => { const m = S.materials.find((x) => x.id === k); return `<tr><td>${m.name}</td><td>${num(v * o.qty, 2)} ${m.unit}</td></tr>`; }).join('');
  showDoc(`<p class="muted">${S.company} · г. Алматы</p>
  <h1>${titles[kind]} № ${o.num} от ${new Date().toLocaleDateString('ru-RU')}</h1>
  <p><b>${kind === 'task' ? 'Для заказа клиента' : 'Покупатель'}:</b> ${esc(c.name)}, ${esc(c.contact)}, ${esc(c.phone)}</p>
  ${kind === 'task' ? `<p><b>Дата отгрузки:</b> ${fmtDate(o.delivery)}</p><table><tr><th>Продукция</th><th>Количество</th></tr><tr><td>${p.name}</td><td>${num(o.qty)} ${p.unit}</td></tr></table><h3>Расход сырья по рецептуре</h3><table>${rec}</table><p>Мастер смены: ____________ Лаборант ОТК: ____________</p>`
  : `<table><tr><th>Наименование</th><th>Кол-во</th><th>Цена</th><th class="r">Сумма</th></tr><tr><td>${p.name}</td><td>${num(o.qty, 1)} ${p.unit} (~${Math.ceil(o.qty / p.perPallet)} подд.)</td><td>${money(o.price)}</td><td class="r">${money(total(o))}</td></tr><tr><td colspan="3" class="r"><b>Итого, в т.ч. НДС 12%</b></td><td class="r"><b>${money(total(o))}</b></td></tr></table>
  ${kind === 'offer' ? `<p>Предложение действительно 10 дней. Срок поставки — ${fmtDate(o.delivery)}. ${(S.fg[p.id] || 0) >= o.qty ? 'Продукция в наличии.' : 'Изготовление 3–4 дня (заливка, резка, автоклав).'} Упаковка — поддоны, термоусадочная плёнка. Оплата: отсрочка ${c.terms} дн.</p>` : `<p>Оплатить до ${fmtDate(addDays(TODAY, 3))}. Отгрузка после поступления оплаты.</p>`}
  <p>Менеджер: ${esc(o.manager)} ____________</p>`}`);
}

function showDoc(html) {
  const el = document.createElement('div');
  el.className = 'modal-bg doc-bg';
  el.innerHTML = `<div class="doc">${html}<div class="actions no-print"><button class="btn" data-close>Закрыть</button><button class="btn primary" data-print>Печать / PDF</button></div></div>`;
  document.body.appendChild(el);
  document.body.classList.add('doc-open');
  const close = () => { el.remove(); document.body.classList.remove('doc-open'); };
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.hasAttribute('data-close')) close();
    if (e.target.hasAttribute('data-print')) { try { window.print(); } catch (err) { toast('Печать недоступна в этом окне'); } }
  });
}

function confirmBox(text, onYes) {
  const el = document.createElement('div');
  el.className = 'modal-bg';
  el.innerHTML = `<div class="modal"><p>${esc(text)}</p><div class="actions"><button class="btn" data-no>Отмена</button><button class="btn primary" data-yes>Да</button></div></div>`;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.hasAttribute('data-no')) el.remove();
    if (e.target.hasAttribute('data-yes')) { el.remove(); onYes(); }
  });
}

// ---------- модальные окна ----------
function modal(title, body, onSubmit) {
  const el = document.createElement('div');
  el.className = 'modal-bg';
  el.innerHTML = `<form class="modal"><h2>${title}</h2>${body}<div class="actions"><button type="button" class="btn" data-close>Отмена</button><button class="btn primary">Сохранить</button></div></form>`;
  document.body.appendChild(el);
  const close = () => el.remove();
  el.addEventListener('click', (e) => { if (e.target === el || e.target.hasAttribute('data-close')) close(); });
  el.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target)); if (onSubmit(fd) !== false) close(); });
  el.querySelector('input,select')?.focus();
}
function field(label, html) { return `<label class="field"><span>${label}</span>${html}</label>`; }

function printShift() {
  const plan = toProduce(3).filter((x) => x.make);
  const blocks = plan.filter((x) => x.p.unit === 'м³').reduce((s, x) => s + x.make, 0);
  const massifs = Math.ceil(blocks / S.massifM3);
  const need = materialNeed(plan.map((x) => ({ productId: x.p.id, qty: x.make })));
  showDoc(`<p>${S.company}</p><h1>Сменное задание на ${new Date().toLocaleDateString('ru-RU')}</h1>
  <table><tr><th>Продукция</th><th>Выпустить</th><th>Поддонов</th></tr>${plan.map((x) => `<tr><td>${x.p.name}</td><td>${num(x.make, 1)} ${x.p.unit}</td><td>${Math.ceil(x.make / x.p.perPallet)}</td></tr>`).join('') || '<tr><td colspan="3">Выпуск не требуется — всё есть на складе</td></tr>'}</table>
  <p><b>Массивов к заливке:</b> ${massifs} (по ${S.massifM3} м³) · <b>загрузок автоклава:</b> ${Math.ceil(massifs / S.autoclaveLoad)}</p>
  <h3>Сырьё по рецептуре</h3><table>${S.materials.filter((m) => need[m.id]).map((m) => `<tr><td>${m.name}</td><td>${num(need[m.id], 2)} ${m.unit}</td></tr>`).join('')}</table>
  <p>Мастер смены: ____________ Лаборант ОТК: ____________</p>`);
}

function newDeal() {
  modal('Новая сделка', `
    ${field('Клиент', `<select name="client" class="input">${S.clients.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>`)}
    ${field('Продукция', `<select name="product" class="input">${S.products.map((p) => `<option value="${p.id}">${p.name} — ${money(p.price)}/${p.unit}</option>`).join('')}</select>`)}
    ${field('Количество (м³ газоблока или мешков клея)', '<input name="qty" type="number" min="0.1" value="36" step="0.1" class="input" required>')}
    ${field('Цена за единицу, ₸ (пусто — по прайсу)', '<input name="price" type="number" min="0" class="input">')}
    ${field('Дата отгрузки', `<input name="delivery" type="date" value="${addDays(TODAY, 2)}" class="input" required>`)}
    ${field('Менеджер', `<select name="manager" class="input">${['Мадина Ахметова', 'Айдос Мусаев', 'Сергей Ким'].map((m) => `<option>${m}</option>`).join('')}</select>`)}`,
  (f) => {
    const p = product(f.product);
    const n = Math.max(...S.orders.map((o) => Number(o.num.slice(3)))) + 1;
    S.orders.push({ id: 'o' + n, num: 'ЗП-' + n, clientId: f.client, productId: f.product, qty: Number(f.qty), price: Number(f.price) || p.price, created: TODAY, delivery: f.delivery, status: 'offer', paid: 0, manager: f.manager });
    save(); toast(`Сделка ЗП-${n} создана`); location.hash = '#deals'; route();
  });
}

function receive() {
  modal('Приход сырья', `
    ${field('Материал', `<select name="mat" class="input">${S.materials.map((m) => `<option value="${m.id}">${m.name} (${m.unit})</option>`).join('')}</select>`)}
    ${field('Количество', '<input name="qty" type="number" min="0.1" step="0.1" class="input" required>')}
    ${field('Цена за единицу, ₸', '<input name="price" type="number" min="0" class="input" placeholder="по последней цене">')}`,
  (f) => {
    const m = S.materials.find((x) => x.id === f.mat);
    const qty = Number(f.qty), price = Number(f.price) || m.price;
    m.stock += qty; m.price = price;
    S.stockLog.push({ date: TODAY, name: m.name, unit: m.unit, qty, supplier: m.supplier, sum: qty * price });
    save(); toast('Приход записан'); route();
  });
}

// ---------- действия ----------
function shipOrder(o) {
  const risk = clientOverdue(o.clientId);
  const p = product(o.productId);
  const have = S.fg[p.id] || 0;
  const doShip = () => {
    const trucks = ['Фура 20 т', 'Фура 20 т (2)', 'Манипулятор', 'Самовывоз'];
    o.status = 'shipped'; o.delivery = TODAY;
    S.fg[p.id] = Math.max(0, have - o.qty);
    S.shipments.push({ id: 's' + Date.now(), orderId: o.id, date: TODAY, truck: trucks[S.shipments.length % 4], qty: o.qty });
    save(); route();
    toast(`${o.num} отгружен: ${num(o.qty, 1)} ${p.unit}, ~${Math.ceil(o.qty / p.perPallet)} поддонов списано со склада ГП`);
  };
  const warn = [];
  if (risk) warn.push(`У клиента просрочка ${money(risk)}.`);
  if (have < o.qty) warn.push(`На складе только ${num(have, 1)} ${p.unit} «${p.name}», а нужно ${num(o.qty, 1)}.`);
  if (warn.length) confirmBox(warn.join(' ') + ' Всё равно отгрузить?', doShip); else doShip();
}

function recordOutput() {
  const plan = toProduce(3).filter((x) => x.make);
  const def = plan[0] ? plan[0].p.id : 'd500';
  modal('Записать выпуск (после автоклава)', `
    ${field('Продукция', `<select name="product" class="input">${S.products.map((p) => `<option value="${p.id}" ${p.id === def ? 'selected' : ''}>${p.name}</option>`).join('')}</select>`)}
    ${field('Количество годной продукции (м³ или мешков)', `<input name="qty" type="number" min="0.1" step="0.1" class="input" value="${S.massifM3 * S.autoclaveLoad}" required>`)}
    ${field('Брак, %', '<input name="defect" type="number" min="0" max="100" step="0.1" value="2" class="input">')}`,
  (f) => {
    const p = product(f.product), qty = Number(f.qty), defect = Number(f.defect) || 0;
    const gross = qty / (1 - defect / 100);
    const lack = [];
    Object.entries(p.recipe).forEach(([k, v]) => { const m = S.materials.find((x) => x.id === k); if (m.stock < v * gross) lack.push(m.name); m.stock = Math.max(0, m.stock - v * gross); });
    S.fg[p.id] = (S.fg[p.id] || 0) + qty;
    S.productionLog.push({ date: TODAY, productId: p.id, qty, defect });
    save(); toast(`Выпуск записан: +${num(qty, 1)} ${p.unit}. Сырьё списано по рецептуре${lack.length ? ' (не хватило: ' + lack.join(', ') + ')' : ''}`); route();
  });
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  const o = t.dataset.id && S.orders.find((x) => x.id === t.dataset.id);
  switch (act) {
    case 'new-deal': newDeal(); return;
    case 'receive': receive(); return;
    case 'output': recordOutput(); return;
    case 'deal-filter': sessionStorage.setItem('deal-filter', t.dataset.v); break;
    case 'advance': {
      const next = FLOW[FLOW.indexOf(o.status) + 1];
      if (next === 'shipped') { shipOrder(o); return; }
      if (next === 'paid') { S.cash += debt(o); o.paid = total(o); }
      o.status = next; toast(`${o.num}: ${STATUSES[next].label}`); break;
    }
    case 'to-shop': o.status = 'production'; toast(`${o.num} передан в цех`); break;
    case 'ship': shipOrder(o); return;
    case 'mark-paid': S.cash += debt(o); o.paid = total(o); o.status = 'paid'; toast(`Оплата по ${o.num} получена`); break;
    case 'doc': openDoc(t.dataset.doc, o); return;
    case 'open-chat': sessionStorage.setItem('chat', t.dataset.id); break;
    case 'use-suggestion': $('.chat-form input').value = $('#suggestion').textContent; $('.chat-form input').focus(); return;
    case 'approve': S.payments.find((p) => p.id === t.dataset.id).approved = true; toast('Платёж согласован'); break;
    case 'order-material': {
      const m = S.materials.find((x) => x.id === t.dataset.id);
      const qty = Number(t.dataset.qty);
      S.payments.push({ id: 'p' + Date.now(), date: addDays(TODAY, 2), to: m.supplier, purpose: `${m.name}, ${num(qty)} ${m.unit}`, amount: qty * m.price, approved: false });
      m.stock += qty;
      S.stockLog.push({ date: TODAY, name: m.name, unit: m.unit, qty, supplier: m.supplier, sum: qty * m.price });
      toast('Заказ поставщику создан, платёж добавлен в календарь'); break;
    }
    case 'copy': copyText(t.dataset.text); return;
    case 'copy-report': copyText($('#report').textContent); return;
    case 'print-shift': printShift(); return;
    case 'reset': confirmBox('Сбросить все данные к демо-набору?', () => { S = seedData(); save(); route(); toast('Данные сброшены'); }); return;
    case 'toggle-nav': document.body.classList.toggle('nav-open'); return;
    case 'toggle-ai': $('#ai').classList.toggle('open'); $('#ai-input').focus(); return;
    default: return;
  }
  save(); renderNav(); route();
});

document.addEventListener('change', (e) => {
  if (e.target.dataset.act === 'report-date') { sessionStorage.setItem('report-date', e.target.value); route(); }
});

document.addEventListener('submit', (e) => {
  if (e.target.dataset.form === 'send-msg') {
    e.preventDefault();
    const text = e.target.text.value.trim();
    if (!text) return;
    const ch = S.chats.find((c) => c.id === (sessionStorage.getItem('chat') || S.chats[0].id)) || S.chats[0];
    ch.messages.push({ from: 'me', time: new Date().toTimeString().slice(0, 5), text });
    save(); route();
  }
});

function copyText(text) {
  try { navigator.clipboard.writeText(text).then(() => toast('Скопировано'), () => toast('Не удалось скопировать')); } catch (e) { toast('Не удалось скопировать'); }
}

function toast(text) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

// ---------- ИИ-ассистент (отвечает по данным системы) ----------
function aiAnswer(q) {
  const t = q.toLowerCase();
  const m = monthStats();
  if (/выручк|продаж|продал/.test(t)) {
    if (/вчера/.test(t)) return `Выручка вчера — ${money(revenueBetween(addDays(TODAY, -1), addDays(TODAY, -1)))}.`;
    if (/сегодня/.test(t)) return `Выручка сегодня — ${money(revenueBetween(TODAY, TODAY))}.`;
    return `С начала месяца — ${money(m.revenue)} (${Math.round(m.revenue / S.monthPlan * 100)}% плана). Прогноз на месяц — ${money(m.forecast)}.`;
  }
  if (/прибыл|рентаб/.test(t)) return `Чистая прибыль с начала месяца ≈ ${money(m.profit)}, прогноз на месяц — ${money(m.forecastProfit)}. Подробно — во вкладке «Деньги и прибыль».`;
  if (/долг|должн|дебитор|не плат|просроч/.test(t)) {
    const bad = S.clients.map((c) => [c, clientOverdue(c.id)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return bad.length ? 'Больше всего просрочили: ' + bad.map(([c, s]) => `${c.name} — ${money(s)}`).join('; ') + '.' : 'Просроченных долгов нет.';
  }
  if (/готов|наличи|газоблок|блок|поддон/.test(t)) return 'На складе готовой продукции: ' + S.products.map((p) => `${p.name} — ${num(S.fg[p.id] || 0, 1)} ${p.unit}`).join('; ') + '.';
  if (/цемент|склад|сыр|песок|извест|паст|алюмин|гипс/.test(t)) return S.materials.map((x) => `${x.name}: ${num(x.stock)} ${x.unit}, хватит на ${num(stockDays(x), 1)} дн.`).join('\n');
  if (/деньг|касс|счет|счёт|разрыв/.test(t)) { const fc = forecastDays(); const mn = fc.reduce((a, b) => (b.balance < a.balance ? b : a)); return `На счетах ${money(S.cash)}. Минимальный остаток в ближайшие 14 дней — ${money(mn.balance)} (${fmtDate(mn.date)}).`; }
  if (/отгруз|машин/.test(t)) { const os = S.orders.filter((o) => o.delivery === TODAY); return `Сегодня по плану ${os.length} отгрузок, уже отгружено ${os.filter(isShipped).length}. В цеху — ${S.orders.filter((o) => o.status === 'production').length} заказов.`; }
  if (/зарплат|фонд|kpi/.test(t)) return 'Начисления по каждому сотруднику — во вкладке «Зарплаты и KPI», считаются от продаж и объёма выпуска.';
  if (/отч[её]т/.test(t)) return dailyReport(addDays(TODAY, -1));
  return 'Я отвечаю по данным завода. Спросите, например: «выручка вчера», «кто должен», «сколько газоблока D500 на складе», «хватит ли извести», «сколько денег», «прибыль», «отчёт».';
}

$('#ai-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#ai-input');
  const q = inp.value.trim();
  if (!q) return;
  const log = $('#ai-log');
  log.insertAdjacentHTML('beforeend', `<div class="msg me"><div>${esc(q)}</div></div><div class="msg client"><div>${esc(aiAnswer(q)).replace(/\n/g, '<br>')}</div></div>`);
  inp.value = '';
  log.scrollTop = log.scrollHeight;
});

$('#company').textContent = S.company;
renderNav();
window.addEventListener('hashchange', route);
route();
