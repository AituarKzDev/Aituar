// Модель данных ЗаводПульта: демо-набор завода газобетонных блоков и миграция старых версий.
// Остатки, деньги, оплаты и поддоны не хранятся счётчиками: они считаются из журналов движений
// (выпуск, отгрузки, закупки, поступления оплат, возвраты, корректировки). Так данные не теряются,
// когда несколько человек работают одновременно.
const DATA_VERSION = 5;

// Коллекции (в общей базе — одна запись на документ). Настройки завода — отдельный документ config/main.
const COLLS = ['clients', 'products', 'materials', 'orders', 'receipts', 'shipments', 'production',
  'purchases', 'returns', 'adjustments', 'payments', 'employees', 'chats', 'history'];

function localISO(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function isoDay(offset) {
  const x = new Date();
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() + offset);
  return localISO(x);
}
function makeRng(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

const DEFAULT_SETTINGS = {
  company: 'АэроБлок', legal: 'ТОО «АэроБлок»', director: 'Ерлан Сапаров', city: 'Алматы',
  bin: '123456789012', address: 'г. Алматы, ул. Промышленная, 1', phone: '+7 700 000 00 00',
  bank: 'АО «Банк»', iik: 'KZ00 0000 0000 0000 0000', bik: 'BANKKZKA', kbe: '17', vat: 12,
  monthPlan: 60000000, fixedCosts: 16000000, cash0: 32000000, cashAlert: 8000000,
  massifM3: 4.5, autoclaveLoad: 8, autoclaves: 2, cycleHours: 12, normDefect: 3, stockDays: 20,
  palletDeposit: 2500, palletKg: 25, palletMaterial: 'pallet', truckPallets: 22, truckTons: 20,
  deliveryBase: 15000, deliveryPerKm: 400,
  vehicles: ['Фура 20 т — Ахмет', 'Фура 20 т — Ерлан', 'Манипулятор — Руслан', 'Наёмная машина', 'Самовывоз'],
};

// Значения по умолчанию для полей продукции, которых не было в прошлых версиях
const PRODUCT_DEFAULTS = {
  d400: { short: 'D400', weight: 500, extraCost: 3200 },
  d500: { short: 'D500', weight: 620, extraCost: 3200 },
  d500b: { short: 'D500/250', weight: 620, extraCost: 3200 },
  d600: { short: 'D600', weight: 740, extraCost: 3300 },
  p100: { short: 'Перег.', weight: 620, extraCost: 3400 },
  ublk: { short: 'U-блок', weight: 620, extraCost: 5200 },
  glue: { short: 'Клей', weight: 25, extraCost: 950 },
};

// История по месяцам: выручка по сезону, прибыль = маржинальный доход − постоянные затраты
function seedHistory(r, fixedCosts) {
  const out = [];
  const now = new Date();
  const season = [0.45, 0.5, 0.75, 0.95, 1.1, 1.15, 1.2, 1.2, 1.1, 0.95, 0.7, 0.5];
  for (let m = 11; m >= 1; m--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const key = localISO(dt).slice(0, 7);
    const revenue = Math.round(100e6 * season[dt.getMonth()] * (0.92 + r() * 0.16) / 1000) * 1000;
    const profit = Math.round((revenue * 0.385 - fixedCosts + (r() - 0.5) * 4e6) / 1000) * 1000;
    out.push({ id: key, month: key, revenue, profit });
  }
  return out;
}

function recipeUses(recipe, qty) {
  const uses = {};
  Object.entries(recipe || {}).forEach(([k, v]) => { if (v) uses[k] = Math.round(v * qty * 1000) / 1000; });
  return uses;
}

function seedData() {
  const r = makeRng(20261215);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const between = (a, b) => Math.round(a + r() * (b - a));
  const settings = { ...DEFAULT_SETTINGS };

  // reliability — насколько аккуратно клиент платит (влияет на демо-долги)
  const clientRows = [
    ['ТОО «Алатау Строй Инвест»', 'Ержан Касымов', 14, 0.95],
    ['ТОО «КазСтройМонтаж»', 'Айгерим Нурланова', 7, 0.9],
    ['ТОО «Степной Дом»', 'Виктор Ли', 21, 0.35],
    ['ИП «Жумабеков»', 'Асель Жумабекова', 3, 0.85],
    ['ТОО «Капитал Групп Алматы»', 'Нурлан Сатпаев', 14, 0.6],
    ['Магазин «СтройДвор»', 'Игорь Петров', 10, 0.95],
    ['ТОО «Иристрой KZ»', 'Дана Омарова', 7, 0.5],
    ['ТОО «Жас Қала»', 'Тимур Бекетов', 14, 0.9],
    ['ТОО «Базис Девелопмент»', 'Марат Ахметов', 7, 0.8],
    ['ИП «Коттедж Строй»', 'Айдос Мусаев', 5, 0.65],
  ];
  const reliability = {};
  const clients = clientRows.map(([name, contact, terms, rel], i) => {
    reliability['c' + i] = rel;
    return {
      id: 'c' + i, name, contact, terms, bin: '', address: '', note: '', pallets0: 0,
      phone: '+7 70' + between(1, 7) + ' ' + between(100, 999) + ' ' + between(10, 99) + ' ' + between(10, 99),
    };
  });

  const gas = (cement, lime, sand, alu, perPallet = 1.8) =>
    ({ cement, lime, sand, alu, gypsum: 0.008, pallet: Math.round(10000 / perPallet) / 10000, film: 0.45 });
  const products = [
    { id: 'd400', name: 'Газоблок D400 600×300×200', unit: 'м³', price: 26500, perPallet: 1.8, stock0: 120, recipe: gas(0.075, 0.055, 0.25, 0.42) },
    { id: 'd500', name: 'Газоблок D500 600×300×200', unit: 'м³', price: 25000, perPallet: 1.8, stock0: 410, recipe: gas(0.09, 0.065, 0.3, 0.5) },
    { id: 'd500b', name: 'Газоблок D500 600×250×200', unit: 'м³', price: 25300, perPallet: 1.8, stock0: 95, recipe: gas(0.09, 0.065, 0.3, 0.5) },
    { id: 'd600', name: 'Газоблок D600 600×300×250', unit: 'м³', price: 24500, perPallet: 1.8, stock0: 160, recipe: gas(0.11, 0.075, 0.36, 0.55) },
    { id: 'p100', name: 'Перегородочный D500 600×100×250', unit: 'м³', price: 27500, perPallet: 1.8, stock0: 70, recipe: gas(0.09, 0.065, 0.3, 0.5) },
    { id: 'ublk', name: 'U-блок D500 (перемычка)', unit: 'м³', price: 38000, perPallet: 1.5, stock0: 18, recipe: gas(0.095, 0.065, 0.3, 0.5, 1.5) },
    { id: 'glue', name: 'Клей для газоблока, 25 кг', unit: 'меш', price: 3200, perPallet: 48, stock0: 900, recipe: { cement: 0.008, sand: 0.016, pallet: 0.0208, film: 0.01 } },
  ].map((p) => ({ ...p, ...PRODUCT_DEFAULTS[p.id] }));
  const productById = Object.fromEntries(products.map((p) => [p.id, p]));

  const materials = [
    { id: 'cement', name: 'Цемент М500', unit: 'т', stock0: 168, price: 38000, min: 60, lead: 2, supplier: 'ТОО «ЦементТрейд»' },
    { id: 'lime', name: 'Известь негашёная', unit: 'т', stock0: 64, price: 52000, min: 40, lead: 3, supplier: 'ТОО «ИзвестьПром»' },
    { id: 'sand', name: 'Песок кварцевый', unit: 'т', stock0: 620, price: 5200, min: 200, lead: 1, supplier: 'ТОО «Карьер Нура»' },
    { id: 'alu', name: 'Алюминиевая паста', unit: 'кг', stock0: 640, price: 2900, min: 250, lead: 5, supplier: 'ТОО «ХимСнаб»' },
    { id: 'gypsum', name: 'Гипс', unit: 'т', stock0: 18, price: 41000, min: 5, lead: 3, supplier: 'ТОО «ГипсСтрой»' },
    { id: 'pallet', name: 'Поддоны деревянные', unit: 'шт', stock0: 520, price: 2400, min: 200, lead: 2, supplier: 'ИП «Поддон KZ»' },
    { id: 'film', name: 'Стрейч-плёнка / термоусадка', unit: 'кг', stock0: 380, price: 1350, min: 100, lead: 2, supplier: 'ТОО «ПакТрейд»' },
  ];

  const managers = ['Мадина Ахметова', 'Айдос Мусаев', 'Сергей Ким'];
  const trucks = ['Фура 20 т — Ахмет', 'Фура 20 т — Ерлан', 'Манипулятор — Руслан'];
  const comments = ['', '', '', '', 'Доставка к 9:00, звонить прорабу', 'Разгрузка манипулятором', 'Нужны сертификаты к отгрузке', 'Частями: две машины'];
  const blockPool = ['d500', 'd500', 'd500', 'd400', 'd500b', 'd600', 'd600', 'p100', 'ublk'];

  const orders = [];
  let num = 1100;
  for (let day = -50; day <= 9; day++) {
    const date = isoDay(day);
    const sunday = new Date(date + 'T12:00:00').getDay() === 0;
    const count = sunday ? 0 : day > 0 ? between(0, 2) : between(1, 3);
    for (let k = 0; k < count; k++) {
      const p = r() < 0.12 ? productById.glue : productById[pick(blockPool)];
      const c = pick(clients);
      let qty, pallets;
      if (p.unit === 'м³') {
        pallets = r() < 0.15 ? between(40, 60) : between(6, 30);
        qty = Math.round(pallets * p.perPallet * 10) / 10;
      } else {
        qty = between(2, 8) * 50;
        pallets = Math.ceil(qty / p.perPallet);
      }
      const price = Math.round(p.price * (0.96 + r() * 0.06) / 50) * 50;
      const selfPickup = r() < 0.35;
      const km = selfPickup ? 0 : between(8, 70);
      const palletKg = p.perPallet * p.weight + settings.palletKg;
      const perTruck = Math.max(1, Math.min(settings.truckPallets, Math.floor(settings.truckTons * 1000 / palletKg)));
      const truckCount = Math.ceil(pallets / perTruck);
      // сделка создана за 1–6 дней до отгрузки, но не позже сегодняшнего дня
      const createdDay = (back) => Math.min(day - back, -(back % 3));
      const order = {
        id: 'o' + num, num: 'ЗП-' + num++, clientId: c.id, productId: p.id, qty, price, pallets,
        palletCharge: r() < 0.4, palletPrice: settings.palletDeposit,
        km, deliveryCost: selfPickup ? 0 : truckCount * (settings.deliveryBase + km * settings.deliveryPerKm),
        created: isoDay(createdDay(between(1, 6))), delivery: date, status: 'offer', paid0: 0,
        manager: pick(managers), comment: pick(comments), truck: '',
      };
      const total = qty * price + (order.palletCharge ? pallets * order.palletPrice : 0) + order.deliveryCost;
      const rel = reliability[c.id];
      if (day < -2) {
        order.status = 'shipped';
        const due = -day > c.terms;
        const roll = r();
        if (roll < (due ? rel : rel * 0.45)) order.paid0 = total;
        else if (roll < (due ? rel + (1 - rel) * 0.4 : 0.6)) order.paid0 = Math.round(total * pick([0.3, 0.5]) / 1000) * 1000;
      } else if (day <= 0) {
        order.status = r() < 0.55 ? 'shipped' : 'production';
        if (order.status === 'shipped' && r() < rel * 0.5) order.paid0 = total;
      } else if (day <= 2) {
        order.status = pick(['invoice', 'production', 'contract']);
        if (order.status !== 'contract' && r() < 0.3) order.paid0 = Math.round(total * 0.5 / 1000) * 1000;
      } else {
        order.status = pick(['offer', 'contract', 'invoice']);
      }
      if (order.status === 'shipped') order.truck = selfPickup ? 'Самовывоз' : pick(trucks);
      orders.push(order);
    }
  }

  // Поддоны у клиентов: недавно отгруженные ещё не вернули полностью
  orders.filter((o) => o.status === 'shipped').forEach((o) => {
    const age = -Math.round((new Date(o.delivery + 'T12:00:00') - new Date(isoDay(0) + 'T12:00:00')) / 864e5);
    if (age > 30) return;
    const keep = age > 14 ? 0.15 : 0.55;
    const c = clients.find((x) => x.id === o.clientId);
    c.pallets0 += Math.round(o.pallets * keep);
  });

  // Оплаты за последние 2 недели — записями журнала (hist = true: уже в остатке денег на начало),
  // чтобы были видны история поступлений, акты сверки и отчёты по дням.
  const plusDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return localISO(d); };
  const receipts = [];
  orders.forEach((o) => {
    if (!o.paid0) return;
    const c = clients.find((x) => x.id === o.clientId);
    const date = o.status === 'shipped' ? plusDays(o.delivery, between(0, Math.max(1, c.terms))) : plusDays(o.created, 1);
    if (date > isoDay(0) || date < isoDay(-14)) return;
    receipts.push({ id: 'r' + receipts.length, orderId: o.id, date, amount: o.paid0, method: pick(['Банк', 'Банк', 'Банк', 'Kaspi']), hist: true, by: null });
    o.paid0 = 0;
  });

  // Журнал выпуска за 2 недели (уже учтён в остатках: hist = true). Одна запись — одна загрузка автоклава.
  const production = [];
  let pr = 0;
  for (let day = -14; day <= 0; day++) {
    const date = isoDay(day);
    if (new Date(date + 'T12:00:00').getDay() === 0) continue;
    for (let k = 0; k < (day === 0 ? 1 : 3); k++) {
      const p = productById[pick(['d500', 'd500', 'd500', 'd400', 'd600', 'p100', 'd500b'])];
      const defect = Math.round((1 + r() * 3.2) * 10) / 10;
      const gross = settings.massifM3 * settings.autoclaveLoad;
      production.push({
        id: 'pr' + pr++, date, productId: p.id, qty: Math.round(gross * (1 - defect / 100) * 10) / 10,
        defect, density: Math.round(Number(p.short.slice(1, 4) || 500) * (0.96 + r() * 0.08)),
        uses: recipeUses(p.recipe, gross), hist: true, by: null,
      });
    }
  }

  // Закупки: прошлые приходы (учтены) и одна машина извести «в пути»
  const purchases = [
    { id: 'pu0', date: isoDay(-8), materialId: 'alu', qty: 300, price: 2900, supplier: 'ТОО «ХимСнаб»', status: 'received', hist: true },
    { id: 'pu1', date: isoDay(-6), materialId: 'pallet', qty: 400, price: 2400, supplier: 'ИП «Поддон KZ»', status: 'received', hist: true },
    { id: 'pu2', date: isoDay(-5), materialId: 'cement', qty: 60, price: 38000, supplier: 'ТОО «ЦементТрейд»', status: 'received', hist: true },
    { id: 'pu3', date: isoDay(-3), materialId: 'sand', qty: 300, price: 5200, supplier: 'ТОО «Карьер Нура»', status: 'received', hist: true },
    { id: 'pu4', date: isoDay(-1), eta: isoDay(1), materialId: 'lime', qty: 40, price: 52000, supplier: 'ТОО «ИзвестьПром»', status: 'ordered' },
  ];

  const payments = [
    [1, 'ТОО «ЦементТрейд»', 'Цемент М500, 60 т', 2280000, 'approved'],
    [1, 'ТОО «ИзвестьПром»', 'Известь негашёная, 40 т (в пути)', 2080000, 'approved'],
    [2, 'АО «АлматыЭнергоСбыт»', 'Электроэнергия за прошлый месяц', 2420000, 'approved'],
    [3, 'Сотрудники', 'Зарплата — аванс', 2400000, 'planned'],
    [4, 'ТОО «ГазСеть»', 'Газ для котельной (пар для автоклавов)', 1890000, 'planned'],
    [5, 'ТОО «Карьер Нура»', 'Песок кварцевый, 300 т', 1560000, 'planned'],
    [6, 'ТОО «Промзона Алматы»', 'Аренда площадки', 1850000, 'planned'],
    [8, 'АО «Банк»', 'Кредит на резательный комплекс', 2112000, 'planned'],
    [9, 'Бюджет РК', 'ИПН, СН, ОПВ, ОСМС', 1630000, 'planned'],
    [11, 'ТОО «ХимСнаб»', 'Алюминиевая паста, 300 кг', 870000, 'planned'],
    [13, 'ИП «Поддон KZ»', 'Поддоны, 400 шт', 960000, 'planned'],
    // уже оплачено (hist: учтено в остатке денег на начало)
    [-1, 'ТОО «ХимСнаб»', 'Алюминиевая паста, 300 кг', 870000, 'paid'],
    [-3, 'Сотрудники', 'Зарплата за ноябрь — окончательный расчёт', 3900000, 'paid'],
    [-4, 'ТОО «Карьер Нура»', 'Песок кварцевый, 300 т', 1560000, 'paid'],
    [-6, 'ИП «Поддон KZ»', 'Поддоны, 400 шт', 960000, 'paid'],
    [-8, 'ТОО «ТехСервис»', 'Ремонт фронтального погрузчика', 340000, 'paid'],
  ].map(([off, to, purpose, amount, status], i) => ({ id: 'p' + i, date: isoDay(off), to, purpose, amount, status, ...(status === 'paid' ? { paidDate: isoDay(off), hist: true } : {}) }));

  const employees = [
    ['Ерлан Сапаров', 'Директор', 900000, 'fixed', 0],
    ['Мадина Ахметова', 'Менеджер по продажам', 280000, 'sales', 0.01],
    ['Айдос Мусаев', 'Менеджер по продажам', 280000, 'sales', 0.01],
    ['Сергей Ким', 'Менеджер по продажам', 260000, 'sales', 0.008],
    ['Тимур Бекетов', 'Оператор смесителя', 300000, 'volume', 110],
    ['Нурлан Алиев', 'Мастер смены', 350000, 'volume', 90],
    ['Руслан Ибраев', 'Оператор резательного комплекса', 290000, 'volume', 100],
    ['Бауыржан Оспанов', 'Автоклавщик', 280000, 'volume', 90],
    ['Ахмет Жунусов', 'Водитель погрузчика', 230000, 'volume', 70],
    ['Алия Нургалиева', 'Лаборант ОТК', 270000, 'fixed', 0],
    ['Гульнара Сеитова', 'Бухгалтер', 380000, 'fixed', 0],
  ].map(([name, role, base, kpi, rate], i) => ({ id: 'e' + i, name, role, base, kpi, rate }));

  const chats = [
    { id: 'ch0', client: 'Асель — ИП «Жумабеков»', clientId: 'c3', channel: 'WhatsApp', unread: 1, messages: [
      { from: 'client', time: '21:14', text: 'Здравствуйте! Сколько стоит газоблок D500, 36 кубов на дом, с доставкой в Каскелен?' },
    ] },
    { id: 'ch1', client: 'Тимур — ТОО «Жас Қала»', clientId: 'c7', channel: 'Telegram', unread: 0, messages: [
      { from: 'client', time: '10:02', text: 'Добрый день, завтра на 9:00 подтверждаем две фуры D600?' },
      { from: 'me', time: '10:05', text: 'Добрый день! Да, обе фуры загружаем с утра, первая выедет в 8:30.' },
    ] },
    { id: 'ch2', client: 'Нурлан — ТОО «Капитал Групп Алматы»', clientId: 'c4', channel: 'WhatsApp', unread: 2, messages: [
      { from: 'client', time: '17:40', text: 'Пришлите, пожалуйста, счёт на перегородочные блоки и клей 100 мешков.' },
      { from: 'client', time: '17:41', text: 'И когда можно забрать?' },
    ] },
    { id: 'ch3', client: 'Виктор — ТОО «Степной Дом»', clientId: 'c2', channel: 'Instagram', unread: 1, messages: [
      { from: 'client', time: '09:30', text: 'Оплату по прошлой отгрузке сделаем на следующей неделе.' },
    ] },
  ];

  return normalizeState({
    version: DATA_VERSION, settings, clients, products, materials, orders,
    receipts, shipments: [], production, purchases, returns: [], adjustments: [],
    payments, employees, chats, history: seedHistory(r, settings.fixedCosts),
  });
}

