// Настройки завода, справочники и работа с данными: резервная копия, выгрузка в Excel, загрузка и вставка из таблицы.
const CONFIG_TABS = [['plant', 'Завод и реквизиты'], ['tech', 'Производство и логистика'], ['products', 'Продукция'], ['materials', 'Сырьё'], ['staff', 'Сотрудники'], ['data', 'Данные и импорт']];
const PLANT_FIELDS = [
  ['company', 'Название в программе'], ['legal', 'Юридическое название'], ['director', 'Руководитель'], ['city', 'Город'], ['bin', 'БИН'], ['address', 'Адрес'],
  ['phone', 'Телефон'], ['bank', 'Банк'], ['iik', 'ИИК'], ['bik', 'БИК'], ['kbe', 'Кбе'], ['vat', 'НДС, %', 1],
  ['monthPlan', 'План выручки на месяц, ₸', 1], ['fixedCosts', 'Постоянные затраты в месяц, ₸', 1, 'аренда, зарплата, кредит, налоги — для расчёта прибыли'],
  ['cash0', 'Деньги на начало учёта, ₸', 1, 'остаток = это число + поступления − оплаты + сверки'], ['cashAlert', 'Порог тревоги по деньгам, ₸', 1],
];
const TECH_FIELDS = [
  ['massifM3', 'Объём массива, м³', 1], ['autoclaveLoad', 'Массивов в загрузке автоклава', 1], ['autoclaves', 'Автоклавов', 1], ['cycleHours', 'Цикл автоклава, ч', 1], ['stockDays', 'Запас на складе, дней продаж', 1],
  ['normDefect', 'Норма брака, %', 1], ['palletDeposit', 'Залог за поддон, ₸', 1], ['palletKg', 'Вес поддона, кг', 1], ['truckPallets', 'Поддонов в машине', 1],
  ['truckTons', 'Грузоподъёмность машины, т', 1], ['deliveryBase', 'Доставка: подача машины, ₸', 1], ['deliveryPerKm', 'Доставка: за километр, ₸', 1],
];
const KPI = { fixed: 'Только оклад', sales: '% от продаж', volume: '₸ за м³ выпуска' };
function needAdmin() {
  if (!Store.canWrite) { toast('Только просмотр: изменения недоступны'); return false; }
  if (!Store.canAdmin) { toast('Настройки и справочники меняет администратор'); return false; }
  return true;
}
const canCfg = () => Store.canWrite && Store.canAdmin;
const cfgDis = () => (canCfg() ? '' : ' disabled');
const cfgInput = (key, value, isNum, o = {}) => `<input class="input${o.cls ? ' ' + o.cls : ''}" type="${isNum ? 'number' : 'text'}"${isNum ? ' step="any" inputmode="decimal"' : ''} value="${esc(value ?? '')}" data-edit="${esc(key)}"${o.label ? ` aria-label="${esc(o.label)}"` : ''}${cfgDis()}>`;

