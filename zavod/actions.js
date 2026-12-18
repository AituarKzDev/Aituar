// Действия: кнопки с data-act. Каждое изменение — commit() с подписью, которую можно отменить.
const ACT = {};
const nval = (fd, k) => { const v = String(fd.get(k) ?? '').replace(/\s/g, '').replace(',', '.'); return v === '' ? NaN : Number(v); };
const sval = (fd, k) => String(fd.get(k) ?? '').trim();
const stamp = (o) => { o.at = nowStamp(); o.by = Store.uid || null; return o; };
function done(label, msg) { const ch = commit(label); if (ch.length) toast(msg || label, { undo: true }); render(); return ch; }
function needWrite() { if (Store.canWrite) return true; toast('Только просмотр: изменения недоступны'); return false; }
function formError(form, text) {
  let el = form.querySelector('.form-err');
  if (!el) { el = document.createElement('p'); el.className = 'form-err'; el.setAttribute('role', 'alert'); form.querySelector('.m-b').appendChild(el); }
  el.textContent = text;
  return false;
}
const removeById = (coll, id) => { const i = S[coll].findIndex((x) => x.id === id); if (i >= 0) S[coll].splice(i, 1); };
const numInput = (name, value, o = {}) => `<input class="input" name="${name}" type="number" step="any" inputmode="decimal" value="${value ?? ''}"${o.min != null ? ` min="${o.min}"` : ''}${o.auto ? ' data-auto' : ''}${o.req ? ' required' : ''}>`;
const textInput = (name, value, o = {}) => `<input class="input" name="${name}" type="${o.type || 'text'}" value="${esc(value ?? '')}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.req ? ' required' : ''}${o.list ? ` list="${o.list}"` : ''}>`;
const dateInput = (name, value) => `<input class="input" name="${name}" type="date" value="${esc(value || TODAY)}" required>`;
const shippedQty = (o) => S.shipments.filter((s) => s.orderId === o.id).reduce((x, s) => x + s.qty, 0);
const managers = () => { const ms = S.employees.filter((e) => e.kpi === 'sales').map((e) => e.name); if (Store.meName && !ms.includes(Store.meName)) ms.push(Store.meName); return ms.length ? ms : ['Менеджер']; };
function nextOrderNum() {
  const n = S.orders.map((o) => Number(String(o.num).replace(/\D/g, ''))).filter((x) => isFinite(x) && x > 0);
  return 'ЗП-' + ((n.length ? Math.max(...n) : 1000) + 1);
}
function pushLog(o, st) { o.log = [...(o.log || []), { st, at: nowStamp(), by: Store.uid || null }].slice(-12); }

