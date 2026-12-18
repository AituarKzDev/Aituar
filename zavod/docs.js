// Документы: КП, счёт на оплату, накладная, заявка в цех, сменное задание, акт сверки.
// Показываются в окне на странице; можно распечатать или скачать отдельным файлом.
const DOC_CSS = `
.doc{background:#fff;color:#111;font:13px/1.45 Inter,Arial,sans-serif;padding:28px 32px;max-width:800px;margin:0 auto}
.doc h1{font:600 19px/1.3 Inter,Arial,sans-serif;margin:16px 0 12px}
.doc h3{font-size:13px;margin:16px 0 6px}
.doc p{margin:6px 0}
.doc table{width:100%;border-collapse:collapse;margin:8px 0}
.doc th,.doc td{border:1px solid #888;padding:4px 6px;text-align:left;vertical-align:top}
.doc th{background:#f1f1f1;font-weight:600}
.doc td.r,.doc th.r{text-align:right;white-space:nowrap}
.doc .plain td{border:0;padding:2px 6px 2px 0}
.doc .muted{color:#555}
.doc .top{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #111;padding-bottom:8px}
.doc .top b{font-size:15px}
.doc .sign{display:flex;gap:40px;margin-top:28px;flex-wrap:wrap}
.doc .sign span{display:inline-block;min-width:200px;border-bottom:1px solid #111;margin-left:6px}
.doc .total td{font-weight:600}
.doc .note{border:1px solid #888;padding:6px 8px;font-size:12px}
`;
document.head.insertAdjacentHTML('beforeend', `<style>${DOC_CSS}</style>`);

