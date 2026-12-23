// Описание всех справочников и документов завода — аналог «Конфигуратора» 1С.
// По этому описанию сами строятся списки, карточки, проверки и поиск.
// Чтобы добавить поле, достаточно дописать его сюда (или без кода: Настройки → Свои поля).
import { fmonth } from './util.js';
import { SCHED, TAXES } from './pay.js';

const f = t => (label, o) => ({ t, label, ...o });
const s = f('s'), tx = f('tx'), n = f('n'), m = f('m'), i = f('i'), p = f('p'), d = f('d'), dt = f('dt'), tm = f('tm'), b = f('b'), ph = f('ph'), img = f('img');
const e = (label, opts, o) => ({ t: 'e', label, opts, ...o });
const r = (label, ref, o) => ({ t: 'r', label, ref, ...o });
const ro = { ro: 1 }, hid = { ro: 1, hide: 1 };

export const UNITS = ['м³', 'шт', 'т', 'кг', 'меш.', 'м²', 'м', 'л', 'рейс', 'усл.', 'кВт·ч'];
export const SOURCES = [['call', 'Звонок'], ['wa', 'WhatsApp'], ['insta', 'Instagram'], ['site', 'Сайт'], ['gis', '2ГИС'], ['kaspi', 'Kaspi'], ['ref', 'Рекомендация'], ['repeat', 'Постоянный клиент'], ['visit', 'Приехал на завод'], ['other', 'Другое']];
export const STAGES = [['new', 'Новая заявка', 'info'], ['talk', 'Переговоры'], ['quote', 'КП отправлено'], ['terms', 'Согласование', 'warn'], ['won', 'Стала заказом', 'ok'], ['lost', 'Отказ', 'bad']];
export const LOST = [['price', 'Дорого'], ['term', 'Не устроил срок'], ['rival', 'Выбрали другого'], ['wait', 'Стройка отложена'], ['silent', 'Не отвечает'], ['credit', 'Нужна была отсрочка'], ['other', 'Другое']];
export const TERMS = [['prepay', 'Предоплата'], ['defer', 'Отсрочка']];
export const HOW = [['self', 'Самовывоз'], ['deliv', 'Доставка']];
export const SHIFTS = [['day', 'День'], ['night', 'Ночь']];
export const DEPTS = [['prod', 'Производство', '', '8110'], ['sales', 'Продажи и отгрузка', '', '7110'], ['admin', 'Управление', '', '7210']];
export const DOWN = [['break', 'Поломка'], ['raw', 'Нет сырья'], ['power', 'Нет электричества или газа'], ['to', 'Плановое ТО'], ['order', 'Нет заказов'], ['people', 'Нет людей'], ['clean', 'Чистка, переналадка'], ['other', 'Другое']];
/** Рекламации: на что жалуются, где это случилось, чем закончилось. */
export const CLAIMS = [['chip', 'Сколы и бой'], ['crack', 'Трещины'], ['size', 'Размеры не те'], ['dens', 'Прочность или плотность'], ['wet', 'Влажные блоки'], ['count', 'Недостача'], ['wrong', 'Привезли не то'], ['late', 'Опоздали с доставкой'], ['docs', 'Ошибки в документах'], ['other', 'Другое']];
export const CAUSES = [['plant', 'Производство'], ['load', 'Погрузка'], ['road', 'Дорога'], ['client', 'Вина клиента'], ['office', 'Офис, документы'], ['none', 'Не подтвердилось']];
export const SOLVES = [['disc', 'Скидка: уменьшаем долг'], ['replace', 'Заменяем товар'], ['back', 'Принимаем возврат'], ['money', 'Возвращаем деньги'], ['none', 'Без компенсации']];
/** Сообщения клиентам: по каким записям и какие слова завод может вставлять в свои тексты. */
export const MSG_KINDS = [['deal', 'Заявка'], ['order', 'Заказ клиента'], ['shipment', 'Отгрузка'], ['partner', 'Клиент или поставщик'], ['claim', 'Рекламация'], ['payin', 'Поступление денег'], ['palret', 'Возврат поддонов'], ['purchase', 'Заказ поставщику']];
export const WORDS = ['клиент', 'номер', 'дата', 'сумма', 'осталось', 'товар', 'объём', 'поддоны', 'срок', 'долг', 'просрочено', 'адрес', 'машина', 'водитель', 'менеджер', 'завод', 'адрес завода', 'телефон завода', 'реквизиты'];
export const RES = [['el', 'Электроэнергия, кВт·ч'], ['gas', 'Газ, м³'], ['water', 'Вода, м³'], ['steam', 'Пар, Гкал'], ['diesel', 'Дизтопливо, л']];

/** Счета управленческого учёта. Номера — по типовому плану счетов РК, чтобы бухгалтеру было знакомо. */
export const ACC = {
  1010: { name: 'Касса', side: 'a', dims: ['account'] },
  1030: { name: 'Банк', side: 'a', dims: ['account'] },
  1210: { name: 'Расчёты с покупателями', side: 'ap', dims: ['partner', 'contract', 'order'] },
  1250: { name: 'Подотчётные суммы', side: 'ap', dims: ['employee'] },
  1310: { name: 'Сырьё и материалы', side: 'a', dims: ['item', 'wh'], qty: 1 },
  1320: { name: 'Готовая продукция', side: 'a', dims: ['item', 'wh'], qty: 1 },
  1330: { name: 'Товары для перепродажи', side: 'a', dims: ['item', 'wh'], qty: 1 },
  1340: { name: 'Имущество, полученное в зачёт', side: 'a', dims: ['partner'] },
  1351: { name: 'Поддоны у клиентов', side: 'a', dims: ['partner'], qty: 1 },
  1420: { name: 'НДС к зачёту', side: 'a', dims: [] },
  2410: { name: 'Основные средства', side: 'a', dims: ['asset'] },
  2420: { name: 'Износ основных средств', side: 'p', dims: ['asset'] },
  3010: { name: 'Кредиты и займы', side: 'p', dims: ['partner'] },
  3130: { name: 'НДС к уплате', side: 'p', dims: [] },
  3190: { name: 'Налоги и отчисления с зарплаты', side: 'p', dims: ['tax'] },
  3110: { name: 'Прочие налоги', side: 'p', dims: ['article'] },
  3310: { name: 'Расчёты с поставщиками', side: 'ap', dims: ['partner', 'contract'] },
  3350: { name: 'Зарплата к выплате', side: 'p', dims: ['employee'] },
  3390: { name: 'Залоги за поддоны', side: 'p', dims: ['partner'], qty: 1 },
  5010: { name: 'Капитал и вложения владельца', side: 'p', dims: ['article'] },
  5510: { name: 'Остатки на начало учёта', side: 'p', dims: [] },
  6010: { name: 'Выручка от продаж', side: 'p', pl: 1, dims: ['item'], qty: 1 },
  6020: { name: 'Возвраты и скидки покупателям', side: 'a', pl: 1, dims: ['item'], qty: 1 },
  6280: { name: 'Прочие доходы', side: 'p', pl: 1, dims: ['article'] },
  7010: { name: 'Себестоимость продаж', side: 'a', pl: 1, dims: ['item'], qty: 1 },
  7011: { name: 'Отклонения себестоимости', side: 'a', pl: 1, dims: [] },
  7110: { name: 'Расходы на продажу', side: 'a', pl: 1, dims: ['article'] },
  7210: { name: 'Расходы на управление', side: 'a', pl: 1, dims: ['article'] },
  7310: { name: 'Проценты по кредитам', side: 'a', pl: 1, dims: ['article'] },
  7470: { name: 'Прочие расходы и потери', side: 'a', pl: 1, dims: ['article'] },
  7710: { name: 'Налог на прибыль', side: 'a', pl: 1, dims: ['article'] },
  8110: { name: 'Основное производство', side: 'a', dims: ['article'] },
};
export const itemAcc = it => it?.type === 'product' ? '1320' : it?.type === 'goods' ? '1330' : it?.type === 'service' ? null : '1310';

const sellLines = {
  item: r('Номенклатура', 'item', { req: 1, filter: { type: ['product', 'goods', 'service'] }, w: 260 }),
  pal: i('Поддонов', { w: 84 }), qty: n('Кол-во', { req: 1, w: 92, tot: 'vol' }), unit: s('Ед.', { ro: 1, w: 56 }),
  price: m('Цена', { w: 104 }), sum: m('Сумма', { ro: 1, w: 124, tot: 1 }),
};