// ---------- сделка ----------
function reservedBy(productId, exceptId) {
  return S.orders.filter((o) => o.productId === productId && o.id !== exceptId && !isShipped(o) && o.status !== 'offer').reduce((s, o) => s + restQty(o), 0);
}
function dealModal(o, preset = {}) {
  if (!S.products.length) return toast('Сначала добавьте продукцию в настройках');
  const isNew = !o;
  const d = o || {
    clientId: preset.clientId || (S.clients[0] || {}).id || '__new', productId: preset.productId || (S.products.find((p) => p.id === 'd500') || S.products[0]).id,
    qty: preset.qty || 36, km: preset.km ?? 0, delivery: preset.delivery || addDays(TODAY, 3), palletCharge: false, status: 'offer',
    manager: Store.meName && managers().includes(Store.meName) ? Store.meName : managers()[0], comment: preset.comment || '',
  };
  const body = `<div class="form-grid">
    ${field('Клиент', `<select class="input" name="clientId">${S.clients.slice().sort((a, b) => a.name.localeCompare(b.name, 'ru')).map((c) => opt(c.id, c.name, c.id === d.clientId)).join('')}<option value="__new"${d.clientId === '__new' ? ' selected' : ''}>+ Новый клиент</option></select>`, { cls: 'wide' })}
    <div class="new-client wide form-grid"${d.clientId === '__new' ? '' : ' hidden'}>${field('Название нового клиента', textInput('newClient', preset.newClient || '', { ph: 'ТОО «…»' }))}${field('Телефон', textInput('newPhone', '', { type: 'tel', ph: '+7 7…' }))}</div>
    ${field('Продукция', `<select class="input" name="productId">${S.products.map((p) => opt(p.id, `${p.name} — ${fmtInt(p.price)} ₸/${p.unit}`, p.id === d.productId)).join('')}</select>`, { cls: 'wide' })}
    ${field('Количество', numInput('qty', d.qty, { min: 0, req: true }), { hint: '<span data-unit></span>' })}
    ${field('Цена за единицу, ₸', numInput('price', isNew ? '' : d.price, { min: 0, auto: true }))}
    ${field('Поддоны, шт.', numInput('pallets', isNew ? '' : d.pallets, { min: 0, auto: true }))}
    <label class="check"><input type="checkbox" name="palletCharge"${d.palletCharge ? ' checked' : ''}> <span>Поддоны в счёт (залог ${money(S.settings.palletDeposit)} за шт.)</span></label>
    ${field('Доставка, км', numInput('km', d.km, { min: 0 }), { hint: '0 — самовывоз' })}
    ${field('Стоимость доставки, ₸', numInput('deliveryCost', isNew ? '' : d.deliveryCost, { min: 0, auto: true }))}
    ${field('Дата отгрузки', dateInput('delivery', d.delivery))}
    ${field('Менеджер', `<select class="input" name="manager">${[...new Set([...managers(), d.manager].filter(Boolean))].map((m) => opt(m, m, m === d.manager)).join('')}</select>`)}
    ${isNew ? '' : field('Статус', `<select class="input" name="status">${FLOW.map((st) => opt(st, STATUSES[st].long, st === d.status)).join('')}</select>`)}
    ${field('Комментарий', `<textarea class="input" name="comment" rows="2" placeholder="Адрес, время, кто примет">${esc(d.comment || '')}</textarea>`, { cls: 'wide' })}
  </div><div class="calc" aria-live="polite"></div>`;
  openModal({
    title: isNew ? 'Новая сделка' : `Сделка ${esc(o.num)}`, body, wide: true, submit: isNew ? 'Создать сделку' : 'Сохранить',
    onMount: (f) => {
      if (!isNew) f.querySelectorAll('[data-auto]').forEach((el) => (el.dataset.touched = '1'));
      f.querySelectorAll('[data-auto]').forEach((el) => el.addEventListener('input', () => (el.dataset.touched = '1')));
      const recalc = (e) => {
        if (e && e.target.name === 'productId') f.price.dataset.touched = '';
        f.querySelector('.new-client').hidden = f.clientId.value !== '__new';
        const p = product(f.productId.value);
        if (!p) return;
        const qty = Number(String(f.qty.value).replace(',', '.')) || 0;
        const km = Number(String(f.km.value).replace(',', '.')) || 0;
        f.querySelector('[data-unit]').textContent = p.unit === 'м³' ? `м³, поддон — ${num(p.perPallet, 2)} м³` : `${p.unit}, на поддоне ${num(p.perPallet)}`;
        if (!f.price.dataset.touched) f.price.value = p.price;
        const lp = loadPlan(p.id, qty);
        if (!f.pallets.dataset.touched) f.pallets.value = lp.pallets;
        if (!f.deliveryCost.dataset.touched) f.deliveryCost.value = Math.round(deliveryPrice(lp.trucks, km));
        const price = Number(String(f.price.value).replace(',', '.')) || 0;
        const pallets = Number(f.pallets.value) || 0;
        const tot = qty * price + (f.palletCharge.checked ? pallets * S.settings.palletDeposit : 0) + (km > 0 ? Number(f.deliveryCost.value) || 0 : 0);
        const free = productStock(p) - reservedBy(p.id, o && o.id);
        const cost = unitCost(p);
        const stockTxt = free >= qty ? `<span class="teal">на складе есть</span>, свободно ${num(Math.max(0, free), 1)} ${esc(p.unit)}`
          : `<span class="amber">свободно ${num(Math.max(0, free), 1)} ${esc(p.unit)}</span> — нужно выпустить ${num(qty - Math.max(0, free), 1)}${p.unit === 'м³' ? ` (≈${Math.ceil((qty - Math.max(0, free)) / (S.settings.massifM3 * S.settings.autoclaveLoad))} загр. автоклава)` : ''}`;
        f.querySelector('.calc').innerHTML = `<div><b>Итого ${money(tot)}</b> · ${lp.pallets} подд. · ${num(lp.kg / 1000, 1)} т · ${km > 0 ? `${lp.trucks} ${plural(lp.trucks, 'машина', 'машины', 'машин')}` : 'самовывоз'}</div>
          <div>Склад: ${stockTxt}</div><div class="muted">Маржа ${price ? pct((price - cost) / price) : '—'} (себестоимость ${money(cost)} за ${esc(p.unit)})${price && price < cost ? ' — <span class="red">ниже себестоимости</span>' : ''}</div>`;
      };
      f.addEventListener('input', recalc);
      f.addEventListener('change', recalc);
      recalc();
    },
    onSubmit: (fd, f) => {
      if (!needWrite()) return false;
      let clientId = sval(fd, 'clientId');
      const qty = nval(fd, 'qty'), price = nval(fd, 'price'), km = nval(fd, 'km') || 0;
      if (clientId === '__new' && !sval(fd, 'newClient')) return formError(f, 'Укажите название нового клиента');
      if (!(qty > 0)) return formError(f, 'Укажите количество больше нуля');
      if (!(price >= 0)) return formError(f, 'Укажите цену');
      if (!sval(fd, 'delivery')) return formError(f, 'Укажите дату отгрузки');
      if (clientId === '__new') {
        const c = stamp({ id: newId('c'), name: sval(fd, 'newClient'), contact: '', phone: sval(fd, 'newPhone'), terms: 0, bin: '', address: '', note: '', pallets0: 0 });
        S.clients.push(c);
        clientId = c.id;
      }
      const fields = {
        clientId, productId: sval(fd, 'productId'), qty, price, pallets: Math.max(0, Math.round(nval(fd, 'pallets') || 0)), palletCharge: fd.get('palletCharge') === 'on',
        km, deliveryCost: km > 0 ? Math.max(0, nval(fd, 'deliveryCost') || 0) : 0, delivery: sval(fd, 'delivery'), manager: sval(fd, 'manager'), comment: sval(fd, 'comment'),
      };
      if (isNew) {
        const n = nextOrderNum();
        const no = stamp({ id: newId('o'), num: n, ...fields, palletPrice: S.settings.palletDeposit, created: TODAY, status: 'offer', paid0: 0, truck: '', log: [] });
        pushLog(no, 'offer');
        S.orders.push(no);
        if (preset.chatId) { const ch = S.chats.find((c) => c.id === preset.chatId); if (ch && !ch.clientId) ch.clientId = clientId; }
        commit(`Новая сделка ${n}`);
        toast(`Сделка ${n} создана`, { undo: true });
        navigate('#deal-' + no.id);
        return;
      }
      const st = sval(fd, 'status');
      if (st === 'shipped' && o.status !== 'shipped') toast('Чтобы отгрузить, используйте кнопку «Отгрузить»: так спишется склад');
      Object.assign(o, fields);
      if (st && st !== o.status && st !== 'shipped') { o.status = st; pushLog(o, st); }
      done(`Изменена сделка ${o.num}`, `Сделка ${o.num} сохранена`);
    },
  });
}
ACT['new-deal'] = (id, el) => { if (needWrite()) dealModal(null, { clientId: el.dataset.client }); };
ACT['edit-deal'] = (id) => { const o = order(id); if (o && needWrite()) dealModal(o); };
ACT['advance'] = (id) => {
  const o = order(id);
  if (!o || !needWrite()) return;
  const i = FLOW.indexOf(o.status);
  const next = FLOW[i + 1];
  if (!next || next === 'shipped') return ACT.ship(id);
  o.status = next;
  pushLog(o, next);
  let msg = `${o.num}: ${STATUSES[next].long.toLowerCase()}`;
  if (next === 'production') { const p = product(o.productId); if (p && covered(o) < o.qty) msg += '. Продукция попадёт в план выпуска'; }
  done(msg);
};
ACT['to-work'] = (id) => { const o = order(id); if (!o || !needWrite()) return; o.status = 'production'; pushLog(o, 'production'); done(`${o.num} передан в работу`); };
ACT['del-deal'] = (id) => {
  const o = order(id);
  if (!o || !needWrite()) return;
  if ((ix().receiptsBy[o.id] || []).length || S.shipments.some((s) => s.orderId === o.id)) return toast('По сделке есть оплаты или отгрузки: сначала удалите их');
  confirmBox(`Удалить сделку ${o.num}? Это можно отменить сразу после удаления.`, () => { removeById('orders', o.id); commit(`Удалена сделка ${o.num}`); toast(`Сделка ${o.num} удалена`, { undo: true }); navigate('#deals'); }, { danger: true, yes: 'Удалить' });
};