// Дополняет недостающие поля, чтобы старые и импортированные данные работали
function normalizeDoc(coll, d) {
  const o = { ...d };
  const num0 = (k, v = 0) => { if (typeof o[k] !== 'number' || !isFinite(o[k])) o[k] = Number(o[k]) || v; };
  switch (coll) {
    case 'orders':
      num0('qty'); num0('price'); num0('paid0'); num0('deliveryCost'); num0('km');
      if (typeof o.pallets !== 'number') o.pallets = 0;
      if (typeof o.palletCharge !== 'boolean') o.palletCharge = false;
      if (!o.status) o.status = 'offer';
      if (o.status === 'paid') o.status = 'shipped';
      if (o.comment == null) o.comment = '';
      break;
    case 'products':
      num0('price'); num0('perPallet', 1); num0('weight'); num0('extraCost'); num0('stock0');
      if (!o.recipe || typeof o.recipe !== 'object') o.recipe = {};
      if (!o.unit) o.unit = 'м³';
      if (!o.short) o.short = String(o.name || '').slice(0, 10);
      break;
    case 'materials':
      num0('stock0'); num0('price'); num0('min'); num0('lead', 2);
      break;
    case 'clients':
      num0('terms'); num0('pallets0');
      break;
    case 'payments':
      num0('amount');
      if (!o.status) o.status = 'planned';
      break;
    case 'chats':
      if (!Array.isArray(o.messages)) o.messages = [];
      num0('unread');
      break;
    case 'employees':
      num0('base'); num0('rate');
      if (!o.kpi) o.kpi = 'fixed';
      break;
    default:
      if ('qty' in o) num0('qty');
      if ('amount' in o) num0('amount');
  }
  return o;
}