export const KINDS = {
  // ————— Справочники —————
  partner: {
    type: 'cat', one: 'Контрагент', many: 'Клиенты и поставщики', icon: 'people',
    about: 'Все, кому продаёте и у кого покупаете. Программа сама ищет дубли по БИН, телефону и названию.',
    fields: {
      name: s('Краткое название', { req: 1, span: 2 }),
      role: e('Кто это', [['client', 'Клиент'], ['supplier', 'Поставщик'], ['both', 'Клиент и поставщик'], ['other', 'Другое']], { req: 1, def: 'client' }),
      form: e('Форма', [['too', 'ТОО'], ['ip', 'ИП'], ['fl', 'Физлицо'], ['ao', 'АО'], ['gu', 'Госучреждение']], { def: 'too' }),
      bin: s('БИН / ИИН', { max: 12 }), full: s('Полное название для документов', { span: 2 }),
      head: r('Группа компаний (головная)', 'partner', { hint: 'Если у клиента несколько юрлиц — укажите главное: долги и продажи можно будет смотреть по группе' }), uniq: b('Проверено: не дубль', { ro: 1, hideEmpty: 1 }),
      phone: ph('Телефон'), email: s('E-mail'), address: s('Адрес', { span: 2 }),
      manager: r('Менеджер', 'user'), source: e('Откуда узнал о нас', SOURCES),
      terms: e('Условия оплаты', TERMS, { def: 'prepay' }), days: i('Отсрочка, дней', { show: o => o.terms === 'defer' }),
      limit: m('Лимит долга', { show: o => o.terms === 'defer', hint: 'Сверх лимита отгрузка остановится, пока не разрешит директор' }),
      disc: p('Скидка от прайса, %'), stop: b('Отгрузка запрещена'), stopWhy: s('Почему запрещена', { show: o => o.stop, span: 2 }),
      iik: s('ИИК (счёт)'), bank: s('Банк'), bik: s('БИК'), kbe: s('Кбе', { max: 2 }), boss: s('Руководитель (ФИО)'), basis: s('Действует на основании', { def: 'Устава' }),
      note: tx('Заметки', { span: 2 }),
    },
    tables: {
      contacts: { label: 'Контактные лица', cols: { name: s('Имя', { req: 1 }), role: s('Должность'), phone: ph('Телефон'), email: s('E-mail') } },
      objects: { label: 'Объекты (адреса доставки)', cols: { name: s('Объект', { req: 1 }), address: s('Адрес'), km: n('Км от завода') } },
    },
    form: [['name', 'role', 'form', 'bin', 'phone', 'manager'], { t: 'Условия работы', f: ['terms', 'days', 'limit', 'disc', 'stop', 'stopWhy', 'head', 'uniq', 'source'] }, { t: 'Реквизиты для документов', f: ['full', 'address', 'email', 'iik', 'bank', 'bik', 'kbe', 'boss', 'basis'], fold: 1 }, { t: 'Заметки', f: ['note'], fold: 1 }],
    vcols: { debt: m('Долг'), over: m('Просрочено'), adv: m('Аванс (мы должны)') },
    list: ['name', 'bin', 'phone', 'manager', '@debt', '@over', '@adv'], filters: ['role', 'manager'], sums: ['@debt', '@over', '@adv'],
    base: ['deal', 'order', 'payin', 'receipt', 'contract', 'purchase', 'payout', 'claim'],
  },
  contract: {
    type: 'cat', prints: ['contractdoc'], one: 'Договор', many: 'Договоры', icon: 'contract', title: o => `№ ${o.no || 'б/н'}${o.date ? ' от ' + o.date.slice(8, 10) + '.' + o.date.slice(5, 7) + '.' + o.date.slice(0, 4) : ''}`,
    about: 'Условия оплаты из договора важнее условий из карточки клиента.',
    fields: {
      partner: r('Контрагент', 'partner', { req: 1, span: 2 }), no: s('Номер', { req: 1 }), date: d('Дата', { def: 'today' }),
      side: e('Вид', [['sale', 'С покупателем'], ['buy', 'С поставщиком']], { def: 'sale' }), subject: s('Предмет', { span: 2, def: 'Поставка газобетонных блоков' }),
      terms: e('Условия оплаты', TERMS, { def: 'prepay' }), days: i('Отсрочка, дней', { show: o => o.terms === 'defer' }), limit: m('Лимит долга', { show: o => o.terms === 'defer' }),
      sum: m('Сумма договора'), till: d('Действует до'), closed: b('Закрыт'), note: tx('Заметки', { span: 2 }),
    },
    form: [['partner', 'no', 'date', 'side', 'subject'], { t: 'Условия', f: ['terms', 'days', 'limit', 'sum', 'till', 'closed', 'note'] }],
    vcols: { bal: m('Сальдо расчётов') },
    list: ['no', 'date', 'partner', 'terms', 'limit', 'till', '@bal'], filters: ['side', 'terms', 'partner'], base: ['order', 'payin', 'receipt', 'purchase'],
  },
  item: {
    type: 'cat', one: 'Номенклатура', many: 'Номенклатура', icon: 'block',
    about: 'Блоки, сырьё, поддоны, клей, услуги и запчасти.',
    fields: {
      name: s('Название', { req: 1, span: 2 }), sku: s('Артикул'),
      type: e('Вид', [['product', 'Продукция'], ['material', 'Сырьё'], ['pack', 'Упаковка и поддоны'], ['goods', 'Товар'], ['service', 'Услуга'], ['spare', 'Запчасти, расходники']], { req: 1, def: 'product' }),
      unit: e('Единица', UNITS.map(x => [x, x]), { req: 1, def: 'м³' }), price: m('Цена с НДС', { hint: 'Для блоков действует прайс-лист, эта цена — запасная' }),
      grade: e('Сорт', [['1', 'I сорт'], ['2', 'II сорт']], { def: '1', show: o => o.type === 'product' }),
      pair: r('Куда идёт II сорт', 'item', { filter: { type: 'product', grade: '2' }, show: o => o.type === 'product' && o.grade !== '2' }),
      dens: i('Плотность D', { show: o => o.type === 'product' }), cls: s('Класс прочности', { show: o => o.type === 'product' }), frost: s('Морозостойкость', { show: o => o.type === 'product' }),
      l: i('Длина, мм', { show: o => o.type === 'product' }), h: i('Высота, мм', { show: o => o.type === 'product' }), th: i('Толщина, мм', { show: o => o.type === 'product' }),
      pcs: i('Штук на поддоне', { show: o => o.type === 'product' }), n: n('м³ на поддоне', { show: o => o.type === 'product' }),
      recipe: r('Рецептура', 'recipe', { show: o => o.type === 'product' }),
      weight: n('Вес единицы, кг'), min: n('Минимальный остаток', { hint: 'Станет меньше — программа напомнит', show: o => o.type !== 'service' }), lead: i('Срок поставки, дней', { show: o => !['product', 'service'].includes(o.type) }),
      supplier: r('Основной поставщик', 'partner', { filter: { role: ['supplier', 'both'] }, show: o => !['product', 'service'].includes(o.type) }),
      off: b('Не используется'), note: tx('Заметки', { span: 2 }),
    },
    form: [['name', 'type', 'unit', 'sku', 'price'], { t: 'Блок', f: ['grade', 'pair', 'dens', 'cls', 'frost', 'l', 'h', 'th', 'pcs', 'n', 'recipe'], show: o => o.type === 'product' }, { t: 'Склад и закупка', f: ['weight', 'min', 'lead', 'supplier', 'off', 'note'] }],
    vcols: { have: n('Остаток'), free: n('Свободно'), avg: m('Себестоимость ед.', { mask: 'cost' }) },
    list: ['name', 'type', 'unit', 'price', '@have', '@free', '@avg'], filters: ['type'], base: [],
  },
  warehouse: {
    type: 'cat', one: 'Склад', many: 'Склады', icon: 'store',
    fields: { name: s('Название', { req: 1 }), type: e('Что хранит', [['fg', 'Готовая продукция'], ['raw', 'Сырьё и материалы'], ['any', 'Всё подряд']], { def: 'fg' }), keeper: r('Кладовщик', 'employee'), address: s('Адрес', { span: 2 }), off: b('Не используется') },
    form: [['name', 'type', 'keeper', 'address', 'off']], list: ['name', 'type', 'keeper', 'address'], filters: [], base: [],
  },
  recipe: {
    type: 'cat', one: 'Рецептура', many: 'Рецептуры (спецификации)', icon: 'flask',
    about: 'Сколько сырья уходит на 1 м³. По ней считаются списание, потребность в сырье и плановая себестоимость.',
    fields: { name: s('Название', { req: 1, span: 2 }), dens: i('Плотность D'), conv: m('Передел на 1 м³, ₸', { hint: 'Зарплата, газ, электричество, ремонт и износ на 1 м³ — по плану', mask: 'cost' }), off: b('Не используется'), note: tx('Технологические заметки', { span: 2 }) },
    tables: { lines: { label: 'Расход на 1 м³ готовых блоков', cols: { item: r('Сырьё', 'item', { req: 1, filter: { type: ['material', 'pack'] }, w: 260 }), qty: n('Расход на 1 м³', { req: 1, dec: 5 }), unit: s('Ед.', ro) } } },
    form: [['name', 'dens', 'conv', 'off', 'note']], list: ['name', 'dens', 'conv', 'note'], filters: [], base: [],
  },
  equipment: {
    type: 'cat', one: 'Оборудование', many: 'Оборудование', icon: 'gear',
    fields: {
      name: s('Название', { req: 1, span: 2 }), type: e('Вид', [['autoclave', 'Автоклав'], ['mixer', 'Смеситель'], ['cut', 'Линия резки'], ['mill', 'Мельница'], ['boiler', 'Котёл'], ['crane', 'Кран, погрузчик'], ['other', 'Другое']], { req: 1, def: 'autoclave' }),
      mas: i('Массивов за загрузку', { show: o => o.type === 'autoclave' }), hours: n('Цикл, часов', { show: o => o.type === 'autoclave' }),
      state: e('Состояние', [['ok', 'Работает', 'ok'], ['repair', 'В ремонте', 'bad'], ['off', 'Не используется', 'mute']], { def: 'ok' }), every: i('ТО каждые, дней'), note: tx('Заметки', { span: 2 }),
    },
    vcols: { next: d('Следующее ТО') },
    form: [['name', 'type', 'mas', 'hours', 'state', 'every', 'note']], list: ['name', 'type', 'state', 'mas', 'hours', '@next'], filters: ['type', 'state'], base: ['repair', 'downtime'],
  },
  vehicle: {
    type: 'cat', one: 'Машина', many: 'Транспорт', icon: 'truck',
    fields: { name: s('Гос. номер', { req: 1 }), model: s('Марка'), type: e('Вид', [['long', 'Длинномер'], ['manip', 'Манипулятор'], ['truck', 'Бортовая'], ['loader', 'Погрузчик'], ['other', 'Другое']], { def: 'long' }), own: b('Своя'), carrier: r('Перевозчик', 'partner', { show: o => !o.own, filter: { role: ['supplier', 'both'] } }), rate: m('Платим за рейс', { show: o => !o.own, hint: 'Подставится в отгрузку, там можно поправить' }), rateVat: b('В цене рейса есть НДС', { show: o => !o.own }), driver: s('Водитель'), phone: ph('Телефон водителя'), iin: s('ИИН водителя'), pal: i('Входит поддонов'), tons: n('Грузоподъёмность, т'), off: b('Не используется') },
    form: [['name', 'model', 'type', 'own', 'carrier', 'rate', 'rateVat', 'driver', 'phone', 'iin', 'pal', 'tons', 'off']], list: ['name', 'model', 'type', 'driver', 'phone', 'pal', 'tons'], filters: ['type'], base: [],
  },
  employee: {
    type: 'cat', one: 'Сотрудник', many: 'Сотрудники', icon: 'person',
    fields: { name: s('ФИО', { req: 1, span: 2 }), post: s('Должность'), dept: e('Подразделение', DEPTS, { def: 'prod' }), phone: ph('Телефон'), iin: s('ИИН', { mask: 'salary' }), pay: e('Оплата', [['month', 'Оклад'], ['day', 'За смену'], ['hour', 'За час'], ['piece', 'Сдельно, за м³']], { def: 'month', mask: 'salary' }), rate: m('Ставка', { mask: 'salary' }), hired: d('Принят'), fired: d('Уволен'), note: tx('Заметки', { span: 2 }),
      sched: e('График', SCHED.map(([v, l]) => [v, l]), { def: '5' }), hours: n('Часов в смене', { hint: 'Пусто — обычная смена этого графика' }), anchor: d('Первая смена', { hint: 'Любой день, с которого начинался рабочий цикл', show: o => ['22', '13'].includes(o.sched) }),
      cat: e('Льготы', [['std', 'Обычные правила'], ['pens', 'Пенсионер по возрасту'], ['inv12', 'Инвалидность I–II группы'], ['inv3', 'Инвалидность III группы']], { def: 'std', mask: 'salary' }), born: d('Дата рождения', { mask: 'salary', hint: 'Берётся из ИИН. Нужна для пенсионных взносов завода: они только за родившихся с 1975 года' }), ded: b('Есть заявление на вычет 30 МРП', { def: true, mask: 'salary' }), dedx: n('Социальный вычет, МРП в год', { mask: 'salary', hint: 'Пусто — по закону: 5 000 для I–II группы, 882 для III группы', show: o => o.cat && o.cat !== 'std' }), iik: s('Счёт для зарплаты (IBAN)', { mask: 'salary', span: 2 }),
    },
    vcols: { due: m('К выплате', { mask: 'salary' }), adv: m('Под отчётом') },
    form: [['name', 'post', 'dept', 'phone', 'pay', 'rate', 'hired', 'fired', 'note'], { t: 'График работы', f: ['sched', 'hours', 'anchor'] }, { t: 'Налоги и выплата', f: ['iin', 'born', 'cat', 'dedx', 'iik', 'ded'] }], list: ['name', 'post', 'dept', 'phone', 'sched', 'rate', '@due', '@adv'], filters: ['dept', 'sched'], base: ['payout', 'advrep'],
  },
  account: {
    type: 'cat', one: 'Счёт или касса', many: 'Банковские счета и кассы', icon: 'bank',
    fields: { name: s('Название', { req: 1, span: 2 }), type: e('Вид', [['bank', 'Банковский счёт'], ['cash', 'Касса']], { def: 'bank' }), bank: s('Банк', { show: o => o.type !== 'cash' }), iik: s('ИИК', { show: o => o.type !== 'cash' }), bik: s('БИК', { show: o => o.type !== 'cash' }), off: b('Закрыт'), fmt: { t: 'j', label: 'Как банк называет поля', ro: 1 } },
    vcols: { bal: m('Остаток') },
    form: [['name', 'type', 'bank', 'iik', 'bik', 'off']], list: ['name', 'type', 'iik', '@bal'], sums: ['@bal'], filters: [], base: ['cashmove'],
  },
  article: {
    type: 'cat', one: 'Статья', many: 'Статьи доходов и расходов', icon: 'tag',
    about: 'По статьям строятся движение денег и отчёт о прибыли.',
    fields: {
      name: s('Название', { req: 1, span: 2 }), dir: e('Направление', [['in', 'Приход'], ['out', 'Расход'], ['any', 'Приход и расход']], { def: 'out' }),
      act: e('Раздел движения денег', [['oper', 'Основная работа'], ['invest', 'Вложения в завод'], ['fin', 'Кредиты и владелец']], { def: 'oper' }),
      acc: e('Куда относить', [['1210', 'Расчёты с покупателями'], ['3310', 'Расчёты с поставщиками'], ['8110', 'Затраты производства'], ['7110', 'Расходы на продажу'], ['7210', 'Расходы на управление'], ['7470', 'Прочие расходы и потери'], ['7310', 'Проценты по кредитам'], ['6280', 'Прочие доходы'], ['3350', 'Зарплата'], ['1250', 'Деньги под отчёт'], ['3190', 'Налоги с зарплаты'], ['3130', 'НДС'], ['3110', 'Прочие налоги'], ['7710', 'Налог на прибыль'], ['3010', 'Кредиты и займы'], ['2410', 'Покупка оборудования'], ['1340', 'Имущество в зачёт'], ['5010', 'Владелец (вклад, вывод)']], { req: 1, def: '7210' }),
      off: b('Не используется'),
    },
    form: [['name', 'dir', 'act', 'acc', 'off']], list: ['name', 'dir', 'act', 'acc'], filters: ['dir', 'act'], base: [],
  },
  asset: {
    type: 'cat', one: 'Основное средство', many: 'Основные средства', icon: 'factory',
    about: 'Здания, автоклавы, техника. Износ начисляется сам каждый месяц.',
    fields: { name: s('Название', { req: 1, span: 2 }), inv: s('Инвентарный №'), start: d('Введено в работу', { req: 1, def: 'today' }), cost: m('Стоимость', { req: 1 }), months: i('Срок службы, месяцев', { req: 1, def: 120 }), worn: m('Износ до начала учёта'), dept: e('Чьи затраты', DEPTS, { def: 'prod' }), off: d('Списано или продано'), note: tx('Заметки', { span: 2 }) },
    vcols: { left: m('Остаточная стоимость') },
    form: [['name', 'inv', 'start', 'cost', 'months', 'worn', 'dept', 'off', 'note']], list: ['name', 'inv', 'start', 'cost', 'months', '@left'], sums: ['cost', '@left'], filters: ['dept'], base: [],
  },
  user: {
    type: 'cat', one: 'Пользователь', many: 'Пользователи', icon: 'people',
    fields: { name: s('Имя', { req: 1, span: 2 }), login: s('Логин', { req: 1 }), role: e('Роль', [], { req: 1, def: 'sales' }), phone: ph('Телефон'), employee: r('Сотрудник', 'employee'), off: b('Вход закрыт'), favs: { t: 'j', label: 'Избранное', ro: 1, hide: 1 } },
    form: [['name', 'login', 'role', 'phone', 'employee', 'off']], list: ['name', 'login', 'role', 'phone', 'off'], filters: ['role'], base: [],
  },
  org: {
    type: 'cat', single: 'main', one: 'Настройки завода', many: 'Настройки завода', icon: 'gear', title: o => o.name || 'Настройки завода',
    fields: {
      name: s('Название для документов', { req: 1, span: 2 }), short: s('Короткое название'), bin: s('БИН'), address: s('Адрес', { span: 2 }), phone: ph('Телефон'), email: s('E-mail'), site: s('Сайт'), hours: s('Когда отгружаете', { hint: 'Например: Пн–Пт 08:00–17:00. Подставится в сообщения клиентам' }),
      boss: s('Директор (ФИО)'), chief: s('Главный бухгалтер (ФИО)'), store: s('Отпустил (кладовщик, ФИО)'), kbe: s('Кбе', { def: '17' }), acc: r('Счёт для оплаты в документах', 'account'),
      vat: b('Плательщик НДС', { def: true }), fg: r('Склад готовой продукции', 'warehouse'), raw: r('Склад сырья', 'warehouse'),
      pal: r('Поддон', 'item', { filter: { type: 'pack' } }), palPrice: m('Залог за поддон'),
      mas: n('Выход годного с массива, м³', { hint: 'Сколько м³ блоков получается из одной заливки' }), loads: n('Загрузок автоклава в сутки'), workdays: e('Завод льёт', [['7', 'Без выходных'], ['6', 'Пн–Сб'], ['5', 'Пн–Пт']], { def: '6' }),
      kmPrice: m('Доставка за 1 км, ₸'), m3Price: m('Доставка по городу за 1 м³, ₸'), minTruck: i('Поддонов в длинномере'),
      disc: p('Скидка без согласования, %', { hint: 'Больше — заказ уходит на согласование директору' }), quoteDays: i('КП действует, дней', { def: 5 }),
      tax: p('Налоги сверх зарплаты одной ставкой, %', { hint: 'Нужно, только если в ведомости выбрано «Одной ставкой сверху». По закону РК программа считает сама' }), planM3: n('План продаж в месяц, м³'), planOut: n('План выпуска в месяц, м³'),
      payMin: m('Платежи только после согласования, начиная с суммы, ₸', { hint: 'Пусто — бухгалтер может провести платёж и без согласования' }), tiny: m('Мелкий долг не останавливает отгрузку, до ₸', { def: 1000, hint: 'Округления и копейки. Поставьте 0, если нужно строго' }), lock: d('Запрет изменений до даты', { hint: 'Документы раньше этой даты никто, кроме администратора, не изменит' }), neg: b('Разрешить уход склада в минус'),
      lots: b('Кладовщик указывает партию в отгрузке', { hint: 'Выключено — партии списываются по очереди: раньше выпустили, раньше отгрузили' }), cert: s('Сертификат (номер)'), certTill: d('Сертификат действует до'), gost: s('Стандарт', { def: 'ГОСТ 31360-2007' }), quoteNote: tx('Текст в конце КП', { span: 2 }), extra: { t: 'j', label: 'Свои поля', ro: 1 }, rights: { t: 'j', label: 'Права ролей', ro: 1 },
      logo: img('Логотип для документов', { w: 900, h: 420, hint: 'Пусто — печатается логотип STROY GOOD' }), sign: img('Подпись директора', { mask: 'seal', w: 700, h: 320, clear: 1, hint: 'Фото или скан на белой бумаге: фон уберётся сам. Встанет в счёт и КП' }), stamp: img('Печать завода', { mask: 'seal', w: 620, h: 620, clear: 1, hint: 'При печати счёта и КП печать с подписью можно выключить' }), demo: b('Демо-данные', { ro: 1, hideEmpty: 1 }),
    },
    tables: {
      pay: { label: 'Налоги с зарплаты по годам', about: 'В программе уже есть 2026 и 2027 год. Когда государство поменяет МРП, минимальную зарплату или ставку, добавьте строку с новым годом и впишите только то, что изменилось.', cols: { year: i('Год', { req: 1, w: 84 }), mrp: m('МРП, ₸', { w: 100 }), mzp: m('Мин. зарплата, ₸', { w: 120 }), opv: p('ОПВ, %'), vosms: p('ВОСМС, %'), ipn: p('ИПН, %'), opvr: p('ОПВР, %'), so: p('СО, %'), oosms: p('ООСМС, %'), sn: p('Соцналог, %') } },
      msgs: { label: 'Свои тексты сообщений для WhatsApp', about: 'Готовые тексты уже есть. Здесь — ваши, в том числе на казахском. В фигурных скобках программа подставит данные: ' + WORDS.map(w => '{' + w + '}').join(' ') + '. Новая строка — \\n.', cols: { kind: e('Где показывать', MSG_KINDS, { req: 1, w: 170 }), name: s('Название', { req: 1, w: 160 }), text: s('Текст', { req: 1, w: 460 }) } },
      offs: { label: 'Переносы выходных и свои нерабочие дни', about: 'Праздники Казахстана программа знает сама. Сюда — только отличия: официальный перенос выходного или остановка завода.', cols: { date: d('День', { req: 1 }), work: b('Рабочий день'), text: s('Почему', { w: 240 }) } },
    },
    form: [{ t: 'Реквизиты', f: ['name', 'short', 'bin', 'address', 'phone', 'email', 'site', 'hours', 'boss', 'chief', 'store', 'acc', 'kbe', 'vat'] }, { t: 'Логотип, подпись и печать', f: ['logo', 'sign', 'stamp'] }, { t: 'Производство', f: ['mas', 'loads', 'workdays', 'planOut', 'fg', 'raw', 'cert', 'certTill', 'gost', 'lots'] }, { t: 'Продажи и доставка', f: ['disc', 'quoteDays', 'planM3', 'pal', 'palPrice', 'm3Price', 'kmPrice', 'minTruck', 'quoteNote'] }, { t: 'Учёт', f: ['tiny', 'payMin', 'lock', 'neg', 'tax'] }],
    list: ['name'], filters: [], base: [],
  },

  // ————— Продажи —————
  deal: {
    type: 'doc', one: 'Заявка', many: 'Заявки (сделки)', prefix: 'СД', icon: 'funnel', stateField: 'stage',
    about: 'Кто-то позвонил или написал — заведите заявку. Программа напомнит, когда перезвонить.',
    fields: {
      date: d('Дата', { req: 1, def: 'today' }), stage: e('Этап', STAGES, { req: 1, def: 'new' }), partner: r('Клиент', 'partner', { filter: { role: ['client', 'both', 'other'] }, span: 2 }),
      contact: s('Имя контакта'), phone: ph('Телефон'), source: e('Откуда', SOURCES), manager: r('Менеджер', 'user', { def: 'me' }), object: s('Объект, адрес', { span: 2 }),
      next: d('Следующий шаг — когда'), step: s('Что сделать', { span: 2 }), expect: d('Когда нужна поставка'), lost: e('Причина отказа', LOST, { show: o => o.stage === 'lost' }),
      deliv: m('Доставка'), total: m('Сумма', { ro: 1 }), vol: n('Объём, м³', { ro: 1 }), byList: b('Цены по прайсу', { def: true }), note: tx('Что нужно клиенту', { span: 2 }),
    },
    tables: { lines: { label: 'Что считаем', cols: sellLines }, log: { label: 'История общения', ro: 1, side: 1, cols: { at: dt('Когда'), by: r('Кто', 'user'), type: e('Как', [['call', 'Звонок'], ['wa', 'WhatsApp'], ['meet', 'Встреча'], ['mail', 'Письмо'], ['note', 'Заметка'], ['stage', 'Этап']]), text: s('Что') } } },
    form: [['stage', 'partner', 'contact', 'phone', 'source', 'manager', 'date', 'object'], { t: 'Следующий шаг', f: ['next', 'step', 'expect', 'lost', 'note'] }, { t: 'Расчёт', f: ['byList', 'deliv', 'total'], after: 'lines' }],
    list: ['no', 'date', 'partner', 'contact', 'stage', 'vol', 'total', 'next', 'manager'], filters: ['stage', 'manager', 'source'], sums: ['vol', 'total'], base: ['order', 'task'], prints: ['quote'],
  },
  task: {
    type: 'doc', one: 'Задача', many: 'Задачи', prefix: 'ЗД', icon: 'check', title: o => o.title,
    fields: { title: s('Что сделать', { req: 1, span: 2 }), date: d('Создана', { def: 'today' }), due: d('Срок', { def: 'today' }), who: r('Кому', 'user', { def: 'me' }), prio: e('Важность', [['hi', 'Срочно', 'bad'], ['mid', 'Обычная', ''], ['lo', 'Не горит', 'mute']], { def: 'mid' }), partner: r('Клиент', 'partner'), deal: r('Заявка', 'deal'), order: r('Заказ', 'order'), done: b('Сделана'), note: tx('Подробности', { span: 2 }) },
    form: [['title', 'due', 'who', 'prio', 'partner', 'deal', 'order', 'done', 'note']], list: ['title', 'due', 'who', 'prio', 'partner', 'done'], filters: ['done', 'who', 'prio'], base: [],
  },
  price: {
    type: 'doc', one: 'Прайс-лист', many: 'Прайс-листы', prefix: 'ПЛ', icon: 'tag',
    about: 'Цены зависят от объёма заказа. Действует последний прайс по дате.',
    fields: { date: d('Действует с', { req: 1, def: 'today' }), m1: n('От м³ (2-я цена)', { def: 25 }), m2: n('От м³ (3-я цена)', { def: 50 }), m3: n('От м³ (4-я цена)', { def: 100 }), note: tx('Заметки', { span: 2 }) },
    tables: { lines: { label: 'Цены за единицу с НДС', cols: { item: r('Номенклатура', 'item', { req: 1, filter: { type: ['product', 'goods', 'service'] }, w: 260 }), p0: m('Малый объём', { req: 1 }), p1: m('2-я цена'), p2: m('3-я цена'), p3: m('4-я цена') } } },
    form: [['date', 'm1', 'm2', 'm3', 'note']], list: ['no', 'date', 'note'], filters: [], base: ['price'], prints: ['pricelist'],
  },
  order: {
    type: 'doc', one: 'Заказ клиента', many: 'Заказы клиентов', prefix: 'ЗК', icon: 'order', stateField: 'state',
    about: 'Заказ резервирует блоки, попадает в план производства и показывает, что отгружено и оплачено.',
    fields: {
      date: d('Дата', { req: 1, def: 'today' }), partner: r('Клиент', 'partner', { req: 1, span: 2, filter: { role: ['client', 'both', 'other'] } }), contract: r('Договор', 'contract', { dep: 'partner' }), manager: r('Менеджер', 'user', { def: 'me' }), deal: r('Из заявки', 'deal', { ro: 1, hideEmpty: 1 }),
      state: e('Состояние', [['draft', 'Черновик', 'mute'], ['approve', 'На согласовании', 'warn'], ['work', 'В работе', 'info'], ['done', 'Выполнен', 'ok'], ['cancel', 'Отменён', 'mute']], { def: 'draft', ro: 1 }),
      ship: d('Отгрузить до', { req: 1, def: '+3' }), how: e('Как забирает', HOW, { def: 'self' }), object: s('Адрес доставки', { span: 2, show: o => o.how === 'deliv' }), deliv: m('Доставка, ₸', { show: o => o.how === 'deliv' }),
      byList: b('Цены по прайсу', { def: true }), withPal: b('Брать залог за поддоны', { def: true }), palPrice: m('Залог за поддон', { def: 'palPrice', show: o => o.withPal }), pal: i('Поддонов', ro), palSum: m('Залог за поддоны', ro), vol: n('Объём, м³', ro), goods: m('Товары', ro),
      total: m('Всего с НДС', ro), vat: p('НДС, %', { def: 'vat' }), vatSum: m('в том числе НДС', ro), pay: m('К оплате с залогом', ro),
      allow: b('Отгрузка в долг разрешена', { ro: 1, hideEmpty: 1 }), allowBy: s('Кто разрешил', { ro: 1, hideEmpty: 1 }), note: tx('Комментарий', { span: 2 }),
    },
    tables: { lines: { label: 'Товары', req: 1, cols: sellLines } },
    form: [['partner', 'contract', 'date', 'ship', 'manager', 'how', 'object', 'deliv'], { after: 'lines', f: ['byList', 'withPal', 'palPrice', 'vat', 'note', 'deal', 'allow', 'allowBy'] }],
    totals: ['vol', 'pal', 'goods', 'deliv', 'vatSum', 'total', 'palSum', 'pay'],
    vcols: { ship: p('Отгружено'), paid: p('Оплачено'), left: n('Осталось, м³') },
    list: ['no', 'date', 'partner', 'ship', 'vol', 'total', '@ship', '@paid', 'state', 'manager'], filters: ['state', 'manager', 'partner'], sums: ['vol', 'total', '@left'], base: ['shipment', 'payin', 'task', 'order', 'return', 'claim'], prints: ['invoice', 'quote', 'contractdoc'],
  },
  shipment: {
    type: 'doc', posts: 1, one: 'Отгрузка', many: 'Отгрузки', prefix: 'ОТ', icon: 'truck', stateField: 'state', postState: 'done', postStates: ['done', 'deliv'], unpostState: 'load',
    about: 'Проведённая отгрузка списывает блоки и поддоны со склада и записывает долг клиенту.',
    fields: {
      order: r('Заказ', 'order', { span: 1, filter: { state: 'work' } }), date: d('Дата', { req: 1, def: 'today' }), time: tm('Время'), partner: r('Клиент', 'partner', { req: 1, span: 2 }), contract: r('Договор', 'contract', { dep: 'partner' }), wh: r('Склад', 'warehouse', { req: 1, def: 'fg' }),
      state: e('Состояние', [['plan', 'Запланирована', ''], ['load', 'На погрузке', 'warn'], ['done', 'Отгружена', 'info'], ['deliv', 'Доставлена', 'ok'], ['cancel', 'Отменена', 'mute']], { def: 'plan', ro: 1 }),
      how: e('Как везём', HOW, { def: 'self' }), vehicle: r('Машина', 'vehicle'), car: s('Номер машины'), driver: s('Водитель'), dphone: ph('Телефон водителя'), object: s('Куда', { span: 2 }), deliv: m('Доставка, ₸', { hint: 'Берём с клиента', show: o => o.how === 'deliv' || !!o.deliv }), carrier: r('Перевозчик', 'partner', { show: o => o.how === 'deliv' || !!o.carrier, filter: { role: ['supplier', 'both'] } }), trip: m('Платим перевозчику', { show: o => !!(o.carrier || o.trip) }), tripVat: b('В этой сумме есть НДС', { show: o => !!o.trip }), claim: r('Замена по рекламации', 'claim', { ro: 1, hideEmpty: 1 }),
      withPal: b('Брать залог за поддоны', { def: true }), palPrice: m('Залог за поддон', { def: 'palPrice', show: o => o.withPal }), pal: i('Поддонов', ro), palSum: m('Залог за поддоны', ro), vol: n('Объём, м³', ro), weight: n('Вес груза, кг', ro), goods: m('Товары', ro), total: m('Всего с НДС', ro), vat: p('НДС, %', { def: 'vat' }), vatSum: m('в том числе НДС', ro), pay: m('Долг по отгрузке', ro),
      proxy: s('Доверенность (№, дата)'), taker: s('Кто получил (ФИО)'), esf: s('ЭСФ (№, дата)', { hint: 'Электронный счёт-фактура: попадёт в реестр НДС' }), note: tx('Комментарий', { span: 2 }),
    },
    tables: { lines: { label: 'Что грузим', req: 1, cols: { ...sellLines, lot: r('Партия', 'output', { w: 150, opt: 'lots', lot: 1 }) } } },
    form: [['order', 'partner', 'contract', 'date', 'time', 'wh'], { t: 'Машина', f: ['how', 'vehicle', 'car', 'driver', 'dphone', 'object', 'deliv', 'carrier', 'trip', 'tripVat', 'claim'] }, { after: 'lines', f: ['withPal', 'palPrice', 'vat', 'proxy', 'taker', 'esf', 'note'] }],
    totals: ['vol', 'pal', 'weight', 'goods', 'deliv', 'vatSum', 'total', 'palSum', 'pay'],
    list: ['no', 'date', 'time', 'partner', 'order', 'car', 'vol', 'pal', 'total', 'state'], filters: ['state', 'partner', 'how'], sums: ['vol', 'pal', 'total'], base: ['return', 'palret', 'payin', 'claim'], prints: ['waybill', 'act', 'ttn', 'passport', 'pass'],
  },
  return: {
    type: 'doc', posts: 1, one: 'Возврат от клиента', many: 'Возвраты от клиентов', prefix: 'ВК', icon: 'undo',
    fields: { date: d('Дата', { req: 1, def: 'today' }), shipment: r('Отгрузка', 'shipment'), order: r('Заказ', 'order'), partner: r('Клиент', 'partner', { req: 1, span: 2 }), contract: r('Договор', 'contract', { dep: 'partner' }), wh: r('На склад', 'warehouse', { req: 1, def: 'fg' }), vat: p('НДС, %', { def: 'vat' }), vol: n('Объём, м³', ro), total: m('Всего с НДС', ro), vatSum: m('в том числе НДС', ro), why: s('Причина', { span: 2 }), claim: r('По рекламации', 'claim', { ro: 1, hideEmpty: 1 }), note: tx('Комментарий', { span: 2 }) },
    tables: { lines: { label: 'Что вернули', req: 1, cols: sellLines } },
    form: [['shipment', 'order', 'partner', 'contract', 'date', 'wh', 'why', 'claim'], { after: 'lines', f: ['vat', 'note'] }], totals: ['vol', 'vatSum', 'total'],
    list: ['no', 'date', 'partner', 'vol', 'total', 'why'], filters: ['partner'], sums: ['vol', 'total'], base: [], prints: [],
  },
  claim: {
    type: 'doc', one: 'Рекламация', many: 'Рекламации', prefix: 'РК', icon: 'warn', stateField: 'state',
    about: 'Жалоба клиента: что не так, из какой партии блоки, что решили и во сколько это обошлось.',
    fields: {
      date: d('Дата', { req: 1, def: 'today' }), partner: r('Клиент', 'partner', { req: 1, span: 2 }), shipment: r('Отгрузка', 'shipment', { dep: 'partner' }), order: r('Заказ', 'order', { dep: 'partner' }), contract: r('Договор', 'contract', { dep: 'partner' }),
      state: e('Состояние', [['new', 'Новая', 'warn'], ['check', 'Проверяем', 'info'], ['agree', 'Признали', 'bad'], ['deny', 'Отклонили', 'mute'], ['done', 'Закрыта', 'ok']], { def: 'new', ro: 1 }),
      what: e('На что жалуются', CLAIMS, { req: 1, def: 'chip' }), item: r('Товар', 'item', { filter: { type: ['product', 'goods'] } }), qty: n('Сколько плохого, м³ или шт'), contact: s('Кто обратился'), phone: ph('Телефон'), who: r('Кто занимается', 'user'), due: d('Ответить до', { def: '+3' }), text: tx('Что говорит клиент', { span: 2 }),
      cause: e('Где это случилось', CAUSES), found: tx('Что показала проверка', { span: 2 }), solve: e('Что решили', SOLVES),
      sum: m('Сумма с НДС, ₸', { show: o => ['disc', 'money'].includes(o.solve) }), closed: d('Закрыта', { ro: 1, hideEmpty: 1 }), note: tx('Комментарий', { span: 2 }),
    },
    form: [['partner', 'shipment', 'item', 'qty', 'what', 'date', 'due', 'who', 'contact', 'phone', 'text'], { t: 'Разбор', f: ['cause', 'solve', 'sum', 'closed', 'found', 'order', 'contract', 'note'] }],
    list: ['no', 'date', 'partner', 'what', 'item', 'qty', 'solve', 'who', 'due', 'state'], filters: ['state', 'what', 'cause', 'partner'], sums: ['qty'], base: ['return', 'shipment', 'offset', 'payout', 'task'], prints: ['claimact'],
  },
  palret: {
    type: 'doc', posts: 1, one: 'Возврат поддонов', many: 'Возврат поддонов', prefix: 'ВП', icon: 'pallet',
    about: 'Клиент вернул поддоны — залог уменьшает его долг. Невозвратные можно списать: залог останется у завода.',
    fields: { date: d('Дата', { req: 1, def: 'today' }), partner: r('Клиент', 'partner', { req: 1, span: 2 }), order: r('По заказу', 'order'), wh: r('На склад', 'warehouse', { req: 1, def: 'raw' }), got: i('Вернул годных, шт'), bad: i('Вернул ломаных, шт', { hint: 'Залог возвращаем, поддон списываем' }), lost: i('Списать невозвратные, шт', { hint: 'Залог остаётся заводу' }), price: m('Залог за штуку', { req: 1, def: 'palPrice' }), total: m('Вернуть клиенту залог', ro), note: tx('Комментарий', { span: 2 }) },
    form: [['partner', 'order', 'date', 'wh', 'got', 'bad', 'lost', 'price', 'note']], totals: ['total'],
    list: ['no', 'date', 'partner', 'got', 'bad', 'lost', 'total'], filters: ['partner'], sums: ['got', 'bad', 'lost', 'total'], base: [], prints: [],
  },

  // ————— Закупки и склад —————
  purchase: {
    type: 'doc', one: 'Заказ поставщику', many: 'Заказы поставщикам', prefix: 'ЗП', icon: 'cart', stateField: 'state',
    fields: { date: d('Дата', { req: 1, def: 'today' }), partner: r('Поставщик', 'partner', { req: 1, span: 2, filter: { role: ['supplier', 'both'] } }), contract: r('Договор', 'contract', { dep: 'partner' }), ship: d('Привезут к', { req: 1, def: '+5' }), state: e('Состояние', [['draft', 'Черновик', 'mute'], ['sent', 'Заказано', 'info'], ['done', 'Получено', 'ok'], ['cancel', 'Отменён', 'mute']], { def: 'draft' }), total: m('Сумма', ro), note: tx('Комментарий', { span: 2 }) },
    tables: { lines: { label: 'Что заказываем', req: 1, fills: [['need', 'Заполнить по потребности']], cols: { item: r('Номенклатура', 'item', { req: 1, filter: { type: ['material', 'pack', 'goods', 'spare'] }, w: 260 }), qty: n('Кол-во', { req: 1 }), unit: s('Ед.', ro), price: m('Цена с НДС'), sum: m('Сумма', { tot: 1 }) } } },
    form: [['partner', 'contract', 'date', 'ship', 'state', 'note']], totals: ['total'], vcols: { got: p('Получено') },
    list: ['no', 'date', 'partner', 'ship', 'total', '@got', 'state'], filters: ['state', 'partner'], sums: ['total'], base: ['receipt', 'payout'], prints: ['purchasedoc', 'proxy'],
  },
  receipt: {
    type: 'doc', posts: 1, one: 'Поступление', many: 'Поступления и услуги', prefix: 'ПТ', icon: 'inbox',
    about: 'Приход сырья и материалов на склад, а также услуги и расходы: газ, электричество, ремонт, аренда, перевозка.',
    fields: { date: d('Дата', { req: 1, def: 'today' }), partner: r('Поставщик', 'partner', { req: 1, span: 2, filter: { role: ['supplier', 'both', 'other'] } }), contract: r('Договор', 'contract', { dep: 'partner' }), purchase: r('По заказу', 'purchase'), wh: r('Склад', 'warehouse', { def: 'raw' }), inv: s('Документ поставщика (№, дата)'), esf: s('ЭСФ поставщика (№, дата)'), due: d('Оплатить до'), vat: p('НДС, %', { def: 'vat', hint: '0 — поставщик без НДС' }), total: m('Всего', ro), vatSum: m('в том числе НДС', ro), note: tx('Комментарий', { span: 2 }) },
    tables: {
      lines: { label: 'Товары и сырьё', cols: { item: r('Номенклатура', 'item', { req: 1, filter: { type: ['material', 'pack', 'goods', 'spare'] }, w: 260 }), qty: n('Кол-во', { req: 1 }), unit: s('Ед.', ro), price: m('Цена с НДС'), sum: m('Сумма', { tot: 1 }) } },
      serv: { label: 'Услуги и расходы', cols: { article: r('Статья', 'article', { req: 1, filter: { dir: ['out', 'any'] }, w: 220 }), text: s('Что именно', { w: 220 }), sum: m('Сумма с НДС', { req: 1, tot: 1 }), add: b('В стоимость сырья', { hint: 'Например, доставка песка' }) } },
    },
    form: [['partner', 'contract', 'purchase', 'date', 'inv', 'esf', 'wh', 'due', 'vat', 'note']], totals: ['vatSum', 'total'],
    list: ['no', 'date', 'partner', 'inv', 'total', 'due'], filters: ['partner'], sums: ['total'], base: ['payout'], prints: [],
  },
  transfer: {
    type: 'doc', posts: 1, one: 'Перемещение', many: 'Перемещения', prefix: 'ПМ', icon: 'swap',
    fields: { date: d('Дата', { req: 1, def: 'today' }), wh: r('Откуда', 'warehouse', { req: 1 }), wh2: r('Куда', 'warehouse', { req: 1 }), note: tx('Комментарий', { span: 2 }) },
    tables: { lines: { label: 'Что перемещаем', req: 1, cols: { item: r('Номенклатура', 'item', { req: 1, filter: { type: ['product', 'material', 'pack', 'goods', 'spare'] }, w: 260 }), qty: n('Кол-во', { req: 1 }), unit: s('Ед.', ro) } } },
    form: [['wh', 'wh2', 'date', 'note']], list: ['no', 'date', 'wh', 'wh2', 'note'], filters: ['wh'], base: [], prints: [],
  },
  writeoff: {
    type: 'doc', posts: 1, one: 'Списание', many: 'Списания', prefix: 'СП', icon: 'trash',
    fields: { date: d('Дата', { req: 1, def: 'today' }), wh: r('Склад', 'warehouse', { req: 1, def: 'fg' }), article: r('На какие расходы', 'article', { req: 1, filter: { dir: ['out', 'any'] } }), note: tx('Причина', { span: 2 }) },
    tables: { lines: { label: 'Что списываем', req: 1, cols: { item: r('Номенклатура', 'item', { req: 1, filter: { type: ['product', 'material', 'pack', 'goods', 'spare'] }, w: 260 }), qty: n('Кол-во', { req: 1 }), unit: s('Ед.', ro), why: s('Причина') } } },
    form: [['wh', 'article', 'date', 'note']], list: ['no', 'date', 'wh', 'article', 'note'], filters: ['wh'], base: [], prints: [],
  },
  inventory: {
    type: 'doc', posts: 1, one: 'Инвентаризация', many: 'Инвентаризации', prefix: 'ИН', icon: 'clipboard',
    about: 'Пересчитали склад — впишите факт. Разницу программа спишет или оприходует.',
    fields: { date: d('Дата', { req: 1, def: 'today' }), wh: r('Склад', 'warehouse', { req: 1, def: 'fg' }), who: s('Комиссия (ФИО)', { span: 2 }), note: tx('Комментарий', { span: 2 }) },
    tables: { lines: { label: 'Пересчёт', req: 1, fills: [['stock', 'Заполнить остатками']], cols: { item: r('Номенклатура', 'item', { req: 1, filter: { type: ['product', 'material', 'pack', 'goods', 'spare'] }, w: 260 }), unit: s('Ед.', ro), book: n('По учёту', ro), fact: n('По факту'), diff: n('Разница', ro) } } },
    form: [['wh', 'date', 'who', 'note']], list: ['no', 'date', 'wh', 'who', 'note'], filters: ['wh'], base: [], prints: ['inventorydoc'],
  },
  opening: {
    type: 'doc', posts: 1, one: 'Ввод остатков', many: 'Ввод начальных остатков', prefix: 'НО', icon: 'flag',
    about: 'Один раз в начале: что лежит на складе, сколько денег, кто кому должен. Таблицы можно вставить из Excel. Срок оплаты нужен, чтобы сразу видеть просрочку.',
    fields: { date: d('На дату', { req: 1, def: 'today' }), note: tx('Комментарий', { span: 2 }) },
    tables: {
      stock: { label: 'Склад', cols: { item: r('Номенклатура', 'item', { req: 1, filter: { type: ['product', 'material', 'pack', 'goods', 'spare'] }, w: 260 }), wh: r('Склад', 'warehouse', { req: 1 }), qty: n('Кол-во', { req: 1 }), unit: s('Ед.', ro), cost: m('Себестоимость ед.'), sum: m('Сумма', { ro: 1, tot: 1 }) } },
      money: { label: 'Деньги', cols: { account: r('Счёт или касса', 'account', { req: 1, w: 260 }), sum: m('Остаток', { req: 1, tot: 1 }) } },
      clients: { label: 'Клиенты', cols: { partner: r('Клиент', 'partner', { req: 1, w: 220 }), contract: r('Договор', 'contract', { dep: 'partner' }), debt: m('Он должен нам', { tot: 1 }), due: d('Оплатить до'), adv: m('Мы должны ему (аванс)', { tot: 1 }) } },
      suppliers: { label: 'Поставщики', cols: { partner: r('Поставщик', 'partner', { req: 1, w: 220 }), contract: r('Договор', 'contract', { dep: 'partner' }), debt: m('Мы должны ему', { tot: 1 }), due: d('Оплатить до'), adv: m('Он должен нам (аванс)', { tot: 1 }) } },
      pallets: { label: 'Поддоны у клиентов', cols: { partner: r('Клиент', 'partner', { req: 1, w: 260 }), qty: i('Штук', { req: 1, tot: 1 }), price: m('Залог за штуку') } },
      staff: { label: 'Зарплата', cols: { employee: r('Сотрудник', 'employee', { req: 1, w: 260, mask: 'salary' }), sum: m('Должны сотруднику', { req: 1, tot: 1, mask: 'salary' }) } },
      other: { label: 'Кредиты и прочее', cols: { acc: e('Что', [['3010', 'Кредит или заём (мы должны)'], ['3130', 'НДС к уплате'], ['1420', 'НДС к зачёту'], ['3110', 'Прочие налоги к уплате'], ['3190', 'Налоги с зарплаты к уплате'], ['1340', 'Имущество, полученное в зачёт']], { req: 1 }), partner: r('Банк или контрагент', 'partner'), sum: m('Сумма', { req: 1, tot: 1 }), text: s('Комментарий') } },
    },
    form: [['date', 'note']], list: ['no', 'date', 'note'], filters: [], base: [], prints: [],
  },

  // ————— Производство —————
  plan: {
    type: 'doc', one: 'План выпуска', many: 'План производства', prefix: 'ПП', icon: 'calendar', title: o => 'План на ' + (o.date ? o.date.slice(8, 10) + '.' + o.date.slice(5, 7) + '.' + o.date.slice(0, 4) : ''),
    fields: { date: d('Дата', { req: 1, def: 'today' }), vol: n('Объём, м³', ro), mas: i('Массивов', ro), note: tx('Указания смене', { span: 2 }) },
    tables: { lines: { label: 'Что льём', req: 1, cols: { item: r('Продукция', 'item', { req: 1, filter: { type: 'product', grade: '1' }, w: 260 }), mas: i('Массивов', { req: 1, tot: 1 }), qty: n('м³', { ro: 1, tot: 1 }), note: s('Для кого, примечание') } } },
    form: [['date', 'note']], totals: ['mas', 'vol'], vcols: { fact: n('Выпущено, м³') }, list: ['date', 'mas', 'vol', '@fact', 'note'], filters: [], sums: ['mas', 'vol'], base: ['batch'], prints: ['shifttask'],
  },
  batch: {
    type: 'doc', posts: 1, one: 'Заливка', many: 'Заливки (смеси)', prefix: 'ЗЛ', icon: 'drop',
    about: 'Сколько массивов залили и сколько сырья ушло. Норма подставится по рецептуре, факт можно поправить.',
    fields: { date: d('Дата', { req: 1, def: 'today' }), shift: e('Смена', SHIFTS, { def: 'day' }), plan: r('По плану', 'plan', { hideEmpty: 1, ro: 1 }), wh: r('Склад сырья', 'warehouse', { req: 1, def: 'raw' }), master: r('Мастер смены', 'employee', { filter: { dept: 'prod' } }), temp: n('Температура смеси, °C'), spread: n('Расплыв, см'), vol: n('Объём, м³', ro), mas: i('Массивов', ro), note: tx('Комментарий', { span: 2 }) },
    tables: {
      lines: { label: 'Что залили', req: 1, cols: { item: r('Продукция', 'item', { req: 1, filter: { type: 'product', grade: '1' }, w: 260 }), mas: i('Массивов', { req: 1, tot: 1 }), qty: n('м³', { ro: 1, tot: 1 }), cost: m('Сырьё на 1 м³ по норме', { ro: 1, mask: 'cost' }) } },
      mats: { label: 'Расход сырья', fills: [['norm', 'Факт = норма']], cols: { item: r('Сырьё', 'item', { req: 1, filter: { type: ['material', 'pack'] }, w: 260 }), unit: s('Ед.', ro), norm: n('По норме', ro), fact: n('По факту', { req: 1 }), diff: n('Разница', ro) } },
    },
    form: [['date', 'shift', 'master', 'wh', 'temp', 'spread', 'plan', 'note']], totals: ['mas', 'vol'], list: ['no', 'date', 'shift', 'master', 'mas', 'vol', 'note'], filters: ['shift', 'master'], sums: ['mas', 'vol'], base: ['load', 'output', 'lab'], prints: [],
  },
  load: {
    type: 'doc', one: 'Загрузка автоклава', many: 'Автоклавы: загрузки', prefix: 'АК', icon: 'steam', stateField: 'state',
    fields: { date: d('Дата', { req: 1, def: 'today' }), eq: r('Автоклав', 'equipment', { req: 1, filter: { type: 'autoclave' } }), start: dt('Начало', { req: 1 }), end: dt('Конец'), state: e('Состояние', [['plan', 'По плану', ''], ['run', 'Идёт запарка', 'warn'], ['done', 'Выгружен', 'ok']], { def: 'plan' }), batch: r('Заливка', 'batch'), press: n('Давление, атм'), temp: n('Температура, °C'), who: r('Оператор', 'employee', { filter: { dept: 'prod' } }), vol: n('Объём, м³', ro), mas: i('Массивов', ro), note: tx('Комментарий', { span: 2 }) },
    tables: { lines: { label: 'Что внутри', req: 1, cols: { item: r('Продукция', 'item', { req: 1, filter: { type: 'product', grade: '1' }, w: 260 }), mas: i('Массивов', { req: 1, tot: 1 }), qty: n('м³', { ro: 1, tot: 1 }) } } },
    form: [['eq', 'date', 'start', 'end', 'state', 'batch', 'press', 'temp', 'who', 'note']], totals: ['mas', 'vol'], list: ['no', 'eq', 'start', 'end', 'mas', 'vol', 'state'], filters: ['state', 'eq'], sums: ['mas', 'vol'], base: ['output', 'lab'], prints: [],
  },
  output: {
    type: 'doc', posts: 1, one: 'Выпуск продукции', many: 'Выпуск продукции', prefix: 'ВЫ', icon: 'block',
    about: 'Что вышло из автоклава и упаковано: I сорт, II сорт и бой. Проведённый выпуск кладёт блоки на склад.',
    fields: { date: d('Дата', { req: 1, def: 'today' }), shift: e('Смена', SHIFTS, { def: 'day' }), wh: r('На склад', 'warehouse', { req: 1, def: 'fg' }), load: r('Загрузка автоклава', 'load'), who: r('Кто сдал', 'employee', { filter: { dept: 'prod' } }), vol: n('Годных, м³', ro), vol2: n('II сорт, м³', ro), bad: n('Бой, м³', ro), pal: i('Поддонов', ro), note: tx('Комментарий', { span: 2 }) },
    tables: {
      lines: { label: 'Выпуск', req: 1, cols: { item: r('Продукция', 'item', { req: 1, filter: { type: 'product', grade: '1' }, w: 260 }), pal: i('Поддонов', { tot: 1 }), q1: n('I сорт, м³', { tot: 1 }), q2: n('II сорт, м³', { tot: 1 }), bad: n('Бой, м³', { tot: 1 }), cost: m('Плановая себестоимость 1 м³', { ro: 1, mask: 'cost' }) } },
      mats: { label: 'Упаковка', cols: { item: r('Материал', 'item', { req: 1, filter: { type: ['pack', 'material'] }, w: 260 }), unit: s('Ед.', ro), fact: n('Израсходовано', { req: 1 }) } },
    },
    form: [['date', 'shift', 'wh', 'load', 'who', 'note']], totals: ['vol', 'vol2', 'bad', 'pal'], list: ['no', 'date', 'shift', 'vol', 'vol2', 'bad', 'pal', 'who'], filters: ['shift'], sums: ['vol', 'vol2', 'bad', 'pal'], base: ['lab', 'output'], prints: ['labels'],
  },
  lab: {
    type: 'doc', one: 'Проба ОТК', many: 'Лаборатория (ОТК)', prefix: 'ЛБ', icon: 'flask', stateField: 'res',
    about: 'Результаты испытаний. Последняя годная проба печатается в паспорте качества.',
    fields: { date: d('Дата', { req: 1, def: 'today' }), item: r('Продукция', 'item', { req: 1, filter: { type: 'product' } }), output: r('Выпуск', 'output'), dens: n('Плотность, кг/м³'), mpa: n('Прочность на сжатие, МПа'), cls: s('Класс прочности'), hum: n('Влажность, %'), shrink: n('Усадка, мм/м'), res: e('Решение', [['ok', 'Годен', 'ok'], ['second', 'В II сорт', 'warn'], ['bad', 'Брак', 'bad']], { def: 'ok' }), who: r('Лаборант', 'employee'), note: tx('Комментарий', { span: 2 }) },
    form: [['date', 'item', 'output', 'dens', 'mpa', 'cls', 'hum', 'shrink', 'res', 'who', 'note']], list: ['no', 'date', 'item', 'dens', 'mpa', 'cls', 'hum', 'res'], filters: ['res'], base: [], prints: [],
  },
  downtime: {
    type: 'doc', one: 'Простой', many: 'Простои', prefix: 'ПР', icon: 'pause',
    fields: { date: d('Дата', { req: 1, def: 'today' }), eq: r('Оборудование', 'equipment', { req: 1 }), time: tm('Начало'), mins: i('Минут', { req: 1 }), why: e('Причина', DOWN, { req: 1, def: 'break' }), who: r('Кто записал', 'employee'), note: tx('Что случилось', { span: 2 }) },
    form: [['eq', 'date', 'time', 'mins', 'why', 'who', 'note']], list: ['no', 'date', 'eq', 'mins', 'why', 'note'], filters: ['why', 'eq'], sums: ['mins'], base: ['repair'], prints: [],
  },
  repair: {
    type: 'doc', posts: 1, one: 'Ремонт или ТО', many: 'Ремонты и ТО', prefix: 'РМ', icon: 'wrench', stateField: 'state', postState: 'done', unpostState: 'work',
    fields: { date: d('Дата', { req: 1, def: 'today' }), eq: r('Оборудование', 'equipment', { req: 1 }), type: e('Вид', [['to', 'Плановое ТО'], ['fix', 'Ремонт']], { def: 'to' }), state: e('Состояние', [['plan', 'По плану', ''], ['work', 'В работе', 'warn'], ['done', 'Сделан', 'ok']], { def: 'plan', ro: 1 }), wh: r('Склад запчастей', 'warehouse', { def: 'raw' }), who: s('Исполнитель'), what: tx('Что сделано', { span: 2 }) },
    tables: { lines: { label: 'Запчасти и материалы', cols: { item: r('Номенклатура', 'item', { req: 1, filter: { type: ['spare', 'material', 'pack'] }, w: 260 }), qty: n('Кол-во', { req: 1 }), unit: s('Ед.', ro) } } },
    form: [['eq', 'type', 'date', 'who', 'wh', 'what']], list: ['no', 'date', 'eq', 'type', 'who', 'state'], filters: ['state', 'type', 'eq'], base: [], prints: [],
  },
  meter: {
    type: 'doc', one: 'Показания счётчиков', many: 'Показания счётчиков', prefix: 'СЧ', icon: 'bolt',
    fields: { date: d('Дата', { req: 1, def: 'today' }), note: tx('Комментарий', { span: 2 }) },
    tables: { lines: { label: 'Счётчики', req: 1, fills: [['prev', 'Прошлые показания']], cols: { res: e('Ресурс', RES, { req: 1 }), prev: n('Было'), now: n('Стало'), used: n('Расход', { req: 1 }) } } },
    form: [['date', 'note']], list: ['no', 'date', 'note'], filters: [], base: [], prints: [],
  },

  // ————— Деньги —————
  payin: {
    type: 'doc', posts: 1, one: 'Поступление денег', many: 'Поступления денег', prefix: 'ДП', icon: 'moneyin',
    about: 'Оплата от клиента уменьшает его долг. Если заказ не указан, деньги лягут авансом и закроют самые старые отгрузки.',
    fields: { date: d('Дата', { req: 1, def: 'today' }), account: r('Куда пришли', 'account', { req: 1, def: 'acc' }), sum: m('Сумма', { req: 1 }), partner: r('От кого', 'partner', { span: 2 }), article: r('Статья', 'article', { req: 1, def: 'payin', filter: { dir: ['in', 'any'] } }), employee: r('Кто вернул', 'employee', { show: o => o.acc === '1250' }), acc: s('Счёт учёта', hid), contract: r('Договор', 'contract', { dep: 'partner' }), order: r('Заказ', 'order', { dep: 'partner' }), doc: s('№ платёжки'), purpose: tx('Назначение платежа', { span: 2 }) },
    tables: { lines: { label: 'Разнести по заказам', fills: [['fifo', 'Разнести по долгам']], cols: { order: r('Заказ', 'order', { dep: 'partner', w: 220 }), contract: r('Договор', 'contract', { dep: 'partner' }), sum: m('Сумма', { req: 1, tot: 1 }) } } },
    form: [['date', 'account', 'sum', 'partner', 'article', 'employee', 'contract', 'order', 'doc', 'purpose']], list: ['no', 'date', 'partner', 'sum', 'account', 'article', 'order', 'purpose'], filters: ['account', 'article', 'partner'], sums: ['sum'], base: [], prints: ['cashin'],
  },
  payout: {
    type: 'doc', posts: 1, one: 'Платёж', many: 'Платежи и заявки на оплату', prefix: 'ДР', icon: 'moneyout', stateField: 'state', postState: 'paid', unpostState: 'ok',
    about: 'Сотрудник создаёт заявку, директор согласует, бухгалтер оплачивает.',
    fields: { date: d('Дата', { req: 1, def: 'today' }), due: d('Оплатить до'), state: e('Состояние', [['req', 'Ждёт согласования', 'warn'], ['ok', 'Согласован', 'info'], ['paid', 'Оплачен', 'ok'], ['no', 'Отклонён', 'bad']], { def: 'req', ro: 1 }), sum: m('Сумма', { req: 1 }), account: r('Откуда платим', 'account', { def: 'acc' }), partner: r('Кому', 'partner', { span: 2 }), article: r('Статья', 'article', { req: 1, def: 'payout', filter: { dir: ['out', 'any'] } }), contract: r('Договор', 'contract', { dep: 'partner' }), employee: r('Сотруднику', 'employee'), tax: e('Какой налог', [...TAXES.map(x => [x[0], x[1]]), ['hold', 'Прочие удержания']], { show: o => o.acc === '3190' }), salary: r('По ведомости', 'salary', { ro: 1, hideEmpty: 1 }), claim: r('По рекламации', 'claim', { ro: 1, hideEmpty: 1 }), acc: s('Счёт учёта', hid), doc: s('№ платёжки', { hint: 'Пусто — программа даст номер, когда соберёт файл для банка' }), knp: s('КНП', { max: 3, hint: 'Код назначения платежа, три цифры. Запомнится для этого получателя. Полный список — на egov.kz' }), kbk: s('КБК', { max: 6, hint: 'Только для налогов', show: o => !!o.kbk || ['3190', '3110', '3130'].includes(o.acc) }), sent: dt('В файле для банка', { ro: 1, hideEmpty: 1 }), who: r('Кто просит', 'user', { def: 'me' }), purpose: tx('За что', { span: 2 }) },
    tables: { staff: { label: 'Кому выплачиваем', show: o => o.acc === '3350' && !o.employee, fills: [['due', 'Все, кому должны']], cols: { employee: r('Сотрудник', 'employee', { req: 1, w: 260 }), sum: m('Сумма', { req: 1, tot: 1 }) } } },
    form: [['partner', 'employee', 'article', 'tax', 'sum', 'due', 'date', 'account', 'contract', 'who', 'salary', 'claim', 'purpose'], { t: 'Для банка', f: ['doc', 'knp', 'kbk', 'sent'] }], list: ['no', 'date', 'partner', 'employee', 'sum', 'article', 'due', 'state'], filters: ['state', 'account', 'article', 'partner'], sums: ['sum'], base: ['payout', 'advrep'], prints: ['payoutdoc', 'cashout', 'paysheet'],
  },
  advrep: {
    type: 'doc', posts: 1, broad: 1, one: 'Авансовый отчёт', many: 'Авансовые отчёты', prefix: 'АО', icon: 'clipboard',
    about: 'Сотрудник взял деньги под отчёт и показывает, на что потратил: материалы встают на склад, остальное — в расходы.',
    fields: { date: d('Дата', { req: 1, def: 'today' }), employee: r('Кто отчитывается', 'employee', { req: 1, span: 2 }), payout: r('За какие деньги', 'payout', { ro: 1, hideEmpty: 1 }), wh: r('Склад для материалов', 'warehouse', { def: 'raw' }), total: m('Потрачено', ro), note: tx('Комментарий', { span: 2 }) },
    tables: { lines: { label: 'На что потратили', about: 'В каждой строке — либо материал на склад (с количеством), либо статья расхода. Чеки прикрепите во вкладке «Обсуждение и файлы».', req: 1, cols: { date: d('Дата чека'), doc: s('Чек, накладная (№)', { w: 120 }), text: s('Что купили', { w: 180 }), article: r('Статья расхода', 'article', { filter: { dir: ['out', 'any'] }, w: 170 }), item: r('Или материал на склад', 'item', { filter: { type: ['material', 'pack', 'goods', 'spare'] }, w: 190 }), qty: n('Кол-во'), partner: r('Где купили', 'partner', { filter: { role: ['supplier', 'both', 'other'] }, w: 160 }), sum: m('Сумма', { req: 1, tot: 'total' }) } } },
    form: [['employee', 'date', 'wh', 'payout', 'note']], totals: ['total'], list: ['no', 'date', 'employee', 'total', 'note'], filters: ['employee'], sums: ['total'], base: [], prints: ['advance'],
  },
  cashmove: {
    type: 'doc', posts: 1, one: 'Перевод между счетами', many: 'Переводы между счетами', prefix: 'ПД', icon: 'swap',
    fields: { date: d('Дата', { req: 1, def: 'today' }), from: r('Откуда', 'account', { req: 1 }), to: r('Куда', 'account', { req: 1 }), sum: m('Сумма', { req: 1 }), note: tx('Комментарий', { span: 2 }) },
    form: [['from', 'to', 'sum', 'date', 'note']], list: ['no', 'date', 'from', 'to', 'sum', 'note'], filters: [], sums: ['sum'], base: [], prints: [],
  },
  offset: {
    type: 'doc', posts: 1, one: 'Корректировка расчётов', many: 'Взаимозачёты и корректировки', prefix: 'КР', icon: 'scales',
    about: 'Взаимозачёт, перенос оплаты на другой договор, скидка после отгрузки, оплата имуществом, списание безнадёжного долга.',
    fields: {
      date: d('Дата', { req: 1, def: 'today' }), type: e('Что делаем', [['move', 'Переносим оплату на другой заказ или договор'], ['mutual', 'Взаимозачёт: клиент — он же поставщик'], ['disc', 'Скидка после отгрузки: уменьшаем долг и выручку'], ['barter', 'Клиент рассчитался имуществом'], ['bad', 'Списываем безнадёжный долг']], { req: 1, def: 'move', span: 2 }),
      sum: m('Сумма', { req: 1 }), partner: r('Клиент', 'partner', { req: 1 }), contract: r('Договор', 'contract', { dep: 'partner' }), order: r('Заказ', 'order', { dep: 'partner' }),
      partner2: r('Кому переносим', 'partner', { show: o => ['move', 'mutual'].includes(o.type) }), contract2: r('На договор', 'contract', { dep: 'partner2', show: o => ['move', 'mutual'].includes(o.type) }), order2: r('На заказ', 'order', { dep: 'partner2', show: o => o.type === 'move' }), what: s('Что получили', { show: o => o.type === 'barter', span: 2 }),
      item: r('За какой товар', 'item', { show: o => o.type === 'disc', filter: { type: ['product', 'goods'] } }), vat: p('НДС, %', { def: 'vat', show: o => o.type === 'disc' }), vatSum: m('в том числе НДС', { ro: 1, show: o => o.type === 'disc' }), esf: s('Исправленный ЭСФ (№, дата)', { show: o => o.type === 'disc' }), claim: r('По рекламации', 'claim', { ro: 1, hideEmpty: 1 }), note: tx('Основание', { span: 2 }),
    },
    form: [['type', 'sum', 'date', 'partner', 'contract', 'order', 'item', 'vat', 'vatSum', 'esf', 'partner2', 'contract2', 'order2', 'what', 'claim', 'note']], list: ['no', 'date', 'type', 'partner', 'sum', 'note'], filters: ['type', 'partner'], sums: ['sum'], base: [], prints: [],
  },
  salary: {
    type: 'doc', posts: 1, broad: 1, one: 'Начисление зарплаты', many: 'Начисление зарплаты', prefix: 'ЗН', icon: 'person', secret: 'salary',
    about: 'Раз в месяц: оклады, смены и сделка по табелю, отпускные, больничные, налоги по закону и суммы на руки.',
    fields: {
      date: d('За месяц (последний день)', { req: 1, def: 'month' }), mode: e('Налоги считать', [['law', 'По закону РК'], ['flat', 'Одной ставкой сверху']], { req: 1, def: 'law' }), work: i('Рабочих дней в месяце', { def: 22 }), m3: n('Выпуск за месяц, м³', { hint: 'Для сдельной оплаты' }), tax: p('Налоги и отчисления сверху, %', { def: 'tax', show: o => o.mode === 'flat' }),
      total: m('Начислено', ro), held: m('Налоги из зарплаты', ro), hold: m('Прочие удержания', ro), taxSum: m('Налоги и взносы завода сверху', ro), cost: m('Всего обошлось заводу', ro), pay: m('На руки', ro), note: tx('Комментарий', { span: 2 }),
    },
    tables: { lines: { label: 'Сотрудники', req: 1, fills: [['staff', 'Заполнить по табелю и ставкам']], cols: {
      employee: r('Сотрудник', 'employee', { req: 1, w: 160 }), days: n('Дней', { w: 52 }), base: m('Начислено', { tot: 1, w: 92 }), bonus: m('Премия', { tot: 1, w: 82 }), vac: m('Отпускные', { tot: 1, w: 84 }), sick: m('Больничный', { tot: 1, w: 90 }), gross: m('Всего', { ro: 1, tot: 1 }),
      ...Object.fromEntries(TAXES.filter(x => x[3]).map(x => [x[0], m(x[1], { tot: 1, w: 76, show: o => o.mode !== 'flat' })])), hold: m('Удержать', { tot: 1, w: 80 }), sum: m('На руки', { ro: 1, tot: 1 }),
      own: b('Налоги вписаны вручную', hid), ...Object.fromEntries(TAXES.filter(x => !x[3]).map(x => [x[0], m(x[1], hid)])), inc: m('Облагаемый доход', hid), soc: m('Социальный вычет', hid), ded: m('Вычет 30 МРП', hid), yt: m('Облагаемый доход с начала года', hid), ys: m('Социальный вычет с начала года', hid), yd: m('Вычет с начала года', hid),
    } } },
    form: [['date', 'mode', 'work', 'm3', 'tax', 'note']], totals: ['total', 'held', 'hold', 'taxSum', 'cost', 'pay'], list: ['no', 'date', 'total', 'held', 'pay', 'taxSum', 'cost', 'note'], filters: [], sums: ['total', 'held', 'pay', 'taxSum', 'cost'], base: ['payout'], prints: ['payroll', 'payslip'],
  },
  tabel: {
    type: 'doc', locks: 1, broad: 1, one: 'Табель', many: 'Табель рабочего времени', prefix: 'ТБ', icon: 'calendar', title: o => `Табель за ${fmonth(o.date) || 'месяц'}` + (o.dept ? ', ' + DEPTS.find(x => x[0] === o.dept)?.[1].toLowerCase() : ''),
    about: 'Кто сколько отработал. По табелю считаются зарплата за смены и сделку, отпускные и больничные.',
    fields: { date: d('За месяц (последний день)', { req: 1, def: 'monthEnd' }), dept: e('Подразделение', DEPTS), done: b('Заполнен, можно считать зарплату'), people: i('Человек', ro), days: n('Отработано смен', ro), hours: n('Отработано часов', ro), note: tx('Комментарий', { span: 2 }) },
    tables: { lines: { label: 'Отметки по дням', req: 1, ui: 'tabel', fills: [['sched', 'Заполнить по графику']], cols: { employee: r('Сотрудник', 'employee', { req: 1, w: 200 }), m: s('Отметки'), days: n('Смен', { ro: 1, tot: 1 }), hours: n('Часов', { ro: 1, tot: 1 }), vac: i('Отпуск', { ro: 1, tot: 1 }), sick: i('Больничный', { ro: 1, tot: 1 }), miss: i('Не был', { ro: 1, tot: 1 }) } } },
    form: [['date', 'dept', 'note', 'done']], totals: ['people', 'hours', 'days'], list: ['date', 'dept', 'people', 'days', 'hours', 'done', 'note'], filters: ['dept'], base: [], prints: ['tabel'],
  },
  budget: {
    type: 'doc', broad: 1, one: 'Бюджет', many: 'Бюджет на год', prefix: 'БЮ', icon: 'chart', title: o => `Бюджет на ${o.year || '…'} год${o.name ? ' — ' + o.name : ''}`,
    about: 'План продаж, выпуска и расходов по месяцам, без НДС. Программа покажет план рядом с фактом и посчитает, чем закончится год.',
    fields: { year: s('Год', { req: 1, max: 4, def: 'nextYear' }), name: s('Вариант', { hint: 'Например, «осторожный» или «с новым автоклавом»' }), grow: p('Рост объёма, %', { hint: 'Для заполнения по прошлому' }), infl: p('Рост цен, %', { hint: 'Для заполнения по прошлому' }), date: d('Составлен', { def: 'today' }), main: b('Основной: с ним сравнивается факт', { def: true }), vol: n('Продажи, м³', ro), rev: m('Выручка', ro), exp: m('Расходы', ro), net: m('Чистая прибыль', ro), note: tx('Комментарий', { span: 2 }) },
    tables: { rows: { label: 'План по месяцам, без НДС', ui: 'budget', fills: [['fact', 'Заполнить по факту прошлых месяцев']], cols: { key: s('Показатель', { req: 1 }), ...Object.fromEntries(['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'].map((x, i) => ['m' + (i + 1), n(x)])) } } },
    form: [['year', 'name', 'grow', 'infl', 'main', 'note']], totals: ['vol', 'rev', 'exp', 'net'], list: ['year', 'name', 'vol', 'rev', 'exp', 'net', 'main', 'date'], filters: [], base: ['budget'], prints: [],
  },
};