function viewConfig() {
  const tab = CONFIG_TABS.some((t) => t[0] === UI.configTab) ? UI.configTab : 'plant';
  const note = !Store.canAdmin ? `<p class="banner">Настройки и справочники меняет администратор. Вы можете их просматривать.</p>` : '';
  const head = pageHead('Настройки', 'Данные завода, справочники и загрузка ваших данных')
    + `<div class="tabs" role="tablist">${CONFIG_TABS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === tab}" class="tab${k === tab ? ' on' : ''}" data-act="config-tab" data-id="${k}">${l}</button>`).join('')}</div>` + note;
  const s = S.settings;
  const fields = (list) => `<div class="form-grid cfg">${list.map(([k, l, isNum, hint]) => field(l, cfgInput('config::' + k, s[k], !!isNum, { label: l }), { hint })).join('')}</div>`;
  if (tab === 'plant') return head + section('Завод и реквизиты', fields(PLANT_FIELDS), { sub: 'Реквизиты попадают в счёт, накладную, КП и акт сверки. Изменения сохраняются сразу.' });
  if (tab === 'tech') {
    return head + section('Производство и логистика', fields(TECH_FIELDS), { sub: 'По этим числам строится план автоклавов, расчёт машин, веса и доставки.' })
      + section('Машины', `<label class="field wide"><span>По одной на строку</span><textarea class="input" rows="5" data-edit="config::vehicles"${cfgDis()}>${esc((s.vehicles || []).join('\n'))}</textarea></label>`);
  }
  if (tab === 'products') {
    return head + section('Продукция', table(['Название', 'Кратко', 'Ед.', { t: 'Цена', num: true }, { t: 'На поддоне', num: true }, { t: 'Вес ед., кг', num: true }, { t: 'Энергия и прочее на ед.', num: true }, { t: 'Себестоимость', num: true }, { t: 'Остаток', num: true }, ''],
      S.products.map((p) => [cfgInput(`products:${p.id}:name`, p.name, false, { cls: 'w-l', label: 'Название' }), cfgInput(`products:${p.id}:short`, p.short, false, { cls: 'w-s', label: 'Кратко' }), cfgInput(`products:${p.id}:unit`, p.unit, false, { cls: 'w-xs', label: 'Единица' }),
        cfgInput(`products:${p.id}:price`, p.price, true, { cls: 'w-m', label: 'Цена' }), cfgInput(`products:${p.id}:perPallet`, p.perPallet, true, { cls: 'w-s', label: 'На поддоне' }), cfgInput(`products:${p.id}:weight`, p.weight, true, { cls: 'w-s', label: 'Вес' }), cfgInput(`products:${p.id}:extraCost`, p.extraCost, true, { cls: 'w-m', label: 'Прочие затраты' }),
        money(unitCost(p)), num(productStock(p), 1), `<span class="btn-row nowrap">${btn('Рецептура', 'cfg-recipe', { id: p.id, cls: 'sm' })}${canCfg() ? btn('Удалить', 'cfg-del-product', { id: p.id, cls: 'sm ghost' }) : ''}</span>`]), { stack: false, scroll: true, empty: 'Продукции нет.' }),
      { actions: canCfg() ? btn('Добавить продукцию', 'cfg-add-product', { icon: 'plus' }) : '', sub: 'Себестоимость = сырьё по рецептуре × цены сырья + энергия и прочее. Остаток меняется через выпуск, отгрузки и инвентаризацию на складе.' });
  }
  if (tab === 'materials') {
    return head + section('Сырьё и упаковка', table(['Название', 'Ед.', { t: 'Цена', num: true }, { t: 'Мин. запас', num: true }, { t: 'Поставка, дн.', num: true }, 'Поставщик', { t: 'Остаток', num: true }, ''],
      S.materials.map((m) => [cfgInput(`materials:${m.id}:name`, m.name, false, { cls: 'w-l', label: 'Название' }), cfgInput(`materials:${m.id}:unit`, m.unit, false, { cls: 'w-xs', label: 'Единица' }), cfgInput(`materials:${m.id}:price`, m.price, true, { cls: 'w-m', label: 'Цена' }),
        cfgInput(`materials:${m.id}:min`, m.min, true, { cls: 'w-s', label: 'Минимальный запас' }), cfgInput(`materials:${m.id}:lead`, m.lead, true, { cls: 'w-xs', label: 'Срок поставки' }), cfgInput(`materials:${m.id}:supplier`, m.supplier, false, { cls: 'w-l', label: 'Поставщик' }),
        num(materialStock(m), 1), canCfg() ? btn('Удалить', 'cfg-del-material', { id: m.id, cls: 'sm ghost' }) : '']), { stack: false, scroll: true, empty: 'Сырья нет.' }),
      { actions: canCfg() ? btn('Добавить сырьё', 'cfg-add-material', { icon: 'plus' }) : '', sub: 'Цена сырья влияет на себестоимость продукции. Срок поставки — для рекомендаций в снабжении.' });
  }
  if (tab === 'staff') {
    if (staffHidden()) return head + section('Сотрудники', empty('Список сотрудников и оклады видит только администратор.'));
    return head + section('Сотрудники', table(['Имя', 'Должность', { t: 'Оклад', num: true }, 'Премия', { t: 'Ставка', num: true }, ''],
      S.employees.map((e) => [cfgInput(`employees:${e.id}:name`, e.name, false, { cls: 'w-l', label: 'Имя' }), cfgInput(`employees:${e.id}:role`, e.role, false, { cls: 'w-l', label: 'Должность' }), cfgInput(`employees:${e.id}:base`, e.base, true, { cls: 'w-m', label: 'Оклад' }),
        `<select class="input" data-edit="employees:${esc(e.id)}:kpi" aria-label="Премия"${cfgDis()}>${Object.entries(KPI).map(([k, l]) => opt(k, l, e.kpi === k)).join('')}</select>`,
        e.kpi === 'fixed' ? '—' : `<span class="nowrap">${cfgInput(`employees:${e.id}:rate`, e.kpi === 'sales' ? round1(e.rate * 1000) / 10 : e.rate, true, { cls: 'w-s', label: 'Ставка' })} ${e.kpi === 'sales' ? '%' : '₸/м³'}</span>`,
        canCfg() ? btn('Удалить', 'cfg-del-employee', { id: e.id, cls: 'sm ghost' }) : '']), { stack: false, scroll: true, empty: 'Сотрудников нет.' }),
      { actions: canCfg() ? btn('Добавить сотрудника', 'cfg-add-employee', { icon: 'plus' }) : '', sub: 'Менеджеры по продажам с премией «% от продаж» появляются в списке менеджеров сделки.' });
  }
  return head + viewData();
}

function viewData() {
  const docs = 1 + COLLS.reduce((s, c) => s + S[c].length, 0);
  const mode = Store.mode === 'db' ? `Общая база команды: все, кому открыт доступ, видят одни и те же данные. Записей в базе — ${fmtInt(docs)}.`
    : Store.guest ? 'Это демо-копия с вымышленными данными: она хранится только в этом браузере и видна только вам. Общая база завода открыта только команде.'
    : 'Данные хранятся только в этом браузере. Откройте программу в Claude, чтобы работать всей командой.';
  const xl = `<input type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" data-file="import" hidden>`;
  return section('Где хранятся данные', `<p>${esc(mode)}</p>${Store.mode === 'db' ? `<p class="hint">Доступ даёт владелец кнопкой «Поделиться». Редактор может всё, включая настройки и справочники. Участник (есть в командных тарифах) ведёт сделки, оплаты и склад. Кто открыл ссылку без такого доступа, видит демо-копию с вымышленными данными, а не данные завода.</p>` : ''}`)
    + (Store.localFound && Store.mode === 'db' ? section('Данные из этого браузера', `<p>В этом браузере остались данные прошлой версии: ${Store.localFound.orders.length} сделок, ${Store.localFound.clients.length} клиентов.</p><div class="btn-row">${btn('Перенести в общую базу', 'data-transfer', { icon: 'upload' })}</div>`) : '')
    + `<div class="grid2">${section('Резервная копия', `<p class="hint">Полная копия всех данных в одном файле. Сохраняйте её раз в неделю.</p><div class="btn-row">${btn('Скачать копию', 'data-backup', { icon: 'download' })}${canCfg() ? btn('Восстановить из копии', 'data-pick', { icon: 'upload', data: { file: 'restore' } }) : ''}</div><input type="file" accept=".json,application/json" data-file="restore" hidden>`)}
      ${section('Excel', `<p class="hint">Выгрузка всех таблиц или загрузка ваших клиентов, сделок, продукции и сырья. Сначала скачайте шаблон — в нём нужные столбцы.</p><div class="btn-row">${btn('Выгрузить в Excel', 'data-export', { icon: 'download' })}${btn('Шаблон для загрузки', 'data-template', { icon: 'deals' })}${canCfg() ? btn('Загрузить файл', 'data-pick', { icon: 'upload', data: { file: 'import' } }) : ''}</div>${xl}`)}</div>`
    + (canCfg() ? section('Вставить строки из таблицы', `<p class="hint">Выделите в Excel или Google Таблицах строки вместе с заголовками, скопируйте и вставьте сюда. Клиенты с тем же названием и продукция с тем же кодом обновятся, остальное добавится.</p>
      <div class="form-grid">${field('Что вставляете', `<select class="input" id="paste-kind">${[['auto', 'Определить по заголовкам'], ['clients', 'Клиенты'], ['orders', 'Сделки'], ['products', 'Продукция'], ['materials', 'Сырьё']].map(([k, l]) => opt(k, l)).join('')}</select>`)}</div>
      <textarea class="input mono" id="paste-box" rows="6" placeholder="Название&#9;Контакт&#9;Телефон&#9;Отсрочка&#10;ТОО «Пример»&#9;Иван&#9;+7 701 000 00 00&#9;7"></textarea>
      <div class="btn-row">${btn('Загрузить строки', 'data-paste', { icon: 'upload', cls: 'primary' })}</div>`) : '')
    + (canCfg() ? section('Начать с чистого листа', `<p class="hint">Когда будете готовы перейти на реальные данные: очистка удалит демо-сделки, клиентов, журналы и платежи, обнулит остатки и деньги на начало. Настройки, продукция, рецептуры, сырьё и сотрудники останутся. Потом внесите остатки через инвентаризацию на складе.</p>
      <div class="btn-row">${btn('Очистить демо-данные', 'data-clear', { cls: 'ghost danger', icon: 'trash' })}${btn('Вернуть демо-данные', 'data-demo', { icon: 'undo' })}</div>`) : '');
}

