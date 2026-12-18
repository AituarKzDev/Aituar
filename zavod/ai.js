// Помощник: отвечает на вопросы по данным завода. В Claude использует sample (с инструментами, если доступны),
// без него — встроенные ответы по правилам. Черновики ответов клиентам и разбор итогов дня.
const AI = { msgs: [], busy: false, ctrl: null, tools: null };
const AI_SUGGEST = ['Что сделать сегодня в первую очередь?', 'Кто должен больше всех и что с ними делать?', 'Хватит ли сырья на неделю?', 'Успеваем ли с заказами на 3 дня?', 'Сколько заработаем в этом месяце?'];
const clean = (t) => String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/\u00a0/g, ' ');
const plain = (s) => String(s).replace(/\u00a0/g, ' ');

// ---------- сводка данных для модели ----------
function snapshot() {
  const s = S.settings, m = monthStats(), pl = plan3();
  const fc = cashForecast(14), low = fc.reduce((a, b) => (b.balance < a.balance ? b : a), fc[0]);
  const debtors = S.clients.map((c) => ({ c, st: clientStats(c) })).filter((x) => x.st.debt > 0).sort((a, b) => b.st.lateSum - a.st.lateSum || b.st.debt - a.st.debt).slice(0, 8);
  const soon = S.orders.filter((o) => !isShipped(o) && o.status !== 'offer' && o.delivery <= addDays(TODAY, 3)).sort((a, b) => a.delivery.localeCompare(b.delivery));
  const pays = S.payments.filter((p) => p.status !== 'paid' && p.date <= addDays(TODAY, 7)).sort((a, b) => a.date.localeCompare(b.date));
  const L = [];
  L.push(`Сегодня ${todayLong()} (${TODAY}). Завод газобетонных блоков «${s.company}», ${s.city}. Данные демонстрационные, если пользователь не загрузил свои.`);
  L.push(`Месяц ${monthName(m.key)}: выручка с начала месяца ${mln(m.revenue)} (${num(m.volume)} м³), прогноз ${mln(m.forecast)}, план ${mln(s.monthPlan)}; маржинальность ${pct(m.margin)}; чистая прибыль на сегодня ${mln(m.profit)}, прогноз ${mln(m.forecastProfit)}; постоянные затраты в месяц ${mln(s.fixedCosts)}.`);
  L.push(`Деньги: сейчас ${mln(cashNow())}, порог тревоги ${mln(s.cashAlert)}, минимум за 14 дней ${mln(low.balance)} (${fmtDay(low.date)}).`);
  L.push('Долги клиентов: ' + (debtors.map(({ c, st }) => `${c.name} — долг ${mln(st.debt)}${st.lateSum ? `, просрочено ${mln(st.lateSum)} до ${st.maxLate} дн.` : ''}, отсрочка ${c.terms} дн.`).join('; ') || 'нет') + '.');
  L.push('Склад готовой продукции: ' + S.products.map((p) => `${p.short} ${num(productStock(p), 1)} ${p.unit} (цена ${money(p.price)}, себестоимость ${money(unitCost(p))})`).join('; ') + '.');
  L.push('Сырьё: ' + S.materials.map((x) => `${x.name} ${num(materialStock(x), 1)} ${x.unit}, хватит на ${fmtDays(stockDays(x))}${inTransit(x) ? `, в пути ${num(inTransit(x))}` : ''}, срок поставки ${x.lead || 2} дн.`).join('; ') + '.');
  L.push(`Производство: ${s.autoclaves} автоклава, загрузка ${s.autoclaveLoad} массивов по ${s.massifM3} м³, цикл ${s.cycleHours} ч. Под заказы на 3 дня выпустить ${num(pl.makeM3, 1)} м³ (${pl.massifCount} массивов). План автоклавов на 48 ч: ${pl.loads.length} загрузок, ${num(pl.planM3)} м³, из них на склад ${num(pl.stockM3)} м³ (цель — запас на ${pl.stockDays} дн. продаж). ${pl.lateOrders.length ? 'Не успеваем: ' + pl.lateOrders.map((o) => `${o.num} (${clientName(o.clientId)}, отгрузка ${o.delivery})`).join(', ') : 'Все заказы успеваем.'}`);
  L.push('Отгрузки на 3 дня: ' + (soon.map((o) => `${o.num} ${o.delivery} ${clientName(o.clientId)} ${product(o.productId) ? product(o.productId).short : ''} ${num(o.qty, 1)} ${unitOf(o.productId)}, статус ${STATUSES[o.status].long}, к оплате ${mln(toPay(o))}${covered(o) >= o.qty ? ', на складе' : ', нужно выпустить'}`).join('; ') || 'нет') + '.');
  L.push('Платежи на 7 дней: ' + (pays.map((p) => `${p.date} ${p.to} ${mln(p.amount)} (${PAY_STATUS[p.status][0].toLowerCase()})`).join('; ') || 'нет') + '.');
  L.push('Дела на сегодня: ' + (todayTasks().map((t) => `${t.text} (${t.sub})`).join('; ') || 'нет') + '.');
  return plain(L.join('\n'));
}