/** Служебные виды: в списках их нет, доступ к ним — как к записи, к которой они прикреплены (of = 'вид:код'). */
const j = label => ({ t: 'j', label });
KINDS.note = { type: 'cat', sys: 1, one: 'Сообщение', many: 'Сообщения', icon: 'chat', title: () => 'Сообщение', fields: { of: s('К чему', { req: 1 }), text: tx('Текст', { req: 1 }), to: j('Кому'), at: j('Упомянуты'), seen: j('Прочитали'), auto: b('Сообщает программа') }, form: [], list: [] };
KINDS.file = { type: 'cat', sys: 1, one: 'Файл', many: 'Файлы', icon: 'clip', fields: { of: s('К чему', { req: 1 }), name: s('Имя', { req: 1 }), size: i('Размер'), mime: s('Вид') }, form: [], list: [] };
/** Сохранённые настройки конструктора отчётов: у каждого свои, общие видны всем. Открываются только через сам конструктор. */
KINDS.view = { type: 'cat', aux: 1, one: 'Сохранённый отчёт', many: 'Мои отчёты', icon: 'chart', fields: { name: s('Название', { req: 1, max: 80 }), spec: j('Настройки'), all: b('Виден всем') }, form: [], list: [] };

for (const [k, K] of Object.entries(KINDS)) {
  K.kind = k;
  K.tables ||= {};
  if (K.type === 'doc') K.fields = { no: s('Номер', { ro: 1, w: 110 }), ...K.fields };
  for (const [name, x] of Object.entries(K.fields)) x.name = name;
  for (const t of Object.values(K.tables)) for (const [name, x] of Object.entries(t.cols)) x.name ??= name;
}

export const DOCS = Object.keys(KINDS).filter(k => KINDS[k].type === 'doc');
export const CATS = Object.keys(KINDS).filter(k => KINDS[k].type === 'cat' && !KINDS[k].sys);
/** Небольшие справочники, которые интерфейс держит под рукой целиком. */
export const LOOKUPS = ['item', 'warehouse', 'recipe', 'equipment', 'vehicle', 'employee', 'account', 'article', 'user'];

export const opt = (field, v) => field.opts?.find(x => x[0] === v);
export const optLabel = (field, v) => opt(field, v)?.[1] ?? (v ?? '');

export function titleOf(kind, o) {
  const K = KINDS[kind];
  if (!o) return '';
  if (K.title) return K.title(o);
  if (K.type === 'cat') return o.name || '(без названия)';
  return `${K.one} ${o.no || '(новый)'}`;
}
export function docTitle(kind, o) {
  const K = KINDS[kind], t = titleOf(kind, o);
  return K.type === 'doc' && !K.title && o.date ? `${t} от ${o.date.slice(8, 10)}.${o.date.slice(5, 7)}.${o.date.slice(0, 4)}` : t;
}
