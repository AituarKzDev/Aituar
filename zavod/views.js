// Экраны. Каждый экран возвращает HTML; всё, что пришло из данных, проходит через esc().
const NAV = [
  { group: '', line: '', items: [['home', 'Главная', 'home']] },
  { group: 'Продажи', line: 'red', items: [['deals', 'Сделки', 'deals'], ['clients', 'Клиенты', 'clients'], ['chats', 'Переписка', 'chat'], ['awaiting', 'Ждём оплату', 'clock']] },
  { group: 'Производство', line: 'blue', items: [['production', 'План и автоклавы', 'factory'], ['stock', 'Склад', 'box'], ['supply', 'Снабжение', 'supply'], ['shipping', 'Отгрузки', 'truck']] },
  { group: 'Финансы', line: 'green', items: [['finance', 'Деньги', 'wallet'], ['profit', 'Прибыль', 'chart'], ['salary', 'Зарплата', 'badge'], ['reports', 'Отчёты', 'report']] },
  { group: '', line: '', items: [['config', 'Настройки', 'sliders']] },
];

function navCounts() {
  const c = {};
  const unread = S.chats.filter((x) => x.unread > 0).length;
  if (unread) c.chats = unread;
  const od = S.orders.filter((o) => overdueDays(o) > 0).length;
  if (od) c.awaiting = od;
  const low = S.materials.filter((m) => stockDays(m) < 7 && !inTransit(m)).length;
  if (low) c.supply = low;
  const ship = S.orders.filter((o) => !isShipped(o) && o.status !== 'offer' && o.delivery <= TODAY).length;
  if (ship) c.shipping = ship;
  const late = plan3().lateOrders.length;
  if (late) c.production = late;
  const appr = S.payments.filter((p) => p.status === 'planned' && daysBetween(TODAY, p.date) <= 2).length;
  if (appr) c.finance = appr;
  return c;
}

// ---------- мелкие помощники ----------
const aDeal = (o) => `<a href="#deal-${esc(o.id)}" class="ref">${esc(o.num)}</a>`;
const aClient = (id) => (client(id) ? `<a href="#client-${esc(id)}">${esc(clientName(id))}</a>` : esc(clientName(id)));
const qtyStr = (o) => `${num(o.qty, 1)}${NB}${esc(unitOf(o.productId))}`;
const prodShort = (id) => (product(id) ? esc(product(id).short) : '—');
const materialName = (id) => (material(id) ? material(id).name : 'Сырьё удалено');
const hhmm = (ts) => new Date(ts).toTimeString().slice(0, 5);
const dayTime = (ts) => { const d = new Date(ts); return `${fmtDayW(localISO(d))}, ${hhmm(ts)}`; };
const stampStr = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : `${fmtDate(localISO(d))} ${hhmm(d.getTime())}`; };
const whoStr = (by) => { const n = byWho(by); return n ? esc(n) : ''; };
const todayLong = () => cap(new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }));
const notFound = (text, back) => pageHead(text, 'Возможно, запись удалили.') + `<p><a class="btn" href="#${back}">Назад</a></p>`;
function whenCell(iso) {
  const d = daysBetween(TODAY, iso);
  if (d < 0) return `<span class="red">просрочено, ${fmtDate(iso)}</span>`;
  return d <= 1 ? `<b>${relDay(iso)}</b>` : fmtDayW(iso);
}
function nextStep(o) {
  switch (o.status) {
    case 'offer': return { label: 'Договор подписан', short: 'Договор', act: 'advance', icon: 'check' };
    case 'contract': return { label: 'Выставить счёт', short: 'Счёт', act: 'advance', icon: 'deals' };
    case 'invoice': return { label: 'Передать в работу', short: 'В работу', act: 'advance', icon: 'factory' };
    case 'production': return { label: 'Отгрузить', short: 'Отгрузить', act: 'ship', icon: 'truck' };
    case 'shipped': return toPay(o) > 0 ? { label: 'Принять оплату', short: 'Оплата', act: 'receive', icon: 'wallet' } : null;
    default: return null;
  }
}
const stepBtn = (o, cls = 'sm', short = false) => { const n = nextStep(o); return n ? wbtn(short ? n.short : n.label, n.act, { id: o.id, cls, title: n.label }) : ''; };

// Сколько продукции со склада уже закреплено за заказом (по очереди отгрузок)
let ALLOC = null, ALLOC_REV = -1;
function allocation() {
  if (ALLOC && ALLOC_REV === DATA_REV) return ALLOC;
  const left = {}, res = {};
  S.products.forEach((p) => (left[p.id] = Math.max(0, productStock(p))));
  S.orders.filter((o) => !isShipped(o) && o.status !== 'offer')
    .sort((a, b) => a.delivery.localeCompare(b.delivery) || String(a.created).localeCompare(String(b.created)))
    .forEach((o) => { const take = Math.min(left[o.productId] || 0, restQty(o)); left[o.productId] = (left[o.productId] || 0) - take; res[o.id] = take; });
  ALLOC = res; ALLOC_REV = DATA_REV;
  return res;
}
function covered(o) {
  const p = product(o.productId);
  if (!p) return 0;
  return o.status === 'offer' ? Math.min(Math.max(0, productStock(p)), o.qty) : allocation()[o.id] || 0;
}
function readiness(o) {
  if (isShipped(o)) return badge('Отгружено', 'teal');
  const p = product(o.productId);
  if (!p) return '—';
  const have = covered(o);
  const need = restQty(o);
  if (have >= need - 1e-9) return badge('На складе', 'teal');
  const ready = plan3().readyAt[o.id];
  const late = ready && ready > deadline(o);
  if (ready) return badge(`${late ? 'Опоздаем: ' : 'Будет '}${dayTime(ready)}`, late ? 'red' : 'amber');
  const fe = plan3().firstEnd[p.id];
  if (fe && fe <= deadline(o)) return badge(`В плане выпуска, ${dayTime(fe)}`, 'amber');
  return badge(`Не хватает ${num(need - have, 1)} ${esc(p.unit)}`, daysBetween(TODAY, o.delivery) <= 1 ? 'red' : 'amber');
}

function risks() {
  const out = [];
  const pl = plan3();
  if (pl.lateOrders.length) out.push({ level: 'red', text: `не успеваем к сроку ${pl.lateOrders.length} ${plural(pl.lateOrders.length, 'заказ', 'заказа', 'заказов')} (${pl.lateOrders.slice(0, 3).map((o) => o.num).join(', ')})` });
  S.materials.map((m) => ({ m, d: stockDays(m) })).filter((x) => x.d < 5).sort((a, b) => a.d - b.d).forEach(({ m, d }) => {
    out.push({ level: d < 3 && !inTransit(m) ? 'red' : 'amber', text: `${m.name}: хватит на ${fmtDays(d)}${inTransit(m) ? ', машина в пути' : ', не заказано'}` });
  });
  const fc = cashForecast(14), low = fc.reduce((a, b) => (b.balance < a.balance ? b : a), fc[0]);
  if (low && low.balance < S.settings.cashAlert) out.push({ level: 'red', text: `деньги опустятся до ${mln(low.balance)} к ${fmtDay(low.date)}` });
  const od = S.orders.reduce((s, o) => s + (overdueDays(o) > 0 ? debt(o) : 0), 0);
  if (od > 0) out.push({ level: 'amber', text: `клиенты просрочили оплату на ${mln(od)}` });
  return out;
}

// ---------- Главная ----------
function viewHome() {
  const s = S.settings, m = monthStats();
  const fc = cashForecast(14), low = fc.reduce((a, b) => (b.balance < a.balance ? b : a), fc[0]);
  const debtAll = S.orders.reduce((x, o) => x + debt(o), 0);
  const overdue = S.orders.reduce((x, o) => x + (overdueDays(o) > 0 ? debt(o) : 0), 0);
  const ratio = s.monthPlan ? m.forecast / s.monthPlan : 0;
  const mon = cap(monthName(m.key));
  const head = !m.revenue ? 'В этом месяце ещё не было отгрузок'
    : !s.monthPlan ? `${mon}: выручка ${mln(m.revenue)}, прогноз ${mln(m.forecast)}`
      : ratio >= 1 ? `${mon} идёт с опережением плана: прогноз ${mln(m.forecast)} при плане ${mln(s.monthPlan)}`
        : `${mon} идёт на ${pct(ratio)} плана: прогноз ${mln(m.forecast)} при плане ${mln(s.monthPlan)}`;
  const rs = risks();
  const lede = rs.length ? `Главное сейчас: ${rs.slice(0, 2).map((r) => r.text).join('; ')}.` : 'Сырья и денег хватает, все заказы успеваем к сроку.';
  const pl = plan3();
  const c = monthCurve(), toPlan = (s.monthPlan || 0) - m.revenue, daysLeft = c.dim - m.dom;
  const soon = S.orders.filter((o) => !isShipped(o) && o.status !== 'offer' && o.delivery <= addDays(TODAY, 1))
    .sort((a, b) => a.delivery.localeCompare(b.delivery));
  const debtors = S.clients.map((c) => ({ c, st: clientStats(c) })).filter((x) => x.st.debt > 0)
    .sort((a, b) => b.st.lateSum - a.st.lateSum || b.st.debt - a.st.debt).slice(0, 6);

  return pageHead(esc(head), esc(cap(lede)), wbtn('Новая сделка', 'new-deal', { icon: 'plus', cls: 'primary' }) + btn('Спросить помощника', 'ai-open', { icon: 'spark' }), `${esc(s.company)} · ${todayLong()}`)
    + flowLine(pl, debtAll, overdue)
    + `<div class="split">
      <div class="col-main">${section('Выручка с начала месяца', chartSlot('ch-month', drawMonthChart, 'tall'), { sub: 'Нарастающим итогом по отгрузкам. Пунктир — план, точки — прогноз до конца месяца.' })}</div>
      <div class="col-side figs">
        ${fig('Выручка с 1 числа', money(m.revenue), `${num(m.volume)} м³ отгружено`)}
        ${fig('Чистая прибыль', mln(m.profit), `маржа ${pct(m.margin)}, постоянные ${mln(m.fixed)}`, m.profit < 0 ? 'red' : '')}
        ${fig('Деньги сейчас', mln(cashNow()), `минимум за 2 недели: ${mln(low.balance)}, ${fmtDay(low.date)}`, low.balance < s.cashAlert ? 'red' : '')}
        ${toPlan > 0 ? fig('До плана месяца', mln(toPlan), daysLeft > 0 ? `по ${mln(toPlan / daysLeft)} в день до ${c.dim} числа` : 'месяц закончился') : fig('План месяца', 'выполнен', `сверх плана ${mln(-toPlan)}`, 'green')}
      </div></div>`
    + `<div class="grid2">
      ${section('Дела на сегодня', taskList(todayTasks()))}
      ${section('Отгрузки сегодня и завтра', table(['Заказ', 'Продукция', 'Готовность', ''],
        soon.map((o) => ({ href: '#deal-' + o.id, cells: [`${aDeal(o)}<small>${esc(clientName(o.clientId))}</small>`, `${prodShort(o.productId)}, ${qtyStr(o)}<small>${whenCell(o.delivery)}</small>`, readiness(o), wbtn('Отгрузить', 'ship', { id: o.id, cls: 'sm' })] })),
        { empty: 'На сегодня и завтра отгрузок нет.' }), { actions: `<a class="link" href="#shipping">Все отгрузки</a>` })}
    </div>`
    + `<div class="grid2">
      ${section('Сырьё: на сколько дней хватит', materialBars(), { actions: `<a class="link" href="#supply">Снабжение</a>` })}
      ${section('Кто должен', table(['Клиент', { t: 'Долг', num: true }, { t: 'Просрочено', num: true }, 'Статус'],
        debtors.map(({ c, st }) => ({ href: '#client-' + c.id, cells: [aClient(c.id), money(st.debt), st.lateSum ? `<span class="red">${money(st.lateSum)}</span>` : '—', badge(...RATING[st.rating])] })),
        { empty: 'Долгов нет.' }), { actions: `<a class="link" href="#awaiting">Все долги</a>` })}
    </div>`;
}