// ---------- оплата от клиента ----------
ACT.receive = (id) => {
  const o = order(id);
  if (!o || !needWrite()) return;
  const left = toPay(o);
  openModal({
    title: `Оплата по ${esc(o.num)}`, submit: 'Записать оплату',
    body: `<p class="hint">${esc(clientName(o.clientId))}. Сумма заказа ${money(total(o))}, оплачено ${money(orderPaid(o))}, осталось <b>${money(left)}</b>.</p><div class="form-grid">
      ${field('Сумма, ₸', numInput('amount', Math.round(left), { min: 0, req: true }))}${field('Дата', dateInput('date', TODAY))}
      ${field('Способ', `<select class="input" name="method">${PAY_METHODS.map((m) => opt(m, m)).join('')}</select>`)}${field('Примечание', textInput('note', '', { ph: 'Номер платёжки' }))}</div>`,
    onSubmit: (fd, f) => {
      const amount = nval(fd, 'amount');
      if (!(amount > 0)) return formError(f, 'Укажите сумму больше нуля');
      S.receipts.push(stamp({ id: newId('r'), date: sval(fd, 'date') || TODAY, orderId: o.id, clientId: o.clientId, amount, method: sval(fd, 'method'), note: sval(fd, 'note') }));
      done(`Оплата ${money(amount)} по ${o.num}`, `${money(amount)} записано${amount >= left - 0.5 ? ', заказ оплачен' : ''}`);
    },
  });
};
ACT['del-receipt'] = (id) => {
  const r = S.receipts.find((x) => x.id === id);
  if (!r || !needWrite()) return;
  confirmBox(`Удалить оплату ${money(r.amount)} от ${fmtDate(r.date)}?`, () => { removeById('receipts', id); done(`Удалена оплата ${money(r.amount)}`); }, { danger: true, yes: 'Удалить' });
};
ACT.remind = (id) => { const o = order(id); if (o) copyText(reminderText(o)); };

// ---------- отгрузка ----------
ACT.ship = (id) => {
  const o = order(id);
  if (!o || !needWrite()) return;
  if (isShipped(o)) return toast('Заказ уже отгружен');
  const p = product(o.productId);
  const rest = round1(o.qty - shippedQty(o));
  const stock = p ? productStock(p) : 0;
  const late = clientOverdue(o.clientId);
  const warn = [];
  if (p && stock < rest) warn.push(`На складе ${num(stock, 1)} ${esc(p.unit)} — меньше, чем в отгрузке. Сначала запишите выпуск, иначе остаток уйдёт в минус.`);
  if (late > 0) warn.push(`У клиента просрочена оплата на ${money(late)}.`);
  if (toPay(o) > 0 && (!client(o.clientId) || !client(o.clientId).terms)) warn.push(`Клиент работает по предоплате, а к оплате ещё ${money(toPay(o))}.`);
  openModal({
    title: `Отгрузка ${esc(o.num)}`, submit: 'Отгрузить',
    body: `<p class="hint">${esc(clientName(o.clientId))}: ${esc(productName(o.productId))}, ${qtyStr(o)}${shippedQty(o) ? `, уже отгружено ${num(shippedQty(o), 1)}` : ''}.</p>
      ${warn.map((w) => `<p class="warn-box">${icon('alert')}<span>${w}</span></p>`).join('')}
      <div class="form-grid">${field('Количество', numInput('qty', rest, { min: 0, req: true }), { hint: esc(unitOf(o.productId)) })}${field('Поддоны, шт.', numInput('pallets', Math.round(o.pallets * (rest / o.qty)) || o.pallets, { min: 0 }))}
      ${field('Машина', `<input class="input" name="vehicle" list="vehicles" value="${esc(o.km > 0 ? (S.settings.vehicles[0] || '') : 'Самовывоз')}"><datalist id="vehicles">${S.settings.vehicles.map((v) => opt(v, v)).join('')}</datalist>`)}${field('Дата', dateInput('date', TODAY))}</div>
      <label class="check"><input type="checkbox" name="doc" checked> <span>Открыть накладную после отгрузки</span></label>`,
    onSubmit: (fd, f) => {
      const qty = nval(fd, 'qty');
      if (!(qty > 0)) return formError(f, 'Укажите количество');
      const date = sval(fd, 'date') || TODAY, vehicle = sval(fd, 'vehicle');
      S.shipments.push(stamp({ id: newId('s'), date, orderId: o.id, productId: o.productId, qty, pallets: Math.max(0, Math.round(nval(fd, 'pallets') || 0)), vehicle }));
      const full = shippedQty(o) >= o.qty - 1e-6;
      if (full) {
        if (o.delivery !== date) o.planned = o.planned || o.delivery;
        o.delivery = date; o.status = 'shipped'; o.truck = vehicle; pushLog(o, 'shipped');
      } else if (o.status !== 'production') { o.status = 'production'; pushLog(o, 'production'); }
      done(`Отгрузка ${o.num}`, full ? `${o.num} отгружен` : `Отгружено ${num(qty, 1)} из ${num(o.qty, 1)}`);
      if (fd.get('doc') === 'on') setTimeout(() => docWaybill(o), 50);
    },
  });
};

