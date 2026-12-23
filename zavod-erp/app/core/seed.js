// Начальное наполнение: без этого программа не может работать. Создаётся при первом запуске.
// Продукция и цены — пример для завода автоклавного газоблока D500; всё правится в справочниках.
// Реквизиты в OWN — открытые данные завода с его сайта; они подставляются при чистом старте и печатаются в документах.
import { today } from './util.js';

/** Статьи: [код, название, направление, раздел движения денег, счёт учёта]. Порядок важен: первая статья счёта — основная. */
export const ARTICLES = [
  ['payin', 'Оплата от покупателей', 'in', 'oper', '1210'],
  ['supplier', 'Оплата поставщикам', 'out', 'oper', '3310'],
  ['salary', 'Зарплата', 'out', 'oper', '3350'],
  ['paytax', 'Налоги и отчисления с зарплаты', 'out', 'oper', '3190'],
  ['vat', 'НДС в бюджет', 'out', 'oper', '3130'],
  ['taxes', 'Прочие налоги и сборы', 'out', 'oper', '7210'],
  ['kpn', 'Налог на прибыль', 'out', 'oper', '7710'],
  ['power', 'Электроэнергия', 'out', 'oper', '8110'],
  ['gas', 'Газ', 'out', 'oper', '8110'],
  ['water', 'Вода и канализация', 'out', 'oper', '8110'],
  ['repair', 'Ремонт и обслуживание оборудования', 'out', 'oper', '8110'],
  ['prodother', 'Прочие затраты производства', 'out', 'oper', '8110'],
  ['delivery', 'Доставка покупателям', 'out', 'oper', '7110'],
  ['ads', 'Реклама', 'out', 'oper', '7110'],
  ['rent', 'Аренда', 'out', 'oper', '7210'],
  ['office', 'Связь, интернет, канцтовары', 'out', 'oper', '7210'],
  ['bankfee', 'Услуги банка', 'out', 'oper', '7210'],
  ['other', 'Прочие расходы', 'out', 'oper', '7470'],
  ['loss', 'Брак, бой и потери', 'out', 'oper', '7470'],
  ['income', 'Прочие доходы', 'in', 'oper', '6280'],
  ['refund', 'Возврат денег покупателю', 'out', 'oper', '1210'],
  ['supback', 'Возврат денег от поставщика', 'in', 'oper', '3310'],
  ['advance', 'Деньги под отчёт: выдача и возврат', 'any', 'oper', '1250'],
  ['loan', 'Кредиты: получение и возврат', 'any', 'fin', '3010'],
  ['interest', 'Проценты по кредитам', 'out', 'fin', '7310'],
  ['invest', 'Покупка оборудования', 'out', 'invest', '2410'],
  ['owner', 'Вклад и вывод владельца', 'any', 'fin', '5010'],
];
/** Сырьё и упаковка: [код, название, единица, цена с НДС, расход на 1 м³, вид]. Нормы — пример, замените своими. */
export const MATERIALS = [
  ['cement', 'Цемент ПЦ 500 Д0', 'т', 44000, 0.09, 'material'],
  ['lime', 'Известь негашёная', 'т', 62000, 0.065, 'material'],
  ['sand', 'Песок кварцевый', 'т', 6000, 0.3, 'material'],
  ['gypsum', 'Гипс', 'т', 38000, 0.008, 'material'],
  ['alu', 'Алюминиевая паста', 'кг', 3400, 0.5, 'material'],
  ['film', 'Плёнка стрейч', 'кг', 950, 0.25, 'pack'],
  ['tape', 'Лента упаковочная', 'м', 14, 6, 'pack'],
];
/** Блоки 625×300: [код, толщина, штук на поддоне, м³ на поддоне]. */
export const BLOCKS = [['b100', 100, 64, 1.2], ['b200', 200, 32, 1.2], ['b250', 250, 24, 1.125]];
export const PRICES = { p0: 43500, p1: 43100, p2: 42600, p3: 42300, second: 32000, glue: 2300, unload: 15000 };