// ---------- инструменты для модели (только чтение) ----------
function aiTools() {
  if (AI.tools) return AI.tools;
  const orderRow = (o) => ({ num: o.num, client: clientName(o.clientId), product: productName(o.productId), qty: o.qty, unit: unitOf(o.productId), total: Math.round(total(o)), paid: Math.round(orderPaid(o)), toPay: Math.round(toPay(o)), delivery: o.delivery, status: STATUSES[o.status] ? STATUSES[o.status].long : o.status, overdueDays: overdueDays(o), manager: o.manager || '' });
  AI.tools = [
    { name: 'find_orders', description: 'Найти сделки (заказы). Фильтры необязательны. Возвращает до 40 сделок, новые сначала.',
      inputSchema: { type: 'object', properties: { client: { type: 'string', description: 'часть названия клиента' }, status: { type: 'string', enum: FLOW }, from: { type: 'string', description: 'дата отгрузки от, ГГГГ-ММ-ДД' }, to: { type: 'string' }, unpaid: { type: 'boolean', description: 'только с остатком к оплате' } } },
      execute: (a = {}) => {
        let os = S.orders.slice();
        if (a.client) { const q = String(a.client).toLowerCase(); os = os.filter((o) => clientName(o.clientId).toLowerCase().includes(q)); }
        if (a.status) os = os.filter((o) => o.status === a.status);
        if (a.from) os = os.filter((o) => o.delivery >= a.from);
        if (a.to) os = os.filter((o) => o.delivery <= a.to);
        if (a.unpaid) os = os.filter((o) => o.status !== 'offer' && toPay(o) > 0);
        return { count: os.length, orders: os.sort((x, y) => y.delivery.localeCompare(x.delivery)).slice(0, 40).map(orderRow) };
      } },
    { name: 'client_card', description: 'Карточка клиента: контакты, условия, долг, поддоны, последние сделки.',
      inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'часть названия клиента' } }, required: ['name'] },
      execute: (a = {}) => {
        const q = String(a.name || '').toLowerCase();
        const c = S.clients.find((x) => x.name.toLowerCase().includes(q) || (x.contact || '').toLowerCase().includes(q));
        if (!c) return { error: 'Клиент не найден', clients: S.clients.map((x) => x.name) };
        const st = clientStats(c);
        return { name: c.name, contact: c.contact, phone: c.phone, termsDays: c.terms, boughtYear: Math.round(st.bought), debt: Math.round(st.debt), overdue: Math.round(st.lateSum), maxOverdueDays: st.maxLate, pallets: st.pallets, rating: RATING[st.rating][0], orders: st.orders.sort((x, y) => y.delivery.localeCompare(x.delivery)).slice(0, 15).map(orderRow) };
      } },
    { name: 'month_report', description: 'Итоги месяца: выручка, маржа, прибыль, продажи по продукции и менеджерам.',
      inputSchema: { type: 'object', properties: { month: { type: 'string', description: 'ГГГГ-ММ, по умолчанию текущий' } } },
      execute: (a = {}) => {
        const key = /^\d{4}-\d{2}$/.test(a.month || '') ? a.month : TODAY.slice(0, 7);
        const m = monthStats(key), byP = {}, byM = {};
        m.orders.forEach((o) => { byP[productName(o.productId)] = (byP[productName(o.productId)] || 0) + goodsSum(o); byM[o.manager || '—'] = (byM[o.manager || '—'] || 0) + goodsSum(o); });
        const h = S.history.find((x) => x.month === key);
        return { month: key, revenue: Math.round(m.revenue), volumeM3: m.volume, margin: Math.round(m.margin * 100) / 100, profit: Math.round(m.profit), forecast: Math.round(m.forecast), byProduct: byP, byManager: byM, history: h || null };
      } },
    { name: 'cash_forecast', description: 'Прогноз остатка денег по дням на 14 дней и неоплаченные платежи.',
      inputSchema: { type: 'object', properties: {} },
      execute: () => ({ now: Math.round(cashNow()), days: cashForecast(14).map((d) => ({ date: d.date, in: Math.round(d.inflow), out: Math.round(d.outflow), balance: Math.round(d.balance) })), unpaid: S.payments.filter((p) => p.status !== 'paid').map((p) => ({ date: p.date, to: p.to, purpose: p.purpose, amount: p.amount, status: p.status })) }) },
    { name: 'production_plan', description: 'План производства на 3 дня: загрузки автоклавов, что выпускать, сырьё под план.',
      inputSchema: { type: 'object', properties: {} },
      execute: () => { const pl = plan3(); return { makeForOrdersM3: pl.makeM3, orderMassifs: pl.massifCount, plan48hM3: pl.planM3, forStockM3: pl.stockM3, stockTargetDays: pl.stockDays, loads: pl.loads.map((l) => ({ autoclave: l.autoclave + 1, products: l.label, massifs: l.massifs, forStockMassifs: l.forStock, orders: l.orders, start: new Date(l.start).toISOString(), end: new Date(l.end).toISOString(), late: l.late.map((o) => o.num) })), rows: pl.rows.map((r) => ({ product: r.p.name, demand: r.demand, stock: r.stock, make: r.make })), materialNeed: pl.need }; } },
  ];
  return AI.tools;
}