// ---------- клиенты ----------
function clientModal(c) {
  const isNew = !c;
  const d = c || { name: '', contact: '', phone: '', terms: 0, bin: '', address: '', note: '' };
  openModal({
    title: isNew ? 'Новый клиент' : 'Клиент', submit: isNew ? 'Добавить' : 'Сохранить',
    body: `<div class="form-grid">${field('Название', textInput('name', d.name, { req: true, ph: 'ТОО «…»' }), { cls: 'wide' })}${field('Контактное лицо', textInput('contact', d.contact))}${field('Телефон', textInput('phone', d.phone, { type: 'tel' }))}
      ${field('БИН / ИИН', textInput('bin', d.bin))}${field('Отсрочка оплаты, дней', numInput('terms', d.terms, { min: 0 }), { hint: '0 — предоплата' })}${field('Адрес', textInput('address', d.address), { cls: 'wide' })}
      ${field('Заметка', `<textarea class="input" name="note" rows="2">${esc(d.note || '')}</textarea>`, { cls: 'wide' })}</div>`,
    onSubmit: (fd, f) => {
      if (!needWrite()) return false;
      if (!sval(fd, 'name')) return formError(f, 'Укажите название');
      const fields = { name: sval(fd, 'name'), contact: sval(fd, 'contact'), phone: sval(fd, 'phone'), bin: sval(fd, 'bin'), terms: Math.max(0, Math.round(nval(fd, 'terms') || 0)), address: sval(fd, 'address'), note: sval(fd, 'note') };
      if (isNew) {
        const nc = stamp({ id: newId('c'), ...fields, pallets0: 0 });
        S.clients.push(nc);
        commit(`Новый клиент ${nc.name}`); toast('Клиент добавлен', { undo: true }); navigate('#client-' + nc.id);
        return;
      }
      Object.assign(c, fields);
      done(`Изменён клиент ${c.name}`, 'Сохранено');
    },
  });
}
ACT['new-client'] = () => { if (needWrite()) clientModal(null); };
ACT['edit-client'] = (id) => { const c = client(id); if (c && needWrite()) clientModal(c); };
ACT['del-client'] = (id) => {
  const c = client(id);
  if (!c || !needWrite()) return;
  if (S.orders.some((o) => o.clientId === id)) return toast('У клиента есть сделки — удалить нельзя');
  confirmBox(`Удалить клиента ${c.name}?`, () => { removeById('clients', id); commit(`Удалён клиент ${c.name}`); toast('Клиент удалён', { undo: true }); navigate('#clients'); }, { danger: true, yes: 'Удалить' });
};
ACT['open-client'] = (id) => navigate('#client-' + id);
ACT['pallet-return'] = (id) => {
  const c = client(id);
  if (!c || !needWrite()) return;
  const have = clientPallets(c);
  openModal({
    title: 'Возврат поддонов', submit: 'Записать возврат',
    body: `<p class="hint">${esc(c.name)}: у клиента ${have} шт. Поддоны вернутся на склад упаковки.</p><div class="form-grid">
      ${field('Вернули, шт.', numInput('qty', Math.max(0, have), { min: 1, req: true }))}${field('Дата', dateInput('date', TODAY))}</div>
      <label class="check"><input type="checkbox" name="refund"> <span>Вернули клиенту залог деньгами (${money(S.settings.palletDeposit)} за шт.) — создать оплаченный платёж</span></label>`,
    onSubmit: (fd, f) => {
      const qty = Math.round(nval(fd, 'qty'));
      if (!(qty > 0)) return formError(f, 'Укажите количество');
      const date = sval(fd, 'date') || TODAY;
      const refund = fd.get('refund') === 'on' ? qty * S.settings.palletDeposit : 0;
      S.returns.push(stamp({ id: newId('rt'), date, clientId: c.id, qty, refund }));
      if (refund) S.payments.push(stamp({ id: newId('p'), date, to: c.name, purpose: `Возврат залога за ${qty} поддонов`, amount: refund, status: 'paid', paidDate: date, paidAt: nowStamp(), paidBy: Store.uid || null }));
      done(`Возврат ${qty} поддонов: ${c.name}`);
    },
  });
};