// ---------- сумма прописью ----------
function words999(n, female) {
  const ones = ['', female ? 'одна' : 'один', female ? 'две' : 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
  const teens = ['десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
  const tens = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
  const hundreds = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];
  const t = n % 100;
  return [hundreds[Math.floor(n / 100)], t >= 10 && t < 20 ? teens[t - 10] : tens[Math.floor(t / 10)], t >= 10 && t < 20 ? '' : ones[t % 10]].filter(Boolean).join(' ');
}
function sumWords(amount) {
  const a = Math.round((Number(amount) || 0) * 100) / 100;
  const whole = Math.floor(a), tiyn = Math.round((a - whole) * 100);
  const parts = [];
  let rest = whole;
  [[1e9, ['миллиард', 'миллиарда', 'миллиардов'], false], [1e6, ['миллион', 'миллиона', 'миллионов'], false], [1e3, ['тысяча', 'тысячи', 'тысяч'], true]].forEach(([d, forms, fem]) => {
    const g = Math.floor(rest / d);
    rest %= d;
    if (g) parts.push(words999(g, fem) + ' ' + plural(g, ...forms));
  });
  if (rest || !parts.length) parts.push(rest ? words999(rest, false) : 'ноль');
  return cap(parts.join(' ')) + ' тенге ' + String(tiyn).padStart(2, '0') + ' тиын';
}
const vatOf = (sum) => (sum * (S.settings.vat || 0)) / (100 + (S.settings.vat || 0));
const docDate = (iso = TODAY) => { const d = parseISO(iso); return `${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} ${d.getFullYear()} г.`; };
const m2 = (n) => (Number(n) || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function showDoc(title, html, filename) {
  const body = `<div class="doc-wrap"><div class="doc" id="doc-print">${html}</div></div>`;
  const footer = `${window.claude ? '' : btn('Печать', 'doc-print', { icon: 'print' })}${canDownload() ? btn('Скачать файл', 'doc-save', { icon: 'download' }) : ''}${btn('Копировать текст', 'doc-copy', { icon: 'copy' })}`;
  const m = openModal({ title, body, wide: true, footer });
  m.el.classList.add('doc-modal');
  m.form.querySelector('[data-act="doc-copy"]').addEventListener('click', (e) => { e.stopPropagation(); copyText(m.form.querySelector('.doc').innerText); });
  const pr = m.form.querySelector('[data-act="doc-print"]');
  if (pr) pr.addEventListener('click', (e) => {
    e.stopPropagation();
    document.body.classList.add('printing');
    try { window.print(); } catch (err) { toast('Печать недоступна в этом окне: скачайте файл и распечатайте его'); }
    setTimeout(() => document.body.classList.remove('printing'), 500);
  });
  const sv = m.form.querySelector('[data-act="doc-save"]');
  if (sv) sv.addEventListener('click', (e) => {
    e.stopPropagation();
    const full = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{margin:0;background:#fff}${DOC_CSS}@media print{.doc{padding:0}}</style></head><body><div class="doc">${html}</div></body></html>`;
    saveFile((filename || title).replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.html', full, 'text/html');
  });
}

const S_ = () => S.settings;
function supplierBlock() {
  const s = S_();
  return `<table class="plain"><tr><td class="muted">Поставщик:</td><td><b>${esc(s.legal || s.company)}</b>, БИН ${esc(s.bin)}, ${esc(s.address)}, тел. ${esc(s.phone)}</td></tr></table>`;
}
function buyerLine(c) {
  return c ? `<b>${esc(c.name)}</b>${c.bin ? ', БИН ' + esc(c.bin) : ''}${c.address ? ', ' + esc(c.address) : ''}${c.phone ? ', тел. ' + esc(c.phone) : ''}` : 'Клиент удалён';
}
function orderLines(o) {
  const p = product(o.productId);
  const lines = [{ name: p ? p.name : 'Продукция', unit: p ? p.unit : '', qty: o.qty, price: o.price }];
  if (palletSum(o)) lines.push({ name: 'Поддон деревянный (возвратный, залог)', unit: 'шт', qty: o.pallets, price: o.palletPrice ?? S_().palletDeposit });
  if (o.deliveryCost) lines.push({ name: `Доставка автотранспортом, ${num(o.km)} км`, unit: 'усл', qty: 1, price: o.deliveryCost });
  return lines;
}
function linesTable(lines) {
  const sum = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const vat = vatOf(sum);
  return `<table><thead><tr><th>№</th><th>Наименование</th><th class="r">Кол-во</th><th>Ед.</th><th class="r">Цена, ₸</th><th class="r">Сумма, ₸</th></tr></thead><tbody>
    ${lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td class="r">${num(l.qty, 2)}</td><td>${esc(l.unit)}</td><td class="r">${m2(l.price)}</td><td class="r">${m2(l.qty * l.price)}</td></tr>`).join('')}
    <tr class="total"><td colspan="5" class="r">Итого:</td><td class="r">${m2(sum)}</td></tr>
    ${S_().vat ? `<tr><td colspan="5" class="r">В том числе НДС ${S_().vat}%:</td><td class="r">${m2(vat)}</td></tr>` : ''}
  </tbody></table><p>Всего наименований ${lines.length}, на сумму ${m2(sum)} KZT</p><p><b>Всего к оплате: ${esc(sumWords(sum))}</b></p>`;
}

// Типовые характеристики газоблока по плотности
const BLOCK_SPECS = {
  400: ['B2,0', '0,10', 'F50'], 500: ['B2,5–B3,5', '0,12', 'F75'], 600: ['B3,5', '0,14', 'F75'],
};
function specsFor(p) {
  const d = Number((String(p.short || p.name).match(/D\s?(\d{3})/) || [])[1]);
  const sp = BLOCK_SPECS[d];
  return sp ? `<h3>Характеристики</h3><table><tr><th>Плотность</th><th>Класс прочности</th><th>Теплопроводность, Вт/(м·°C)</th><th>Морозостойкость</th></tr><tr><td>D${d}</td><td>${sp[0]}</td><td>${sp[1]}</td><td>${sp[2]}</td></tr></table>` : '';
}

function docOffer(o) {
  const c = client(o.clientId), p = product(o.productId), s = S_();
  const have = p ? Math.max(0, productStock(p)) >= o.qty : false;
  const lp = loadPlan(o.productId, o.qty);
  showDoc(`КП ${o.num}`, `<div class="top"><div><b>${esc(s.legal || s.company)}</b><br><span class="muted">Завод газобетонных блоков · ${esc(s.city)}</span></div><div class="muted">${esc(s.address)}<br>${esc(s.phone)}</div></div>
    <h1>Коммерческое предложение № ${esc(o.num)} от ${docDate()}</h1>
    <p>Кому: ${buyerLine(c)}${c && c.contact ? `, ${esc(c.contact)}` : ''}</p>
    ${linesTable(orderLines(o))}
    ${p ? specsFor(p) : ''}
    <h3>Условия</h3>
    <p>Наличие: ${have ? 'продукция есть на складе' : 'изготовление 2–3 дня: заливка, резка, автоклав'}. Отгрузка — ${docDate(o.delivery)}.</p>
    <p>Упаковка: ${lp.pallets} поддонов в термоусадочной плёнке, общий вес около ${num(lp.kg / 1000, 1)} т${o.km > 0 ? `, ${lp.trucks} ${plural(lp.trucks, 'машина', 'машины', 'машин')}` : ''}. Поддоны возвратные, залог ${money(o.palletPrice ?? s.palletDeposit)} за штуку.</p>
    <p>Оплата: ${c && c.terms ? `отсрочка ${c.terms} дн. после отгрузки` : 'предоплата 100%'}. Предложение действительно 10 дней.</p>
    <div class="sign"><div>Менеджер ${esc(o.manager || '')} <span></span></div></div>`, `КП ${o.num}`);
}

function docInvoice(o) {
  const c = client(o.clientId), s = S_();
  showDoc(`Счёт ${o.num}`, `<p class="note">Оплата данного счёта означает согласие с условиями поставки. Товар отпускается по факту поступления денег на расчётный счёт поставщика или по условиям договора.</p>
    <table><tr><td><b>Бенефициар:</b><br>${esc(s.legal || s.company)}<br>БИН: ${esc(s.bin)}</td><td><b>ИИК</b><br>${esc(s.iik)}</td><td><b>Кбе</b><br>${esc(s.kbe)}</td></tr>
    <tr><td><b>Банк бенефициара:</b><br>${esc(s.bank)}</td><td><b>БИК</b><br>${esc(s.bik)}</td><td><b>Код назначения платежа</b><br>710</td></tr></table>
    <h1>Счёт на оплату № ${esc(o.num)} от ${docDate()}</h1>
    ${supplierBlock()}
    <table class="plain"><tr><td class="muted">Покупатель:</td><td>${buyerLine(c)}</td></tr><tr><td class="muted">Договор:</td><td>${o.status === 'offer' ? 'без договора' : `договор поставки № ${esc(o.num)}`}</td></tr></table>
    ${linesTable(orderLines(o))}
    ${orderPaid(o) ? `<p>Оплачено ранее: ${m2(orderPaid(o))} ₸. Остаток к оплате: <b>${m2(toPay(o))} ₸</b>.</p>` : ''}
    <div class="sign"><div>Руководитель ${esc(s.director)} <span></span></div><div>Исполнитель <span></span></div></div>`, `Счёт ${o.num}`);
}

function docWaybill(o) {
  const c = client(o.clientId), p = product(o.productId), s = S_();
  const lp = loadPlan(o.productId, o.qty);
  const sh = S.shipments.filter((x) => x.orderId === o.id).slice(-1)[0];
  const lines = [{ name: p ? p.name : 'Продукция', unit: p ? p.unit : '', qty: sh ? sh.qty : o.qty, price: o.price }];
  if (palletSum(o)) lines.push({ name: 'Поддон деревянный (возвратный)', unit: 'шт', qty: sh ? sh.pallets : o.pallets, price: o.palletPrice ?? s.palletDeposit });
  const sum = lines.reduce((x, l) => x + l.qty * l.price, 0);
  showDoc(`Накладная ${o.num}`, `<h1>Накладная на отпуск запасов № ${esc(o.num)} от ${docDate(sh ? sh.date : o.delivery)}</h1>
    <table class="plain"><tr><td class="muted">Отправитель:</td><td>${esc(s.legal || s.company)}, БИН ${esc(s.bin)}, ${esc(s.address)}</td></tr>
    <tr><td class="muted">Получатель:</td><td>${buyerLine(c)}</td></tr>
    <tr><td class="muted">Транспорт:</td><td>${esc((sh && sh.vehicle) || o.truck || '________________')}${o.km > 0 ? `, доставка ${num(o.km)} км` : ', самовывоз'}</td></tr></table>
    <table><thead><tr><th>№</th><th>Наименование</th><th>Ед.</th><th class="r">Кол-во</th><th class="r">Цена, ₸</th><th class="r">Сумма, ₸</th></tr></thead><tbody>
      ${lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td>${esc(l.unit)}</td><td class="r">${num(l.qty, 2)}</td><td class="r">${m2(l.price)}</td><td class="r">${m2(l.qty * l.price)}</td></tr>`).join('')}
      <tr class="total"><td colspan="5" class="r">Итого:</td><td class="r">${m2(sum)}</td></tr></tbody></table>
    <p>Поддонов: ${sh ? sh.pallets : o.pallets} шт. (возвратные), вес груза около ${num(lp.kg / 1000, 1)} т. Сумма прописью: ${esc(sumWords(sum))}.</p>
    <div class="sign"><div>Отпустил <span></span></div><div>Получил <span></span></div></div><div class="sign"><div>Водитель <span></span></div><div>Кладовщик <span></span></div></div>`, `Накладная ${o.num}`);
}

function docTask(o) {
  const p = product(o.productId), s = S_();
  if (!p) return toast('Продукция удалена');
  const gross = o.qty / (1 - (s.normDefect || 0) / 100);
  const massifs = p.unit === 'м³' ? Math.ceil(gross / s.massifM3 - 1e-9) : 0;
  const uses = Object.entries(p.recipe || {}).map(([k, v]) => ({ m: material(k), q: v * gross })).filter((x) => x.m);
  showDoc(`Заявка в цех ${o.num}`, `<div class="top"><b>${esc(s.company)}</b><span class="muted">${docDate()}</span></div>
    <h1>Заявка в цех по заказу ${esc(o.num)}</h1>
    <table class="plain"><tr><td class="muted">Клиент:</td><td>${esc(clientName(o.clientId))}</td></tr><tr><td class="muted">Отгрузка:</td><td><b>${docDate(o.delivery)}</b>, к 8:00</td></tr></table>
    <table><thead><tr><th>Продукция</th><th class="r">Количество</th><th class="r">С учётом брака ${num(s.normDefect, 1)}%</th><th class="r">Массивов</th><th class="r">Поддонов</th></tr></thead>
    <tbody><tr><td>${esc(p.name)}</td><td class="r">${num(o.qty, 1)} ${esc(p.unit)}</td><td class="r">${num(gross, 1)}</td><td class="r">${massifs || '—'}</td><td class="r">${o.pallets}</td></tr></tbody></table>
    <h3>Расход сырья по рецептуре</h3>
    <table><thead><tr><th>Сырьё</th><th class="r">Нужно</th><th class="r">На складе</th></tr></thead><tbody>${uses.map((x) => `<tr><td>${esc(x.m.name)}</td><td class="r">${num(x.q, 2)} ${esc(x.m.unit)}</td><td class="r">${num(materialStock(x.m), 1)}</td></tr>`).join('')}</tbody></table>
    ${o.comment ? `<p>Комментарий: ${esc(o.comment)}</p>` : ''}
    <div class="sign"><div>Мастер смены <span></span></div><div>Лаборант ОТК <span></span></div></div>`, `Заявка в цех ${o.num}`);
}

function docShift() {
  const pl = plan3(), s = S_();
  const loads = pl.loads.filter((l) => l.start < pl.t0 + 24 * 3600e3);
  const rows = loads.map((l, i) => `<tr><td>${i + 1}</td><td>Автоклав ${l.autoclave + 1}</td><td>${esc(l.label)}</td><td>${l.orders.length ? esc(l.orders.join(', ')) + (l.forStock ? ` + ${l.forStock} масс. на склад` : '') : 'на склад'}</td><td class="r">${l.massifs}</td><td class="r">${num(l.massifs * s.massifM3, 1)}</td><td>${dayTime(l.start)} — ${dayTime(l.end)}</td></tr>`).join('');
  const needRows = S.materials.filter((m) => pl.need[m.id] > 0).map((m) => `<tr><td>${esc(m.name)}</td><td class="r">${num(pl.need[m.id], 2)} ${esc(m.unit)}</td><td class="r">${num(materialStock(m), 1)}</td></tr>`).join('');
  showDoc('Сменное задание', `<div class="top"><b>${esc(s.company)}</b><span class="muted">${docDate()}</span></div>
    <h1>Сменное задание на ${docDate()}</h1>
    <h3>Загрузки автоклавов на ближайшие 24 часа</h3>
    ${rows ? `<table><thead><tr><th>№</th><th>Автоклав</th><th>Продукция</th><th>Назначение</th><th class="r">Массивов</th><th class="r">м³</th><th>Время</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>Загрузок не запланировано: заказы обеспечены складом, запас достаточный.</p>'}
    <h3>План выпуска на 48 часов</h3>
    <table><thead><tr><th>Продукция</th><th class="r">Под заказы</th><th class="r">На склад</th><th class="r">Поддонов</th></tr></thead><tbody>${pl.out.map((r) => `<tr><td>${esc(r.p.name)}</td><td class="r">${num(r.order, 1)} м³</td><td class="r">${num(r.stock, 1)} м³</td><td class="r">${Math.ceil((r.order + r.stock) * (1 - (s.normDefect || 0) / 100) / (r.p.perPallet || 1))}</td></tr>`).join('')}${pl.glue.map((n) => `<tr><td>${esc(n.p.name)}</td><td class="r">${num(n.qty)} ${esc(n.p.unit)}</td><td class="r">—</td><td class="r">${Math.ceil(n.qty / (n.p.perPallet || 1))}</td></tr>`).join('') || (pl.out.length ? '' : '<tr><td colspan="4">—</td></tr>')}</tbody></table>
    ${needRows ? `<h3>Сырьё под план на 48 часов</h3><table><thead><tr><th>Сырьё</th><th class="r">Нужно</th><th class="r">На складе</th></tr></thead><tbody>${needRows}</tbody></table>` : ''}
    ${pl.lateOrders.length ? `<p><b>Внимание:</b> не успеваем к сроку — ${pl.lateOrders.map((o) => esc(o.num)).join(', ')}.</p>` : ''}
    <div class="sign"><div>Мастер смены <span></span></div><div>Начальник производства <span></span></div></div>`, `Сменное задание ${TODAY}`);
}

function docRecon(c) {
  const s = S_();
  const rows = [];
  S.orders.filter((o) => o.clientId === c.id).forEach((o) => {
    if (isShipped(o)) rows.push({ date: o.delivery, text: `Отгрузка по заказу ${o.num}`, debit: total(o), credit: 0 });
    if (o.paid0) rows.push({ date: o.created || o.delivery, text: `Оплата по заказу ${o.num}`, debit: 0, credit: o.paid0 });
    (ix().receiptsBy[o.id] || []).forEach((r) => rows.push({ date: r.date, text: `Оплата по заказу ${o.num} (${r.method || 'банк'})`, debit: 0, credit: r.amount }));
  });
  rows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const deb = rows.reduce((x, r) => x + r.debit, 0), cred = rows.reduce((x, r) => x + r.credit, 0), bal = deb - cred;
  showDoc(`Акт сверки — ${c.name}`, `<h1>Акт сверки взаиморасчётов на ${docDate()}</h1>
    <p>между ${esc(s.legal || s.company)} (БИН ${esc(s.bin)}) и ${buyerLine(c)}</p>
    <table><thead><tr><th>Дата</th><th>Операция</th><th class="r">Дебет, ₸</th><th class="r">Кредит, ₸</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${fmtDate(r.date)}.${String(r.date).slice(0, 4)}</td><td>${esc(r.text)}</td><td class="r">${r.debit ? m2(r.debit) : ''}</td><td class="r">${r.credit ? m2(r.credit) : ''}</td></tr>`).join('') || '<tr><td colspan="4">Операций нет</td></tr>'}
      <tr class="total"><td colspan="2">Обороты</td><td class="r">${m2(deb)}</td><td class="r">${m2(cred)}</td></tr></tbody></table>
    <p><b>${bal > 0.5 ? `Задолженность ${esc(c.name)} перед ${esc(s.legal || s.company)}: ${m2(bal)} ₸ (${esc(sumWords(bal))})` : bal < -0.5 ? `Аванс ${esc(c.name)}: ${m2(-bal)} ₸` : 'Задолженности нет'}.</b></p>
    <div class="sign"><div>От ${esc(s.legal || s.company)} <span></span></div><div>От ${esc(c.name)} <span></span></div></div>`, `Акт сверки ${c.name}`);
}