// ---------- правка ячеек ----------
function configEdit(el) {
  if (!needAdmin()) { render(); return; }
  const [coll, id, key] = el.dataset.edit.split(':');
  let v = el.value;
  if (el.type === 'number') {
    v = Number(String(v).replace(',', '.'));
    if (!isFinite(v) || String(el.value).trim() === '') { toast('Введите число'); render(); return; }
  } else v = String(v).trim();
  if (coll === 'config') {
    if (key === 'vehicles') v = el.value.split('\n').map((x) => x.trim()).filter(Boolean);
    if (canon(S.settings[key]) === canon(v)) return;
    S.settings[key] = v;
    const f = [...PLANT_FIELDS, ...TECH_FIELDS].find((x) => x[0] === key);
    done(`Настройка «${f ? f[1] : 'Машины'}»`, 'Сохранено');
    return;
  }
  const it = (S[coll] || []).find((x) => x.id === id);
  if (!it) return;
  if (key === 'name' && !v) { toast('Название не может быть пустым'); render(); return; }
  if (coll === 'employees' && key === 'rate' && it.kpi === 'sales') v = v / 100;
  if (it[key] === v) return;
  it[key] = v;
  if (coll === 'employees' && key === 'kpi') it.rate = v === 'sales' ? 0.01 : v === 'volume' ? 100 : 0;
  done(`Изменено: ${it.name || it.id}`, 'Сохранено');
}