// ---------- выпуск ----------
ACT.produce = (id) => {
  if (!needWrite()) return;
  if (!S.products.length) return toast('Сначала добавьте продукцию в настройках');
  const s = S.settings;
  const pl = plan3();
  const first = (pl.loads[0] && pl.loads[0].products[0]) || (product('d500') ? 'd500' : (blocks()[0] || S.products[0]).id);
  openModal({
    title: 'Записать выпуск', submit: 'Записать', wide: true,
    body: `<div class="form-grid">${field('Продукция', `<select class="input" name="productId">${S.products.map((p) => opt(p.id, p.name, p.id === (id || first))).join('')}</select>`, { cls: 'wide' })}
      ${field('Дата', dateInput('date', TODAY))}
      <div data-blocks class="wide form-grid">${field('Загрузок автоклава', numInput('loads', 1, { min: 0 }), { hint: `${s.autoclaveLoad} масс. × ${num(s.massifM3, 1)} м³ = ${num(s.autoclaveLoad * s.massifM3, 1)} м³` })}${field('Брак, %', numInput('defect', s.normDefect, { min: 0 }))}${field('Средняя плотность, кг/м³', numInput('density', '', { min: 0 }), { hint: 'по журналу ОТК, необязательно' })}</div>
      ${field('Годная продукция', numInput('qty', '', { min: 0, auto: true }), { hint: '<span data-unit></span>' })}</div>
      <div class="calc" aria-live="polite"></div>`,
    onMount: (f) => {
      f.qty.addEventListener('input', () => (f.qty.dataset.touched = '1'));
      const recalc = (e) => {
        const p = product(f.productId.value);
        if (!p) return;
        if (e && e.target.name === 'productId') f.qty.dataset.touched = '';
        const block = p.unit === 'м³';
        f.querySelector('[data-blocks]').hidden = !block;
        f.querySelector('[data-unit]').textContent = p.unit;
        const loads = Number(String(f.loads.value).replace(',', '.')) || 0, defect = Number(String(f.defect.value).replace(',', '.')) || 0;
        if (!f.qty.dataset.touched) f.qty.value = block ? round1(loads * s.autoclaveLoad * s.massifM3 * (1 - defect / 100)) : '';
        const net = Number(String(f.qty.value).replace(',', '.')) || 0;
        const gross = block ? (loads ? loads * s.autoclaveLoad * s.massifM3 : net / (1 - defect / 100)) : net;
        const uses = recipeUses(p.recipe, gross);
        const lines = Object.entries(uses).map(([k, v]) => { const m = material(k); if (!m) return ''; const st = materialStock(m); return `<li>${esc(m.name)}: ${num(v, v < 10 ? 2 : 0)} ${esc(m.unit)}${st < v ? ` <span class="red">(на складе ${num(st, 1)})</span>` : ''}</li>`; }).join('');
        f.querySelector('.calc').innerHTML = lines ? `<div>Спишется сырьё по рецептуре:</div><ul class="uses">${lines}</ul>` : '<div class="muted">У продукции нет рецептуры — сырьё не спишется.</div>';
      };
      f.addEventListener('input', recalc); f.addEventListener('change', recalc); recalc();
    },
    onSubmit: (fd, f) => {
      const p = product(sval(fd, 'productId'));
      if (!p) return formError(f, 'Выберите продукцию');
      const qty = nval(fd, 'qty'), defect = nval(fd, 'defect') || 0, loads = nval(fd, 'loads') || 0;
      if (!(qty > 0)) return formError(f, 'Укажите количество годной продукции');
      const block = p.unit === 'м³';
      const gross = block ? (loads ? loads * s.autoclaveLoad * s.massifM3 : qty / (1 - defect / 100)) : qty;
      S.production.push(stamp({ id: newId('pr'), date: sval(fd, 'date') || TODAY, productId: p.id, qty, defect: block ? defect : 0, density: nval(fd, 'density') || null, loads: block ? loads : 0, uses: recipeUses(p.recipe, gross) }));
      done(`Выпуск ${p.short}: ${num(qty, 1)} ${p.unit}`);
    },
  });
};
ACT['del-production'] = (id) => {
  const p = S.production.find((x) => x.id === id);
  if (!p || !needWrite()) return;
  confirmBox(`Удалить запись о выпуске ${productName(p.productId)}, ${num(p.qty, 1)}? Остатки пересчитаются.`, () => { removeById('production', id); done('Удалена запись о выпуске'); }, { danger: true, yes: 'Удалить' });
};

// ---------- сырьё: заказ, приём, приход ----------
function purchaseModal(m, qty, mode) {
  const isOrder = mode === 'order';
  openModal({
    title: isOrder ? 'Заказ сырья' : 'Приход сырья на склад', submit: isOrder ? 'Заказать' : 'Принять на склад',
    body: `<div class="form-grid">${field('Сырьё', `<select class="input" name="materialId">${S.materials.map((x) => opt(x.id, `${x.name} (${x.unit})`, m && x.id === m.id)).join('')}</select>`, { cls: 'wide' })}
      ${field('Количество', numInput('qty', qty || '', { min: 0, req: true }))}${field('Цена за единицу, ₸', numInput('price', m ? m.price : '', { min: 0 }))}
      ${field('Поставщик', textInput('supplier', m ? m.supplier : ''))}${isOrder ? field('Ожидаем', dateInput('eta', addDays(TODAY, m ? m.lead || 2 : 2))) : field('Дата', dateInput('date', TODAY))}</div>
      ${isOrder ? `<label class="check"><input type="checkbox" name="pay" checked> <span>Добавить платёж поставщику в платёжный календарь</span></label>` : ''}
      ${Store.canAdmin ? '<label class="check"><input type="checkbox" name="setPrice" checked> <span>Обновить цену в справочнике (влияет на себестоимость)</span></label>' : ''}`,
    onMount: (f) => f.materialId.addEventListener('change', () => { const x = material(f.materialId.value); if (x) { f.price.value = x.price; f.supplier.value = x.supplier || ''; if (f.eta) f.eta.value = addDays(TODAY, x.lead || 2); } }),
    onSubmit: (fd, f) => {
      if (!needWrite()) return false;
      const mm = material(sval(fd, 'materialId'));
      const q = nval(fd, 'qty'), price = nval(fd, 'price') || 0;
      if (!mm) return formError(f, 'Выберите сырьё');
      if (!(q > 0)) return formError(f, 'Укажите количество');
      const supplier = sval(fd, 'supplier');
      // справочник сырья меняет только администратор
      if (Store.canAdmin && fd.get('setPrice') === 'on' && price > 0) mm.price = price;
      if (Store.canAdmin && supplier && supplier !== mm.supplier) mm.supplier = supplier;
      if (isOrder) {
        const eta = sval(fd, 'eta') || addDays(TODAY, mm.lead || 2);
        S.purchases.push(stamp({ id: newId('pu'), date: TODAY, eta, materialId: mm.id, qty: q, price, supplier, status: 'ordered' }));
        if (fd.get('pay') === 'on' && price > 0) S.payments.push(stamp({ id: newId('p'), date: eta, to: supplier || mm.name, purpose: `${mm.name}, ${num(q)} ${mm.unit}`, amount: Math.round(q * price), status: 'planned' }));
        done(`Заказ: ${mm.name}, ${num(q)} ${mm.unit}`);
      } else {
        const date = sval(fd, 'date') || TODAY;
        S.purchases.push(stamp({ id: newId('pu'), date, receivedDate: date, receivedAt: nowStamp(), receivedBy: Store.uid || null, materialId: mm.id, qty: q, price, supplier, status: 'received' }));
        done(`Приход: ${mm.name}, ${num(q)} ${mm.unit}`);
      }
    },
  });
}
ACT['new-purchase'] = (id, el) => { if (needWrite()) purchaseModal(material(id), Number(el.dataset.qty) || '', 'order'); };
ACT['receive-direct'] = () => { if (needWrite()) purchaseModal(null, '', 'direct'); };
ACT['receive-purchase'] = (id) => {
  const pu = S.purchases.find((x) => x.id === id);
  if (!pu || !needWrite()) return;
  const m = material(pu.materialId);
  openModal({
    title: `Приём: ${esc(m ? m.name : 'сырьё')}`, submit: 'Принять на склад',
    body: `<p class="hint">Заказано ${num(pu.qty)} ${esc(m ? m.unit : '')} у ${esc(pu.supplier || 'поставщика')}. Укажите, сколько пришло по факту.</p><div class="form-grid">${field('Пришло', numInput('qty', pu.qty, { min: 0, req: true }))}${field('Дата', dateInput('date', TODAY))}</div>`,
    onSubmit: (fd, f) => {
      const q = nval(fd, 'qty');
      if (!(q > 0)) return formError(f, 'Укажите количество');
      Object.assign(pu, { qty: q, status: 'received', receivedDate: sval(fd, 'date') || TODAY, receivedAt: nowStamp(), receivedBy: Store.uid || null });
      done(`Принято: ${m ? m.name : 'сырьё'}, ${num(q)}${m && m.unit ? NB + m.unit : ''}`);
    },
  });
};
ACT['cancel-purchase'] = (id) => {
  const pu = S.purchases.find((x) => x.id === id);
  if (!pu || !needWrite()) return;
  confirmBox(`Отменить заказ: ${materialName(pu.materialId)}, ${num(pu.qty)}? Платёж поставщику, если он есть, останется в календаре.`, () => { removeById('purchases', id); done('Заказ сырья отменён'); }, { yes: 'Отменить заказ' });
};

