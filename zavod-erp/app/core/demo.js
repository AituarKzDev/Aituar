// Демо-данные: ВЫМЫШЛЕННЫЙ завод, вымышленные клиенты, люди и цифры.
// Программа «проживает» три-четыре месяца работы завода день за днём, чтобы было что посмотреть.
import { fillBudget, MM } from './budget.js';
import { today, nowISO, addDays, addHours, addMonths, monthOf, monthEnd, weekday, r2, r3, sum, fdate, fmonth, sampleIik } from './util.js';
import { calc, vatOn, vatPart } from './rules.js';
import { seedBase } from './seed.js';
import { accrue, payRates, planOf, daysOf, tally, workDays, taxName, HELD, OVER } from './pay.js';

export const DEMO_USERS = [
  ['u-dir', 'Директор (демо)', 'director', 'director'], ['u-admin', 'Администратор (демо)', 'admin', 'admin'],
  ['u-s1', 'Айгерим, менеджер', 'sales', 'sales'], ['u-s2', 'Тимур, менеджер', 'sales2', 'sales'],
  ['u-wh', 'Сергей, склад', 'sklad', 'warehouse'], ['u-pr', 'Марат, производство', 'ceh', 'production'],
  ['u-acc', 'Ольга, бухгалтер', 'buh', 'accountant'], ['u-sup', 'Руслан, снабжение', 'snab', 'supply'], ['u-view', 'Наблюдатель', 'guest', 'viewer'],
];
// id, название, форма, менеджер, отсрочка (дней, 0 — предоплата), лимит, частота, поддонов в заказе [от, до], опоздание с оплатой, объект
const CLIENTS = [
  ['c-alfa', 'Альфа Строй', 'too', 's1', 14, 24e6, 9, [56, 130], 2, 'ЖК «Альфа-1», ул. Примерная, 10'],
  ['c-beta', 'Бета Девелопмент', 'too', 's2', 21, 30e6, 7, [56, 150], 99, 'ЖК «Бета Парк», ул. Тестовая, 5'],
  ['c-gamma', 'Гамма Констракшн', 'too', 's1', 0, 0, 7, [42, 110], 0, 'Школа на 300 мест, 7-й микрорайон'],
  ['c-delta', 'Дельта Дом', 'too', 's2', 10, 15e6, 6, [28, 84], 3, 'Таунхаусы «Дельта», участок 12'],
  ['c-omega', 'Омега Монолит', 'too', 's1', 0, 0, 6, [56, 130], 0, 'ЖК «Омега», 2-я очередь'],
  ['c-sigma', 'Сигма Билд', 'too', 's2', 0, 0, 5, [28, 84], 0, 'Склад «Сигма», промзона'],
  ['c-vector', 'Вектор Плюс', 'too', 's1', 7, 8e6, 4, [14, 56], 1, 'Офисный центр, ул. Образцовая, 3'],
  ['c-kvadrat', 'Квадрат Инвест', 'too', 's2', 0, 0, 4, [28, 84], 0, 'Коттеджи «Квадрат»'],
  ['c-karkas', 'Каркас Про', 'too', 's1', 0, 0, 4, [14, 42], 0, 'Частные дома, пригород'],
  ['c-obrazec', 'Образец Строй', 'too', 's2', 15, 10e6, 3, [28, 56], 4, 'Детский сад, ул. Примерная, 44'],
  ['c-baza', 'Стройбаза «Пример»', 'too', 's1', 0, 0, 5, [14, 56], 0, 'Стройбаза, трасса, 5-й км'],
  ['c-market', 'Магазин «Мастерок»', 'ip', 's2', 0, 0, 4, [7, 28], 0, 'Магазин, ул. Тестовая, 18'],
  ['c-ipk', 'ИП Кирпичёв', 'ip', 's1', 0, 0, 3, [6, 20], 0, 'Дом, ул. Садовая, 7'],
  ['c-ipb', 'ИП Блоков', 'ip', 's2', 0, 0, 3, [6, 20], 0, 'Гаражи, ул. Заводская, 2'],
  ['c-ipt', 'ИП Тестов', 'ip', 's1', 7, 3e6, 3, [6, 16], 30, 'Баня и дом, ул. Лесная, 15'],
  ['c-ipo', 'ИП Образцова', 'ip', 's2', 0, 0, 2, [5, 16], 0, 'Кафе, ул. Центральная, 1'],
  ['c-usenov', 'Асан Усенов', 'fl', 's1', 0, 0, 2, [4, 14], 0, 'Частный дом, ул. Степная, 21'],
  ['c-petrov', 'Иван Петров', 'fl', 's2', 0, 0, 2, [4, 14], 0, 'Дача, 3-я линия, 8'],
  ['c-serikova', 'Айгуль Серикова', 'fl', 's1', 0, 0, 2, [4, 12], 0, 'Частный дом, ул. Весенняя, 9'],
  ['c-sokolova', 'Марина Соколова', 'fl', 's2', 0, 0, 1, [4, 12], 0, 'Пристройка, ул. Новая, 30'],
];
const SUPPLIERS = [
  ['p-cem', 'Цемент-Снаб (пример)', 10], ['p-lime', 'Известь и Гипс (пример)', 14], ['p-sand', 'Песчаный карьер (пример)', 7], ['p-chem', 'ХимПаста (пример)', 0],
  ['p-pack', 'УпакМаркет (пример)', 7], ['p-pal', 'Поддон-Сервис (пример)', 7], ['p-glue', 'Сухие смеси (пример)', 10], ['p-power', 'Энергосбыт (пример)', 10], ['p-gas', 'Газоснабжение (пример)', 10], ['p-water', 'Водоканал (пример)', 10],
  ['p-auto', 'Автоперевозки (пример)', 14], ['p-rem', 'РемСервис (пример)', 7], ['p-adv', 'Рекламное агентство (пример)', 0], ['p-net', 'Связь и интернет (пример)', 0], ['p-bank', 'Банк, кредит (пример)', 0],
];
// сырьё: партия, точка заказа, срок поставки, поставщик, цена с НДС, остаток на начало
const MAT = {
  'it-cement': [120, 45, 3, 'p-cem', 44000, 90], 'it-lime': [90, 40, 4, 'p-lime', 62000, 70], 'it-sand': [400, 110, 2, 'p-sand', 6000, 260], 'it-gypsum': [15, 6, 5, 'p-lime', 38000, 12],
  'it-alu': [800, 430, 7, 'p-chem', 3400, 700], 'it-film': [400, 150, 4, 'p-pack', 950, 320], 'it-tape': [9000, 3600, 4, 'p-pack', 14, 8000], 'it-pallet': [900, 560, 5, 'p-pal', 2200, 1000], 'it-glue': [400, 120, 4, 'p-glue', 1800, 300],
};
const STAFF = [
  ['Мастер смены 1', 'Мастер смены', 'prod', 'month', 420000], ['Мастер смены 2', 'Мастер смены', 'prod', 'month', 420000], ['Оператор смесителя 1', 'Оператор смесителя', 'prod', 'month', 330000], ['Оператор смесителя 2', 'Оператор смесителя', 'prod', 'month', 330000],
  ['Оператор автоклава 1', 'Оператор автоклава', 'prod', 'month', 340000], ['Оператор автоклава 2', 'Оператор автоклава', 'prod', 'month', 340000], ['Резчик 1', 'Оператор резки', 'prod', 'piece', 210], ['Резчик 2', 'Оператор резки', 'prod', 'piece', 210],
  ['Упаковщик 1', 'Упаковщик', 'prod', 'piece', 180], ['Упаковщик 2', 'Упаковщик', 'prod', 'piece', 180], ['Лаборант ОТК', 'Лаборант', 'prod', 'month', 310000], ['Слесарь-механик', 'Механик', 'prod', 'month', 380000], ['Электрик', 'Электрик', 'prod', 'month', 350000],
  ['Кладовщик', 'Кладовщик', 'sales', 'month', 300000], ['Водитель погрузчика', 'Водитель погрузчика', 'sales', 'month', 320000], ['Менеджер Айгерим', 'Менеджер продаж', 'sales', 'month', 380000], ['Менеджер Тимур', 'Менеджер продаж', 'sales', 'month', 380000],
  ['Директор', 'Директор', 'admin', 'month', 900000], ['Бухгалтер', 'Главный бухгалтер', 'admin', 'month', 500000], ['Снабженец', 'Снабжение', 'admin', 'month', 380000],
];
/** Льготы для примера: пенсионер, инвалидность III группы, родился до 1975 года. */
const PERKS = { 'Кладовщик': { cat: 'pens', born: '1961-05-14' }, 'Электрик': { cat: 'inv3', born: '1984-02-20' }, 'Слесарь-механик': { born: '1972-08-03' } };
/** Цена рейса длинномера у перевозчика, с НДС. */
const TRIP = 42000;
const N = { 'it-b100': 1.2, 'it-b200': 1.2, 'it-b250': 1.125 }, BL = Object.keys(N);