// Линия завода: от сделки до денег, как схема метро
function flowLine(pl, debtAll, overdue) {
  const open = S.orders.filter((o) => !isShipped(o) && o.status !== 'offer');
  const today = S.orders.filter((o) => !isShipped(o) && o.status !== 'offer' && o.delivery <= TODAY).length;
  const tomorrow = S.orders.filter((o) => !isShipped(o) && o.status !== 'offer' && o.delivery === addDays(TODAY, 1)).length;
  const fgPal = blocks().reduce((x, p) => x + Math.max(0, productStock(p)) / (p.perPallet || 1), 0);
  const st = [
    ['red', '#deals', 'Сделки в работе', `${open.length}`, mln(open.reduce((x, o) => x + total(o), 0)), false],
    ['blue', '#production', 'Выпуск за 48 часов', `${num(pl.planM3)}${NB}м³`, pl.lateOrders.length ? `опаздываем: ${pl.lateOrders.length}` : pl.makeM3 ? `под заказы ${num(pl.makeM3, 1)} м³` : pl.loads.length ? 'всё на склад' : 'автоклавы свободны', pl.lateOrders.length > 0],
    ['blue', '#stock', 'На складе', `${num(fgBlocksM3())}${NB}м³`, `${num(fgPal)} поддонов`, false],
    ['amber', '#shipping', 'Отгрузить', `${today}${NB}сегодня`, `завтра ${tomorrow}`, false],
    ['green', '#awaiting', 'Ждём оплату', mln(debtAll), overdue ? `просрочено ${mln(overdue)}` : 'просрочек нет', overdue > 0],
  ];
  return `<nav class="flow" aria-label="Линия завода">${st.map(([c, href, l, v, n, bad]) => `<a class="st ${c}${bad ? ' bad' : ''}" href="${href}"><span class="st-l">${l}</span><b class="st-v">${v}</b><small class="st-n">${n}</small></a>`).join('')}</nav>`;
}
function taskList(tasks) {
  if (!tasks.length) return empty('Срочных дел нет.');
  const writes = ['approve', 'receive-purchase', 'to-work'];
  return `<ul class="tasks">${tasks.map((t) => `<li class="task ${t.level}">${icon(t.icon)}<div class="tt"><b>${esc(t.text)}</b><small>${esc(t.sub)}</small></div>${(writes.includes(t.act) ? wbtn : btn)(t.label, t.act, { id: t.id, cls: 'sm' })}</li>`).join('')}</ul>`;
}
function materialBars() {
  return `<ul class="bars">${S.materials.map((m) => ({ m, d: stockDays(m) })).sort((a, b) => a.d - b.d).map(({ m, d }) => `<li>
    <span class="bl">${esc(m.name)}</span>${meter(Math.min(d, 30), 30, toneDays(d))}<span class="bv ${toneDays(d)}">${fmtDays(d)}</span>
    ${inTransit(m) ? `<small class="bt">в пути ${num(inTransit(m))} ${esc(m.unit)}</small>` : ''}</li>`).join('')}</ul>`;
}

// ---------- Сделки ----------
const DEAL_FILTERS = [
  ['work', 'Активные', (o) => !isShipped(o) || toPay(o) > 0],
  ['offer', 'КП', (o) => o.status === 'offer'], ['contract', 'Договор', (o) => o.status === 'contract'],
  ['invoice', 'Счёт', (o) => o.status === 'invoice'], ['production', 'В работе', (o) => o.status === 'production'],
  ['unpaid', 'Не оплачены', (o) => o.status !== 'offer' && toPay(o) > 0], ['overdue', 'Просрочка', (o) => overdueDays(o) > 0],
  ['shipped', 'Отгружены', isShipped], ['all', 'Все', () => true],
];
const shipCell = (o) => (isShipped(o) ? `<span class="muted">${fmtDate(o.delivery)}</span>` : whenCell(o.delivery));
function viewDeals() {
  const q = UI.dealQuery.trim().toLowerCase();
  const f = DEAL_FILTERS.find((x) => x[0] === UI.dealFilter) || DEAL_FILTERS[0];
  let list = S.orders.filter(f[2]);
  if (q) list = list.filter((o) => [o.num, clientName(o.clientId), productName(o.productId), o.manager, o.comment].join(' ').toLowerCase().includes(q));
  list.sort(f[0] === 'work' ? (a, b) => (isShipped(a) - isShipped(b)) || a.delivery.localeCompare(b.delivery)
    : ['offer', 'contract', 'invoice', 'production'].includes(f[0]) ? (a, b) => a.delivery.localeCompare(b.delivery)
      : (a, b) => b.delivery.localeCompare(a.delivery) || b.num.localeCompare(a.num, 'ru', { numeric: true }));
  const shown = list.slice(0, UI.dealLimit);
  const funnel = FLOW.filter((st) => st !== 'shipped').map((st) => {
    const os = S.orders.filter((o) => o.status === st);
    return fig(STATUSES[st].long, `${os.length}`, mln(os.reduce((x, o) => x + total(o), 0)));
  }).join('');
  const chips = DEAL_FILTERS.map(([k, label, fn]) => `<button type="button" class="chip${k === f[0] ? ' on' : ''}" data-act="deal-filter" data-id="${k}">${label}<span>${S.orders.filter(fn).length}</span></button>`).join('');
  const rows = shown.map((o) => ({
    href: '#deal-' + o.id,
    cells: [aDeal(o) + `<small class="nowrap">${prodShort(o.productId)}, ${qtyStr(o)}</small>`, aClient(o.clientId) + (o.comment ? `<small class="muted clip">${esc(o.comment)}</small>` : ''), money(total(o)), shipCell(o), `<span class="badges">${statusBadge(o)}${o.status === 'offer' ? '' : payBadge(o)}</span>`, stepBtn(o, 'sm', true)],
  }));
  const rest = list.length - shown.length;
  return pageHead('Сделки', `${S.orders.length} ${plural(S.orders.length, 'сделка', 'сделки', 'сделок')} в базе`, wbtn('Новая сделка', 'new-deal', { icon: 'plus', cls: 'primary' }))
    + `<div class="figs row">${funnel}</div>`
    + `<div class="toolbar"><div class="chips">${chips}</div><input class="input search" type="search" placeholder="Номер, клиент, менеджер" value="${esc(UI.dealQuery)}" data-filter="dealQuery" aria-label="Поиск сделок"></div>`
    + table(['Заказ', 'Клиент', { t: 'Сумма', num: true }, 'Отгрузка', 'Статус', ''], rows, { empty: q ? 'Ничего не нашлось.' : 'Здесь пока пусто.', stack: true })
    + (rest > 0 ? `<p class="more">${btn(rest > 60 ? `Показать ещё 60 из ${rest}` : `Показать ещё ${rest}`, 'deals-more')}</p>` : '');
}