ACT['config-tab'] = (id) => { UI.configTab = id; render(); };
ACT['cfg-recipe'] = (id) => {
  const p = product(id);
  if (!p) return;
  const ro = !canCfg();
  openModal({
    title: `Рецептура: ${esc(p.name)}`, submit: 'Сохранить', onSubmit: ro ? null : (fd) => {
      if (!needAdmin()) return false;
      const r = {};
      S.materials.forEach((m) => { const v = nval(fd, 'm_' + m.id); if (v > 0) r[m.id] = v; });
      p.recipe = r;
      done(`Рецептура ${p.short}`, 'Рецептура сохранена');
    },
    body: `<p class="hint">Сколько сырья уходит на 1 ${esc(p.unit)} продукции (до брака). Себестоимость сейчас — ${money(unitCost(p))}.</p><div class="form-grid">${S.materials.map((m) => field(`${esc(m.name)}, ${esc(m.unit)} на 1 ${esc(p.unit)}`, `<input class="input" name="m_${esc(m.id)}" type="number" step="any" min="0" value="${(p.recipe || {})[m.id] ?? ''}"${ro ? ' disabled' : ''}>`, { hint: m.price ? `${money(m.price)} за ${esc(m.unit)}` : '' })).join('')}</div>`,
  });
};
function dirModal(title, list, onSave) {
  openModal({
    title, submit: 'Добавить',
    body: `<div class="form-grid">${list.map(([k, l, type, val, extra]) => field(l, type === 'select' ? `<select class="input" name="${k}">${extra}</select>` : `<input class="input" name="${k}" type="${type || 'text'}"${type === 'number' ? ' step="any"' : ''} value="${esc(val ?? '')}">`)).join('')}</div>`,
    onSubmit: (fd, f) => { if (!needAdmin()) return false; return onSave(fd, f); },
  });
}
ACT['cfg-add-product'] = () => dirModal('Новая продукция', [['name', 'Название'], ['short', 'Кратко (D500, Клей)'], ['unit', 'Единица', 'text', 'м³'], ['price', 'Цена, ₸', 'number'], ['perPallet', 'На поддоне', 'number', 1.8], ['weight', 'Вес единицы, кг', 'number', 620], ['extraCost', 'Энергия и прочее на ед., ₸', 'number', 3200], ['stock0', 'Остаток сейчас', 'number', 0]], (fd, f) => {
  if (!sval(fd, 'name')) return formError(f, 'Укажите название');
  const p = normalizeDoc('products', { id: newId('pd'), name: sval(fd, 'name'), short: sval(fd, 'short') || sval(fd, 'name').slice(0, 10), unit: sval(fd, 'unit') || 'м³', price: nval(fd, 'price') || 0, perPallet: nval(fd, 'perPallet') || 1, weight: nval(fd, 'weight') || 0, extraCost: nval(fd, 'extraCost') || 0, stock0: nval(fd, 'stock0') || 0, recipe: {} });
  S.products.push(p);
  done(`Новая продукция ${p.short}`, 'Продукция добавлена. Заполните рецептуру — без неё себестоимость неполная.');
});
ACT['cfg-del-product'] = (id) => {
  const p = product(id);
  if (!p || !needAdmin()) return;
  if (S.orders.some((o) => o.productId === id) || S.production.some((x) => x.productId === id)) return toast('Продукция есть в сделках или выпуске — удалить нельзя. Можно переименовать.');
  confirmBox(`Удалить ${p.name}?`, () => { removeById('products', id); done(`Удалена продукция ${p.short}`); }, { danger: true, yes: 'Удалить' });
};
ACT['cfg-add-material'] = () => dirModal('Новое сырьё', [['name', 'Название'], ['unit', 'Единица', 'text', 'т'], ['price', 'Цена за ед., ₸', 'number'], ['min', 'Минимальный запас', 'number', 0], ['lead', 'Срок поставки, дн.', 'number', 2], ['supplier', 'Поставщик'], ['stock0', 'Остаток сейчас', 'number', 0]], (fd, f) => {
  if (!sval(fd, 'name')) return formError(f, 'Укажите название');
  const m = normalizeDoc('materials', { id: newId('m'), name: sval(fd, 'name'), unit: sval(fd, 'unit') || 'т', price: nval(fd, 'price') || 0, min: nval(fd, 'min') || 0, lead: nval(fd, 'lead') || 2, supplier: sval(fd, 'supplier'), stock0: nval(fd, 'stock0') || 0 });
  S.materials.push(m);
  done(`Новое сырьё ${m.name}`, 'Сырьё добавлено');
});
ACT['cfg-del-material'] = (id) => {
  const m = material(id);
  if (!m || !needAdmin()) return;
  if (S.products.some((p) => (p.recipe || {})[id]) || S.purchases.some((p) => p.materialId === id)) return toast('Сырьё есть в рецептурах или закупках — удалить нельзя');
  confirmBox(`Удалить ${m.name}?`, () => { removeById('materials', id); done(`Удалено сырьё ${m.name}`); }, { danger: true, yes: 'Удалить' });
};
ACT['cfg-add-employee'] = () => dirModal('Новый сотрудник', [['name', 'Имя'], ['role', 'Должность'], ['base', 'Оклад, ₸', 'number'], ['kpi', 'Премия', 'select', '', Object.entries(KPI).map(([k, l]) => opt(k, l)).join('')], ['rate', 'Ставка (% от продаж или ₸ за м³)', 'number', 0]], (fd, f) => {
  if (!sval(fd, 'name')) return formError(f, 'Укажите имя');
  const kpi = sval(fd, 'kpi');
  S.employees.push(normalizeDoc('employees', { id: newId('e'), name: sval(fd, 'name'), role: sval(fd, 'role'), base: nval(fd, 'base') || 0, kpi, rate: kpi === 'sales' ? (nval(fd, 'rate') || 0) / 100 : nval(fd, 'rate') || 0 }));
  done(`Новый сотрудник ${sval(fd, 'name')}`, 'Сотрудник добавлен');
});
ACT['cfg-del-employee'] = (id) => {
  const e = S.employees.find((x) => x.id === id);
  if (!e || !needAdmin()) return;
  confirmBox(`Удалить ${e.name} из списка сотрудников?`, () => { removeById('employees', id); done(`Удалён сотрудник ${e.name}`); }, { danger: true, yes: 'Удалить' });
};