/** Реквизиты завода для чистого старта (в примере с вымышленным заводом не используются). */
export const OWN = { name: 'ТОО «Stroygood»', short: 'STROY GOOD', bin: '151140014540', address: 'г. Астана, район Байконыр, ул. С 346, здание 4', phone: '+77710559806', hours: 'Пн–Пт 08:00–17:00', cert: 'KZ.7500551.01.01.51420', certTill: '2026-10-30', gost: 'ГОСТ 31360-2007' };

export function seedBase(eng, { name = 'Завод газоблока', user = null, demo = false, date = today() } = {}) {
  const S = (kind, raw) => eng.save(kind, raw, { trusted: true, user });
  const run = () => {
    S('warehouse', { id: 'wh-fg', name: 'Склад готовой продукции', type: 'fg' });
    S('warehouse', { id: 'wh-raw', name: 'Склад сырья и материалов', type: 'raw' });
    S('account', { id: 'acc-bank', name: 'Расчётный счёт', type: 'bank' });
    S('account', { id: 'acc-cash', name: 'Касса', type: 'cash' });
    for (const [id, nm, dir, act, acc] of ARTICLES) S('article', { id: 'ar-' + id, name: nm, dir, act, acc });
    for (const [id, nm, unit, price, , type] of MATERIALS) S('item', { id: 'it-' + id, name: nm, type, unit, price });
    S('recipe', { id: 'rc-d500', name: 'D500 — пример, замените своими нормами', dens: 500, conv: 13500, note: 'Нормы расхода и стоимость передела — примерные. Впишите цифры из своего технологического регламента.', lines: MATERIALS.map(([id, , , , q]) => ({ item: 'it-' + id, qty: q })) });
    S('item', { id: 'it-b2', name: 'Газоблок D500 II сорт', type: 'product', unit: 'м³', price: PRICES.second, grade: '2', dens: 500, n: 1.2, weight: 650 });
    for (const [id, th, pcs, n] of BLOCKS) S('item', { id: 'it-' + id, name: `Газоблок D500 625×300×${th}`, type: 'product', unit: 'м³', price: PRICES.p0, grade: '1', pair: 'it-b2', dens: 500, cls: 'B2,5', frost: 'F25', l: 625, h: 300, th, pcs, n, recipe: 'rc-d500', weight: 650 });
    S('item', { id: 'it-pallet', name: 'Поддон 800×1200', type: 'pack', unit: 'шт', price: 2200, weight: 20 });
    S('item', { id: 'it-glue', name: 'Клей для газоблока, 25 кг', type: 'goods', unit: 'меш.', price: PRICES.glue, weight: 25 });
    S('item', { id: 'it-unload', name: 'Разгрузка манипулятором', type: 'service', unit: 'усл.', price: PRICES.unload });
    S('equipment', { id: 'eq-ak1', name: 'Автоклав № 1', type: 'autoclave', mas: 12, hours: 11.5, state: 'ok', every: 30 });
    S('equipment', { id: 'eq-ak2', name: 'Автоклав № 2', type: 'autoclave', mas: 12, hours: 11.5, state: 'ok', every: 30 });
    const block = p => BLOCKS.map(([id]) => ({ item: 'it-' + id, p0: p.p0, p1: p.p1, p2: p.p2, p3: p.p3 }));
    S('price', { id: 'price-1', date, m1: 25, m2: 50, m3: 100, note: 'Цены за 1 м³ с НДС при самовывозе', lines: [...block(PRICES), { item: 'it-b2', p0: PRICES.second }, { item: 'it-glue', p0: PRICES.glue }, { item: 'it-unload', p0: PRICES.unload }] });
    const own = !demo && /stroy\s*good/i.test(name) ? { ...OWN, name } : {};
    S('org', { name, short: name, vat: true, kbe: '17', acc: 'acc-bank', fg: 'wh-fg', raw: 'wh-raw', pal: 'it-pallet', palPrice: 2600, mas: 3, loads: 2, workdays: '6', m3Price: 1800, minTruck: 28, disc: 0, quoteDays: 5, tax: 0, gost: 'ГОСТ 31360-2007', quoteNote: 'Цены указаны с НДС. Поддоны — возвратная тара: залог возвращается при возврате поддонов.', ...own, demo: !!demo });
  };
  if (eng.bulk) run(); else eng.batch(run, 'Начальная настройка', user);
}