// ---------- ответы без Claude ----------
function ruleAnswer(q) {
  const t = q.toLowerCase();
  if (/долж|долг|дебитор|просроч/.test(t)) {
    const ds = S.clients.map((c) => ({ c, st: clientStats(c) })).filter((x) => x.st.debt > 0).sort((a, b) => b.st.lateSum - a.st.lateSum || b.st.debt - a.st.debt);
    if (!ds.length) return 'Долгов нет: все отгрузки оплачены.';
    return `Клиенты должны ${mln(ds.reduce((s, x) => s + x.st.debt, 0))}.\n` + ds.slice(0, 5).map(({ c, st }) => `— ${c.name}: ${mln(st.debt)}${st.lateSum ? `, просрочено ${mln(st.lateSum)} (до ${st.maxLate} дн.)` : ', в срок'}`).join('\n') + '\nПросроченным — позвонить сегодня; на странице «Ждём оплату» есть готовый текст напоминания. Новые отгрузки должникам — по предоплате.';
  }
  if (/сыр|извест|цемент|песок|паст|гипс|закуп|снабж|хватит/.test(t)) {
    const rows = supplyRows();
    return rows.map((r) => `— ${r.m.name}: ${num(r.st, 1)} ${r.m.unit}, хватит на ${fmtDays(r.d)}${r.tr ? `, в пути ${num(r.tr)}` : ''}${r.sug ? `; заказать ${num(r.sug)} ${r.m.unit}` : ''}`).join('\n') + (rows.some((r) => r.urgent) ? `\nСрочно: ${rows.filter((r) => r.urgent).map((r) => r.m.name).join(', ')} — срок поставки больше, чем осталось запаса.` : '\nСрочных закупок нет.');
  }
  if (/произв|автоклав|выпуск|успева|заливк/.test(t)) {
    const pl = plan3();
    return `${pl.makeM3 ? `Под заказы на 3 дня нужно выпустить ${num(pl.makeM3, 1)} м³ (${pl.massifCount} массивов)` : 'Заказы на 3 дня обеспечены складом'}. За 48 часов автоклавы выпустят ${num(pl.planM3)} м³, из них на склад ${num(pl.stockM3)} м³.\n` + pl.loads.slice(0, 6).map((l) => `— автоклав ${l.autoclave + 1}: ${l.label}, ${l.massifs} масс., ${dayTime(l.start)}–${hhmm(l.end)}, ${l.orders.length ? l.orders.join(', ') : 'на склад'}${l.late.length ? ' — опоздание' : ''}`).join('\n') + (pl.lateOrders.length ? `\nНе успеваем: ${pl.lateOrders.map((o) => o.num).join(', ')}. Договоритесь о переносе или добавьте смену.` : '\nВсе заказы успеваем к сроку.');
  }
  if (/прибыл|марж|заработ|выручк|план/.test(t)) {
    const m = monthStats();
    return `Выручка за ${monthName(m.key)} — ${mln(m.revenue)}, прогноз ${mln(m.forecast)} при плане ${mln(S.settings.monthPlan)}.\nМаржа ${pct(m.margin)}, чистая прибыль на сегодня ${mln(m.profit)}, прогноз на месяц ${mln(m.forecastProfit)}.`;
  }
  if (/деньг|касс|остаток|платеж|платёж|разрыв/.test(t)) {
    const fc = cashForecast(14), low = fc.reduce((a, b) => (b.balance < a.balance ? b : a), fc[0]);
    return `Сейчас ${mln(cashNow())}. Минимум за 2 недели — ${mln(low.balance)} (${fmtDay(low.date)})${low.balance < S.settings.cashAlert ? ' — ниже порога: перенесите несрочные платежи и соберите просроченные долги' : ', кассового разрыва не видно'}.`;
  }
  if (/склад|остат|налич/.test(t)) return 'На складе: ' + S.products.map((p) => `${p.short} ${num(productStock(p), 1)} ${p.unit}`).join(', ') + '.';
  const ts = todayTasks();
  return ts.length ? 'Сегодня в первую очередь:\n' + ts.slice(0, 7).map((x) => `— ${x.text} (${x.sub})`).join('\n') : 'Срочных дел нет. Загляните в план производства и снабжение.';
}