function normalizeState(s) {
  s.version = DATA_VERSION;
  s.settings = { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
  COLLS.forEach((c) => { s[c] = (Array.isArray(s[c]) ? s[c] : []).map((d) => normalizeDoc(c, d)); });
  return s;
}

// Перенос данных версии 4 (прошлый прототип хранил остатки счётчиками)
function migrate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.version === DATA_VERSION) return normalizeState(raw);
  if (raw.version !== 4) return null;
  const o = raw;
  const r = makeRng(20261215);
  const settings = { ...DEFAULT_SETTINGS };
  if (o.company) settings.company = o.company;
  if (typeof o.cash === 'number') settings.cash0 = o.cash;
  ['massifM3', 'autoclaveLoad', 'autoclaves', 'cashAlert'].forEach((k) => { if (typeof o[k] === 'number') settings[k] = o[k]; });
  if (o.monthPlan && o.monthPlan !== 220000000) settings.monthPlan = o.monthPlan;
  if (o.fixedCosts && o.fixedCosts !== 22000000) settings.fixedCosts = o.fixedCosts;
  const fg = o.fg || {};
  const products = (o.products || []).map((p) => ({ ...p, ...(PRODUCT_DEFAULTS[p.id] || {}), stock0: fg[p.id] || 0 }));
  const perPallet = Object.fromEntries(products.map((p) => [p.id, p.perPallet || 1]));
  const materials = (o.materials || []).map((m) => { const x = { ...m, stock0: m.stock || 0, lead: 2 }; delete x.stock; return x; });
  const truckOf = {};
  (o.shipments || []).forEach((s) => { truckOf[s.orderId] = s.truck; });
  const orders = (o.orders || []).map((x) => {
    const y = { ...x, status: x.status === 'paid' ? 'shipped' : x.status, paid0: x.paid || 0,
      pallets: Math.ceil((x.qty || 0) / (perPallet[x.productId] || 1)), palletCharge: false, deliveryCost: 0, km: 0,
      comment: '', truck: truckOf[x.id] || '' };
    delete y.paid;
    return y;
  });
  const recipeOf = Object.fromEntries(products.map((p) => [p.id, p.recipe]));
  const production = (o.productionLog || []).map((l, i) => ({ id: 'pr' + i, date: l.date, productId: l.productId, qty: l.qty,
    defect: l.defect || 0, uses: recipeUses(recipeOf[l.productId], l.qty / (1 - (l.defect || 0) / 100)), hist: true, by: null }));
  const purchases = (o.stockLog || []).map((l, i) => {
    const m = materials.find((x) => x.name === l.name);
    return { id: 'pu' + i, date: l.date, materialId: m ? m.id : '', qty: l.qty, price: l.qty ? Math.round(l.sum / l.qty) : 0,
      supplier: l.supplier || '', status: 'received', hist: true };
  }).filter((p) => p.materialId);
  const payments = (o.payments || []).map((p) => { const y = { ...p, status: p.approved ? 'approved' : 'planned' }; delete y.approved; return y; });
  const clients = (o.clients || []).map((c) => ({ ...c, pallets0: 0, bin: '', address: '', note: '' }));
  return normalizeState({
    version: DATA_VERSION, settings, clients, products, materials, orders, receipts: [], shipments: [], production, purchases,
    returns: [], adjustments: [], payments, employees: o.employees || [], chats: o.chats || [],
    history: seedHistory(r, settings.fixedCosts),
  });
}