// ---------- инвентаризация ----------
ACT.adjust = () => {
  if (!needWrite()) return;
  const optsHtml = `<optgroup label="Готовая продукция">${S.products.map((p) => opt('product:' + p.id, p.name)).join('')}</optgroup><optgroup label="Сырьё и упаковка">${S.materials.map((m) => opt('material:' + m.id, m.name)).join('')}</optgroup>`;
  const cur = (v) => { const [k, id] = v.split(':'); const x = k === 'product' ? product(id) : material(id); return x ? { x, qty: k === 'product' ? productStock(x) : materialStock(x), unit: k === 'product' ? x.unit : x.unit } : null; };
  openModal({
    title: 'Инвентаризация', submit: 'Записать',
    body: `<div class="form-grid">${field('Позиция', `<select class="input" name="ref">${optsHtml}</select>`, { cls: 'wide' })}${field('Фактический остаток', numInput('actual', '', { req: true }), { hint: '<span data-cur></span>' })}${field('Причина', textInput('reason', 'Инвентаризация'))}</div>`,
    onMount: (f) => { const upd = () => { const c = cur(f.ref.value); f.querySelector('[data-cur]').textContent = c ? `по учёту ${num(c.qty, 2)} ${c.unit}` : ''; if (c && !f.actual.dataset.touched) f.actual.value = round1(c.qty); }; f.actual.addEventListener('input', () => (f.actual.dataset.touched = '1')); f.ref.addEventListener('change', () => { f.actual.dataset.touched = ''; upd(); }); upd(); },
    onSubmit: (fd, f) => {
      const v = sval(fd, 'ref'), c = cur(v), actual = nval(fd, 'actual');
      if (!c) return formError(f, 'Выберите позицию');
      if (!isFinite(actual)) return formError(f, 'Укажите фактический остаток');
      const diff = Math.round((actual - c.qty) * 1000) / 1000;
      if (!diff) { toast('Остаток совпадает с учётом'); return; }
      S.adjustments.push(stamp({ id: newId('a'), date: TODAY, kind: v.split(':')[0], ref: c.x.id, qty: diff, reason: sval(fd, 'reason') }));
      done(`Инвентаризация: ${c.x.name} ${diff > 0 ? '+' : ''}${num(diff, 2)}`);
    },
  });
};
ACT['cash-adjust'] = () => {
  if (!needWrite()) return;
  openModal({
    title: 'Сверить остаток денег', submit: 'Записать',
    body: `<p class="hint">По учёту сейчас ${money(cashNow())}. Укажите, сколько фактически на счетах и в кассе — разница запишется поправкой.</p><div class="form-grid">${field('Фактически, ₸', numInput('actual', Math.round(cashNow()), { req: true }))}${field('Причина', textInput('reason', 'Сверка с банком'))}</div>`,
    onSubmit: (fd, f) => {
      const actual = nval(fd, 'actual');
      if (!isFinite(actual)) return formError(f, 'Укажите сумму');
      const diff = Math.round(actual - cashNow());
      if (!diff) { toast('Остаток совпадает с учётом'); return; }
      S.adjustments.push(stamp({ id: newId('a'), date: TODAY, kind: 'cash', ref: 'cash', qty: diff, reason: sval(fd, 'reason') }));
      done(`Сверка денег: ${diff > 0 ? '+' : '−'}${money(Math.abs(diff))}`);
    },
  });
};

