// Демо-данные завода газобетонных блоков (автоклавный газобетон).
// Генерируются детерминированно относительно сегодняшней даты. Замените на свои цены, рецептуры и клиентов.
const DATA_VERSION = 4;

function makeRng(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

function isoDay(offset) {
  const x = new Date();
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() + offset);
  return x.toISOString().slice(0, 10);
}

function seedData() {
  const r = makeRng(20261215);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const between = (a, b) => Math.round(a + r() * (b - a));

  const clients = [
    ['ТОО «Алатау Строй Инвест»', 'Ержан Касымов', 14],
    ['ТОО «КазСтройМонтаж»', 'Айгерим Нурланова', 7],
    ['ТОО «Степной Дом»', 'Виктор Ли', 21],
    ['ИП «Жумабеков»', 'Асель Жумабекова', 3],
    ['ТОО «Капитал Групп Алматы»', 'Нурлан Сатпаев', 14],
    ['Магазин «СтройДвор»', 'Игорь Петров', 10],
    ['ТОО «Иристрой KZ»', 'Дана Омарова', 7],
    ['ТОО «Жас Қала»', 'Тимур Бекетов', 14],
    ['ТОО «Базис Девелопмент»', 'Марат Ахметов', 7],
    ['ИП «Коттедж Строй»', 'Айдос Мусаев', 5],
  ].map(([name, contact, terms], i) => ({
    id: 'c' + i, name, contact, terms,
    phone: '+7 70' + between(1, 7) + ' ' + between(100, 999) + ' ' + between(10, 99) + ' ' + between(10, 99),
  }));

  // Рецептура на 1 м³ (или на 1 мешок клея).
  // Единицы: цемент, известь, песок, гипс — т; алюминиевая паста, плёнка — кг; поддоны — шт.
  // perPallet — сколько м³ (или мешков) помещается на один поддон.
  const gas = (cement, lime, sand, alu) => ({ cement, lime, sand, alu, gypsum: 0.008, pallet: 1 / 1.8, film: 0.45 });
  const products = [
    { id: 'd400', name: 'Газоблок D400 600×300×200', unit: 'м³', price: 26500, perPallet: 1.8, recipe: gas(0.075, 0.055, 0.25, 0.42) },
    { id: 'd500', name: 'Газоблок D500 600×300×200', unit: 'м³', price: 25000, perPallet: 1.8, recipe: gas(0.09, 0.065, 0.3, 0.5) },
    { id: 'd500b', name: 'Газоблок D500 600×250×200', unit: 'м³', price: 25300, perPallet: 1.8, recipe: gas(0.09, 0.065, 0.3, 0.5) },
    { id: 'd600', name: 'Газоблок D600 600×300×250', unit: 'м³', price: 24500, perPallet: 1.8, recipe: gas(0.11, 0.075, 0.36, 0.55) },
    { id: 'p100', name: 'Перегородочный D500 600×100×250', unit: 'м³', price: 27500, perPallet: 1.8, recipe: gas(0.09, 0.065, 0.3, 0.5) },
    { id: 'ublk', name: 'U-блок D500 (перемычка)', unit: 'м³', price: 38000, perPallet: 1.5, recipe: gas(0.095, 0.065, 0.3, 0.5) },
    { id: 'glue', name: 'Клей для газоблока, 25 кг', unit: 'меш', price: 3200, perPallet: 48, recipe: { cement: 0.008, sand: 0.016, pallet: 1 / 48, film: 0.01 } },
  ];

  const materials = [
    { id: 'cement', name: 'Цемент М500', unit: 'т', stock: 168, price: 38000, min: 60, supplier: 'ТОО «ЦементТрейд»' },
    { id: 'lime', name: 'Известь негашёная', unit: 'т', stock: 104, price: 52000, min: 40, supplier: 'ТОО «ИзвестьПром»' },
    { id: 'sand', name: 'Песок кварцевый', unit: 'т', stock: 620, price: 5200, min: 200, supplier: 'ТОО «Карьер Нура»' },
    { id: 'alu', name: 'Алюминиевая паста', unit: 'кг', stock: 640, price: 2900, min: 250, supplier: 'ТОО «ХимСнаб»' },
    { id: 'gypsum', name: 'Гипс', unit: 'т', stock: 18, price: 41000, min: 5, supplier: 'ТОО «ГипсСтрой»' },
    { id: 'pallet', name: 'Поддоны деревянные', unit: 'шт', stock: 520, price: 2400, min: 200, supplier: 'ИП «Поддон KZ»' },
    { id: 'film', name: 'Стрейч-плёнка / термоусадка', unit: 'кг', stock: 380, price: 1350, min: 100, supplier: 'ТОО «ПакТрейд»' },
  ];

  // Готовая продукция на складе (после автоклава, на поддонах)
  const fg = { d400: 120, d500: 410, d500b: 95, d600: 160, p100: 70, ublk: 18, glue: 900 };

  const managers = ['Мадина Ахметова', 'Айдос Мусаев', 'Сергей Ким'];
  const trucks = ['Фура 20 т (Ахмет)', 'Фура 20 т (Ерлан)', 'Манипулятор (Руслан)', 'Самовывоз'];

  const orders = [];
  let num = 1100;
  for (let day = -50; day <= 9; day++) {
    const count = day > 0 ? between(0, 2) : between(1, 3);
    for (let k = 0; k < count; k++) {
      const p = r() < 0.15 ? products[6] : pick(products.slice(0, 6));
      const c = pick(clients);
      const qty = p.unit === 'м³' ? between(4, 18) * 3.6 : between(4, 30) * 10;
      const price = Math.round(p.price * (0.95 + r() * 0.08) / 50) * 50;
      const delivery = isoDay(day);
      const created = isoDay(day - between(1, 7));
      let status, paid = 0;
      const total = qty * price;
      if (day < -2) {
        const roll = r();
        if (roll < 0.62) { status = 'paid'; paid = total; }
        else if (roll < 0.8) { status = 'shipped'; paid = Math.round(total * pick([0, 0, 0.3, 0.5]) / 1000) * 1000; }
        else { status = 'shipped'; paid = 0; }
      } else if (day <= 0) {
        status = r() < 0.5 ? 'shipped' : 'production';
        paid = status === 'shipped' && r() < 0.4 ? total : 0;
      } else if (day <= 2) {
        status = pick(['invoice', 'production', 'contract']);
      } else {
        status = pick(['offer', 'contract', 'invoice']);
      }
      orders.push({
        id: 'o' + num, num: 'ЗП-' + num++, clientId: c.id, productId: p.id, qty: Math.round(qty * 10) / 10, price,
        created, delivery, status, paid: Math.round(paid), manager: pick(managers),
      });
    }
  }

  const shipments = [];
  orders.filter((o) => o.status === 'shipped' || o.status === 'paid').forEach((o, i) => {
    shipments.push({ id: 's' + i, orderId: o.id, date: o.delivery, truck: pick(trucks), qty: o.qty });
  });

  // Журнал выпуска: что вышло из автоклавов за последние 14 дней
  const productionLog = [];
  for (let day = -14; day <= -1; day++) {
    productionLog.push({ date: isoDay(day), productId: pick(['d500', 'd500', 'd400', 'd600', 'p100']), qty: between(60, 110), defect: Math.round((1 + r() * 3) * 10) / 10 });
  }

  const payments = [
    [1, 'ТОО «ЦементТрейд»', 'Цемент М500, 60 т', 2280000],
    [1, 'ТОО «ИзвестьПром»', 'Известь негашёная, 40 т', 2080000],
    [2, 'АО «АлматыЭнергоСбыт»', 'Электроэнергия (мельница, автоклавы)', 3418000],
    [3, 'Сотрудники', 'Зарплата — аванс', 4200000],
    [4, 'ТОО «ГазСеть»', 'Газ для котельной (пар на автоклавы)', 2650000],
    [5, 'ТОО «Карьер Нура»', 'Песок кварцевый, 300 т', 1560000],
    [6, 'ТОО «Промзона Алматы»', 'Аренда площадки', 1850000],
    [8, 'АО «Банк Халык»', 'Кредит на резательный комплекс', 2112000],
    [9, 'Бюджет РК', 'ИПН, СН, ОПВ, ОСМС', 2132000],
    [11, 'ТОО «ХимСнаб»', 'Алюминиевая паста, 300 кг', 870000],
    [13, 'ИП «Поддон KZ»', 'Поддоны, 400 шт', 960000],
  ].map(([off, to, purpose, amount], i) => ({ id: 'p' + i, date: isoDay(off), to, purpose, amount, approved: i < 3 }));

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
    { id: 'ch0', client: 'Асель — ИП «Жумабеков»', channel: 'WhatsApp', unread: 1, messages: [
      { from: 'client', time: '21:14', text: 'Здравствуйте! Сколько стоит газоблок D500, 36 кубов на дом, с доставкой в Каскелен?' },
    ] },
    { id: 'ch1', client: 'Тимур — ТОО «Жас Қала»', channel: 'Telegram', unread: 0, messages: [
      { from: 'client', time: '10:02', text: 'Добрый день, завтра на 9:00 подтверждаем две фуры D600?' },
      { from: 'me', time: '10:05', text: 'Добрый день! Да, обе фуры загружаем с утра, первая выедет в 8:30.' },
    ] },
    { id: 'ch2', client: 'Нурлан — ТОО «Капитал Групп Алматы»', channel: 'WhatsApp', unread: 2, messages: [
      { from: 'client', time: '17:40', text: 'Пришлите, пожалуйста, счёт на перегородочные блоки и клей 100 мешков.' },
      { from: 'client', time: '17:41', text: 'И когда можно забрать?' },
    ] },
    { id: 'ch3', client: 'Виктор — ТОО «Степной Дом»', channel: 'Instagram', unread: 1, messages: [
      { from: 'client', time: '09:30', text: 'Оплату по прошлой отгрузке сделаем на следующей неделе.' },
    ] },
  ];

  const history = [];
  const now = new Date();
  for (let m = 11; m >= 1; m--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const season = [0.45, 0.5, 0.75, 0.95, 1.1, 1.15, 1.2, 1.2, 1.1, 0.95, 0.7, 0.5][dt.getMonth()];
    const revenue = Math.round(200e6 * season * (0.9 + r() * 0.2) / 1000) * 1000;
    const margin = 0.09 + r() * 0.08;
    history.push({ month: dt.toISOString().slice(0, 7), revenue, profit: Math.round(revenue * margin / 1000) * 1000 });
  }

  return {
    version: DATA_VERSION, company: 'АэроБлок', director: 'Ерлан',
    cash: 58400000, monthPlan: 220000000, costShare: 0.68, fixedCosts: 22000000, cashAlert: 10000000,
    // Технология: объём одного массива и сколько массивов в одной загрузке автоклава
    massifM3: 4.5, autoclaveLoad: 8, autoclaves: 2,
    clients, products, materials, fg, orders, shipments, productionLog, payments, employees, chats, history,
    stockLog: [],
  };
}