// ---------- копия, выгрузка, загрузка ----------
const fileDate = () => TODAY;
ACT['data-backup'] = () => saveFile(`zavodpult-${fileDate()}.json`, JSON.stringify({ ...S, exported: nowStamp() }, null, 1), 'application/json');
ACT['data-pick'] = (id, el) => { if (!needAdmin()) return; const inp = document.querySelector(`input[data-file="${el.dataset.file}"]`); if (inp) { inp.value = ''; inp.click(); } };
const FILE_HANDLERS = {
  async restore(file) {
    let obj = null;
    try { obj = JSON.parse(await file.text()); } catch (e) { obj = null; }
    const st = migrate(obj);
    if (!st) return toast('Файл не похож на копию ЗаводПульта');
    confirmBox(`Заменить все данные копией${obj.exported ? ' от ' + stampStr(obj.exported) : ''}? Сейчас: ${S.orders.length} сделок, ${S.clients.length} клиентов. В копии: ${st.orders.length} сделок, ${st.clients.length} клиентов.`, () => {
      replaceAll(st, 'Восстановление из копии');
      toast('Данные восстановлены из копии', { undo: true });
      render();
    }, { yes: 'Заменить', danger: true });
  },
  async import(file) {
    const name = file.name.toLowerCase();
    try {
      let sheets = [];
      if (/\.xlsx?$/.test(name)) {
        const X = await loadXLSX();
        const wb = X.read(await file.arrayBuffer(), { cellDates: true });
        sheets = wb.SheetNames.map((n) => ({ name: n, rows: X.utils.sheet_to_json(wb.Sheets[n], { defval: '' }) }));
      } else {
        sheets = [{ name: file.name, rows: parseDelimited(await file.text()) }];
      }
      runImport(sheets, 'auto', `Загрузка из файла ${file.name}`);
    } catch (e) {
      toast(/\.xlsx?$/.test(name) ? 'Не удалось прочитать Excel. Сохраните лист как CSV и загрузите его.' : 'Не удалось прочитать файл');
    }
  },
};
ACT['data-paste'] = () => {
  if (!needAdmin()) return;
  const text = ($('#paste-box') || {}).value || '';
  const rows = parseDelimited(text);
  if (!rows.length) return toast('Вставьте строки вместе с заголовками');
  runImport([{ name: '', rows }], ($('#paste-kind') || {}).value || 'auto', 'Вставка из таблицы');
};