// ---------- платежи ----------
function paymentModal(p, preset = {}) {
  const isNew = !p;
  const d = p || { date: preset.date || addDays(TODAY, 1), to: preset.to || '', purpose: preset.purpose || '', amount: preset.amount || '', status: 'planned' };
  const suppliers = [...new Set([...S.materials.map((m) => m.supplier), ...S.payments.map((x) => x.to)].filter(Boolean))];
  openModal({
    title: isNew ? 'Новый платёж' : 'Платёж', submit: isNew ? 'Добавить' : 'Сохранить',
    footer: isNew ? '' : wbtn('Удалить', 'del-payment', { id: p.id, cls: 'ghost danger' }),
    body: `<div class="form-grid">${field('Кому', textInput('to', d.to, { req: true, list: 'payees' }) + `<datalist id="payees">${suppliers.map((x) => opt(x, x)).join('')}</datalist>`, { cls: 'wide' })}
      ${field('Назначение', textInput('purpose', d.purpose), { cls: 'wide' })}${field('Сумма, ₸', numInput('amount', d.amount, { min: 0, req: true }))}${field('Дата', dateInput('date', d.date))}
      ${field('Статус', `<select class="input" name="status">${Object.entries(PAY_STATUS).map(([k, [l]]) => opt(k, l, k === d.status)).join('')}</select>`)}</div>`,
    onMount: (f) => { const del = f.querySelector('[data-act="del-payment"]'); if (del) del.addEventListener('click', (e) => { e.stopPropagation(); MODALS[MODALS.length - 1].close(); ACT['del-payment'](p.id); }); },
    onSubmit: (fd, f) => {
      if (!needWrite()) return false;
      const amount = nval(fd, 'amount');
      if (!sval(fd, 'to')) return formError(f, 'Укажите получателя');
      if (!(amount > 0)) return formError(f, 'Укажите сумму');
      const st = sval(fd, 'status');
      const fields = { to: sval(fd, 'to'), purpose: sval(fd, 'purpose'), amount, date: sval(fd, 'date') || TODAY, status: st };
      if (isNew) {
        const np = stamp({ id: newId('p'), ...fields });
        if (st === 'paid') Object.assign(np, { paidDate: TODAY, paidAt: nowStamp(), paidBy: Store.uid || null });
        S.payments.push(np);
        done(`Платёж ${fields.to}, ${money(amount)}`);
      } else {
        if (st === 'paid' && p.status !== 'paid') Object.assign(p, { paidDate: TODAY, paidAt: nowStamp(), paidBy: Store.uid || null });
        Object.assign(p, fields);
        done(`Изменён платёж ${p.to}`, 'Сохранено');
      }
    },
  });
}
ACT['new-payment'] = () => { if (needWrite()) paymentModal(null); };
ACT['edit-payment'] = (id) => { const p = S.payments.find((x) => x.id === id); if (p && needWrite()) paymentModal(p); };
ACT['del-payment'] = (id) => {
  const p = S.payments.find((x) => x.id === id);
  if (!p || !needWrite()) return;
  confirmBox(`Удалить платёж ${p.to} на ${money(p.amount)}?`, () => { removeById('payments', id); done(`Удалён платёж ${p.to}`); }, { danger: true, yes: 'Удалить' });
};
ACT.approve = (id) => { const p = S.payments.find((x) => x.id === id); if (!p || !needWrite()) return; Object.assign(p, { status: 'approved', approvedAt: nowStamp(), approvedBy: Store.uid || null }); done(`Согласован платёж ${p.to}`); };
ACT.pay = (id) => { const p = S.payments.find((x) => x.id === id); if (!p || !needWrite()) return; Object.assign(p, { status: 'paid', paidDate: TODAY, paidAt: nowStamp(), paidBy: Store.uid || null }); done(`Оплачено: ${p.to}, ${money(p.amount)}`); };
ACT['salary-payment'] = () => {
  if (!needWrite()) return;
  const key = TODAY.slice(0, 7), sum = Math.round(payroll().reduce((s, r) => s + r.forecast, 0) / 1000) * 1000;
  paymentModal(null, { to: 'Сотрудники', purpose: `Зарплата за ${monthName(key)}`, amount: sum, date: key + '-' + String(daysInMonth(key)).padStart(2, '0') });
};