// ---------- панель помощника ----------
function aiPanel() {
  let el = document.getElementById('ai');
  if (el) return el;
  el = document.createElement('aside');
  el.id = 'ai';
  el.className = 'drawer';
  el.setAttribute('aria-label', 'Помощник');
  el.hidden = true;
  el.innerHTML = `<div class="dr-h"><div><b>Помощник</b><small class="muted" id="ai-mode"></small></div><button type="button" class="icon-btn" data-act="ai-close" aria-label="Закрыть">${icon('x')}</button></div>
    <div class="dr-b" id="ai-msgs" aria-live="polite"></div>
    <div class="dr-s" id="ai-sugg"></div>
    <form class="dr-f" id="ai-form"><textarea class="input" id="ai-q" rows="2" placeholder="Спросите о заказах, долгах, сырье, деньгах" aria-label="Вопрос помощнику"></textarea>
      <div class="btn-row"><button type="button" class="btn ghost sm" data-act="ai-clear">Новый разговор</button><span class="grow"></span><button type="button" class="btn" data-act="ai-stop" hidden>${icon('stop')}<span>Стоп</span></button><button class="btn primary" type="submit">${icon('send')}<span>Спросить</span></button></div></form>`;
  document.body.appendChild(el);
  el.querySelector('#ai-form').addEventListener('submit', (e) => { e.preventDefault(); aiAsk(el.querySelector('#ai-q').value); });
  el.querySelector('#ai-q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); aiAsk(e.target.value); } });
  return el;
}
function aiRender() {
  const el = aiPanel();
  el.querySelector('#ai-mode').textContent = Caps.sample ? 'Claude отвечает по данным завода' : 'Встроенные ответы по данным завода';
  const box = el.querySelector('#ai-msgs');
  box.innerHTML = AI.msgs.length ? AI.msgs.map((m) => `<div class="msg ${m.role === 'user' ? 'me' : 'them'}"><p>${esc(m.content || (m.pending ? 'Думаю…' : ''))}</p></div>`).join('')
    : `<p class="hint">Помощник видит сделки, склад, деньги и план производства. Ответы — подсказка: решения принимаете вы.</p>`;
  box.scrollTop = box.scrollHeight;
  el.querySelector('#ai-sugg').innerHTML = AI.msgs.length ? '' : AI_SUGGEST.map((s) => `<button type="button" class="chip" data-act="ai-suggest" data-id="${esc(s)}">${esc(s)}</button>`).join('');
  el.querySelector('[data-act="ai-stop"]').hidden = !AI.busy;
  el.querySelector('button[type="submit"]').disabled = AI.busy;
}
function aiOpen() {
  const el = aiPanel();
  el.hidden = false;
  document.body.classList.add('ai-open');
  aiRender();
  setTimeout(() => el.querySelector('#ai-q').focus(), 0);
}
function aiClose() { const el = document.getElementById('ai'); if (el) el.hidden = true; document.body.classList.remove('ai-open'); }

function aiFail(e, where) {
  const code = e && e.code;
  if (code === 'cancelled' || (e && e.name === 'AbortError')) return '';
  if (code === 'not_granted') { Caps.sample = null; render(); return 'Доступ к Claude не выдан — включил встроенные ответы.'; }
  if (code === 'rate_limited') return 'Слишком много запросов подряд. Подождите минуту и спросите снова.';
  if (code === 'refused') return 'Claude не стал отвечать на этот запрос.';
  return `Не удалось получить ответ${where ? ' ' + where : ''}. Попробуйте ещё раз.`;
}

async function aiAsk(text) {
  const q = String(text || '').trim();
  if (!q || AI.busy) return;
  const el = aiPanel();
  el.querySelector('#ai-q').value = '';
  AI.msgs.push({ role: 'user', content: q });
  if (!Caps.sample) {
    AI.msgs.push({ role: 'assistant', content: ruleAnswer(q) });
    return aiRender();
  }
  const ans = { role: 'assistant', content: '', pending: true };
  AI.msgs.push(ans);
  AI.busy = true;
  AI.ctrl = new AbortController();
  aiRender();
  const opts = { signal: AI.ctrl.signal, modelTier: 'default', onText: ({ text: t }) => { ans.content = clean(t); ans.pending = false; aiRender(); } };
  try {
    let lim = null;
    try { lim = await Caps.sample.limits(); } catch (e) { lim = null; }
    const useTools = !!(lim && lim.tools);
    if (useTools) opts.tools = aiTools(); else opts.cache = false;
    const intro = `Ты — помощник руководителя завода газобетонных блоков. Отвечай по-русски, коротко и по делу: сначала вывод, потом 2–5 пунктов с тире. Без Markdown-разметки. Опирайся только на данные завода ниже${useTools ? ' и на инструменты для подробностей' : ''}; если данных не хватает — так и скажи. Суммы в тенге.\n\nДанные завода:\n${snapshot()}`;
    const hist = AI.msgs.filter((m) => !m.pending && m.content).slice(-10);
    while (hist.length && hist[0].role !== 'user') hist.shift();
    const turns = hist.map((m) => ({ role: m.role, content: m.content }));
    turns[0] = { role: 'user', content: intro + '\n\nВопрос: ' + turns[0].content };
    const r = await Caps.sample(turns, opts);
    ans.content = clean(r.text) + (r.truncated ? '\n…ответ обрезан' : '');
  } catch (e) {
    const msg = aiFail(e);
    const partial = e && e.text ? clean(e.text) : ans.content;
    ans.content = [partial, msg].filter(Boolean).join('\n\n') || 'Остановлено.';
  }
  ans.pending = false;
  AI.busy = false; AI.ctrl = null;
  aiRender();
}

// ---------- черновик ответа клиенту ----------
async function aiChatDraft(ch) {
  if (AI.draftBusy) return;
  const c = client(ch.clientId);
  const s = S.settings;
  const prices = S.products.map((p) => `${p.name}: ${money(p.price)} за ${p.unit}, свободно на складе ${num(Math.max(0, productStock(p) - reservedBy(p.id)), 1)} ${p.unit}, на поддоне ${num(p.perPallet, 2)} ${p.unit}`).join('\n');
  const cl = c ? (() => { const st = clientStats(c); return `${c.name}, контакт ${c.contact || '—'}, отсрочка ${c.terms} дн., долг ${mln(st.debt)}${st.lateSum ? `, просрочено ${mln(st.lateSum)}` : ''}. Открытые заказы: ${st.orders.filter((o) => !isShipped(o)).map((o) => `${o.num} ${productName(o.productId)} ${num(o.qty, 1)} ${unitOf(o.productId)}, отгрузка ${o.delivery}, ${STATUSES[o.status].long}`).join('; ') || 'нет'}.`; })() : 'Клиента ещё нет в базе.';
  const conv = ch.messages.slice(-12).map((m) => `${m.from === 'me' ? 'Мы' : 'Клиент'}: ${m.text}`).join('\n');
  const prompt = plain(`Ты — менеджер по продажам завода газобетонных блоков «${s.company}» (${s.city}). Напиши ответ клиенту в ${ch.channel || 'мессенджере'}: вежливо, на «Вы», 2–5 предложений, по-русски, без Markdown. Используй только данные ниже; если не хватает адреса, объёма или марки — вежливо уточни. Не обещай скидок и сроков, которых нет в данных.

Прайс и наличие:
${prices}
Изготовление под заказ — 2–3 дня (заливка, резка, автоклав). Доставка — ${money(s.deliveryBase)} за машину плюс ${money(s.deliveryPerKm)} за км; в машину входит ${s.truckPallets} поддонов или ${s.truckTons} т. Поддоны возвратные, залог ${money(s.palletDeposit)} за штуку. Сегодня ${todayLong()}.
Клиент: ${cl}

Переписка:
${conv || '(пока пусто)'}

Напиши только текст ответа.`);
  AI.draftBusy = true;
  toast('Claude пишет черновик…');
  const set = (t) => { UI.drafts[ch.id] = t; const ta = document.querySelector(`textarea[data-draft="${CSS.escape(ch.id)}"]`); if (ta) ta.value = t; };
  try {
    const r = await Caps.sample(prompt, { modelTier: 'quick', cache: false, onText: ({ text }) => set(clean(text)) });
    set(clean(r.text).trim());
    UI.draftFromAi = ch.id;
  } catch (e) {
    const msg = aiFail(e, 'от Claude');
    if (msg) toast(msg);
    if (!UI.drafts[ch.id]) set(ruleDraft(ch));
  }
  AI.draftBusy = false;
}

// ---------- разбор итогов дня ----------
async function aiReport() {
  if (!Caps.sample || AI.reportBusy) return;
  const r = dayReport(UI.reportDate || TODAY);
  const prompt = plain(`Ты — финансовый директор завода газобетонных блоков. Ниже итоги дня и состояние завода. Дай руководителю 3–5 конкретных рекомендаций на завтра: что сделать, с кем связаться, какие риски закрыть. Каждая рекомендация — одна строка, начинай с тире. По-русски, без Markdown.

Итоги дня:
${dayReportText(r)}

Состояние завода:
${snapshot()}`);
  AI.reportBusy = true;
  UI.aiAnalysis = 'Claude разбирает отчёт…';
  render();
  try {
    const res = await Caps.sample(prompt, { modelTier: 'default', onText: ({ text }) => { UI.aiAnalysis = clean(text); const el = document.querySelector('.ai-note'); if (el) el.textContent = UI.aiAnalysis; } });
    UI.aiAnalysis = clean(res.text).trim();
  } catch (e) {
    UI.aiAnalysis = aiFail(e, 'от Claude') || '';
  }
  AI.reportBusy = false;
  render();
}

ACT['ai-open'] = () => aiOpen();
ACT['ai-close'] = () => aiClose();
ACT['ai-stop'] = () => { if (AI.ctrl) AI.ctrl.abort(); };
ACT['ai-clear'] = () => { if (AI.ctrl) AI.ctrl.abort(); AI.msgs = []; aiRender(); };
ACT['ai-suggest'] = (id) => aiAsk(id);
ACT['ai-report'] = () => aiReport();