function parseDelimited(text) {
  const t = String(text || '').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').trim();
  if (!t) return [];
  const first = t.split('\n')[0];
  const delim = first.includes('\t') ? '\t' : (first.split(';').length >= first.split(',').length ? ';' : ',');
  const out = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"' && cell === '') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell); out.push(row);
  const head = out.shift().map((h) => h.trim());
  return out.filter((r) => r.some((c) => String(c).trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
const nh = (h) => String(h).toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9№]/g, '');
const COLS = {
  clients: { name: ['название', 'клиент', 'наименование', 'компания', 'организация'], contact: ['контакт', 'контактноелицо', 'фио'], phone: ['телефон', 'тел', 'whatsapp'], bin: ['бин', 'иин', 'биниин'], address: ['адрес'], terms: ['отсрочка', 'отсрочкадн', 'отсрочкаоплаты', 'отсрочкаоплатыдней'], note: ['заметка', 'примечание', 'комментарий'] },
  products: { id: ['код'], name: ['название', 'наименование', 'продукция', 'товар'], short: ['кратко', 'короткоеназвание', 'марка'], unit: ['ед', 'единица', 'едизм'], price: ['цена', 'цена₸', 'ценатг'], perPallet: ['наподдоне', 'вподдоне'], weight: ['вес', 'весед', 'весединицыкг', 'вескг', 'весм3кг'], extraCost: ['прочиезатраты', 'энергияипрочее', 'энергияипрочеенаед'], stock: ['остаток', 'наскладе', 'остатоксейчас'] },
  materials: { id: ['код'], name: ['название', 'наименование', 'сырье', 'материал'], unit: ['ед', 'единица', 'едизм'], stock: ['остаток', 'наскладе', 'остатоксейчас'], price: ['цена', 'ценазаед'], min: ['минзапас', 'минимальныйзапас', 'минимум'], lead: ['срокпоставки', 'срокпоставкидн', 'поставкадн'], supplier: ['поставщик'] },
  orders: { num: ['номер', 'заказ', '№', 'номерзаказа'], client: ['клиент', 'покупатель', 'контрагент'], product: ['продукция', 'товар', 'марка', 'наименование'], qty: ['колво', 'количество', 'объем', 'объемм3'], price: ['цена', 'ценазаед'], delivery: ['датаотгрузки', 'отгрузка', 'дата'], status: ['статус', 'этап'], paid: ['оплачено', 'оплата'], manager: ['менеджер'], km: ['км', 'расстояние', 'доставкакм'], deliveryCost: ['стоимостьдоставки', 'доставка₸', 'доставкатг', 'доставка'], pallets: ['поддоны', 'поддонов'], comment: ['комментарий', 'примечание'] },
};
function mapRow(row, kind) {
  const keys = Object.keys(row);
  const res = {};
  Object.entries(COLS[kind]).forEach(([f, syn]) => { const k = keys.find((x) => syn.includes(nh(x))); if (k != null && String(row[k]).trim() !== '') res[f] = row[k]; });
  return res;
}
function detectKind(name, rows) {
  const n = nh(name);
  if (/клиент/.test(n)) return 'clients';
  if (/сделк|заказ/.test(n)) return 'orders';
  if (/продук/.test(n)) return 'products';
  if (/сырь|материал/.test(n)) return 'materials';
  const h = Object.keys(rows[0] || {}).map(nh);
  if (h.includes('клиент') && h.some((x) => ['колво', 'количество', 'объем'].includes(x))) return 'orders';
  if (h.includes('поставщик') || h.includes('минзапас')) return 'materials';
  if (h.includes('наподдоне') || (h.includes('цена') && h.some((x) => ['ед', 'единица'].includes(x)))) return 'products';
  return 'clients';
}
const toNum = (v) => { if (typeof v === 'number') return v; const x = Number(String(v ?? '').replace(/\s|\u00a0|₸/g, '').replace(',', '.')); return isFinite(x) ? x : NaN; };
function toISO(v) {
  if (v instanceof Date && !isNaN(v)) return localISO(v);
  if (typeof v === 'number' && v > 30000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return localISO(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12)); }
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
function toStatus(v, date) {
  const s = nh(v);
  if (/кп|предлож|offer/.test(s)) return 'offer';
  if (/договор|contract/.test(s)) return 'contract';
  if (/сч[её]т|invoice|счет/.test(s)) return 'invoice';
  if (/работ|производ|production/.test(s)) return 'production';
  if (/отгруж|оплач|shipped|закрыт/.test(s)) return 'shipped';
  return date && date < TODAY ? 'shipped' : 'contract';
}
function findProduct(v) {
  const s = nh(v);
  if (!s) return null;
  return S.products.find((p) => nh(p.id) === s || nh(p.short) === s || nh(p.name) === s) || S.products.find((p) => nh(p.name).includes(s) || s.includes(nh(p.short)));
}
function runImport(sheets, forced, label) {
  const res = { clients: [0, 0], orders: [0, 0], products: [0, 0], materials: [0, 0] };
  const errors = [];
  sheets.forEach((sh) => {
    if (!sh.rows.length) return;
    const kind = forced && forced !== 'auto' ? forced : detectKind(sh.name, sh.rows);
    sh.rows.forEach((raw, i) => {
      const r = mapRow(raw, kind);
      const line = `${sh.name ? sh.name + ', ' : ''}строка ${i + 2}`;
      if (kind === 'clients') {
        if (!r.name) return errors.push(`${line}: нет названия клиента`);
        const c = S.clients.find((x) => nh(x.name) === nh(r.name));
        const f = { name: String(r.name).trim(), ...(r.contact ? { contact: String(r.contact) } : {}), ...(r.phone ? { phone: String(r.phone) } : {}), ...(r.bin ? { bin: String(r.bin) } : {}), ...(r.address ? { address: String(r.address) } : {}), ...(r.note ? { note: String(r.note) } : {}), ...(isFinite(toNum(r.terms)) ? { terms: Math.round(toNum(r.terms)) } : {}) };
        if (c) { Object.assign(c, f); res.clients[1]++; } else { S.clients.push(normalizeDoc('clients', stamp({ id: newId('c'), contact: '', phone: '', bin: '', address: '', note: '', terms: 0, pallets0: 0, ...f }))); res.clients[0]++; }
      } else if (kind === 'products' || kind === 'materials') {
        if (!r.name) return errors.push(`${line}: нет названия`);
        const list = S[kind];
        const it = list.find((x) => (r.id && nh(x.id) === nh(r.id)) || nh(x.name) === nh(r.name));
        const f = { name: String(r.name).trim() };
        ['price', 'perPallet', 'weight', 'extraCost', 'min', 'lead'].forEach((k) => { if (r[k] != null && isFinite(toNum(r[k]))) f[k] = toNum(r[k]); });
        ['short', 'unit', 'supplier'].forEach((k) => { if (r[k]) f[k] = String(r[k]).trim(); });
        const stock = toNum(r.stock);
        if (it) {
          Object.assign(it, f);
          if (isFinite(stock)) {
            const cur = kind === 'products' ? productStock(it) : materialStock(it);
            const diff = Math.round((stock - cur) * 1000) / 1000;
            if (diff) S.adjustments.push(stamp({ id: newId('a'), date: TODAY, kind: kind === 'products' ? 'product' : 'material', ref: it.id, qty: diff, reason: 'Загрузка из таблицы' }));
          }
          res[kind][1]++;
        } else {
          const id = r.id && !list.some((x) => x.id === String(r.id)) ? String(r.id).trim() : newId(kind === 'products' ? 'pd' : 'm');
          list.push(normalizeDoc(kind, { id, ...(kind === 'products' ? { recipe: {} } : {}), ...f, stock0: isFinite(stock) ? stock : 0 }));
          res[kind][0]++;
        }
      } else {
        const p = findProduct(r.product);
        const qty = toNum(r.qty);
        if (!r.client) return errors.push(`${line}: нет клиента`);
        if (!p) return errors.push(`${line}: не нашёл продукцию «${String(r.product || '').slice(0, 40)}»`);
        if (!(qty > 0)) return errors.push(`${line}: нет количества`);
        let c = S.clients.find((x) => nh(x.name) === nh(r.client));
        if (!c) { c = normalizeDoc('clients', stamp({ id: newId('c'), name: String(r.client).trim(), contact: '', phone: '', bin: '', address: '', note: '', terms: 0, pallets0: 0 })); S.clients.push(c); res.clients[0]++; }
        const delivery = toISO(r.delivery) || TODAY;
        const status = toStatus(r.status, delivery);
        const price = isFinite(toNum(r.price)) ? toNum(r.price) : p.price;
        const km = isFinite(toNum(r.km)) ? toNum(r.km) : 0;
        const lp = loadPlan(p.id, qty);
        const numStr = r.num ? String(r.num).trim() : nextOrderNum();
        const existing = r.num ? S.orders.find((o) => o.num === numStr) : null;
        const f = { clientId: c.id, productId: p.id, qty, price, delivery, status, km, pallets: isFinite(toNum(r.pallets)) ? Math.round(toNum(r.pallets)) : lp.pallets,
          deliveryCost: isFinite(toNum(r.deliveryCost)) ? toNum(r.deliveryCost) : deliveryPrice(lp.trucks, km), manager: r.manager ? String(r.manager) : '', comment: r.comment ? String(r.comment) : '' };
        if (r.paid != null && isFinite(toNum(r.paid))) f.paid0 = toNum(r.paid);
        if (existing) { Object.assign(existing, f); res.orders[1]++; }
        else { S.orders.push(normalizeDoc('orders', stamp({ id: newId('o'), num: numStr, palletCharge: false, palletPrice: S.settings.palletDeposit, created: delivery < TODAY ? delivery : TODAY, paid0: 0, truck: '', log: [], ...f }))); res.orders[0]++; }
      }
    });
  });
  const names = { clients: 'клиентов', orders: 'сделок', products: 'продукции', materials: 'сырья' };
  const summary = Object.entries(res).filter(([, v]) => v[0] || v[1]).map(([k, v]) => `${names[k]}: добавлено ${v[0]}, обновлено ${v[1]}`).join('; ');
  if (!summary) {
    openModal({ title: 'Ничего не загружено', body: `<p>Не нашёл подходящих строк. Проверьте, что первая строка — заголовки, как в шаблоне.</p>${errors.length ? `<ul class="errs">${errors.slice(0, 15).map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}` });
    return;
  }
  commit(label);
  render();
  toast('Загружено: ' + summary, { undo: true });
  if (errors.length) openModal({ title: 'Загружено с замечаниями', body: `<p>${esc(cap(summary))}.</p><p>Пропущено строк: ${errors.length}.</p><ul class="errs">${errors.slice(0, 20).map((e) => `<li>${esc(e)}</li>`).join('')}</ul>${errors.length > 20 ? `<p class="hint">и ещё ${errors.length - 20}</p>` : ''}` });
}

// ---------- выгрузка ----------
function exportSheets() {
  const st = (o) => (STATUSES[o.status] || {}).long || o.status;
  return {
    'Сделки': S.orders.slice().sort((a, b) => a.delivery.localeCompare(b.delivery)).map((o) => ({ 'Номер': o.num, 'Клиент': clientName(o.clientId), 'Продукция': productName(o.productId), 'Кол-во': o.qty, 'Ед.': unitOf(o.productId), 'Цена': o.price, 'Сумма товара': goodsSum(o), 'Поддоны': o.pallets, 'Км': o.km, 'Доставка': o.deliveryCost, 'Итого': total(o), 'Оплачено': orderPaid(o), 'К оплате': toPay(o), 'Дата отгрузки': o.delivery, 'Статус': st(o), 'Менеджер': o.manager || '', 'Комментарий': o.comment || '' })),
    'Клиенты': S.clients.map((c) => { const x = clientStats(c); return { 'Название': c.name, 'Контакт': c.contact || '', 'Телефон': c.phone || '', 'БИН': c.bin || '', 'Адрес': c.address || '', 'Отсрочка (дн.)': c.terms, 'Долг': Math.round(x.debt), 'Поддоны': x.pallets, 'Заметка': c.note || '' }; }),
    'Продукция': S.products.map((p) => ({ 'Код': p.id, 'Название': p.name, 'Кратко': p.short, 'Ед.': p.unit, 'Цена': p.price, 'На поддоне': p.perPallet, 'Вес единицы, кг': p.weight, 'Энергия и прочее на ед.': p.extraCost, 'Себестоимость': Math.round(unitCost(p)), 'Остаток': round1(productStock(p)) })),
    'Сырьё': S.materials.map((m) => ({ 'Код': m.id, 'Название': m.name, 'Ед.': m.unit, 'Остаток': round1(materialStock(m)), 'Цена': m.price, 'Мин. запас': m.min, 'Срок поставки (дн.)': m.lead, 'Поставщик': m.supplier || '' })),
    'Оплаты клиентов': S.receipts.map((r) => ({ 'Дата': r.date, 'Заказ': order(r.orderId) ? order(r.orderId).num : '', 'Клиент': order(r.orderId) ? clientName(order(r.orderId).clientId) : '', 'Сумма': r.amount, 'Способ': r.method || '' })),
    'Платежи': S.payments.map((p) => ({ 'Дата': p.date, 'Кому': p.to, 'Назначение': p.purpose || '', 'Сумма': p.amount, 'Статус': (PAY_STATUS[p.status] || [p.status])[0] })),
    'Выпуск': S.production.map((p) => ({ 'Дата': p.date, 'Продукция': productName(p.productId), 'Кол-во': p.qty, 'Брак, %': p.defect || 0, 'Плотность': p.density || '' })),
  };
}
function toCSV(rows) {
  if (!rows.length) return '';
  const head = Object.keys(rows[0]);
  const cell = (v) => { const s = String(v ?? ''); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '\ufeff' + [head.map(cell).join(';'), ...rows.map((r) => head.map((h) => cell(typeof r[h] === 'number' ? String(r[h]).replace('.', ',') : r[h])).join(';'))].join('\n');
}
async function saveWorkbook(sheets, filename) {
  try {
    const X = await loadXLSX();
    const wb = X.utils.book_new();
    Object.entries(sheets).forEach(([n, rows]) => X.utils.book_append_sheet(wb, rows.length ? X.utils.json_to_sheet(rows) : X.utils.aoa_to_sheet([['Нет данных']]), n.slice(0, 31)));
    const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
    await saveFile(filename + '.xlsx', new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  } catch (e) {
    const [n, rows] = Object.entries(sheets)[0];
    toast('Excel-библиотека не загрузилась — сохраняю таблицу «' + n + '» в CSV');
    await saveFile(filename + '.csv', toCSV(rows), 'text/csv');
  }
}
ACT['data-export'] = () => saveWorkbook(exportSheets(), `zavodpult-${fileDate()}`);
ACT['export-month'] = (id, el) => {
  const key = el.dataset.month || TODAY.slice(0, 7);
  const all = exportSheets()['Сделки'].filter((r) => String(r['Дата отгрузки']).startsWith(key) && r['Статус'] === STATUSES.shipped.long);
  saveWorkbook({ ['Отгрузки ' + key]: all }, `otgruzki-${key}`);
};
ACT['data-template'] = () => saveWorkbook({
  'Клиенты': [{ 'Название': 'ТОО «Пример Строй»', 'Контакт': 'Иван Петров', 'Телефон': '+7 701 000 00 00', 'БИН': '000000000000', 'Адрес': 'г. Алматы', 'Отсрочка (дн.)': 7, 'Заметка': '' }],
  'Сделки': [{ 'Номер': '', 'Клиент': 'ТОО «Пример Строй»', 'Продукция': 'D500', 'Кол-во': 36, 'Цена': 25000, 'Дата отгрузки': addDays(TODAY, 3), 'Статус': 'Договор', 'Оплачено': 0, 'Менеджер': '', 'Км': 25, 'Комментарий': '' }],
  'Продукция': S.products.slice(0, 2).map((p) => ({ 'Код': p.id, 'Название': p.name, 'Кратко': p.short, 'Ед.': p.unit, 'Цена': p.price, 'На поддоне': p.perPallet, 'Вес единицы, кг': p.weight, 'Энергия и прочее на ед.': p.extraCost, 'Остаток': round1(productStock(p)) })),
  'Сырьё': S.materials.slice(0, 2).map((m) => ({ 'Код': m.id, 'Название': m.name, 'Ед.': m.unit, 'Остаток': round1(materialStock(m)), 'Цена': m.price, 'Мин. запас': m.min, 'Срок поставки (дн.)': m.lead, 'Поставщик': m.supplier || '' })),
}, 'zavodpult-shablon');

ACT['data-clear'] = () => {
  if (!needAdmin()) return;
  confirmBox('Удалить демо-сделки, клиентов, журналы, платежи и переписку, обнулить остатки и деньги на начало? Настройки, продукция, рецептуры, сырьё и сотрудники останутся. Сразу после очистки можно нажать «Отменить».', () => {
    const st = JSON.parse(JSON.stringify(S));
    ['clients', 'orders', 'receipts', 'shipments', 'production', 'purchases', 'returns', 'adjustments', 'payments', 'chats', 'history'].forEach((c) => (st[c] = []));
    st.products.forEach((p) => (p.stock0 = 0));
    st.materials.forEach((m) => (m.stock0 = 0));
    st.settings.cash0 = 0;
    replaceAll(st, 'Очистка демо-данных');
    toast('Демо-данные удалены. Внесите остатки через инвентаризацию на складе.', { undo: true });
    navigate('#home');
  }, { danger: true, yes: 'Очистить' });
};
ACT['data-demo'] = () => {
  if (!needAdmin()) return;
  confirmBox('Заменить все данные демо-набором? Текущие данные исчезнут (сразу после замены можно нажать «Отменить»).', () => { replaceAll(seedData(), 'Демо-данные'); toast('Загружены демо-данные', { undo: true }); navigate('#home'); }, { danger: true, yes: 'Заменить' });
};
ACT['data-transfer'] = () => {
  if (!needAdmin() || !Store.localFound) return;
  confirmBox(`Перенести данные из этого браузера в общую базу? Они заменят то, что сейчас в базе (${S.orders.length} сделок).`, () => { replaceAll(Store.localFound, 'Перенос из браузера'); Store.localFound = null; toast('Данные перенесены в общую базу', { undo: true }); render(); }, { yes: 'Перенести' });
};
VIEWS.config = viewConfig;