// ---------- переписка ----------
function parseRequest(text) {
  const t = String(text || '');
  let productId = null;
  const dm = t.match(/[DdДд]\s?-?(400|500|600)/);
  if (/перегород/i.test(t)) productId = 'p100';
  else if (/u-?блок|у-?блок|перемычк/i.test(t)) productId = 'ublk';
  else if (/кле[йя]/i.test(t) && !dm) productId = 'glue';
  else if (dm) productId = 'd' + dm[1];
  if (productId && !product(productId)) productId = null;
  const q = t.match(/(\d+(?:[.,]\d+)?)\s*(?:куб|м3|м³|кубометр)/i) || (productId === 'glue' && t.match(/(\d+)\s*(?:меш|шт)/i));
  return { productId, qty: q ? Number(q[1].replace(',', '.')) : null, delivery: /достав|привез|доставк/i.test(t), invoice: /сч[её]т/i.test(t) };
}
function ruleDraft(ch) {
  const c = client(ch.clientId);
  const name = (ch.client || '').split(' — ')[0].split(' ')[0];
  const hi = `Здравствуйте${name ? ', ' + name : ''}!`;
  const lastIn = ch.messages.filter((m) => m.from !== 'me').slice(-2).map((m) => m.text).join(' ');
  const r = parseRequest(lastIn);
  if (r.productId) {
    const p = product(r.productId), qty = r.qty || (p.unit === 'м³' ? 36 : 100);
    const lp = loadPlan(p.id, qty), free = productStock(p) - reservedBy(p.id);
    const avail = free >= qty ? 'Есть на складе, можем отгрузить завтра.' : `Изготовим за 2–3 дня (заливка, резка, автоклав).`;
    const deliv = r.delivery ? ` Доставка — ${money(S.settings.deliveryBase)} за машину плюс ${money(S.settings.deliveryPerKm)} за км, посчитаем точно по адресу.` : '';
    return `${hi} ${p.name} — ${money(p.price)} за ${p.unit}. ${r.qty ? `${num(qty, 1)} ${p.unit} = ${money(qty * p.price)}` : `Например, ${num(qty)} ${p.unit} = ${money(qty * p.price)}`}, это ${lp.pallets} поддонов, около ${num(lp.kg / 1000, 1)} т${lp.trucks ? `, ${lp.trucks} ${plural(lp.trucks, 'машина', 'машины', 'машин')}` : ''}. ${avail}${deliv} Поддоны возвратные, залог ${money(S.settings.palletDeposit)} за штуку. ${r.invoice ? 'Счёт пришлём сегодня — напишите, пожалуйста, БИН и название компании.' : 'Подготовить счёт?'}`;
  }
  if (/оплат|переведем|переведём|заплат/i.test(lastIn) && c) {
    const late = S.orders.filter((o) => o.clientId === c.id && debt(o) > 0);
    if (late.length) return `${hi} Спасибо, отметили. Ждём оплату по ${late.map((o) => `${o.num} (${money(debt(o))})`).join(', ')}. Пришлите, пожалуйста, платёжку, как отправите.`;
  }
  if (/подтвер|завтра|во сколько|когда|забрать/i.test(lastIn) && c) {
    const next = S.orders.filter((o) => o.clientId === c.id && !isShipped(o) && o.status !== 'offer').sort((a, b) => a.delivery.localeCompare(b.delivery))[0];
    if (next) return `${hi} Да, заказ ${next.num} (${productName(next.productId)}, ${num(next.qty, 1)} ${unitOf(next.productId)}) отгружаем ${relDay(next.delivery)}, загрузка с 8:00. ${covered(next) >= next.qty ? 'Продукция уже на складе.' : 'Продукция в производстве, успеваем к сроку.'}`;
  }
  if (r.invoice) return `${hi} Подготовим счёт сегодня. Напишите, пожалуйста, марку и объём блока, БИН и название компании.`;
  return `${hi} Спасибо за обращение. Подскажите, пожалуйста, марку блока (D400, D500 или D600), объём в кубах и адрес доставки — посчитаем стоимость за 5 минут.`;
}
const chatById = (id) => S.chats.find((c) => c.id === id);
ACT['open-chat'] = (id) => {
  UI.chat = id;
  const ch = chatById(id);
  if (ch && ch.unread && Store.canWrite) { ch.unread = 0; commit(null); }
  if (location.hash !== '#chats') navigate('#chats'); else render();
  scrollMsgs();
};
function scrollMsgs() { setTimeout(() => { const el = document.getElementById('msgs'); if (el) el.scrollTop = el.scrollHeight; }, 0); }
function chatAdd(id, from, opts = {}) {
  const ch = chatById(id);
  if (!ch || !needWrite()) return;
  const text = (UI.drafts[id] || '').trim();
  if (!text) return toast('Напишите текст сообщения');
  if (from === 'me') copyText(text);
  ch.messages.push(stamp({ from, time: nowTime(), text, ...(opts.ai ? { ai: true } : {}) }));
  if (ch.messages.length > 200) ch.messages.splice(0, ch.messages.length - 200);
  ch.updated = nowStamp();
  ch.unread = 0;
  UI.drafts[id] = '';
  done(from === 'me' ? 'Ответ записан' : 'Сообщение клиента записано', from === 'me' ? 'Ответ скопирован — вставьте его в мессенджер' : 'Сообщение записано');
  scrollMsgs();
}
ACT['chat-send'] = (id) => chatAdd(id, 'me', { ai: UI.draftFromAi === id });
ACT['chat-in'] = (id) => chatAdd(id, 'client');
ACT['chat-draft'] = (id) => {
  const ch = chatById(id);
  if (!ch) return;
  if (Caps.sample) return aiChatDraft(ch);
  UI.drafts[id] = ruleDraft(ch);
  UI.draftFromAi = null;
  render();
};
ACT['chat-deal'] = (id) => {
  const ch = chatById(id);
  if (!ch || !needWrite()) return;
  const r = parseRequest(ch.messages.filter((m) => m.from !== 'me').map((m) => m.text).join(' '));
  dealModal(null, { clientId: ch.clientId && client(ch.clientId) ? ch.clientId : '__new', newClient: ch.clientId ? '' : (ch.client || '').split(' — ').slice(-1)[0], productId: r.productId, qty: r.qty, comment: `Из переписки (${ch.channel || 'мессенджер'})`, chatId: ch.id });
};
ACT['new-chat'] = () => {
  if (!needWrite()) return;
  openModal({
    title: 'Новый диалог', submit: 'Добавить',
    body: `<div class="form-grid">${field('Клиент', `<select class="input" name="clientId"><option value="">— новый, ещё не в базе —</option>${S.clients.map((c) => opt(c.id, c.name)).join('')}</select>`, { cls: 'wide' })}
      ${field('Имя и компания', textInput('name', '', { ph: 'Асель — ИП «…»' }), { hint: 'если клиента нет в базе' })}${field('Канал', `<select class="input" name="channel">${['WhatsApp', 'Telegram', 'Instagram', 'Телефон', 'Почта'].map((x) => opt(x, x)).join('')}</select>`)}
      ${field('Сообщение клиента', `<textarea class="input" name="text" rows="3" placeholder="Вставьте, что написал клиент"></textarea>`, { cls: 'wide' })}</div>`,
    onSubmit: (fd, f) => {
      const cid = sval(fd, 'clientId'), c = client(cid);
      const name = c ? `${(c.contact || '').split(' ')[0] || 'Контакт'} — ${c.name}` : sval(fd, 'name');
      if (!name) return formError(f, 'Выберите клиента или укажите имя');
      const ch = stamp({ id: newId('ch'), client: name, clientId: c ? c.id : '', channel: sval(fd, 'channel'), unread: 0, updated: nowStamp(), messages: [] });
      if (sval(fd, 'text')) ch.messages.push({ from: 'client', time: nowTime(), text: sval(fd, 'text'), at: nowStamp() });
      S.chats.push(ch);
      UI.chat = ch.id;
      done(`Новый диалог: ${name}`);
    },
  });
};

// ---------- навигация и фильтры ----------
ACT.go = (id) => navigate('#' + id);
ACT['deal-filter'] = (id) => { UI.dealFilter = id; UI.dealLimit = 60; render(); };
ACT['deals-more'] = () => { UI.dealLimit += 60; render(); };
ACT['prod-all'] = () => { UI.prodAll = !UI.prodAll; render(); };
ACT['report-tab'] = (id) => { UI.reportTab = id; UI.aiAnalysis = ''; render(); };
ACT['copy-report'] = () => copyText(dayReportText(dayReport(UI.reportDate || TODAY)));
ACT.undo = () => { const l = undoLast(); toast(l ? `Отменено: ${l}` : 'Нечего отменять'); render(); };

// документы
ACT['doc-offer'] = (id) => { const o = order(id); if (o) docOffer(o); };
ACT['doc-invoice'] = (id) => { const o = order(id); if (o) docInvoice(o); };
ACT['doc-waybill'] = (id) => { const o = order(id); if (o) docWaybill(o); };
ACT['doc-task'] = (id) => { const o = order(id); if (o) docTask(o); };
ACT['doc-shift'] = () => docShift();
ACT['doc-recon'] = (id) => { const c = client(id); if (c) docRecon(c); };