function viewDeal(id) {
  const o = order(id);
  if (!o) return notFound('Сделка не найдена', 'deals');
  const c = client(o.clientId), p = product(o.productId);
  const lp = loadPlan(o.productId, o.qty);
  const idx = FLOW.indexOf(o.status);
  const ns = nextStep(o);
  const cost = unitCost(p) * o.qty, margin = goodsSum(o) - cost;
  const recs = (ix().receiptsBy[o.id] || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const ships = S.shipments.filter((s) => s.orderId === o.id);
  const log = (o.log || []).slice().reverse();
  const acts = [ns ? wbtn(ns.label, ns.act, { id: o.id, cls: 'primary', icon: ns.icon }) : '',
    o.status !== 'offer' && toPay(o) > 0 && (!ns || ns.act !== 'receive') ? wbtn('Принять оплату', 'receive', { id: o.id, icon: 'wallet' }) : '',
    wbtn('Изменить', 'edit-deal', { id: o.id, icon: 'edit' })].join('');
  const dueNote = isShipped(o) ? (toPay(o) > 0 ? (overdueDays(o) ? `просрочка ${overdueDays(o)} дн.` : `до ${fmtDay(dueDate(o))}`) : 'оплачено полностью') : 'предоплата по договорённости';
  const dl = [
    ['Клиент', aClient(o.clientId) + (c ? `<small>${esc(c.contact || '')}${c.phone ? ', ' + esc(c.phone) : ''}</small>` : '')],
    ['Продукция', p ? esc(p.name) : 'Продукция удалена'],
    ['Количество', `${qtyStr(o)} по ${money(o.price)}`],
    ['Поддоны', `${o.pallets} шт. ${o.palletCharge ? `в счёте по ${money(o.palletPrice ?? S.settings.palletDeposit)} (возвратные)` : 'без оплаты, возвратные'}`],
    ['Вес и машины', `${num(lp.kg / 1000, 1)} т, ${lp.trucks} ${plural(lp.trucks, 'машина', 'машины', 'машин')} по ${lp.perTruck} подд.`],
    ['Доставка', o.km > 0 ? `${num(o.km)} км, ${money(o.deliveryCost)}` : 'самовывоз'],
    ['Дата отгрузки', `${fmtDay(o.delivery)} (${relDay(o.delivery)})`],
    ['Менеджер', esc(o.manager || '—')],
    ['Создана', o.created ? fmtDay(o.created) : '—'],
    o.truck ? ['Машина', esc(o.truck)] : null,
    o.comment ? ['Комментарий', esc(o.comment)] : null,
  ].filter(Boolean);
  const docBtns = btn('КП', 'doc-offer', { id: o.id, icon: 'deals' }) + btn('Счёт на оплату', 'doc-invoice', { id: o.id, icon: 'wallet' })
    + btn('Накладная', 'doc-waybill', { id: o.id, icon: 'truck' }) + btn('Заявка в цех', 'doc-task', { id: o.id, icon: 'factory' });
  return pageHead(`${esc(o.num)} · ${esc(clientName(o.clientId))}`, `${statusBadge(o)} ${o.status === 'offer' ? '' : payBadge(o)} ${readiness(o)}`, acts)
    + `<ol class="stepper">${FLOW.map((st, i) => `<li class="${i < idx ? 'done' : i === idx ? 'cur' : ''}">${STATUSES[st].long}</li>`).join('')}</ol>`
    + `<div class="figs row">
      ${fig('Сумма заказа', money(total(o)), `товар ${money(goodsSum(o))}${palletSum(o) ? `, поддоны ${money(palletSum(o))}` : ''}${o.deliveryCost ? `, доставка ${money(o.deliveryCost)}` : ''}`)}
      ${fig('Оплачено', money(orderPaid(o)), total(o) ? pct(orderPaid(o) / total(o)) + ' суммы' : '')}
      ${fig('К оплате', money(toPay(o)), dueNote, overdueDays(o) ? 'red' : '')}
      ${fig('Маржа', money(margin), `${goodsSum(o) ? pct(margin / goodsSum(o)) : '—'}; сырьё и энергия ${money(cost)}`)}
    </div>`
    + `<div class="grid2">
      ${section('Условия', `<dl class="dl">${dl.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`)}
      <div>
        ${section('Документы', `<div class="btn-row">${docBtns}</div>`, { sub: 'Откроются для просмотра, печати и скачивания.' })}
        ${section('Оплаты', table(['Дата', { t: 'Сумма', num: true }, 'Способ', 'Кто', ''], recs.map((r) => [fmtDate(r.date), money(r.amount), esc(r.method || ''), r.hist ? '—' : whoStr(r.by), r.hist ? '' : wbtn('Удалить', 'del-receipt', { id: r.id, cls: 'sm ghost' })]), { empty: o.paid0 ? `Оплачено до начала учёта: ${money(o.paid0)}` : 'Оплат пока нет.' }) + (recs.length && o.paid0 ? `<p class="hint">Ещё оплачено до начала учёта: ${money(o.paid0)}</p>` : ''))}
        ${ships.length ? section('Отгрузки', table(['Дата', { t: 'Кол-во', num: true }, 'Поддоны', 'Машина', 'Кто'], ships.map((s) => [fmtDate(s.date), `${num(s.qty, 1)} ${esc(unitOf(s.productId))}`, s.pallets, esc(s.vehicle || ''), whoStr(s.by)]))) : ''}
        ${log.length ? section('История', `<ul class="log">${log.map((l) => `<li><b>${esc((STATUSES[l.st] || {}).long || l.st)}</b> <span class="muted">${stampStr(l.at)}${l.by ? ', ' + whoStr(l.by) : ''}</span></li>`).join('')}</ul>`) : ''}
      </div>
    </div>`
    + `<p class="danger-zone">${wbtn('Удалить сделку', 'del-deal', { id: o.id, cls: 'ghost danger', icon: 'trash' })}</p>`;
}

// ---------- Клиенты ----------
function viewClients() {
  const q = UI.clientQuery.trim().toLowerCase();
  let list = S.clients.map((c) => ({ c, st: clientStats(c) }));
  if (q) list = list.filter(({ c }) => [c.name, c.contact, c.phone, c.bin].join(' ').toLowerCase().includes(q));
  const sorts = { debt: (a, b) => b.st.lateSum - a.st.lateSum || b.st.debt - a.st.debt, bought: (a, b) => b.st.bought - a.st.bought, name: (a, b) => a.c.name.localeCompare(b.c.name, 'ru'), last: (a, b) => String(b.st.last).localeCompare(String(a.st.last)) };
  list.sort(sorts[UI.clientSort] || sorts.debt);
  const all = S.clients.map((c) => clientStats(c));
  const debtSum = all.reduce((s, x) => s + x.debt, 0), lateSum = all.reduce((s, x) => s + x.lateSum, 0), pal = all.reduce((s, x) => s + Math.max(0, x.pallets), 0);
  const active = all.filter((x) => x.last && x.last >= addDays(TODAY, -60)).length;
  const sortSel = `<select class="input" data-filter="clientSort" aria-label="Сортировка">${[['debt', 'Сначала должники'], ['bought', 'По сумме покупок'], ['last', 'По последней сделке'], ['name', 'По названию']].map(([k, l]) => opt(k, l, UI.clientSort === k)).join('')}</select>`;
  return pageHead('Клиенты', `${S.clients.length} в базе, ${active} покупали за 2 месяца`, wbtn('Новый клиент', 'new-client', { icon: 'plus', cls: 'primary' }))
    + `<div class="figs row">${fig('Нам должны', mln(debtSum))}${fig('Просрочено', mln(lateSum), '', lateSum ? 'red' : '')}${fig('Поддоны у клиентов', `${num(pal)} шт.`, `залог ${mln(pal * S.settings.palletDeposit)}`)}</div>`
    + `<div class="toolbar"><input class="input search" type="search" placeholder="Название, контакт, телефон, БИН" value="${esc(UI.clientQuery)}" data-filter="clientQuery" aria-label="Поиск клиентов">${sortSel}</div>`
    + table(['Клиент', 'Телефон', { t: 'Отсрочка', num: true }, { t: 'Куплено за год', num: true }, { t: 'Долг', num: true }, { t: 'Поддоны', num: true }, 'Статус'],
      list.map(({ c, st }) => ({ href: '#client-' + c.id, cells: [`${aClient(c.id)}<small class="muted">${esc(c.contact || '')}</small>`, esc(c.phone || ''), `${c.terms} дн.`, mln(st.bought), st.debt ? `${money(st.debt)}${st.lateSum ? `<small class="red">просрочено ${money(st.lateSum)}</small>` : ''}` : '—', st.pallets || '—', badge(...RATING[st.rating])] })),
      { empty: q ? 'Ничего не нашлось.' : 'Клиентов пока нет.' });
}

function viewClient(id) {
  const c = client(id);
  if (!c) return notFound('Клиент не найден', 'clients');
  const st = clientStats(c);
  const orders = st.orders.slice().sort((a, b) => b.delivery.localeCompare(a.delivery));
  const recs = S.receipts.filter((r) => order(r.orderId) && order(r.orderId).clientId === c.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const palMoves = [
    ...S.shipments.filter((s) => order(s.orderId) && order(s.orderId).clientId === c.id && s.pallets).map((s) => ({ date: s.date, qty: s.pallets, text: `Отгрузка ${order(s.orderId).num}` })),
    ...S.returns.filter((r) => r.clientId === c.id).map((r) => ({ date: r.date, qty: -r.qty, text: r.refund ? `Возврат, залог вернули ${money(r.refund)}` : 'Возврат на завод' })),
    ...S.adjustments.filter((a) => a.kind === 'pallets' && a.ref === c.id).map((a) => ({ date: a.date, qty: a.qty, text: `Сверка: ${a.reason || ''}` })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const chat = S.chats.find((x) => x.clientId === c.id);
  const dl = [['Контакт', esc(c.contact || '—')], ['Телефон', c.phone ? `<a href="tel:${esc(c.phone.replace(/[^+\d]/g, ''))}">${esc(c.phone)}</a>` : '—'], ['БИН', esc(c.bin || '—')], ['Адрес', esc(c.address || '—')], ['Отсрочка оплаты', `${c.terms} дн.`], c.note ? ['Заметка', esc(c.note)] : null].filter(Boolean);
  return pageHead(esc(c.name), badge(...RATING[st.rating]) + (st.last ? ` <span class="muted">последняя сделка ${fmtDay(st.last)}</span>` : ''),
    wbtn('Новая сделка', 'new-deal', { data: { client: c.id }, icon: 'plus', cls: 'primary' }) + wbtn('Изменить', 'edit-client', { id: c.id, icon: 'edit' }) + wbtn('Возврат поддонов', 'pallet-return', { id: c.id, icon: 'pallet' }) + btn('Акт сверки', 'doc-recon', { id: c.id, icon: 'report' }))
    + `<div class="figs row">
      ${fig('Куплено за год', mln(st.bought), `${st.shipped.length} ${plural(st.shipped.length, 'отгрузка', 'отгрузки', 'отгрузок')}`)}
      ${fig('Долг', money(st.debt), st.lateSum ? `просрочено ${money(st.lateSum)}, до ${st.maxLate} дн.` : 'просрочек нет', st.lateSum ? 'red' : '')}
      ${fig('Поддоны у клиента', `${st.pallets} шт.`, `залог ${money(st.pallets * S.settings.palletDeposit)}`, st.pallets >= 40 ? 'amber' : '')}
      ${fig('Сделок в работе', `${st.open}`)}
    </div>`
    + `<div class="grid2">
      ${section('Контакты', `<dl class="dl">${dl.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${chat ? `<p><a class="link" href="#chats" data-act="open-chat" data-id="${esc(chat.id)}">Открыть переписку</a></p>` : ''}`)}
      ${section('Поддоны', table(['Дата', 'Что', { t: 'Шт.', num: true }], palMoves.slice(0, 12).map((x) => [fmtDate(x.date), esc(x.text), x.qty > 0 ? '+' + x.qty : x.qty]), { empty: c.pallets0 ? `На начало учёта у клиента ${c.pallets0} шт.` : 'Движений поддонов нет.' }))}
    </div>`
    + section('Сделки', table(['Заказ', 'Продукция', { t: 'Кол-во', num: true }, { t: 'Сумма', num: true }, 'Отгрузка', 'Статус', 'Оплата', { t: 'К оплате', num: true }],
      orders.map((o) => ({ href: '#deal-' + o.id, cells: [aDeal(o), prodShort(o.productId), qtyStr(o), money(total(o)), fmtDate(o.delivery), statusBadge(o), o.status === 'offer' ? '' : payBadge(o), toPay(o) && o.status !== 'offer' ? money(toPay(o)) : '—'] })),
      { empty: 'Сделок пока нет.' }))
    + (recs.length ? section('Поступления оплат', table(['Дата', 'Заказ', 'Способ', { t: 'Сумма', num: true }], recs.slice(0, 20).map((r) => [fmtDate(r.date), aDeal(order(r.orderId)), esc(r.method || ''), money(r.amount)]))) : '')
    + `<p class="danger-zone">${wbtn('Удалить клиента', 'del-client', { id: c.id, cls: 'ghost danger', icon: 'trash' })}</p>`;
}

// ---------- Переписка ----------
const lastMsg = (ch) => ch.messages[ch.messages.length - 1];
function viewChats() {
  const chats = S.chats.slice().sort((a, b) => (b.unread > 0) - (a.unread > 0) || String(b.updated || '').localeCompare(String(a.updated || '')));
  const cur = S.chats.find((c) => c.id === UI.chat) || chats[0];
  if (cur) UI.chat = cur.id;
  const list = chats.map((ch) => {
    const lm = lastMsg(ch);
    return `<button type="button" class="chat-item${cur && ch.id === cur.id ? ' on' : ''}" data-act="open-chat" data-id="${esc(ch.id)}">
      <span class="ci-top"><b>${esc(ch.client)}</b>${ch.unread ? `<span class="count">${ch.unread}</span>` : ''}</span>
      <span class="ci-sub">${esc(ch.channel || '')}${lm ? ' · ' + esc(lm.text.slice(0, 70)) : ''}</span></button>`;
  }).join('');
  const draft = cur ? (UI.drafts[cur.id] || '') : '';
  const pane = !cur ? empty('Диалогов пока нет. Добавьте первый.') : `
    <div class="chat-head"><div><b>${esc(cur.client)}</b><small class="muted">${esc(cur.channel || '')}</small></div>
      <div class="acts">${cur.clientId && client(cur.clientId) ? `<a class="btn sm" href="#client-${esc(cur.clientId)}">Клиент</a>` : ''}${wbtn('Создать сделку', 'chat-deal', { id: cur.id, cls: 'sm', icon: 'plus' })}</div></div>
    <div class="msgs" id="msgs">${cur.messages.map((m) => `<div class="msg ${m.from === 'me' ? 'me' : 'them'}"><p>${esc(m.text)}</p><time>${esc(m.time || '')}${m.ai ? ' · черновик помощника' : ''}</time></div>`).join('') || empty('Сообщений нет.')}</div>
    <div class="composer">
      <textarea class="input" rows="3" data-draft="${esc(cur.id)}" placeholder="Ответ клиенту или сообщение, которое прислал клиент" aria-label="Текст сообщения">${esc(draft)}</textarea>
      <div class="btn-row">
        ${btn(Caps.sample ? 'Черновик ответа от Claude' : 'Подготовить ответ', 'chat-draft', { id: cur.id, icon: 'spark' })}
        <span class="grow"></span>
        ${wbtn('Записать от клиента', 'chat-in', { id: cur.id, cls: 'ghost' })}
        ${wbtn('Скопировать и записать ответ', 'chat-send', { id: cur.id, cls: 'primary', icon: 'send' })}
      </div>
      <p class="hint">Мессенджеры пока не подключены: ответ копируется, вы отправляете его клиенту в ${esc(cur.channel || 'мессенджере')}, а переписка остаётся здесь для всей команды.</p>
    </div>`;
  return pageHead('Переписка с клиентами', 'Запросы из WhatsApp, Telegram и Instagram в одном месте', wbtn('Новый диалог', 'new-chat', { icon: 'plus' }))
    + `<div class="chat"><div class="chat-list">${list || empty('Пусто')}</div><div class="chat-pane">${pane}</div></div>`;
}

// ---------- Ждём оплату ----------
function reminderText(o) {
  const c = client(o.clientId);
  return `Здравствуйте${c && c.contact ? ', ' + c.contact.split(' ')[0] : ''}! Напоминаем об оплате по заказу ${o.num} от ${fmtDay(o.delivery)} на сумму ${money(toPay(o))}. Срок оплаты был ${fmtDay(dueDate(o))}. Если оплата уже ушла, пришлите, пожалуйста, платёжку. Спасибо! ${S.settings.company}, ${S.settings.phone}`;
}
function viewAwaiting() {
  const list = S.orders.filter((o) => debt(o) > 0).sort((a, b) => overdueDays(b) - overdueDays(a) || dueDate(a).localeCompare(dueDate(b)));
  const pre = S.orders.filter((o) => ['invoice', 'production'].includes(o.status) && toPay(o) > 0).sort((a, b) => a.delivery.localeCompare(b.delivery));
  const bucket = (fn) => list.filter((o) => fn(overdueDays(o))).reduce((s, o) => s + debt(o), 0);
  const b0 = bucket((d) => d === 0), b1 = bucket((d) => d >= 1 && d <= 7), b2 = bucket((d) => d >= 8 && d <= 30), b3 = bucket((d) => d > 30);
  const week = list.filter((o) => overdueDays(o) === 0 && daysBetween(TODAY, dueDate(o)) <= 7).reduce((s, o) => s + debt(o), 0);
  const all = b0 + b1 + b2 + b3;
  return pageHead(all ? `Клиенты должны ${esc(mln(all))}, из них просрочено ${esc(mln(b1 + b2 + b3))}` : 'Все отгрузки оплачены', week ? `В ближайшие 7 дней по срокам должны заплатить ${esc(mln(week))}.` : '', '', `Ждём оплату · ${list.length} ${plural(list.length, 'отгрузка', 'отгрузки', 'отгрузок')} не оплачены полностью`)
    + `<div class="figs row">${fig('В срок', mln(b0))}${fig('Просрочка 1–7 дн.', mln(b1), '', b1 ? 'amber' : '')}${fig('8–30 дн.', mln(b2), '', b2 ? 'red' : '')}${fig('Больше 30 дн.', mln(b3), '', b3 ? 'red' : '')}</div>`
    + section('Долги по отгрузкам', table(['Клиент', 'Заказ', 'Отгружено', 'Срок оплаты', { t: 'Долг', num: true }, ''],
      list.map((o) => ({ href: '#deal-' + o.id, cells: [aClient(o.clientId), aDeal(o), fmtDate(o.delivery), overdueDays(o) ? `<span class="red">${fmtDate(dueDate(o))}, просрочка ${overdueDays(o)} дн.</span>` : fmtDate(dueDate(o)), money(debt(o)),
        `<span class="btn-row nowrap">${wbtn('Принять оплату', 'receive', { id: o.id, cls: 'sm' })}${overdueDays(o) ? btn('Напоминание', 'remind', { id: o.id, cls: 'sm ghost', icon: 'copy' }) : ''}</span>`] })),
      { empty: 'Долгов нет.' }))
    + section('Ждём предоплату', table(['Клиент', 'Заказ', 'Статус', 'Отгрузка', { t: 'К оплате', num: true }, ''],
      pre.map((o) => ({ href: '#deal-' + o.id, cells: [aClient(o.clientId), aDeal(o), statusBadge(o), whenCell(o.delivery), money(toPay(o)), wbtn('Принять оплату', 'receive', { id: o.id, cls: 'sm' })] })),
      { empty: 'Все счета в работе оплачены.' }), { sub: 'Счета и заказы в производстве, по которым ещё не пришли деньги.' });
}

// ---------- Производство ----------
function autoclaveTimeline(pl) {
  const s = S.settings, H = 3600e3, span = 48 * H, t0 = pl.t0;
  const ticks = [];
  for (let h = 0; h <= 48; h += 6) {
    const d = new Date(t0 + h * H);
    ticks.push(`<span class="tk" style="left:${(h / 48) * 100}%">${hhmm(d.getTime())}${h === 0 || d.getHours() < 6 ? `<small>${fmtDate(localISO(d))}</small>` : ''}</span>`);
  }
  const rows = Array.from({ length: Math.max(1, s.autoclaves) }, (_, a) => {
    const ls = pl.loads.filter((l) => l.autoclave === a && l.start < t0 + span);
    return `<div class="tl-row"><div class="tl-name">Автоклав ${a + 1}</div><div class="tl-track">${ls.map((l) => {
      const left = ((l.start - t0) / span) * 100, w = Math.min(100 - left, ((l.end - l.start) / span) * 100);
      const goal = l.orders.length ? l.orders.join(', ') + (l.forStock ? ` + ${l.forStock} на склад` : '') : 'на склад';
      const tip = `${l.label}: ${l.massifs} масс., ${dayTime(l.start)} — ${dayTime(l.end)}, ${goal}${l.late.length ? '. Опоздание: ' + l.late.map((o) => o.num).join(', ') : ''}`;
      return `<div class="tl-load${l.late.length ? ' late' : l.orders.length ? '' : ' stock'}" style="left:${left.toFixed(2)}%;width:${w.toFixed(2)}%" title="${esc(tip)}"><b>${esc(l.label)}</b><small>${hhmm(l.start)}–${hhmm(l.end)} · ${esc(goal)}</small></div>`;
    }).join('') || '<span class="tl-free">свободен</span>'}</div></div>`;
  }).join('');
  const beyond = pl.loads.filter((l) => l.start >= t0 + span).length;
  const legend = `<p class="tl-legend"><span><i class="lg-order"></i>под заказы</span><span><i class="lg-stock"></i>на склад</span><span><i class="lg-late"></i>не успеваем к 8:00 дня отгрузки</span></p>`;
  return `<div class="timeline"><div class="tl-row tl-head"><div></div><div class="tl-ticks">${ticks.join('')}</div></div>${rows}</div>${legend}${beyond ? `<p class="hint">Ещё ${beyond} ${plural(beyond, 'загрузка', 'загрузки', 'загрузок')} — позже 48 часов.</p>` : ''}`;
}
function viewProduction() {
  const pl = plan3(), s = S.settings;
  const from = addDays(TODAY, -14);
  const log = S.production.filter((p) => p.date > from).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.at || '').localeCompare(String(a.at || '')));
  const blockLog = log.filter((p) => unitOf(p.productId) === 'м³');
  const avgDefect = blockLog.length ? blockLog.reduce((x, p) => x + (p.defect || 0), 0) / blockLog.length : 0;
  const madeM3 = blockLog.reduce((x, p) => x + p.qty, 0);
  const nLate = pl.lateOrders.length;
  const head = nLate ? `Не успеваем к сроку ${nLate} ${plural(nLate, 'заказ', 'заказа', 'заказов')}`
    : pl.makeM3 ? `Под заказы на 3 дня выпускаем ${num(pl.makeM3, 1)} м³ — успеваем к сроку`
      : pl.loads.length ? 'Заказы на 3 дня закрыты складом, автоклавы работают на запас' : 'Заказы закрыты складом, запаса хватает — автоклавы свободны';
  const outTxt = pl.out.map((r) => `${r.p.short} ${num(r.order + r.stock)} м³`).join(', ');
  const lede = nLate ? `${pl.lateOrders.map((o) => `${o.num} (${clientName(o.clientId)}, ${relDay(o.delivery)})`).join('; ')}. Сдвиньте дату с клиентом или добавьте загрузку.`
    : `За 48 часов — ${pl.loads.length} ${plural(pl.loads.length, 'загрузка', 'загрузки', 'загрузок')} из ${pl.capacity48} возможных, ${num(pl.planM3)} м³${outTxt ? ': ' + outTxt : ''}. Брак за 2 недели ${num(avgDefect, 1)}% при норме ${num(s.normDefect, 1)}%.`;
  const matRows = S.materials.filter((m) => pl.need[m.id] > 0).map((m) => {
    const st = materialStock(m), need = pl.need[m.id], short = need > st;
    return [esc(m.name), `${num(need, need < 10 ? 2 : 0)} ${esc(m.unit)}`, `${num(st, st < 10 ? 2 : 0)} ${esc(m.unit)}`, short ? `<span class="red">не хватает ${num(need - st, 1)} ${esc(m.unit)}</span>` : '<span class="teal">хватает</span>'];
  });
  return pageHead(esc(head), `<span class="${pl.lateOrders.length ? 'red' : ''}">${esc(lede)}</span>`,
    wbtn('Записать выпуск', 'produce', { icon: 'plus', cls: 'primary' }) + btn('Сменное задание', 'doc-shift', { icon: 'print' }),
    `План и автоклавы · цикл ${s.cycleHours} ч, ${s.autoclaves} ${plural(s.autoclaves, 'автоклав', 'автоклава', 'автоклавов')} по ${s.autoclaveLoad} массивов`)
    + section('Загрузки автоклавов на 48 часов', autoclaveTimeline(pl), { sub: `Сначала срочные заказы, свободные циклы — на склад той марке, которой меньше всего в запасе (цель — ${pl.stockDays} ${plural(pl.stockDays, 'день', 'дня', 'дней')} продаж).` })
    + `<div class="grid2">
      ${section('Что выпускать', table(['Продукция', { t: 'К отгрузке за 3 дня', num: true }, { t: 'На складе', num: true }, { t: 'Выпуск за 48 ч', num: true }], planRows(pl), { empty: 'Заказов на 3 дня нет, запаса хватает.' }), { sub: 'Заказы со статусом «Договор» и дальше. Выпуск — объём массивов до брака.' })}
      ${section('Сырьё под план', table(['Сырьё', { t: 'Нужно', num: true }, { t: 'На складе', num: true }, 'Итог'], matRows, { empty: 'Под план сырьё не нужно.' }), { sub: `С учётом нормы брака ${num(s.normDefect, 1)}%.` })}
    </div>`
    + section('Выпуск за 2 недели', chartSlot('ch-prod', drawProdChart, 'short') + table(['Дата', 'Продукция', { t: 'Выпуск', num: true }, { t: 'Брак', num: true }, { t: 'Плотность', num: true }, 'Кто', ''],
      log.slice(0, UI.prodAll ? 60 : 8).map((p) => [fmtDayW(p.date), prodShort(p.productId), `${num(p.qty, 1)} ${esc(unitOf(p.productId))}`, p.defect != null ? `<span class="${p.defect > s.normDefect ? 'red' : ''}">${num(p.defect, 1)}%</span>` : '—', p.density ? `${num(p.density)} кг/м³` : '—', p.hist ? '—' : whoStr(p.by), p.hist ? '' : wbtn('Удалить', 'del-production', { id: p.id, cls: 'sm ghost' })]),
      { empty: 'Записей о выпуске нет.', stack: true }) + (log.length > 8 ? `<p class="more">${btn(UI.prodAll ? 'Свернуть' : `Показать все ${log.length}`, 'prod-all', { cls: 'sm' })}</p>` : ''),
      { sub: `Блоков выпущено ${num(madeM3)} м³, в среднем ${num(madeM3 / 14, 1)} м³ в день. Столбец — выпуск за день, красный — брак выше нормы.` });
}
function planRows(pl) {
  const ids = [...new Set([...pl.rows.map((r) => r.p.id), ...pl.out.map((r) => r.p.id)])];
  return ids.map((id) => {
    const p = product(id), r = pl.rows.find((x) => x.p.id === id), o = pl.out.find((x) => x.p.id === id), g = pl.glue.find((x) => x.p.id === id);
    const made = o ? o.order + o.stock : g ? g.qty : 0;
    const note = o ? [o.order ? `под заказы ${num(o.order)}` : '', o.stock ? `на склад ${num(o.stock)}` : ''].filter(Boolean).join(' · ') : g ? 'под заказы' : '';
    return [`<span title="${esc(p.name)}">${esc(p.short)}</span>`, r ? `${num(r.demand, 1)} ${esc(p.unit)}` : '—', `${num(Math.max(0, productStock(p)), 1)} ${esc(p.unit)}`, made ? `<b>${num(made, 1)} ${esc(p.unit)}</b>${note ? `<small class="muted">${note}</small>` : ''}` : '—'];
  });
}

// ---------- Склад ----------
function viewStock() {
  const reserved = {};
  S.orders.filter((o) => !isShipped(o) && o.status !== 'offer').forEach((o) => { reserved[o.productId] = (reserved[o.productId] || 0) + restQty(o); });
  const fgCost = S.products.reduce((x, p) => x + Math.max(0, productStock(p)) * unitCost(p), 0);
  const matSum = S.materials.reduce((x, m) => x + Math.max(0, materialStock(m)) * (m.price || 0), 0);
  const palMat = material(S.settings.palletMaterial);
  const atClients = S.clients.reduce((x, c) => x + Math.max(0, clientPallets(c)), 0);
  const adj = S.adjustments.filter((a) => a.kind !== 'cash').slice().sort((a, b) => String(b.at || b.date).localeCompare(String(a.at || a.date))).slice(0, 12);
  const refName = (a) => (a.kind === 'product' ? productName(a.ref) : a.kind === 'material' ? materialName(a.ref) : clientName(a.ref) + ', поддоны');
  const fg = fgBlocksM3(), spdAll = blocks().reduce((x, p) => x + salesPerDay(p), 0), daysAll = spdAll > 0 ? fg / spdAll : Infinity;
  const short = S.products.filter((p) => productStock(p) - (reserved[p.id] || 0) < -1e-9);
  const inPlan = (p) => plan3().out.some((r) => r.p.id === p.id) || plan3().glue.some((n) => n.p.id === p.id);
  const head = `На складе ${num(fg)} м³ газоблока${daysAll === Infinity ? '' : ` — хватит примерно на ${Math.round(daysAll)} ${plural(Math.round(daysAll), 'день', 'дня', 'дней')} продаж`}`;
  const lede = short.length ? `Под заказы не хватает: ${short.map((p) => `${p.short} ${num((reserved[p.id] || 0) - productStock(p), 1)} ${p.unit}${inPlan(p) ? ' (в плане выпуска)' : ''}`).join(', ')}.` : 'Под все заказы в работе продукции хватает. Остатки считаются из выпуска, отгрузок, приходов и инвентаризаций.';
  return pageHead(esc(head), esc(lede),
    wbtn('Приход сырья', 'receive-direct', { icon: 'supply' }) + wbtn('Инвентаризация', 'adjust', { icon: 'check' }) + wbtn('Записать выпуск', 'produce', { icon: 'plus', cls: 'primary' }), 'Склад · готовая продукция, сырьё и поддоны')
    + `<div class="figs row">${fig('Газоблок на складе', `${num(fgBlocksM3())}${NB}м³`, `по себестоимости ${mln(fgCost)}`)}${fig('Сырьё на складе', mln(matSum))}${palMat ? fig('Поддоны', `${num(materialStock(palMat))} шт.`, `ещё ${num(atClients)} шт. у клиентов`) : ''}</div>`
    + section('Готовая продукция', table(['Продукция', { t: 'На складе', num: true }, { t: 'Поддонов', num: true }, { t: 'Под заказы', num: true }, { t: 'Свободно', num: true }, { t: 'Продажи в день', num: true }, { t: 'Хватит на', num: true }],
      S.products.map((p) => {
        const st = productStock(p), res = reserved[p.id] || 0, free = st - res, spd = salesPerDay(p), days = spd > 0 ? Math.max(0, st) / spd : Infinity;
        return [esc(p.name), `${num(st, 1)} ${esc(p.unit)}`, num(Math.max(0, st) / (p.perPallet || 1)), res ? num(res, 1) : '—', free < 0 ? `<span class="red">${num(free, 1)}</span>` : num(free, 1), spd ? num(spd, 1) : '—', `<span class="${toneDays(days)}">${fmtDays(days)}</span>`];
      })))
    + section('Сырьё и упаковка', table(['Сырьё', { t: 'Остаток', num: true }, { t: 'Мин. запас', num: true }, { t: 'Расход в день', num: true }, 'Хватит на', { t: 'В пути', num: true }, { t: 'Сумма', num: true }],
      S.materials.map((m) => {
        const st = materialStock(m), d = stockDays(m), u = dailyUse(m);
        return [esc(m.name), `<span class="${st < m.min ? 'red' : ''}">${num(st, st < 10 ? 2 : 0)} ${esc(m.unit)}</span>`, num(m.min), u ? num(u, u < 10 ? 2 : 0) : '—', `<span class="meter-cell">${meter(Math.min(d, 30), 30, toneDays(d))}<span class="${toneDays(d)}">${fmtDays(d)}</span></span>`, inTransit(m) ? num(inTransit(m)) : '—', money(Math.max(0, st) * (m.price || 0))];
      })))
    + (adj.length ? section('Инвентаризации и поправки', table(['Дата', 'Позиция', { t: 'Поправка', num: true }, 'Причина', 'Кто'], adj.map((a) => [fmtDate(a.date), esc(refName(a)), (a.qty > 0 ? '+' : '') + num(a.qty, 2), esc(a.reason || ''), whoStr(a.by)]))) : '');
}

// ---------- Снабжение ----------
function roundUnit(q, unit) {
  if (q <= 0) return 0;
  if (unit === 'т') return q > 20 ? Math.ceil(q / 5) * 5 : Math.ceil(q);
  return q >= 100 ? Math.ceil(q / 50) * 50 : Math.ceil(q / 10) * 10;
}
function supplyRows() {
  return S.materials.map((m) => {
    const u = dailyUse(m), st = materialStock(m), tr = inTransit(m), d = stockDays(m), lead = m.lead || 2;
    const sug = roundUnit(Math.max(0, u * (14 + lead) - Math.max(0, st) - tr), m.unit);
    return { m, u, st, tr, d, lead, sug, urgent: !tr && d < lead + 2 };
  }).sort((a, b) => a.d - b.d);
}
function viewSupply() {
  const rows = supplyRows();
  const urgent = rows.filter((r) => r.urgent);
  const transit = S.purchases.filter((p) => p.status === 'ordered').sort((a, b) => String(a.eta || '').localeCompare(String(b.eta || '')));
  const hist = S.purchases.filter((p) => p.status === 'received').sort((a, b) => String(b.receivedDate || b.date).localeCompare(String(a.receivedDate || a.date))).slice(0, 15);
  const minDays = rows.length ? rows[0].d : Infinity;
  const head = urgent.length ? `Срочно заказать: ${urgent.map((r) => r.m.name).join(', ')}` : `Сырья хватает минимум на ${fmtDays(minDays)}`;
  const toBuy = rows.filter((r) => r.sug > 0).reduce((s, r) => s + r.sug * (r.m.price || 0), 0);
  return pageHead(esc(head), toBuy ? `Чтобы держать запас на 2 недели плюс срок поставки, нужно закупить на ${esc(mln(toBuy))}.` : 'Запас на 2 недели есть по всем позициям.', wbtn('Заказать сырьё', 'new-purchase', { icon: 'plus', cls: 'primary' }), 'Снабжение · что и когда заказывать, чтобы не остановить линию')
    + section('Рекомендуемые закупки', table(['Сырьё', { t: 'Остаток', num: true }, 'Хватит на', { t: 'Срок поставки', num: true }, { t: 'В пути', num: true }, { t: 'Заказать', num: true }, { t: 'Сумма', num: true }, 'Поставщик', ''],
      rows.map((r) => ({ cls: r.urgent ? 'warn' : '', cells: [esc(r.m.name), `${num(r.st, r.st < 10 ? 2 : 0)} ${esc(r.m.unit)}`, `<span class="${toneDays(r.d)}">${fmtDays(r.d)}</span>`, `${r.lead} дн.`, r.tr ? num(r.tr) : '—', r.sug ? `<b>${num(r.sug)} ${esc(r.m.unit)}</b>` : '—', r.sug ? money(r.sug * (r.m.price || 0)) : '—', esc(r.m.supplier || ''), r.sug ? wbtn('Заказать', 'new-purchase', { id: r.m.id, cls: 'sm', data: { qty: r.sug } }) : ''] }))),
      { sub: 'Расход — средний за 2 недели по журналу выпуска. Рекомендация покрывает 14 дней плюс срок поставки.' })
    + section('В пути', table(['Сырьё', { t: 'Кол-во', num: true }, 'Поставщик', 'Ожидаем', { t: 'Сумма', num: true }, ''],
      transit.map((p) => [esc(materialName(p.materialId)), `${num(p.qty)} ${esc(material(p.materialId) ? material(p.materialId).unit : '')}`, esc(p.supplier || ''), p.eta ? (p.eta < TODAY ? `<span class="red">${fmtDate(p.eta)}, задерживается</span>` : relDay(p.eta)) : '—', money(p.qty * (p.price || 0)),
        `<span class="btn-row nowrap">${wbtn('Принять', 'receive-purchase', { id: p.id, cls: 'sm' })}${wbtn('Отменить', 'cancel-purchase', { id: p.id, cls: 'sm ghost' })}</span>`]),
      { empty: 'Заказанного сырья в пути нет.' }))
    + section('Принято на склад', table(['Дата', 'Сырьё', { t: 'Кол-во', num: true }, { t: 'Цена', num: true }, { t: 'Сумма', num: true }, 'Поставщик', 'Кто'],
      hist.map((p) => [fmtDate(p.receivedDate || p.date), esc(materialName(p.materialId)), `${num(p.qty)} ${esc(material(p.materialId) ? material(p.materialId).unit : '')}`, money(p.price), money(p.qty * (p.price || 0)), esc(p.supplier || ''), p.hist ? '—' : whoStr(p.by)]),
      { empty: 'Приходов пока нет.' }));
}

// ---------- Отгрузки ----------
function viewShipping() {
  const queue = S.orders.filter((o) => !isShipped(o) && o.status !== 'offer' && o.delivery <= addDays(TODAY, 3)).sort((a, b) => a.delivery.localeCompare(b.delivery));
  const groups = [];
  queue.forEach((o) => {
    const key = o.delivery < TODAY ? 'late' : o.delivery;
    let g = groups.find((x) => x.key === key);
    if (!g) { g = { key, title: key === 'late' ? 'Просроченные отгрузки' : `${cap(relDay(key) === fmtDate(key) ? fmtDayW(key) : relDay(key) + ', ' + fmtDay(key))}`, orders: [] }; groups.push(g); }
    g.orders.push(o);
  });
  const recent = S.orders.filter((o) => isShipped(o) && o.delivery >= addDays(TODAY, -7)).sort((a, b) => b.delivery.localeCompare(a.delivery));
  const pal = S.clients.map((c) => ({ c, n: clientPallets(c) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const groupHtml = groups.map((g) => {
    const pals = g.orders.reduce((x, o) => x + (o.pallets || 0), 0);
    const trucks = g.orders.reduce((x, o) => x + (o.km > 0 ? loadPlan(o.productId, restQty(o)).trucks : 0), 0);
    const m3 = g.orders.filter((o) => unitOf(o.productId) === 'м³').reduce((x, o) => x + restQty(o), 0);
    return section(g.title, table(['Заказ', 'Клиент', 'Продукция', { t: 'Поддоны', num: true }, { t: 'Вес', num: true }, 'Доставка', 'Готовность', ''],
      g.orders.map((o) => { const lp = loadPlan(o.productId, restQty(o)); return { href: '#deal-' + o.id, cells: [aDeal(o), aClient(o.clientId), `${prodShort(o.productId)}, ${qtyStr(o)}`, o.pallets, `${num(lp.kg / 1000, 1)} т`, o.km > 0 ? `${num(o.km)} км, ${lp.trucks} маш.` : 'самовывоз', readiness(o), `<span class="btn-row nowrap">${wbtn('Отгрузить', 'ship', { id: o.id, cls: 'sm' })}${btn('Накладная', 'doc-waybill', { id: o.id, cls: 'sm ghost' })}</span>`] }; })),
      { cls: g.key === 'late' ? 'alert' : '', sub: `${num(m3, 1)} м³ блоков, ${pals} поддонов, ${trucks} ${plural(trucks, 'машина', 'машины', 'машин')} доставки` });
  }).join('');
  const late = queue.filter((o) => o.delivery < TODAY).length, today = queue.filter((o) => o.delivery === TODAY).length;
  const tomorrow = queue.filter((o) => o.delivery === addDays(TODAY, 1)).length;
  const notReady = queue.filter((o) => covered(o) < restQty(o) - 1e-9);
  const head = late ? `${late} ${plural(late, 'отгрузка просрочена', 'отгрузки просрочены', 'отгрузок просрочено')}${today ? `, сегодня ещё ${today}` : ''}`
    : today ? `Сегодня ${today} ${plural(today, 'отгрузка', 'отгрузки', 'отгрузок')}${tomorrow ? `, завтра ${tomorrow}` : ''}`
      : queue.length ? `Сегодня отгрузок нет, за 3 дня — ${queue.length}` : 'В ближайшие 3 дня отгрузок нет';
  const lede = notReady.length ? `Не всё есть на складе: ${notReady.map((o) => o.num).join(', ')} — смотрите готовность.` : queue.length ? 'Под все заказы очереди продукция есть на складе.' : '';
  return pageHead(esc(head), esc(lede), '', 'Отгрузки · очередь погрузки на 3 дня, машины и поддоны')
    + (groupHtml || section('Очередь погрузки', empty('В ближайшие 3 дня отгрузок нет.')))
    + `<div class="grid2">
      ${section('Отгружено за неделю', table(['Дата', 'Заказ', 'Клиент', { t: 'Кол-во', num: true }, 'Машина'], recent.slice(0, 20).map((o) => ({ href: '#deal-' + o.id, cells: [fmtDate(o.delivery), aDeal(o), aClient(o.clientId), qtyStr(o), esc(o.truck || '—')] })), { empty: 'За неделю отгрузок не было.' }))}
      ${section('Поддоны у клиентов', table(['Клиент', { t: 'Шт.', num: true }, { t: 'Залог', num: true }, ''], pal.map(({ c, n }) => [aClient(c.id), n, money(n * S.settings.palletDeposit), wbtn('Вернули', 'pallet-return', { id: c.id, cls: 'sm' })]), { empty: 'Все поддоны на заводе.' }), { sub: `Всего ${num(pal.reduce((x, y) => x + y.n, 0))} шт. Залог за поддон — ${money(S.settings.palletDeposit)}.` })}
    </div>`;
}

// ---------- Деньги ----------
const PAY_STATUS = { planned: ['Запланирован', 'gray'], approved: ['Согласован', 'blue'], paid: ['Оплачен', 'teal'] };
function viewFinance() {
  const fc = cashForecast(14), alert = S.settings.cashAlert;
  const low = fc.reduce((a, b) => (b.balance < a.balance ? b : a), fc[0]);
  const in7 = fc.slice(0, 7).reduce((s, d) => s + d.inflow, 0), out7 = fc.slice(0, 7).reduce((s, d) => s + d.outflow, 0);
  const head = `На счетах ${mln(cashNow())}. ` + (low.balance < alert ? `К ${fmtDay(low.date)} остаток упадёт до ${mln(low.balance)} — ниже порога ${mln(alert)}` : `За две недели остаток не опустится ниже ${mln(low.balance)}`);
  const unpaid = S.payments.filter((p) => p.status !== 'paid').sort((a, b) => a.date.localeCompare(b.date));
  const paid = S.payments.filter((p) => p.status === 'paid').sort((a, b) => String(b.paidDate || b.date).localeCompare(String(a.paidDate || a.date))).slice(0, 10);
  const recs = S.receipts.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.at || '').localeCompare(String(a.at || ''))).slice(0, 15);
  const payRow = (p) => [p.date < TODAY && p.status !== 'paid' ? `<span class="red nowrap">${fmtDate(p.date)}</span>` : `<span class="nowrap">${fmtDayW(p.date)}</span>`, esc(p.to), esc(p.purpose || ''), money(p.amount), badge(...(PAY_STATUS[p.status] || PAY_STATUS.planned)),
    `<span class="btn-row nowrap">${p.status === 'planned' ? wbtn('Согласовать', 'approve', { id: p.id, cls: 'sm' }) : ''}${p.status === 'approved' ? wbtn('Оплачено', 'pay', { id: p.id, cls: 'sm' }) : ''}${wbtn('Изменить', 'edit-payment', { id: p.id, cls: 'sm ghost' })}</span>`];
  return pageHead(esc(head), '', wbtn('Сверить остаток', 'cash-adjust', { icon: 'check' }) + wbtn('Новый платёж', 'new-payment', { icon: 'plus', cls: 'primary' }), 'Деньги · остаток, платёжный календарь и поступления')
    + `<div class="split"><div class="col-main">${section('Остаток денег на 2 недели', chartSlot('ch-cash', drawCashChart, 'tall'), { sub: 'Платежи по календарю и ожидаемые поступления от клиентов с учётом того, как они платят. Тёмный столбец — самый низкий остаток.' })}</div>
      <div class="col-side figs">${fig('Деньги сейчас', money(cashNow()))}${fig('Придёт за 7 дней', mln(in7), 'ожидаемо, по срокам оплаты')}${fig('Уйдёт за 7 дней', mln(out7), 'по платёжному календарю')}${fig('Минимум за 14 дней', mln(low.balance), fmtDay(low.date), low.balance < alert ? 'red' : '')}</div></div>`
    + section('Платёжный календарь', table(['Дата', 'Кому', 'Назначение', { t: 'Сумма', num: true }, 'Статус', ''], unpaid.map(payRow), { empty: 'Запланированных платежей нет.' }),
      { sub: `Всего к оплате ${money(unpaid.reduce((s, p) => s + p.amount, 0))}, согласовано ${money(unpaid.filter((p) => p.status === 'approved').reduce((s, p) => s + p.amount, 0))}.` })
    + `<div class="grid2">
      ${section('Поступления от клиентов', table(['Дата', 'Клиент', 'Заказ', { t: 'Сумма', num: true }, 'Способ'], recs.map((r) => { const o = order(r.orderId); return [fmtDate(r.date), o ? aClient(o.clientId) : '—', o ? aDeal(o) : '—', money(r.amount), esc(r.method || '')]; }), { empty: 'Поступлений пока нет: отмечайте оплаты в сделках.' }))}
      ${section('Оплачено недавно', table(['Дата', 'Кому', { t: 'Сумма', num: true }, 'Кто'], paid.map((p) => [fmtDate(p.paidDate || p.date), esc(p.to), money(p.amount), whoStr(p.paidBy)]), { empty: 'Оплаченных платежей пока нет.' }))}
    </div>`;
}

// ---------- Прибыль ----------
function viewProfit() {
  const m = monthStats(), s = S.settings;
  const fcCost = m.forecast * (1 - m.margin);
  const sold = {};
  m.orders.forEach((o) => { sold[o.productId] = (sold[o.productId] || 0) + o.qty; });
  const avgPrice = m.volume ? m.orders.filter((o) => unitOf(o.productId) === 'м³').reduce((x, o) => x + goodsSum(o), 0) / m.volume : (product('d500') || {}).price || 25000;
  const breakeven = m.margin > 0 ? s.fixedCosts / m.margin : 0;
  const top = S.products.slice().sort((a, b) => (sold[b.id] || 0) * b.price - (sold[a.id] || 0) * a.price)[0];
  const mon = monthName(m.key);
  const pl = [
    ['Выручка (товар)', m.revenue, m.forecast],
    ['Сырьё, энергия, упаковка', -m.cost, -fcCost],
    ['Маржинальный доход', m.revenue - m.cost, m.forecast - fcCost],
    ['Постоянные затраты', -m.fixed, -s.fixedCosts],
    ['Чистая прибыль', m.profit, m.forecastProfit],
  ];
  return pageHead(esc(`Прибыль за ${mon} на сегодня — ${mln(m.profit)}, прогноз на месяц — ${mln(m.forecastProfit)}`), breakeven ? esc(`Точка безубыточности — ${mln(breakeven)} выручки в месяц, примерно ${num(breakeven / avgPrice)} м³ при средней цене ${money(avgPrice)}.`) : '', '', `Прибыль · ${mon}, на сегодня и прогноз до конца месяца`)
    + `<div class="split"><div class="col-main">${section('Выручка и чистая прибыль по месяцам', chartSlot('ch-profit', drawProfitChart, 'tall'), { sub: 'Серые столбцы — выручка, зелёные — чистая прибыль, красные — убыток. Последний месяц — на сегодня.' })}</div>
      <div class="col-side">${section('Отчёт о прибыли', `<div class="tw"><table class="pl"><thead><tr><th></th><th class="n">На сегодня</th><th class="n">Прогноз</th></tr></thead><tbody>${pl.map(([l, a, b], i) => `<tr class="${i === 2 || i === 4 ? 'sum' : ''}"><td>${l}</td><td class="n ${a < 0 && i === 4 ? 'red' : ''}">${mln(a)}</td><td class="n ${b < 0 && i === 4 ? 'red' : ''}">${mln(b)}</td></tr>`).join('')}</tbody></table></div>`)}</div></div>`
    + section('Сколько зарабатываем на каждой позиции', table(['Продукция', { t: 'Цена', num: true }, { t: 'Себестоимость', num: true }, { t: 'Маржа на ед.', num: true }, { t: 'Маржа', num: true }, { t: 'Продано за месяц', num: true }, { t: 'Маржинальный доход', num: true }],
      S.products.map((p) => { const c = unitCost(p), mg = p.price - c; return [esc(p.name), money(p.price), money(c), money(mg), `<span class="${mg / p.price < 0.25 ? 'red' : ''}">${p.price ? pct(mg / p.price) : '—'}</span>`, sold[p.id] ? `${num(sold[p.id], 1)} ${esc(p.unit)}` : '—', sold[p.id] ? money(sold[p.id] * mg) : '—']; })),
      { sub: 'Себестоимость — сырьё по рецептуре и текущим ценам закупки плюс энергия, газ и прочие переменные затраты. Цены и рецептуры — в настройках.' })
    + `<div class="grid2">
      ${top ? section(`Из чего складывается себестоимость: ${esc(top.short)}`, `<ul class="bars">${costParts(top).map((x) => `<li><span class="bl">${esc(x.label)}</span>${meter(x.value, unitCost(top))}<span class="bv">${money(x.value)}</span></li>`).join('')}</ul>`) : ''}
      ${section('Что если', whatIfForm(), { sub: 'Прогноз прибыли месяца при других ценах и объёме. Ничего не сохраняется.' })}
    </div>`;
}
function whatIfForm() {
  const f = (k, label, v = 0) => `<label class="field inline"><span>${label}</span><input class="input" type="number" step="1" value="${v}" data-whatif="${k}"><em>%</em></label>`;
  return `<div class="whatif">${f('price', 'Цена продукции')}${f('volume', 'Объём продаж')}${f('cement', 'Цена цемента')}${f('lime', 'Цена извести')}${f('alu', 'Цена алюминиевой пасты')}</div><p class="whatif-out" id="whatif-out">${whatIfText({})}</p>`;
}
function whatIfText(d) {
  const m = monthStats(), k = m.dim / Math.max(1, m.dom);
  const g = (x) => (Number(d[x]) || 0) / 100;
  let base = 0, alt = 0;
  const vols = {};
  m.orders.forEach((o) => { vols[o.productId] = (vols[o.productId] || 0) + o.qty * k; });
  Object.entries(vols).forEach(([pid, v]) => {
    const p = product(pid);
    if (!p) return;
    const c = unitCost(p);
    const extra = ['cement', 'lime', 'alu'].reduce((x, mid) => x + ((p.recipe || {})[mid] || 0) * ((material(mid) || {}).price || 0) * g(mid), 0);
    const price = m.orders.filter((o) => o.productId === pid).reduce((x, o) => x + goodsSum(o), 0) / Math.max(1e-9, m.orders.filter((o) => o.productId === pid).reduce((x, o) => x + o.qty, 0));
    base += v * (price - c);
    alt += v * (1 + g('volume')) * (price * (1 + g('price')) - c - extra);
  });
  base -= S.settings.fixedCosts; alt -= S.settings.fixedCosts;
  const diff = alt - base;
  return `Прогноз прибыли за месяц: <b>${mln(alt)}</b> ${Math.abs(diff) > 1 ? `(${diff > 0 ? '+' : '−'}${mln(Math.abs(diff))} к текущему)` : '— как сейчас'}`;
}

// ---------- Зарплата ----------
function viewSalary() {
  if (staffHidden()) return pageHead('Зарплата', 'Оклады и начисления видит только администратор') + section('Сотрудники', empty('Список сотрудников и оклады видит только администратор. Если вам нужен доступ, попросите владельца.'));
  const rows = payroll(), m = monthStats();
  const now = rows.reduce((s, r) => s + r.now, 0), fcst = rows.reduce((s, r) => s + r.forecast, 0);
  return pageHead('Зарплата', `${cap(monthName(m.key))}: начислено на сегодня и прогноз за месяц`, wbtn('Запланировать выплату', 'salary-payment', { icon: 'wallet' }))
    + `<div class="figs row">${fig('Начислено на сегодня', money(now))}${fig('Прогноз за месяц', money(fcst))}${fig('Доля в выручке', m.forecast ? pct(fcst / m.forecast) : '—', 'от прогноза выручки')}</div>`
    + section('Сотрудники', table(['Сотрудник', 'Должность', { t: 'Оклад', num: true }, { t: 'Премия', num: true }, 'Как считается премия', { t: 'На сегодня', num: true }, { t: 'Прогноз', num: true }],
      rows.map((r) => [esc(r.e.name), esc(r.e.role || ''), money(r.base), r.kpi ? money(r.kpi) : '—', esc(r.note), `<b>${money(r.now)}</b>`, money(r.forecast)]), { empty: 'Сотрудников нет: добавьте их в настройках.' }),
      { sub: 'Оклад — пропорционально прошедшим рабочим дням. Премия менеджеров — процент от отгруженных продаж, производства — за каждый выпущенный кубометр. Оклады и ставки — в настройках.' });
}

// ---------- Отчёты ----------
function dayReport(date) {
  const ships = S.orders.filter((o) => isShipped(o) && o.delivery === date);
  const prod = S.production.filter((p) => p.date === date);
  const recs = S.receipts.filter((r) => r.date === date);
  const paid = S.payments.filter((p) => p.status === 'paid' && p.paidDate === date);
  const created = S.orders.filter((o) => o.created === date);
  const bought = S.purchases.filter((p) => p.status === 'received' && (p.receivedDate || p.date) === date && !p.hist);
  const prodBlocks = prod.filter((p) => unitOf(p.productId) === 'м³');
  return {
    date, ships, prod, recs, paid, created, bought,
    shipM3: volumeOf(ships), shipSum: ships.reduce((s, o) => s + goodsSum(o), 0),
    prodM3: prodBlocks.reduce((s, p) => s + p.qty, 0), defect: prodBlocks.length ? prodBlocks.reduce((s, p) => s + (p.defect || 0), 0) / prodBlocks.length : 0,
    in: recs.reduce((s, r) => s + r.amount, 0), out: paid.reduce((s, p) => s + p.amount, 0), newSum: created.reduce((s, o) => s + total(o), 0),
  };
}
function dayReportText(r) {
  const lines = [`${S.settings.company} — итоги дня, ${fmtDay(r.date)}`,
    `Отгружено: ${r.ships.length} ${plural(r.ships.length, 'заказ', 'заказа', 'заказов')}, ${num(r.shipM3, 1)} м³ на ${mln(r.shipSum)}`,
    `Выпущено: ${num(r.prodM3, 1)} м³${r.prod.length ? `, брак ${num(r.defect, 1)}%` : ''}`,
    `Поступило денег: ${mln(r.in)}`, `Оплачено поставщикам: ${mln(r.out)}`,
    `Новые сделки: ${r.created.length}${r.created.length ? ' на ' + mln(r.newSum) : ''}`];
  if (r.date === TODAY) {
    const od = S.orders.reduce((s, o) => s + (overdueDays(o) > 0 ? debt(o) : 0), 0);
    lines.push(`Деньги сейчас: ${mln(cashNow())}`, `Просроченный долг клиентов: ${mln(od)}`);
    const rs = risks();
    if (rs.length) lines.push('Внимание: ' + rs.slice(0, 3).map((x) => x.text).join('; '));
  }
  return lines.join('\n').replace(/\u00a0/g, ' ');
}
function journal(limit = 120) {
  const ev = [];
  const push = (at, by, text, href) => { if (at) ev.push({ at, by, text, href }); };
  S.orders.forEach((o) => {
    push(o.at, o.by, `Новая сделка ${o.num}: ${clientName(o.clientId)}, ${productName(o.productId)}, ${num(o.qty, 1)} ${unitOf(o.productId)}`, '#deal-' + o.id);
    (o.log || []).forEach((l) => push(l.at, l.by, `${o.num}: ${((STATUSES[l.st] || {}).long || l.st).toLowerCase()}`, '#deal-' + o.id));
  });
  S.receipts.forEach((r) => { const o = order(r.orderId); push(r.at, r.by, `Оплата ${money(r.amount)} по ${o ? o.num + ', ' + clientName(o.clientId) : 'заказу'} (${r.method || ''})`, o ? '#deal-' + o.id : ''); });
  S.shipments.forEach((s) => { const o = order(s.orderId); push(s.at, s.by, `Отгрузка ${o ? o.num : ''}: ${num(s.qty, 1)} ${unitOf(s.productId)}, ${s.pallets} подд., ${s.vehicle || ''}`, o ? '#deal-' + o.id : ''); });
  S.production.forEach((p) => push(p.at, p.by, `Выпуск: ${productName(p.productId)}, ${num(p.qty, 1)} ${unitOf(p.productId)}, брак ${num(p.defect || 0, 1)}%`, '#production'));
  S.purchases.forEach((p) => { const q = `${num(p.qty)} ${(material(p.materialId) || {}).unit || ''}`.trim(); push(p.at, p.by, `Заказ сырья: ${materialName(p.materialId)}, ${q}`, '#supply'); push(p.receivedAt, p.receivedBy, `Принято на склад: ${materialName(p.materialId)}, ${q}`, '#supply'); });
  S.returns.forEach((r) => push(r.at, r.by, `Возврат поддонов: ${clientName(r.clientId)}, ${r.qty} шт.`, '#client-' + r.clientId));
  S.adjustments.forEach((a) => push(a.at, a.by, `Поправка остатка (${a.kind === 'cash' ? 'деньги' : a.kind === 'product' ? productName(a.ref) : a.kind === 'material' ? materialName(a.ref) : 'поддоны ' + clientName(a.ref)}): ${a.qty > 0 ? '+' : ''}${num(a.qty, 2)}${a.reason ? ', ' + a.reason : ''}`, a.kind === 'cash' ? '#finance' : '#stock'));
  S.payments.forEach((p) => { push(p.at, p.by, `Новый платёж: ${p.to}, ${money(p.amount)}`, '#finance'); push(p.approvedAt, p.approvedBy, `Согласован платёж: ${p.to}, ${money(p.amount)}`, '#finance'); push(p.paidAt, p.paidBy, `Оплачен платёж: ${p.to}, ${money(p.amount)}`, '#finance'); });
  return ev.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit);
}
function viewReports() {
  const tabs = [['day', 'Итоги дня'], ['month', 'Месяц'], ['journal', 'Журнал действий']];
  const tab = tabs.some((t) => t[0] === UI.reportTab) ? UI.reportTab : 'day';
  const head = pageHead('Отчёты', 'Итоги дня для руководителя, разбор месяца и кто что сделал')
    + `<div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === tab}" class="tab${k === tab ? ' on' : ''}" data-act="report-tab" data-id="${k}">${l}</button>`).join('')}</div>`;
  if (tab === 'day') {
    const date = UI.reportDate || TODAY;
    const r = dayReport(date);
    const text = dayReportText(r);
    return head + `<div class="toolbar"><label class="field inline"><span>Дата</span><input class="input" type="date" value="${esc(date)}" max="${TODAY}" data-filter="reportDate"></label></div>`
      + `<div class="figs row">${fig('Отгружено', `${num(r.shipM3, 1)}${NB}м³`, mln(r.shipSum))}${fig('Выпущено', `${num(r.prodM3, 1)}${NB}м³`, r.prod.length ? `брак ${num(r.defect, 1)}%` : 'нет записей')}${fig('Поступило', mln(r.in))}${fig('Оплачено', mln(r.out))}${fig('Новые сделки', `${r.created.length}`, r.created.length ? mln(r.newSum) : '')}</div>`
      + `<div class="grid2">${section('Текст для руководителя', `<pre class="report-text">${esc(text)}</pre><div class="btn-row">${btn('Копировать', 'copy-report', { icon: 'copy' })}${Caps.sample ? btn('Разобрать с Claude', 'ai-report', { icon: 'spark' }) : ''}</div>${UI.aiAnalysis ? `<div class="ai-note">${esc(UI.aiAnalysis)}</div>` : ''}`, { sub: 'Можно отправить в WhatsApp или Telegram.' })}
        ${section('Отгрузки дня', table(['Заказ', 'Клиент', { t: 'Кол-во', num: true }, { t: 'Сумма', num: true }], r.ships.map((o) => ({ href: '#deal-' + o.id, cells: [aDeal(o), aClient(o.clientId), qtyStr(o), money(goodsSum(o))] })), { empty: 'Отгрузок не было.' }))}</div>`;
  }
  if (tab === 'month') {
    const keys = [...new Set([TODAY.slice(0, 7), ...S.orders.filter(isShipped).map((o) => o.delivery.slice(0, 7))])].sort().reverse();
    const key = keys.includes(UI.reportMonth) ? UI.reportMonth : keys[0];
    const m = monthStats(key);
    const byP = {}, byM = {}, byC = {};
    m.orders.forEach((o) => {
      const add = (obj, k) => { obj[k] ||= { qty: 0, sum: 0, n: 0, cost: 0 }; obj[k].qty += o.qty; obj[k].sum += goodsSum(o); obj[k].n++; obj[k].cost += unitCost(product(o.productId)) * o.qty; };
      add(byP, o.productId); add(byM, o.manager || '—'); add(byC, o.clientId);
    });
    const prodM = S.production.filter((p) => p.date.startsWith(key) && unitOf(p.productId) === 'м³');
    const sel = `<select class="input" data-filter="reportMonth" aria-label="Месяц">${keys.map((k) => opt(k, cap(monthName(k)) + ' ' + k.slice(0, 4), k === key)).join('')}</select>`;
    return head + `<div class="toolbar">${sel}${btn('Скачать таблицу', 'export-month', { icon: 'download', data: { month: key } })}</div>`
      + `<div class="figs row">${fig('Выручка', mln(m.revenue), `${num(m.volume)} м³`)}${fig('Маржинальный доход', mln(m.revenue - m.cost), pct(m.margin))}${fig('Чистая прибыль', mln(m.profit), key === TODAY.slice(0, 7) ? 'на сегодня' : '', m.profit < 0 ? 'red' : '')}${fig('Выпуск', `${num(prodM.reduce((s, p) => s + p.qty, 0))}${NB}м³`, prodM.length ? `брак ${num(prodM.reduce((s, p) => s + (p.defect || 0), 0) / prodM.length, 1)}%` : 'нет записей')}</div>`
      + `<div class="grid2">${section('По продукции', table(['Продукция', { t: 'Кол-во', num: true }, { t: 'Выручка', num: true }, { t: 'Маржа', num: true }], Object.entries(byP).sort((a, b) => b[1].sum - a[1].sum).map(([pid, x]) => [esc(productName(pid)), `${num(x.qty, 1)} ${esc(unitOf(pid))}`, money(x.sum), x.sum ? pct((x.sum - x.cost) / x.sum) : '—']), { empty: 'Отгрузок не было.' }))}
        ${section('По менеджерам', table(['Менеджер', { t: 'Сделок', num: true }, { t: 'Выручка', num: true }, { t: 'Доля', num: true }], Object.entries(byM).sort((a, b) => b[1].sum - a[1].sum).map(([k, x]) => [esc(k), x.n, money(x.sum), m.revenue ? pct(x.sum / m.revenue) : '—']), { empty: 'Отгрузок не было.' }))}</div>`
      + section('Крупнейшие клиенты месяца', table(['Клиент', { t: 'Отгрузок', num: true }, { t: 'Кол-во', num: true }, { t: 'Выручка', num: true }], Object.entries(byC).sort((a, b) => b[1].sum - a[1].sum).slice(0, 10).map(([cid, x]) => ({ href: '#client-' + cid, cells: [aClient(cid), x.n, num(x.qty, 1), money(x.sum)] })), { empty: 'Отгрузок не было.' }));
  }
  const ev = journal();
  return head + section('Журнал действий', ev.length ? `<ul class="journal">${ev.map((e) => `<li><time>${stampStr(e.at)}</time><span>${e.href ? `<a href="${esc(e.href)}">${esc(e.text)}</a>` : esc(e.text)}</span><small class="muted">${whoStr(e.by)}</small></li>`).join('')}</ul>` : empty('Здесь появятся действия команды: новые сделки, оплаты, отгрузки, выпуск, закупки.'),
    { sub: 'Последние 120 действий. Демо-данные, загруженные до начала учёта, сюда не попадают.' });
}

const VIEWS = {
  home: viewHome, deals: viewDeals, clients: viewClients, chats: viewChats, awaiting: viewAwaiting,
  production: viewProduction, stock: viewStock, supply: viewSupply, shipping: viewShipping,
  finance: viewFinance, profit: viewProfit, salary: viewSalary, reports: viewReports,
};