// жалобы клиентов: дней назад, на что, поддонов, где случилось, решение, состояние, что говорит клиент, что выяснили
const CLAIMS = [
  [61, 'chip', 1, 'load', 'disc', 'done', 'Сколы на углах у верхнего ряда, прислали фото', 'Задели вилами при погрузке. С водителем погрузчика провели инструктаж.'],
  [47, 'crack', 2, 'plant', 'replace', 'done', 'Трещины по всей высоте блока, около сорока штук', 'Массив рано вынули из автоклава. Проверили режим запарки, вернули выдержку 11,5 часа.'],
  [31, 'wet', 3, 'client', 'none', 'deny', 'Блоки мокрые, плёнка порвана', 'Поддоны две недели стояли на объекте без навеса. При отгрузке плёнка была целая, есть фото с ворот.'],
  [18, 'count', 1, 'load', 'disc', 'done', 'Не хватает одного поддона', 'По записи с ворот погрузили на поддон меньше, чем в накладной.'],
  [6, 'size', 2, null, null, 'new', 'Толщина блока гуляет на 3 мм, кладка идёт волной', null],
  [4, 'chip', 1, 'road', 'disc', 'agree', 'На кочках поддон съехал, побиты нижние ряды', 'Водитель плохо закрепил груз. Перевозчика предупредили.'],
  [1, 'crack', 1, null, null, 'check', 'Несколько блоков раскололись при разгрузке', null],
];
/** Наполнить пустую базу демо-данными. now — «который сейчас час» для автоклавов. */
export function seedDemo(eng, { now = nowISO().slice(0, 16) } = {}) {
  const T = today(), S0 = addMonths(monthOf(T), -3) + '-01';
  let s = 20260901, n = 0;
  const R = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = a => a[Math.floor(R() * a.length)], chance = p => R() < p, rf = (a, b) => a + R() * (b - a);
  const docs = [];
  const put = (kind, date, time, raw, by) => { raw.id ||= kind + '-' + (++n); docs.push({ kind, at: `${date}T${time}:00`, n: docs.length, raw: Object.assign(raw, { _by: by || 'u-admin' }) }); return raw; };

  eng.batch(() => {
    const S = (kind, raw) => eng.save(kind, raw, { trusted: true });
    // ————— справочники —————
    seedBase(eng, { name: 'ТОО «Демо Газоблок»', demo: true, date: S0 });
    for (const [id, name, login, role] of DEMO_USERS) S('user', { id, name, login, role });
    S('account', { ...eng.get('account', 'acc-bank'), bank: 'Банк (пример)', iik: sampleIik(1), bik: 'DEMOKZKA' });
    S('org', { ...eng.org, short: 'Демо Газоблок', bin: '000000000001', address: 'г. Примерный, Промзона, 1', phone: '+7 700 000 00 01', email: 'demo@example.com', site: 'example.com', hours: 'Пн–Сб 08:00–18:00', msgs: [{ kind: 'order', name: 'Тапсырыс дайын (қазақша)', text: 'Сәлеметсіз бе! {завод}. {номер} тапсырысыңыз дайын, алып кетуге болады.\\nМекенжай: {адрес завода}\\nТелефон: {телефон завода}' }], boss: 'Директоров Д. Д.', chief: 'Бухгалтерова Б. Б.', store: 'Кладовщиков К. К.', workdays: '7', planM3: 2900, planOut: 2900, disc: 3, tax: 20, kmPrice: 450, cert: 'KZ.0000000.00.00.00000 (пример)', certTill: addMonths(monthOf(T), 5) + '-28' });
    const rc = eng.get('recipe', 'rc-d500'); S('recipe', { ...rc, name: 'D500 — рабочая (пример)', conv: 13200 });
    for (const [i, x] of STAFF.entries()) { const crew = x[2] === 'prod' && / ([12])$/.exec(x[0])?.[1]; S('employee', { id: 'e-' + (i + 1), name: x[0], post: x[1], dept: x[2], pay: x[3], rate: x[4], hired: '2024-02-01', phone: `+7 700 000 01 ${String(i + 10)}`, iin: '0000000004' + String(i + 1).padStart(2, '0'), iik: sampleIik(400 + i), sched: crew ? '22' : '5', anchor: crew ? addDays(S0, crew === '2' ? 2 : 0) : null, born: `${1979 + (i * 7) % 22}-0${1 + i % 9}-1${i % 9}`, ...PERKS[x[0]] }); }
    for (const [id, name, days] of SUPPLIERS) S('partner', { id, name, role: 'supplier', form: 'too', bin: '0000000001' + String(++n).padStart(2, '0'), terms: days ? 'defer' : 'prepay', days, phone: `+7 700 000 02 ${String(n % 90 + 10)}`, ...(id === 'p-pal' ? {} : { iik: sampleIik(100 + n), bank: 'Банк поставщика (пример)', bik: 'DEMOKZ2A', kbe: '17' }) });
    S('partner', { id: 'p-tax', name: 'Управление госдоходов (пример)', role: 'other', form: 'gu', bin: '000000000190', iik: sampleIik(190), bank: 'Казначейство (пример)', bik: 'DEMOKZ3A', kbe: '11' });
    const C = CLIENTS.map(([id, name, form, man, days, limit, w, size, late, obj], i) => {
      S('partner', { id, name, form, role: 'client', bin: '0000000002' + String(i + 1).padStart(2, '0'), manager: 'u-' + man, terms: days ? 'defer' : 'prepay', days, limit, phone: `+7 700 000 03 ${i + 10}`, source: pick(['call', 'wa', 'insta', 'site', 'gis', 'ref', 'repeat']), address: 'г. Примерный', boss: form === 'fl' ? null : 'Примеров П. П.', contacts: form === 'fl' ? [] : [{ name: pick(['Асхат', 'Елена', 'Нурлан', 'Виктор', 'Дина']), role: 'Прораб', phone: `+7 700 000 04 ${i + 10}` }], objects: [{ name: obj, address: 'г. Примерный', km: ri(6, 32) }] });
      const c = { id, name, form, man: 'u-' + man, days, limit, w, size, late, obj, contract: null, debt: [], pal: 0, credit: 0 };
      if (days || form === 'too') { c.contract = 'k-' + id.slice(2); S('contract', { id: c.contract, partner: id, no: `${i + 11}/${S0.slice(2, 4)}`, date: addDays(S0, -ri(10, 160)), side: 'sale', subject: 'Поставка газобетонных блоков', terms: days ? 'defer' : 'prepay', days, limit, till: S0.slice(0, 4) + '-12-31' }); }
      return c;
    });
    S('partner', { id: 'c-alfa2', name: 'Альфа Инвест', form: 'too', role: 'client', bin: '000000000299', head: 'c-alfa', manager: 'u-s1', terms: 'prepay', note: 'Входит в группу «Альфа Строй»' });
    for (const [id, name, model, type, driver, pal, tons] of [['v-1', '001 DMO 01', 'MAN', 'long', 'Водитель Первый', 28, 22], ['v-2', '002 DMO 01', 'Volvo', 'long', 'Водитель Второй', 28, 22], ['v-3', '003 DMO 01', 'Hino', 'manip', 'Водитель Третий', 12, 10], ['v-4', '004 DMO 01', 'КамАЗ', 'truck', 'Водитель Четвёртый', 14, 10]]) S('vehicle', { id, name, model, type, driver, pal, tons, own: id === 'v-3', ...(id === 'v-3' ? {} : { carrier: 'p-auto', rate: id === 'v-4' ? 30000 : TRIP, rateVat: true }), phone: '+7 700 000 05 0' + id.slice(2) });
    S('equipment', { ...eng.get('equipment', 'eq-ak1'), _at: S0 + 'T08:00:00' }); S('equipment', { ...eng.get('equipment', 'eq-ak2') });
    for (const [id, name, type, every] of [['eq-mix', 'Смеситель', 'mixer', 14], ['eq-cut', 'Линия резки', 'cut', 30], ['eq-mill', 'Шаровая мельница', 'mill', 60], ['eq-boil', 'Паровой котёл', 'boiler', 90]]) S('equipment', { id, name, type, every, state: 'ok' });
    for (const [name, start, cost, months, worn, dept] of [['Производственный корпус', '2022-06-01', 310e6, 300, 52e6, 'prod'], ['Автоклавы (2 шт.)', '2023-03-01', 260e6, 120, 90e6, 'prod'], ['Линия дозирования и резки', '2023-03-01', 190e6, 120, 66e6, 'prod'], ['Погрузчик вилочный', '2024-05-01', 14e6, 60, 6e6, 'sales'], ['Офис: мебель и техника', '2024-05-01', 4.8e6, 48, 2.7e6, 'admin']]) S('asset', { id: 'as-' + (++n), name, start, cost, months, worn, dept, inv: 'ОС-' + n });
    S('item', { id: 'it-belt', name: 'Ремень приводной', type: 'spare', unit: 'шт', price: 18000, min: 2, lead: 5, supplier: 'p-rem' });
    S('item', { id: 'it-string', name: 'Струна режущая', type: 'spare', unit: 'шт', price: 2600, min: 20, lead: 5, supplier: 'p-rem' });
    for (const [id, [, re, lead, sup, price]] of Object.entries(MAT)) S('item', { ...eng.get('item', id), price, min: re, lead, supplier: sup });
    S('item', { ...eng.get('item', 'it-glue'), price: 2300 });
    for (const [id, min] of [['it-b100', 60], ['it-b200', 150], ['it-b250', 60]]) S('item', { ...eng.get('item', id), min });

    // ————— начальные остатки —————
    const raw = {}, fg = { 'it-b100': 150, 'it-b200': 300, 'it-b250': 157.5 }, inc = {}, vat = vatOn(eng.org, S0), nv = x => r2(x / (1 + vat / 100));
    let b2 = 14.4; for (const [k, x] of Object.entries(MAT)) raw[k] = x[5];
    const beta = C.find(c => c.id === 'c-beta'), alfa = C[0], omega = C.find(c => c.id === 'c-omega');
    alfa.debt.push({ date: S0, sum: 4200000, order: null, due: addDays(S0, 10) }); beta.debt.push({ date: S0, sum: 6100000, order: null, due: addDays(S0, 8) });
    alfa.pal = 90; beta.pal = 120; omega.pal = 60;
    put('opening', S0, '08:00', {
      date: S0, note: 'Остатки на начало учёта', posted: true,
      stock: [...Object.entries(MAT).map(([item, x]) => ({ item, wh: item === 'it-glue' ? 'wh-fg' : 'wh-raw', qty: x[5], cost: nv(x[4]) })), ...BL.map(item => ({ item, wh: 'wh-fg', qty: fg[item], cost: 23600 })), { item: 'it-b2', wh: 'wh-fg', qty: b2, cost: 23600 }, { item: 'it-belt', wh: 'wh-raw', qty: 6, cost: 15500 }, { item: 'it-string', wh: 'wh-raw', qty: 90, cost: 2240 }],
      money: [{ account: 'acc-bank', sum: 38500000 }, { account: 'acc-cash', sum: 640000 }],
      clients: [{ partner: 'c-alfa', contract: alfa.contract, debt: 4200000 }, { partner: 'c-beta', contract: beta.contract, debt: 6100000 }, { partner: 'c-omega', contract: omega.contract, adv: 9500000 }],
      suppliers: [{ partner: 'p-cem', debt: 3900000 }, { partner: 'p-power', debt: 5600000 }],
      pallets: [{ partner: 'c-alfa', qty: 90, price: 2600 }, { partner: 'c-beta', qty: 120, price: 2600 }, { partner: 'c-omega', qty: 60, price: 2600 }],
      other: [{ acc: '3010', partner: 'p-bank', sum: 118000000, text: 'Кредит на оборудование' }],
    }, 'u-acc');
    omega.credit = 9500000;

    // ————— день за днём —————
    const orders = [], queue = [], bills = [], arrivals = [], pours = [];
    bills.push({ due: addDays(S0, 6), partner: 'p-cem', sum: 3900000, text: 'Цемент, долг на начало учёта' }, { due: addDays(S0, 10), partner: 'p-power', sum: 5600000, text: 'Электроэнергия, долг на начало учёта' });
    const vq = {}, qOf = m => `${m.slice(0, 4)}-${Math.ceil(m.slice(5, 7) / 3)}`;
    let bank = 38500000, cash = 640000, outVat = 0, inVat = 0, monthVol = 0, trips = 0, prevTax = null, meters = { el: 412300, gas: 988100, water: 15230 };
    const GOODS = SUPPLIERS.slice(0, 7).map(x => x[0]), knp = o => o.article === 'ar-salary' ? '332' : ['ar-taxes', 'ar-kpn', 'ar-vat'].includes(o.article) || ['ipn', 'sn'].includes(o.tax) ? '911' : GOODS.includes(o.partner) ? '710' : { opv: '010', so: '012', oosms: '121', vosms: '122' }[o.tax] || null;
    const pay = (d, time, o) => { if (['ar-taxes', 'ar-kpn', 'ar-vat'].includes(o.article) || ['ipn', 'sn'].includes(o.tax)) o.partner ||= 'p-tax'; o.knp ??= knp(o); put('payout', d, time, { date: d, state: 'paid', posted: true, account: 'acc-bank', who: 'u-acc', doc: String(1000 + docs.length % 9000), ...o }, 'u-acc'); if ((o.account || 'acc-bank') === 'acc-bank') bank -= o.sum; else cash -= o.sum; };
    const bill = (d, partner, article, total, text, days) => { const o = { date: d, partner, posted: true, vat, inv: `№ ${ri(100, 999)} от ${fdate(d)}`, wh: 'wh-raw', due: addDays(d, days ?? 7), serv: [{ article, text, sum: total }], lines: [] }; calc('receipt', o, eng); inVat += o.vatSum; put('receipt', d, '17:10', o, 'u-acc'); bills.push({ due: o.due, partner, sum: total, text, ref: o.inv }); return o; };
    // табели: смены по графику, у кого-то отпуск, кто-то болел
    const outDay = new Map(), monthly = STAFF.map((x, i) => x[3] === 'month' ? 'e-' + (i + 1) : null).filter(Boolean);
    const tabels = (m, till, done) => {
      const days = daysOf(m), k = Number(m.slice(5)), away = new Map([[monthly[k * 3 % monthly.length], [5 + k % 5, 14 + k % 5, 'О']], [monthly[(k * 5 + 1) % monthly.length], [16, 19, 'Б']]]), r = new Map();
      for (const [dept, by] of [['prod', 'u-pr'], ['sales', 'u-wh'], ['admin', 'u-acc']]) {
        const lines = eng.list('employee', e => e.dept === dept).map(e => { const plan = planOf(e, m, eng.org), a = away.get(e.id), marks = days.map((d, i) => d > till ? '' : a && i >= a[0] && i <= a[1] ? a[2] : plan[i] ? String(plan[i]) : ''); r.set(e.id, { ...tally(marks, plan), marks }); return { employee: e.id, m: marks.join(',') }; });
        if (!done && dept === 'prod') { const x = lines[4], a = x.m.split(','), i = a.findLastIndex(v => /\d/.test(v)); if (i >= 0) { a[i] = ''; x.m = a.join(','); } }
        put('tabel', till, '17:40', { date: monthEnd(m + '-01'), dept, done, lines }, by);
      }
      return r;
    };
    const dueBy = (c, d, lag) => c.debt.filter(x => addDays(x.due, lag) <= d);

    const newOrder = d => {
      const pool = C.filter(c => !dueBy(c, d, 6).length && !(c.days && sum(c.debt, x => x.sum) > c.limit * .75)); let k = R() * sum(pool, c => c.w), c = pool[0]; for (const x of pool) { k -= x.w; if (k <= 0) { c = x; break; } }
      const main = pick(['it-b200', 'it-b200', 'it-b200', 'it-b250', 'it-b250', 'it-b100']), ask = ri(...c.size), how = chance(c.form === 'fl' ? .6 : .5) ? 'deliv' : 'self', cap = c.form === 'fl' ? 12 : 28, pal = how === 'deliv' && ask > cap && ask % cap < cap / 3 ? ask - ask % cap : ask, lines = [];
      const p1 = chance(.5) ? pal : Math.max(1, Math.round(pal * rf(.6, .85)));
      lines.push({ item: main, qty: r3(p1 * N[main]) }); if (pal > p1) { const o = pick(BL.filter(x => x !== main)); lines.push({ item: o, qty: r3((pal - p1) * N[o]) }); }
      const vol = sum(lines, x => x.qty);
      if (chance(.3)) lines.push({ item: 'it-glue', qty: Math.min(90, Math.max(3, Math.round(vol * rf(.7, 1)))) });
      if (how === 'deliv' && c.form === 'fl') lines.push({ item: 'it-unload', qty: 1 });
      const lead = pal > 60 ? ri(6, 14) : ri(2, 6);
      const o = { id: 'order-' + (++n), date: d, partner: c.id, contract: c.contract, manager: c.man, state: 'work', ship: addDays(d, lead), how, object: how === 'deliv' ? c.obj : null, deliv: how === 'deliv' ? Math.round(vol * 1800 / 1000) * 1000 : 0, byList: true, withPal: true, palPrice: 2600, vat: vatOn(eng.org, d), lines };
      calc('order', o, eng);
      const x = { o, c, left: lines.map(l => l.qty), paid: 0, went: 0, dsum: 0, cap: how === 'deliv' ? cap : Math.min(28, Math.max(7, ri(10, 26))) };
      if (chance(.35)) { const dd = addDays(d, -ri(1, 5)); if (dd >= S0) { const deal = put('deal', dd, `1${ri(0, 6)}:${ri(10, 59)}`, { date: dd, stage: 'won', partner: c.id, phone: `+7 700 000 03 ${C.indexOf(c) + 10}`, source: pick(['call', 'wa', 'insta', 'site', 'gis', 'ref']), manager: c.man, object: c.obj, byList: true, deliv: o.deliv, lines: lines.map(({ item, qty }) => ({ item, qty })), log: [{ at: d + 'T11:20', by: c.man, type: 'stage', text: 'Стала заказом' }, { at: dd + 'T15:05', by: c.man, type: 'call', text: 'Обсудили объём и срок, отправила расчёт' }] }, c.man); o.deal = deal.id; } }
      x.at = `${pick(['08', '09', '10', '11', '14'])}:${ri(10, 59)}`; put('order', d, x.at, o, c.man); orders.push(x);
      if (!c.days) {
        const free = Math.min(c.credit, o.pay); c.credit = r2(c.credit - free); x.paid = free; const rest = r2(o.pay - free);
        if (rest > 0) { const d1 = addDays(d, ri(0, 2)); if (rest > 4e6 && chance(.4)) { const h = Math.round(rest / 2e5) * 1e5; queue.push({ d: d1, x, sum: h }, { d: addDays(d1, ri(2, 5)), x, sum: r2(rest - h) }); } else queue.push({ d: d1, x, sum: rest }); }
      }
      return x;
    };
    const truck = (x, d, time, state) => {
      const { o, c } = x; let room = x.cap; const lines = [];
      if (d === o.date && time <= x.at) { const m = Number(x.at.slice(0, 2)) * 60 + Number(x.at.slice(3)) + 25; time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; } // сначала заказ, потом машина
      o.lines.forEach((l, i) => {
        if (x.left[i] <= 0) return;
        if (N[l.item]) { const p = Math.min(room, Math.round(x.left[i] / N[l.item]), state === 'plan' ? 99 : Math.floor(fg[l.item] / N[l.item] + 1e-6)); if (p > 0) { lines.push({ i, item: l.item, qty: r3(p * N[l.item]), price: l.price }); room -= p; } }
        else if (l.item === 'it-glue' ? raw['it-glue'] >= x.left[i] : lines.length) lines.push({ i, item: l.item, qty: x.left[i], price: l.price });
      });
      if (!lines.length || !(lines.some(l => N[l.item]) || x.left.every((q, i) => q <= 0 || !N[o.lines[i].item]))) return null; // без блоков — только если они уже вывезены
      const vol = sum(lines, l => N[l.item] ? l.qty : 0), long = o.how === 'deliv' && c.form !== 'fl' ? pick(['v-1', 'v-2']) : 'v-3', v = o.how === 'deliv' ? (vol ? long : 'v-3') : null, posted = state === 'done' || state === 'deliv';
      const sh = { id: 'shipment-' + (++n), order: o.id, date: d, time, partner: c.id, contract: c.contract, wh: 'wh-fg', state, posted, how: o.how, vehicle: v, car: v ? eng.get('vehicle', v).name : `${ri(100, 999)} DMO 0${ri(1, 9)}`, driver: v ? eng.get('vehicle', v).driver : null, object: o.object, ...(v && v !== 'v-3' ? { carrier: 'p-auto', trip: TRIP, tripVat: true } : {}), deliv: !o.deliv ? 0 : x.left.every((q, i) => q <= sum(lines.filter(l => l.i === i), l => l.qty) + 1e-6) ? r2(Math.max(0, o.deliv - x.dsum)) : Math.round(o.deliv * vol / o.vol / 100) * 100, withPal: true, palPrice: 2600, vat: o.vat, lines: lines.map(({ i, ...l }) => l) };
      calc('shipment', sh, eng);
      if (posted) {
        if (raw['it-pallet'] < sh.pal) return null;
        if (!c.days && x.paid + 1 < x.went + sh.pay) return null;
        if (c.days && (dueBy(c, d, 5).length || sum(c.debt, y => y.sum) + sh.pay > c.limit)) return null;
        for (const l of lines) { if (N[l.item]) fg[l.item] = r3(fg[l.item] - l.qty); else if (l.item === 'it-glue') raw['it-glue'] = r3(raw['it-glue'] - l.qty); }
        raw['it-pallet'] -= sh.pal; c.pal += sh.pal; x.went = r2(x.went + sh.pay); outVat += sh.vatSum; if (sh.trip) { trips += sh.trip; inVat += vatPart(sh.trip, sh.vat); }
        if (c.days) c.debt.push({ date: d, sum: sh.pay, order: o.id, due: addDays(d, c.days) });
      }
      x.dsum = r2(x.dsum + sh.deliv); for (const l of lines) x.left[l.i] = r3(x.left[l.i] - l.qty);
      if (posted && x.left.every(q => q <= 0)) o.state = 'done';
      put('shipment', d, time, sh, 'u-wh'); return sh;
    };

    // рекламации и подотчётные деньги: по рабочим дням
    const work = n => { let d = addDays(T, -n); while (weekday(d) > 4) d = addDays(d, -1); return d; }, later = [], sore = new Set();
    const plaint = ([, what, k, cause, solve, state, text, found], d) => {
      const s = docs.filter(({ kind, raw: x }) => kind === 'shipment' && x.posted && !x.claim && !sore.has(x.id) && x.date < d && x.date >= addDays(d, -9) && x.lines.some(l => N[l.item] && l.qty >= (k + 1) * N[l.item]) && (cause !== 'road' || x.how === 'deliv')).at(-1)?.raw; if (!s) return; sore.add(s.id);
      const l = s.lines.find(l => N[l.item] && l.qty >= (k + 1) * N[l.item]), p = eng.get('partner', s.partner), c = C.find(c => c.id === s.partner), q = r3(k * N[l.item]), hot = ['done', 'deny'].includes(state);
      const o = put('claim', d, '10:35', { id: 'claim-' + (++n), date: d, partner: s.partner, contract: s.contract, order: s.order, shipment: s.id, state, what, item: l.item, qty: q, text, found, cause, solve, sum: solve === 'disc' ? Math.round(q * l.price * (what === 'count' ? 1 : .6) / 1000) * 1000 : null, who: state === 'new' ? null : 'u-pr', due: addDays(d, 3), contact: p.contacts?.[0]?.name || null, phone: p.contacts?.[0]?.phone || p.phone, closed: hot ? addDays(d, 2) : null }, c.man);
      if (state === 'done') later.push({ d: o.closed, run(at) {
        const base = { claim: o.id, partner: s.partner, contract: s.contract, vat: s.vat, posted: true }; o.closed = at;
        if (solve === 'disc') { const x = { ...base, date: at, type: 'disc', order: s.order, item: l.item, sum: o.sum, note: `Скидка по рекламации, отгрузка от ${fdate(s.date)}` }; calc('offset', x, eng); outVat -= x.vatSum; c.credit = r2(c.credit + o.sum); put('offset', at, '16:10', x, 'u-acc'); return true; }
        if (fg[l.item] < q) return false; const x = { ...base, id: 'shipment-' + (++n), date: at, time: '15:30', wh: 'wh-fg', state: s.how === 'deliv' ? 'deliv' : 'done', how: s.how, vehicle: s.vehicle, car: s.car, driver: s.driver, object: s.object, carrier: s.carrier, trip: s.trip, tripVat: s.tripVat, deliv: 0, withPal: true, palPrice: 0, lines: [{ item: l.item, qty: q, price: 0 }], note: 'Замена по рекламации. Цена 0: клиент уже заплатил за эти блоки.' };
        calc('shipment', x, eng); fg[l.item] = r3(fg[l.item] - q); raw['it-pallet'] -= x.pal; if (x.trip) { trips += x.trip; inVat += vatPart(x.trip, x.vat); } put('shipment', at, '15:30', x, 'u-wh'); return true;
      } });
    };
    const lend = (d, employee, v, purpose) => { pay(d, '11:20', { account: 'acc-cash', article: 'ar-advance', employee, sum: v, purpose, doc: null }); return docs.at(-1).raw.id; };
    const report = (d, employee, payout, lines, posted = true) => { const o = { date: d, employee, payout, wh: 'wh-raw', posted, lines }; calc('advrep', o, eng); put('advrep', d, '16:45', o, posted ? 'u-acc' : 'u-sup'); return o.total; };

    for (let d = S0; d <= T; d = addDays(d, 1)) {
      const wd = weekday(d), day = Number(d.slice(8)), last = d === monthEnd(d), sun = wd === 6;
      // приход сырья
      for (const a of arrivals.filter(a => a.d === d)) {
        const [lot, , , sup, price] = MAT[a.item], days = SUPPLIERS.find(x => x[0] === sup)[2], pr = Math.round(price * rf(.985, 1.035)), add = a.item === 'it-sand' ? [{ article: 'ar-delivery', text: 'Доставка песка', sum: 340000, add: true }] : [];
        const o = { date: d, partner: sup, purchase: a.p.id, posted: true, wh: a.item === 'it-glue' ? 'wh-fg' : 'wh-raw', inv: `№ ${ri(100, 999)} от ${fdate(d)}`, due: addDays(d, days), vat, lines: [{ item: a.item, qty: lot, price: pr, sum: r2(lot * pr) }], serv: add };
        calc('receipt', o, eng); inVat += o.vatSum; raw[a.item] = r3(raw[a.item] + lot); inc[a.item] = 0; a.p.state = 'done';
        put('receipt', d, '08:40', o, 'u-sup'); bills.push({ due: o.due, partner: sup, sum: o.total, text: 'Сырьё и материалы', ref: o.inv });
      }
      // план и заливка
      const wip = {}; for (const p of pours) if (p.d === addDays(d, -1)) for (const l of p.lines) wip[l.item] = (wip[l.item] || 0) + l.mas * 3;
      const need = BL.map(item => ({ item, q: sum(orders.filter(x => x.o.state === 'work'), x => sum(x.o.lines, (l) => l.item === item ? x.left[x.o.lines.indexOf(l)] : 0)) - fg[item] - (wip[item] || 0) + { 'it-b200': 120, 'it-b250': 70, 'it-b100': 50 }[item] })).sort((a, b) => b.q - a.q);
      const stockAll = sum(Object.values(fg)); let M = sun || stockAll > 620 ? 24 : 36; const mix = [];
      for (const x of need) { if (M <= 0) break; const m = Math.min(M, Math.max(0, Math.ceil(x.q / 3 / 4) * 4)); if (m > 0) { mix.push({ item: x.item, mas: m }); M -= m; } }
      if (M > 0) { const z = mix.find(x => x.item === 'it-b200'); if (z) z.mas += M; else mix.push({ item: 'it-b200', mas: M }); }
      const plan = put('plan', addDays(d, -1) < S0 ? S0 : addDays(d, -1), '16:30', { date: d, lines: mix.map(x => ({ ...x })), note: day % 9 === 0 ? 'Следить за расплывом смеси' : null }, 'u-pr');
      const now2 = d === T ? mix.map(x => ({ item: x.item, mas: Math.max(2, Math.round(x.mas * .67)) })) : mix;
      const b = { date: d, shift: 'day', plan: plan.id, posted: true, wh: 'wh-raw', master: chance(.5) ? 'e-1' : 'e-2', temp: Math.round(rf(38, 43) * 2) / 2, spread: r3(Math.round(rf(23, 27) * 2) / 2), lines: now2.map(x => ({ ...x })), mats: [] };
      calc('batch', b, eng);
      for (const x of b.mats) { if (x.item === 'it-alu' ? chance(.4) : chance(.7)) x.fact = r3(x.norm * rf(.985, 1.032)); raw[x.item] = r3(raw[x.item] - x.fact); }
      put('batch', d, '12:00', b, 'u-pr');
      const loads = []; { let l = { mas: 0, lines: [] }; for (const x of mix) { let m = x.mas; while (m > 0) { const q = Math.min(m, 12 - l.mas); l.lines.push({ item: x.item, mas: q }); l.mas += q; m -= q; if (l.mas === 12) { loads.push(l); l = { mas: 0, lines: [] }; } } } if (l.mas) loads.push(l); }
      loads.forEach((l, i) => { const next = i % 2 === 1, dd = next ? addDays(d, 1) : d; Object.assign(l, { eq: i === 1 || i === 2 ? 'eq-ak2' : 'eq-ak1', start: dd + (next ? 'T08:00' : 'T20:00'), end: addDays(d, 1) + (next ? 'T19:30' : 'T07:30'), slot: next ? 'night' : 'day' }); l.state = now >= l.end ? 'done' : now >= l.start ? 'run' : 'plan'; l.raw = put('load', d, '19:' + (10 + i), { date: l.start.slice(0, 10), eq: l.eq, start: l.start, end: l.end, state: l.state, batch: b.id, press: 12, temp: 190, who: i % 2 ? 'e-6' : 'e-5', lines: l.lines }, 'u-pr'); });
      pours.push({ d, lines: mix, loads });
      // выпуск вчерашней заливки
      for (const l of pours.find(p => p.d === addDays(d, -1))?.loads || []) {
        if (l.state !== 'done') continue;
        const o = { date: d, shift: l.slot, wh: 'wh-fg', load: l.raw.id, who: 'e-9', posted: true, lines: l.lines.map(x => { const all = x.mas * 3, q2 = r3(all * rf(.008, .022)), bad = r3(all * (chance(.06) ? rf(.03, .06) : rf(.006, .018))); return { item: x.item, q1: r3(all - q2 - bad), q2, bad }; }), mats: [] };
        calc('output', o, eng); for (const x of o.lines) { fg[x.item] = r3(fg[x.item] + x.q1); b2 = r3(b2 + x.q2); } for (const x of o.mats) raw[x.item] = r3(raw[x.item] - x.fact); monthVol = r3(monthVol + o.vol + o.vol2); outDay.set(d, r3((outDay.get(d) || 0) + o.vol));
        put('output', d, l.slot === 'day' ? '09:30' : '21:10', o, 'u-pr'); l.out = o;
      }
      const lo = docs.filter(x => x.kind === 'output' && x.raw.date === d)[0]?.raw;
      if (lo && day % 2 === 0) { const x = pick(lo.lines), res = chance(.04) ? 'second' : 'ok'; put('lab', d, '15:20', { date: d, item: x.item, output: lo.id, dens: ri(494, 517), mpa: r2(rf(2.7, 3.4)), cls: 'B2,5', hum: r2(rf(20.5, 24)), shrink: r2(rf(.38, .48)), res, who: 'e-11', note: res === 'second' ? 'Сколы кромки, перевели в II сорт' : null }, 'u-pr'); }
      // оплаты
      for (const q of queue.filter(q => q.d <= d && !q.done)) {
        q.done = true; const { x } = q, isCash = x.c.form === 'fl' && chance(.5); x.paid = r2(x.paid + q.sum); isCash ? cash += q.sum : bank += q.sum;
        put('payin', d, `1${ri(0, 7)}:${ri(10, 59)}`, { date: d, account: isCash ? 'acc-cash' : 'acc-bank', sum: q.sum, partner: x.c.id, contract: x.c.contract, order: chance(.88) ? x.o.id : null, posted: true, article: 'ar-payin', doc: isCash ? null : String(ri(100, 9999)), purpose: `Оплата за газоблок по счёту от ${fdate(x.o.date)}, в т. ч. НДС` }, 'u-acc');
      }
      if (wd < 5) for (const c of C) {
        if (!c.days) continue; if (c === beta && d > addDays(S0, 52)) continue;
        let due = dueBy(c, d, c.late === 99 ? 2 : c.late); if (!due.length) continue;
        const total = sum(due, x => x.sum), cr = Math.min(c.credit, total); c.credit = r2(c.credit - cr); c.debt = c.debt.filter(x => !due.includes(x)); const v = r2(total - cr); if (v < 1) continue;
        const m = new Map(); let k = cr; for (const x of due) { const y = Math.min(k, x.sum); k = r2(k - y); if (x.sum - y > 0) m.set(x.order, r2((m.get(x.order) || 0) + x.sum - y)); }
        const by = [...m].filter(x => x[0]); bank += v;
        put('payin', d, `1${ri(1, 6)}:${ri(10, 59)}`, { date: d, account: 'acc-bank', sum: v, partner: c.id, contract: c.contract, article: 'ar-payin', posted: true, doc: String(ri(100, 9999)), order: by.length === 1 && m.size === 1 ? by[0][0] : null, lines: by.length > 1 && m.size === by.length ? by.map(([order, q]) => ({ order, contract: c.contract, sum: q })) : [], purpose: 'Оплата по договору за газобетонные блоки, в т. ч. НДС' }, 'u-acc');
      }
      if (d === addDays(T, -26)) { bank += 12000000; omega.credit = r2(omega.credit + 12000000); put('payin', d, '12:40', { date: d, account: 'acc-bank', sum: 12000000, partner: omega.id, contract: omega.contract, article: 'ar-payin', posted: true, doc: '7781', purpose: 'Предоплата за газобетонные блоки, 2-я очередь' }, 'u-acc'); }
      // раз в две недели второй сорт забирают за полцены со скидкой, деньги сразу
      if ((day === 9 || day === 24) && b2 >= 12) {
        const c = C.find(c => c.id === (day === 9 ? 'c-baza' : 'c-ipo')), q = r3(Math.floor(b2 / 1.2) * 1.2), o = { id: 'order-' + (++n), date: d, partner: c.id, contract: c.contract, manager: c.man, state: 'done', ship: d, how: 'self', deliv: 0, byList: true, withPal: true, palPrice: 2600, vat: vatOn(eng.org, d), note: 'Второй сорт', lines: [{ item: 'it-b2', qty: q }] };
        calc('order', o, eng); put('order', d, '09:20', o, c.man); bank += o.pay; put('payin', d, '10:05', { date: d, account: 'acc-bank', sum: o.pay, partner: c.id, contract: c.contract, order: o.id, posted: true, article: 'ar-payin', purpose: `Оплата за газоблок II сорт по счёту от ${fdate(d)}, в т. ч. НДС` }, 'u-acc');
        let left = q; for (let h = 11; left > 0; h++) { const x = Math.min(left, 33.6), sh = { id: 'shipment-' + (++n), order: o.id, date: d, time: `${h}:20`, partner: c.id, contract: c.contract, wh: 'wh-fg', state: 'done', posted: true, how: 'self', car: `52${h} DMO 01`, withPal: true, palPrice: 2600, vat: o.vat, lines: [{ item: 'it-b2', qty: x, price: o.lines[0].price }] }; calc('shipment', sh, eng); left = r3(left - x); b2 = r3(b2 - x); raw['it-pallet'] -= sh.pal; c.pal += sh.pal; outVat += sh.vatSum; put('shipment', d, `${h}:20`, sh, 'u-wh'); }
      }
      // новые заказы и отгрузка
      const backlog = () => sum(orders.filter(x => x.o.state === 'work'), x => sum(x.o.lines, (l, i) => N[l.item] ? x.left[x.o.lines.indexOf(l)] : 0));
      for (let g = 0; g < 5 && backlog() < 470 + (sun ? -200 : 0); g++) newOrder(d);
      let vol = 0, k = 0; const goal = sun ? 45 : rf(80, 114), cars = [];
      for (const x of orders.filter(x => x.o.state === 'work').sort((a, b) => a.o.ship < b.o.ship ? -1 : a.o.ship > b.o.ship ? 1 : 0)) {
        for (let g = 0; g < 4 && vol < goal && x.o.state === 'work'; g++) {
          const st = d === T ? (cars.length < 3 ? 'done' : cars.length === 3 ? 'load' : 'plan') : x.o.how === 'deliv' ? 'deliv' : 'done';
          if (st !== 'done' && st !== 'deliv' && (x.paid + 1 < x.went && !x.c.days)) break;
          const sh = truck(x, d, `${String(9 + Math.floor(k * 1.3)).padStart(2, '0')}:${k % 2 ? '40' : '10'}`, st); if (!sh) break; vol += sh.vol; k++; cars.push(sh);
        }
        if (vol >= goal) break;
      }
      // жалобы клиентов и деньги под отчёт
      for (const x of CLAIMS) if (d === work(x[0])) plaint(x, d);
      for (const x of later.filter(x => !x.ok && x.d <= d)) x.ok = x.run(d);
      if (d === work(52)) { const p = lend(d, 'e-20', 150000, 'Под отчёт: мелкие закупки'); later.push({ d: work(48), run: at => { const v = report(at, 'e-20', p, [{ date: at, doc: 'Чек', text: 'Бумага, картриджи', article: 'ar-office', sum: 38500 }, { date: at, doc: 'Накладная', text: 'Струны для резки, магазин', item: 'it-string', qty: 10, sum: 26000 }, { date: at, doc: 'Билеты', text: 'Поездка к поставщику', article: 'ar-other', sum: 12000 }]); cash += 150000 - v; put('payin', at, '17:05', { date: at, account: 'acc-cash', sum: 150000 - v, article: 'ar-advance', acc: '1250', employee: 'e-20', posted: true, purpose: 'Возврат неизрасходованных денег' }, 'u-acc'); return true; } }); }
      if (d === work(39)) lend(d, 'e-12', 80000, 'Под отчёт: запчасти для погрузчика');
      if (d === work(7)) { const p = lend(d, 'e-15', 40000, 'Под отчёт: солярка и мойка погрузчика'); later.push({ d: work(2), run: at => { report(at, 'e-15', p, [{ date: at, doc: 'Чек АЗС', text: 'Солярка, 120 л', article: 'ar-prodother', sum: 36300 }, { date: at, doc: 'Чек', text: 'Мойка погрузчика', article: 'ar-prodother', sum: 6000 }], false); return true; } }); }
      // поддоны
      if (chance(.45)) { const c = pick(C.filter(c => c.pal > 24)); if (c) { const got = Math.round(c.pal * rf(.45, .85)), bad = chance(.3) ? ri(1, 3) : 0, total = (got + bad) * 2600; c.pal -= got + bad; raw['it-pallet'] += got; put('palret', d, '11:30', { date: d, partner: c.id, wh: 'wh-raw', got, bad, price: 2600, posted: true }, 'u-wh'); if (c.days) c.credit = r2(c.credit + total); else if (chance(.5)) c.credit = r2(c.credit + total); else { const dd = addDays(d, ri(1, 3)); bills.push({ due: dd, partner: c.id, contract: c.contract, sum: total, text: 'Возврат залога за поддоны', art: 'ar-refund' }); } } }
      // закупка
      for (const [item, [lot, re, lead, sup, price]] of Object.entries(MAT)) { if (raw[item] + (inc[item] || 0) >= re || inc[item] || (item === 'it-alu' && d > addDays(T, -9))) continue; const p = put('purchase', d, '10:20', { date: d, partner: sup, ship: addDays(d, lead), state: 'sent', lines: [{ item, qty: lot, price, sum: r2(lot * price) }] }, 'u-sup'); inc[item] = lot; arrivals.push({ d: addDays(d, lead), item, p }); }
      // расходы
      if (wd === 4 && trips) { bills.push({ due: addDays(d, 5), partner: 'p-auto', sum: trips, text: 'Рейсы за неделю', ref: `акт № ${ri(100, 999)} от ${fdate(d)}` }); trips = 0; }
      if (day === 5) { bill(d, 'p-adv', 'ar-ads', 380000, 'Реклама в интернете', 3); bill(d, 'p-net', 'ar-office', 74000, 'Связь и интернет', 5); bill(d, 'p-net', 'ar-rent', 1450000, 'Аренда площадки и охрана', 5); }
      if (day === 18) bill(d, 'p-rem', 'ar-repair', ri(6, 13) * 1e5, 'Обслуживание линии резки', 7);
      if (last) { bill(d, 'p-power', 'ar-power', Math.round(monthVol * 3500 / 1000) * 1000, 'Электроэнергия за месяц', 12); bill(d, 'p-gas', 'ar-gas', Math.round(monthVol * 4600 / 1000) * 1000, 'Газ за месяц', 14); bill(d, 'p-water', 'ar-water', Math.round(monthVol * 290 / 1000) * 1000, 'Вода и канализация за месяц', 10); }
      if (last) {
        const m = monthOf(d), tabs = tabels(m, d, true), R = payRates(eng.org, d), vol = r3(sum(daysOf(m), x => outDay.get(x) || 0)), o = { date: d, mode: 'law', work: workDays(eng.org, m), m3: vol, posted: true, note: null, lines: STAFF.map((x, i) => ({ ...accrue(eng, eng.get('employee', 'e-' + (i + 1)), { m, tab: tabs.get('e-' + (i + 1)), vol, byDay: outDay, R }), bonus: chance(.2) ? 30000 : 0 })) };
        calc('salary', o, eng); const sd = put('salary', d, '18:00', o, 'u-acc'); prevTax = { salary: sd.id, m, sums: [...HELD, ...OVER].map(k => [k, r2(sum(o.lines, l => l[k]))]).filter(x => x[1]) }; bills.push({ due: addDays(d, 10), staff: o.lines.map(l => ({ employee: l.employee, sum: l.sum })), sum: o.pay, text: `Зарплата за ${fmonth(d)}`, art: 'ar-salary', salary: sd.id }); { const q = qOf(monthOf(d)); vq[q] = r2((vq[q] || 0) + outVat - inVat); } outVat = 0; inVat = 0; monthVol = 0;
      }
      if (day === 20) { pay(d, '14:50', { article: 'ar-taxes', sum: 1180000, purpose: 'Налог на имущество и землю' }); pay(d, '14:52', { article: 'ar-kpn', sum: 4600000, purpose: 'Аванс по налогу на прибыль' }); }
      if (day === 25 && prevTax) { prevTax.sums.forEach(([tax, v], i) => pay(d, `15:0${i}`, { article: 'ar-paytax', tax, sum: v, salary: prevTax.salary, purpose: `${taxName(tax)} за ${fmonth(prevTax.m)}` })); prevTax = null; }
      if (day === 25 && +d.slice(5, 7) % 3 === 2) { const q = qOf(addMonths(monthOf(d), -2)); if (vq[q] > 0) pay(d, '15:05', { article: 'ar-vat', sum: vq[q], purpose: `НДС за ${q.slice(5)} квартал ${q.slice(0, 4)}` }); vq[q] = 0; }
      if (day === 15) { pay(d, '12:10', { partner: 'p-bank', article: 'ar-interest', sum: 1770000, purpose: 'Проценты по кредиту' }); pay(d, '12:12', { partner: 'p-bank', article: 'ar-loan', sum: 3000000, purpose: 'Погашение кредита' }); }
      if (day === 2 && d > S0) { pay(d, '10:05', { article: 'ar-bankfee', sum: 46000, purpose: 'Комиссия банка' }); if (bank > 50e6) pay(d, '16:00', { article: 'ar-owner', sum: Math.floor((bank - 32e6) / 1e6) * 1e6, purpose: 'Дивиденды' }); }
      for (const x of bills.filter(x => x.due === d && !x.done)) {
        if (d > addDays(T, -2) && !x.staff) continue;                 // последние счета ждут решения директора
        x.done = true; pay(d, '14:20', { partner: x.partner || null, staff: x.staff || [], salary: x.salary || null, contract: x.contract || null, article: x.art || 'ar-supplier', sum: x.sum, purpose: x.text + (x.ref ? `, ${x.ref}` : '') });
      }
      if (cash > 2500000) { const v = Math.floor((cash - 200000) / 1e5) * 1e5; cash -= v; bank += v; put('cashmove', d, '17:40', { date: d, from: 'acc-cash', to: 'acc-bank', sum: v, posted: true, note: 'Инкассация' }, 'u-acc'); }
      // прочее: счётчики, простои, ТО, инвентаризация, бой на складе
      if (wd === 0) { const u = { el: ri(17000, 21000), gas: ri(21000, 26000), water: ri(380, 520) }, lines = Object.entries(u).map(([res, used]) => { const prev = meters[res]; meters[res] += used; return { res, prev, now: meters[res], used }; }); put('meter', d, '08:20', { date: d, lines }, 'u-pr'); }
      if (chance(.09)) { const [eq, why, note] = pick([['eq-cut', 'break', 'Порвалась струна'], ['eq-mix', 'clean', 'Чистка смесителя'], ['eq-boil', 'power', 'Скачок напряжения'], ['eq-mill', 'break', 'Замена ремня'], ['eq-ak1', 'break', 'Уплотнение двери']]); put('downtime', d, '13:15', { date: d, eq, time: '13:15', mins: ri(2, 14) * 10, why, who: 'e-1', note }, 'u-pr'); if (eq === 'eq-cut' && docs.filter(x => x.kind === 'repair' && x.raw.eq === 'eq-cut').length < 4) put('repair', d, '14:30', { date: d, eq, type: 'fix', state: 'done', posted: true, wh: 'wh-raw', who: 'Слесарь-механик', what: 'Заменили струны, проверили натяжение', lines: [{ item: 'it-string', qty: 6 }] }, 'u-pr'); }
      if (day === 12) { put('repair', d, '10:00', { date: d, eq: 'eq-ak1', type: 'to', state: 'done', posted: true, wh: 'wh-raw', who: 'Слесарь-механик', what: 'Плановое ТО: уплотнения, клапаны', lines: [] }, 'u-pr'); put('repair', d, '11:00', { date: d, eq: 'eq-cut', type: 'to', state: 'done', posted: true, wh: 'wh-raw', who: 'Слесарь-механик', what: 'Смазка, натяжение', lines: [] }, 'u-pr'); }
      if (day % 14 === 6) put('repair', d, '10:30', { date: d, eq: 'eq-mix', type: 'to', state: 'done', posted: true, wh: 'wh-raw', who: 'Слесарь-механик', what: 'Чистка, проверка лопастей', lines: [] }, 'u-pr');
      if (d === addDays(T, -41)) put('repair', d, '11:30', { date: d, eq: 'eq-ak2', type: 'to', state: 'done', posted: true, wh: 'wh-raw', who: 'Слесарь-механик', what: 'Плановое ТО', lines: [{ item: 'it-belt', qty: 1 }] }, 'u-pr');
      if (last) {
        const lines = ['it-cement', 'it-lime', 'it-sand', 'it-gypsum', 'it-alu'].map(item => { const book = r3(raw[item]), fact = r3(book * (item === 'it-sand' ? .992 : item === 'it-cement' ? .997 : 1)); raw[item] = fact; return { item, book, fact }; });
        put('inventory', d, '19:00', { date: d, wh: 'wh-raw', who: 'Кладовщик, мастер смены, бухгалтер', posted: true, lines }, 'u-wh');
        if (fg['it-b200'] > 3) { fg['it-b200'] = r3(fg['it-b200'] - 1.2); put('writeoff', d, '18:30', { date: d, wh: 'wh-fg', article: 'ar-loss', posted: true, note: 'Бой на складе', lines: [{ item: 'it-b200', qty: 1.2, why: 'Упал поддон при погрузке' }] }, 'u-wh'); }
      }
      if (d === addDays(T, -19)) { const x = orders.find(x => x.c.id === 'c-sigma' && x.o.state === 'done') || orders.find(x => x.o.state === 'done' && !x.c.days), l = x?.o.lines.find(l => N[l.item]); if (l) { const o = { date: d, partner: x.c.id, order: x.o.id, contract: x.c.contract, wh: 'wh-fg', vat: x.o.vat, why: 'Лишнее, не понадобилось', posted: true, lines: [{ item: l.item, qty: r3(2 * N[l.item]), price: l.price }] }; calc('return', o, eng); fg[l.item] = r3(fg[l.item] + 2 * N[l.item]); outVat -= o.vatSum; x.c.credit = r2(x.c.credit + o.total); put('return', d, '11:50', o, 'u-wh'); } }
      if (d === addDays(T, -33) && beta.debt.length) { const v = 5200000; let k2 = v; for (const x of beta.debt) { const y = Math.min(k2, x.sum); x.sum = r2(x.sum - y); k2 = r2(k2 - y); } beta.debt = beta.debt.filter(x => x.sum > 0); beta.credit = r2(beta.credit + k2); put('offset', d, '16:20', { date: d, type: 'barter', sum: v, partner: beta.id, contract: beta.contract, what: 'Погрузчик б/у (пример)', posted: true, note: 'Клиент рассчитался техникой' }, 'u-acc'); }
    }

    // ————— то, что впереди и ждёт решения —————
    for (let i = 1; i <= 3; i++) {
      const d = addDays(T, i); if (i === 1) put('plan', T, '16:31', { date: d, lines: [{ item: 'it-b200', mas: 24 }, { item: 'it-b100', mas: 12 }] }, 'u-pr'); // дальше план предложит сама программа
      let k = 0; for (const x of orders.filter(x => x.o.state === 'work' && x.c.id !== 'c-beta').sort((a, b) => a.o.ship < b.o.ship ? -1 : 1)) { if (k >= 4 - i || i === 3) break; if (truck(x, d, `${10 + k * 2}:00`, 'plan')) k++; }
    }
    // отгрузки «по плану» попали в план, но заказ ещё в работе; заказ должника ждёт оплаты
    const late = orders.filter(x => x.o.state === 'work' && x.went === 0 && x.c.id !== 'c-beta').sort((a, b) => a.o.date < b.o.date ? -1 : 1)[0];
    if (late) late.o.ship = addDays(T, -1);
    if (!orders.some(x => x.c.id === 'c-beta' && x.o.state === 'work')) { const o = { date: addDays(T, -4), partner: beta.id, contract: beta.contract, manager: beta.man, state: 'work', ship: addDays(T, 1), how: 'deliv', object: beta.obj, deliv: 121000, byList: true, withPal: true, palPrice: 2600, vat, lines: [{ item: 'it-b200', qty: 67.2 }] }; calc('order', o, eng); put('order', o.date, '12:12', o, beta.man); }
    const dis = { date: T, partner: 'c-kvadrat', contract: 'k-kvadrat', manager: 'u-s2', state: 'approve', ship: addDays(T, 5), how: 'self', byList: false, withPal: true, palPrice: 2600, vat, note: 'На согласование: клиент просит цену ниже прайса на 6 %, берёт 120 м³', lines: [{ item: 'it-b200', qty: 120, price: 39700 }] };
    calc('order', dis, eng); put('order', T, '10:42', dis, 'u-s2');
    const dr = { date: T, partner: 'c-karkas', contract: 'k-karkas', manager: 'u-s1', state: 'draft', ship: addDays(T, 4), how: 'self', byList: true, withPal: true, palPrice: 2600, vat, lines: [{ item: 'it-b100', qty: 24 }, { item: 'it-glue', qty: 20 }] };
    calc('order', dr, eng); put('order', T, '11:05', dr, 'u-s1');
    if (T !== monthEnd(T)) tabels(monthOf(T), T, false);
    bills.filter(x => !x.done && !x.staff && x.due <= addDays(T, 9)).sort((a, b) => a.due < b.due ? -1 : 1).slice(0, 7).forEach((x, i) => put('payout', i < 5 ? addDays(T, -1) : T, '12:3' + i, { date: T, due: x.due < T ? T : x.due, state: i < 2 ? 'ok' : 'req', account: 'acc-bank', partner: x.partner, contract: x.contract || null, article: x.art || 'ar-supplier', sum: x.sum, who: 'u-sup', knp: knp(x), purpose: x.text + (x.ref ? `, ${x.ref}` : '') }, 'u-sup'));

    const L = (at, by, type, text) => ({ at: addDays(T, at[0]) + 'T' + at[1], by, type, text });
    const deal = (ago, stage, man, who, o) => put('deal', addDays(T, -ago), `1${ri(0, 6)}:${ri(10, 59)}`, { date: addDays(T, -ago), stage, manager: man, byList: true, ...(who.startsWith('c-') ? { partner: who } : { contact: who, phone: `+7 700 000 06 ${ri(10, 99)}` }), ...o }, man);
    deal(0, 'new', 'u-s1', 'Нурлан, прораб', { source: 'wa', object: 'Дом 180 м²', note: 'Спрашивает 200-й блок и доставку', next: T, step: 'Перезвонить, уточнить объём', lines: [{ item: 'it-b200', qty: 48 }] });
    deal(0, 'new', 'u-s2', 'Елена', { source: 'insta', note: 'Нужен самый тонкий блок на перегородки', next: T, step: 'Отправить прайс', lines: [{ item: 'it-b100', qty: 14.4 }] });
    deal(1, 'new', 'u-s1', 'Стройка у озера', { source: 'gis', note: 'Оставили заявку на 2ГИС', lines: [] });
    deal(2, 'talk', 'u-s1', 'c-gamma', { source: 'repeat', object: 'Школа, 2-й корпус', next: addDays(T, 1), step: 'Согласовать график поставки', expect: addDays(T, 12), lines: [{ item: 'it-b250', qty: 270 }, { item: 'it-b200', qty: 60 }], log: [L([-1, '16:10'], 'u-s1', 'call', 'Готовы брать по 100 м³ в неделю')] });
    deal(4, 'talk', 'u-s2', 'Ержан, частный дом', { source: 'ref', next: addDays(T, -1), step: 'Узнать про фундамент', lines: [{ item: 'it-b250', qty: 45 }], log: [L([-3, '11:30'], 'u-s2', 'wa', 'Ждёт, когда зальют фундамент')] });
    deal(5, 'talk', 'u-s2', 'c-sigma', { source: 'repeat', next: addDays(T, 2), step: 'Встреча на объекте', lines: [{ item: 'it-b200', qty: 144 }] });
    deal(6, 'quote', 'u-s1', 'c-baza', { source: 'call', next: T, step: 'Спросить решение по КП', deliv: 120000, lines: [{ item: 'it-b200', qty: 72 }, { item: 'it-b100', qty: 36 }, { item: 'it-glue', qty: 60 }], log: [L([-4, '15:45'], 'u-s1', 'mail', 'Отправила КП с доставкой')] });
    deal(8, 'quote', 'u-s2', 'Гульмира, магазин', { source: 'site', next: addDays(T, -2), step: 'Перезвонить по КП', lines: [{ item: 'it-b200', qty: 24 }] });
    deal(9, 'quote', 'u-s1', 'c-vector', { source: 'repeat', next: addDays(T, 1), step: 'Уточнить лимит', lines: [{ item: 'it-b200', qty: 96 }] });
    deal(11, 'terms', 'u-s2', 'c-kvadrat', { source: 'call', next: T, step: 'Дождаться решения директора по цене', lines: [{ item: 'it-b200', qty: 120 }], log: [L([-1, '12:20'], 'u-s2', 'meet', 'Просят 39 700 ₸ за м³')] });
    deal(12, 'terms', 'u-s1', 'c-omega', { source: 'repeat', next: addDays(T, 3), step: 'Подписать приложение к договору', lines: [{ item: 'it-b250', qty: 225 }] });
    for (const [ago, lost, note] of [[9, 'price', 'Нашли дешевле на 1 500 ₸'], [16, 'wait', 'Стройку перенесли на весну'], [21, 'silent', ''], [27, 'credit', 'Нужна отсрочка 60 дней'], [33, 'price', ''], [40, 'rival', 'Взяли с завода рядом с объектом'], [52, 'term', 'Нужно было завтра'], [61, 'silent', ''], [70, 'price', '']]) deal(ago, 'lost', chance(.5) ? 'u-s1' : 'u-s2', pick(['Алексей', 'Самат', 'Ольга, прораб', 'Бригада Ермека', 'Дом у реки']), { source: pick(['call', 'wa', 'insta', 'gis']), lost, note, lines: [{ item: pick(BL), qty: 12 * ri(1, 9) }] });
    for (const [due, who, title, prio, partner, done] of [[0, 'u-s1', 'Отправить паспорт качества', 'mid', 'c-alfa'], [-1, 'u-s2', 'Собрать доверенности за неделю', 'hi', 'c-delta'], [0, 'u-acc', 'Акт сверки с должником', 'hi', 'c-beta'], [1, 'u-dir', 'Решить по долгу «Бета Девелопмент»', 'hi', 'c-beta'], [0, 'u-sup', 'Заказать алюминиевую пасту', 'hi', null], [2, 'u-pr', 'Подготовить ТО автоклава № 2', 'mid', null], [0, 'u-wh', 'Пересчитать поддоны у ворот', 'lo', null], [-3, 'u-s1', 'Поздравить «Гамма Констракшн» с юбилеем', 'lo', 'c-gamma', true]]) put('task', addDays(T, Math.min(due, 0) - 1), '09:40', { date: addDays(T, Math.min(due, 0) - 1), title, due: addDays(T, due), who, prio, partner, done: !!done }, 'u-dir');

    docs.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : a.n - b.n);
    for (const { kind, at, raw: o } of docs) S(kind, { ...o, _at: at });
    // живая переписка и забытый дубль клиента
    const twin = S('partner', { id: 'c-alfa3', name: 'ТОО «Альфа-Строй»', form: 'too', role: 'client', phone: eng.get('partner', 'c-alfa').phone, manager: 'u-s2', source: 'call', _at: addDays(T, -20) + 'T11:00:00', _by: 'u-s2' });
    S('payin', { id: 'payin-twin', date: addDays(T, -6), account: 'acc-bank', partner: twin.id, article: eng.article('1210'), sum: 480000, purpose: 'Оплата за газоблок', posted: true, _at: addDays(T, -6) + 'T15:10:00', _by: 'u-acc' });
    const say = (kind, f, list) => { const o = eng.list(kind, f).sort((a, b) => a._at < b._at ? 1 : -1)[0]; if (o) for (const [h, by, to, text, seen] of list) S('note', { of: kind + ':' + o.id, text, to, at: [], seen: seen ? to : [], auto: false, _at: addHours(now, -h) + ':00', _by: by }); };
    say('order', o => o.partner === 'c-beta' && o.state === 'work', [[19, 'u-s2', ['u-dir', 'u-acc'], 'Бета обещает закрыть долг в пятницу. Можно отгрузить ещё две машины под гарантийное письмо?', true], [3, 'u-dir', ['u-s2', 'u-acc'], 'Одну машину — да, вторую после оплаты.'], [1, 'u-acc', ['u-dir', 'u-s2'], 'Письмо получили, скан прикрепим к договору.']]);
    say('shipment', o => o.date === T && !o.posted && o.state !== 'cancel', [[0.5, 'u-wh', ['u-s1', 'u-s2'], 'Водитель приехал без доверенности, ждём скан от клиента.']]);
    say('claim', o => o.state === 'check', [[5, 'u-s2', ['u-pr'], 'Клиент ждёт ответа сегодня: бригада стоит. Посмотрите, что было с этой партией.'], [2, 'u-pr', ['u-s2'], 'Партия с ночной смены. Пробу взяли, в 16:00 скажу результат.']]);
    say('partner', o => o.id === 'c-alfa', [[70, 'u-acc', ['u-s1'], 'Просят счета до 25 числа, иначе оплата уходит на следующий месяц.', true]]);
    say('receipt', o => o.lines.some(l => l.item === 'it-sand'), [[26, 'u-pr', ['u-sup'], 'Песок пришёл влажнее обычного, воду в замесе уменьшили. Попросите поставщика закрывать кузов.']]);
    budgets(eng, T, S);
    for (const [i, name, spec, by] of [[1, 'Маржа по менеджерам и клиентам', { src: 'sales', rows: ['manager', 'partner'], meas: ['rev', 'margin', 'mpct', 'vol'] }, 'u-dir'], [2, 'Расходы завода по месяцам', { src: 'costs', rows: ['dept', 'article'], col: 'month', meas: ['sum'] }, 'u-acc'], [3, 'Цены на сырьё по месяцам', { src: 'buys', rows: ['item', 'partner'], col: 'month', meas: ['price'], filt: { itype: ['material'] } }, 'u-sup']])
      eng.save('view', { id: 'view-' + i, name, spec: { col: null, filt: {}, sort: null, top: 0, period: 'year', ...spec }, all: true }, { trusted: true, user: eng.get('user', by) });
    // прошлые месяцы закрыты, последний ждёт бухгалтера — чтобы был виден помощник закрытия месяца
    const lock = addMonths(monthOf(T), -1) + '-01'; if (lock > S0) eng.patch('org', 'main', { lock }, { trusted: true });
  }, 'Демо-данные');
}
/** Бюджет текущего года (его «составили» до начала учёта, поэтому факт немного расходится) и черновик на следующий. */
function budgets(eng, T, S) {
  eng.ledger.ensure(); const y = T.slice(0, 4), wave = [0.62, 0.66, 0.8, 0.96, 1.08, 1.14, 1.16, 1.14, 1.06, 1.02, 0.94, 0.8], off = { vol: 1.06, made: 1.05, price: 1.02, mat1: 0.97 }, b = fillBudget(eng, { year: y, rows: [], grow: 0, infl: 0 });
  const flat = new Set(['price', 'mat1']), fixed = k => /^(pay|dep)\./.test(k) || ['ar-rent', 'ar-office', 'ar-bankfee', 'ar-interest', 'ar-ads'].includes(k), round = (k, v) => k === 'vol' || k === 'made' ? Math.round(v / 10) * 10 : k === 'price' || k === 'mat1' ? Math.round(v / 100) * 100 : Math.round(v / 1e4) * 1e4;
  for (const r of b.rows) { const live = MM.map(m => r[m] || 0).filter(v => v), avg = sum(live, v => v) / 12 * (12 / Math.max(1, live.length)); MM.forEach((m, i) => { r[m] = round(r.key, avg * (off[r.key] || 0.98) * (flat.has(r.key) || fixed(r.key) ? 1 : wave[i])) || null; }); }
  const made = b.rows.find(r => r.key === 'made'), vol = b.rows.find(r => r.key === 'vol'); if (made && vol) for (const m of MM) made[m] = vol[m];
  S('budget', { id: 'budget-1', no: 'БЮ-00001', year: y, name: '', main: true, date: `${y}-01-12`, rows: b.rows, note: 'Утверждён директором', _by: 'u-dir', _at: `${y}-01-12T10:00:00` });
  if (Number(T.slice(5, 7)) >= 11) { const n = fillBudget(eng, { year: String(Number(y) + 1), rows: [], grow: 8, infl: 5 }); S('budget', { id: 'budget-2', no: 'БЮ-00002', year: n.year, name: 'черновик', main: true, grow: 8, infl: 5, date: addDays(T, -3), rows: n.rows, _by: 'u-acc', _at: addDays(T, -3) + 'T16:20:00' }); }
}
