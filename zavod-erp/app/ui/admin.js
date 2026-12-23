// Служебные страницы: загрузка из Excel, свои поля, журнал действий, резервные копии, подсказки.
import { h, icon, put, btn, chip, toast, oops, spinner, empty, dialog, ask, field } from './dom.js';
import { S, T, call, nameOf, newKey, boot, emit } from './api.js';
import { go, open, forget } from './shell.js';
import { historyList } from './form.js';
import { pickPop } from './fields.js';
import { readTable, csv, pickFile, saveTable } from './xlsx.js';
import { KINDS } from '../core/schema.js';
import { can, isBoss } from '../core/rights.js';
import { norm, fmt, count, fdt, fdate, parseDate, plural } from '../core/util.js';
import { APP } from './brand.js';
import { dupesView } from './dupes.js';
import { rolesView } from './roles.js';

const page = (tab, title, sub, tools, ...body) => put(tab.el, h('div.page', h('div.bar', h('div', h('h1', title), sub && h('p.hint', sub)), h('div.grow'), tools), body));

// ————— загрузка из Excel —————
/** По каким словам в шапке узнать колонку. */
const WORDS = { name: 'наименование название контрагент клиент поставщик покупатель фио сотрудник номенклатура', item: 'номенклатура наименование название товар материал', partner: 'контрагент клиент поставщик покупатель наименование название', bin: 'бин иин инн', phone: 'тел', address: 'адрес', role: 'роль кто вид', terms: 'услов', days: 'дней отсроч срок', limit: 'лимит', note: 'коммент примеч замет', type: 'вид тип', unit: 'ед', price: 'цена', sku: 'артикул код', min: 'миним', post: 'должн', dept: 'подразд отдел цех', rate: 'оклад ставка', wh: 'склад', qty: 'колич остаток кол-во', cost: 'себест цена стоим', debt: 'долг дебет задолж должен', due: 'срок дата оплатить', contract: 'договор контракт', full: 'полное юридическ', email: 'e-mail email почта', iik: 'иик расчетный р/с счет', bank: 'банк', bik: 'бик', boss: 'руковод директор', adv: 'аванс кредит предопл' };
const hits = (key, head) => { const t = norm(head); return !!t && (WORDS[key] || '').split(' ').some(w => w && (t.startsWith(w) || t.includes(' ' + w) || (w.length > 4 && t.includes(w)))); };
async function importView(tab) {
  const { kinds } = await call('importinfo'); let K = null, rows = null, head = 0, map = {}, name = '', nums = []; const out = h('div.wp');
  const guess = () => { let best = -1; rows.slice(0, 15).forEach((r, i) => { const n = K.cols.filter(c => r.some(x => typeof x === 'string' && hits(c.key, x))).length; if (n > best) { best = n; head = i; } }); auto(); };
  const auto = () => { map = {}; const used = new Set(), starts = (c, x) => (WORDS[c.key] || '').split(' ').some(w => w && norm(x).startsWith(w)); for (const ok of [(c, x) => norm(x) === norm(c.label), starts, (c, x) => hits(c.key, x)]) for (const c of K.cols) { if (map[c.key] != null) continue; const i = rows[head].findIndex((x, j) => !used.has(j) && x !== '' && ok(c, x)); if (i >= 0) { map[c.key] = i; used.add(i); } } };
  const data = () => { nums = []; return rows.slice(head + 1).map(r => [r.n, Object.fromEntries(K.cols.filter(c => map[c.key] != null).map(c => [c.key, r[map[c.key]] ?? '']))]).filter(([, r]) => Object.values(r).some(v => v !== '')).map(([n, r]) => { nums.push(n); return r; }); };
  const step1 = () => { rows = null; put(out, h('div.choice', kinds.map(k => h('button', { type: 'button', onclick: () => { K = k; step2(); } }, icon(KINDS[k.kind].icon), h('b', k.title), h('small', k.about))))); };
  const step2 = () => {
    const ta = h('textarea.inp', { rows: 4, placeholder: 'Или скопируйте таблицу в Excel вместе с шапкой и вставьте сюда', 'aria-label': 'Вставить таблицу', oninput: () => { if (ta.value.includes('\n')) take(csv(ta.value), 'вставленная таблица'); } });
    const drop = h('div.drop', { ondragover: e => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'), ondrop: e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) read(f); } }, icon('excel'), h('p', 'Перетащите сюда файл .xlsx или .csv'), btn('Выбрать файл', async () => { const f = await pickFile('.xlsx,.csv,.txt'); if (f) read(f); }, { cls: 'main', ic: 'upload' }));
    put(out, h('div.row', btn('Другой вид данных', step1, { ic: 'left', cls: 'small' }), h('b', K.title)), h('p.hint', K.about), drop, field('', ta, { wide: 1 }), h('p', h('button.link', { type: 'button', onclick: () => saveTable('Образец — ' + K.title, [K.cols.map(c => c.label)]).catch(oops) }, 'Скачать пустой образец Excel'), h('span.hint', '. Подойдёт и любая выгрузка из 1С: колонки можно сопоставить на следующем шаге.')));
  };
  const read = async f => { try { take(await readTable(f), f.name); } catch (e) { oops(e.user ? e : Object.assign(new Error('Не получилось прочитать файл. Пересохраните его в Excel как .xlsx.'), { user: true })); } };
  const take = (r, n) => { if (r.length < 2) return toast('В таблице нет строк с данными', 'bad'); rows = r; name = n; guess(); step3(); };
  const step3 = () => {
    const width = Math.max(...rows.slice(0, 50).map(r => r.length)), cols = Array.from({ length: width }, (_, i) => String(rows[head][i] ?? '').trim() || `Колонка ${i + 1}`), res = h('div'), ok = () => K.cols.filter(c => c.req && map[c.key] == null);
    const sel = c => { const s = h('select.inp', { onchange: () => { if (s.value === '') delete map[c.key]; else map[c.key] = Number(s.value); step3(); } }, h('option', { value: '' }, '— нет в файле —'), cols.map((x, i) => h('option', { value: i }, x))); s.value = map[c.key] ?? ''; return field(c.label, s, { req: c.req }); };
    const hd = h('input.inp.num', { type: 'number', min: 1, max: rows.length - 1, value: head + 1, onchange: () => { head = Math.max(0, Math.min(rows.length - 2, Number(hd.value) - 1 || 0)); auto(); step3(); } }), list = data(), used = K.cols.filter(c => map[c.key] != null);
    put(out, h('div.row', btn('Другой файл', step2, { ic: 'left', cls: 'small' }), h('b', K.title), h('span.hint', `${name}: ${count(list.length, 'строка', 'строки', 'строк')}`)), h('section.grp', h('h3', 'Какая колонка что значит'), h('div.fields', field('Строка с названиями колонок', hd), K.cols.map(sel))),
      used.length ? h('section.block', h('h3', 'Так прочитались первые строки'), h('div.scroll', h('table.grid', h('thead', h('tr', used.map(c => h('th', c.label.split(':')[0])))), h('tbody', list.slice(0, 5).map(r => h('tr', used.map(c => h('td', { data: { l: c.label.split(':')[0] } }, c.key === 'due' && r[c.key] !== '' ? fdate(parseDate(r[c.key])) || String(r[c.key]) : String(r[c.key]))))))))) : null, ok().length ? h('p.t-warn', 'Укажите колонку: ' + ok().map(c => c.label.toLowerCase()).join(', ')) : h('div.row', btn('Проверить без загрузки', () => check(list, res), { cls: 'main', ic: 'check' })), res);
  };
  const say = r => h('p', [r.created && `${K.kind === 'opening' ? 'строк в документе' : 'новых'} ${fmt(r.created)}`, r.updated && `обновится ${fmt(r.updated)}`, r.newPartners && `новых контрагентов ${fmt(r.newPartners)}`, r.newContracts && `новых договоров ${fmt(r.newContracts)}`, r.skipped && `пропущено пустых и итоговых ${fmt(r.skipped)}`].filter(Boolean).join(', ') || 'Загружать нечего');
  async function check(list, res) {
    put(res, spinner()); try {
      const r = await call('import', { target: K.id, rows: list, dry: true });
      put(res, h('section.block', h('h3', r.errors.length ? `Проверено. Не подходят ${count(r.errors.length, 'строка', 'строки', 'строк')}` : 'Проверено, ошибок нет'), say(r), r.errors.length > 0 && h('ul.errs', r.errors.slice(0, 50).map(e => h('li', h('b', 'Строка ' + (nums[e.row - 2] || e.row + head)), ' ', e.msg)), r.errors.length > 50 && h('li', `и ещё ${r.errors.length - 50}`)), (r.created || r.updated || r.doc) ? btn(r.errors.length ? 'Загрузить остальные' : 'Загрузить', () => load(list), { cls: 'main', ic: 'upload' }) : null));
    } catch (e) { put(res, h('p.t-bad', e.message)); }
  }
  async function load(list) { try { const r = await call('import', { target: K.id, rows: list }, newKey()); await boot(); emit('look'); put(out, h('div.done', icon('ok'), h('h3', 'Загружено'), say(r), h('div.row', r.doc ? btn('Открыть документ', () => open({ kind: 'opening', id: r.doc.id || r.doc }), { cls: 'main' }) : btn('Показать список', () => go('l-' + K.kind), { cls: 'main' }), btn('Загрузить ещё', step1)))); } catch (e) { oops(e); } }
  page(tab, 'Загрузка из Excel', 'Перенесите клиентов, номенклатуру и остатки из 1С или своих таблиц', null, out); kinds.length ? step1() : put(out, empty('Для вашей роли загрузка не предусмотрена'));
}

// ————— свои поля —————
const FKINDS = ['partner', 'contract', 'deal', 'order', 'shipment', 'item', 'purchase', 'receipt', 'batch', 'output', 'lab', 'equipment', 'vehicle', 'employee', 'payin', 'payout'], FT = [['s', 'Строка'], ['tx', 'Большой текст'], ['n', 'Число'], ['m', 'Сумма, ₸'], ['d', 'Дата'], ['b', 'Да или нет'], ['e', 'Выбор из списка']];
async function fieldsView(tab) {
  let kind = 'partner', list = []; const body = h('div.wp'), load = () => { list = structuredClone(S.org.extra?.[kind] || []); paint(); };
  const paint = () => put(body, h('div.fields', field('Где добавить', h('select.inp', { onchange: e => { kind = e.target.value; load(); } }, FKINDS.map(k => h('option', { value: k, selected: k === kind }, KINDS[k].many))))),
    list.length ? h('ul.own', list.map((x, i) => h('li', field('Название', h('input.inp', { type: 'text', value: x.label || '', maxlength: 60, oninput: e => { x.label = e.target.value; } })), field('Что вводим', h('select.inp', { onchange: e => { x.t = e.target.value; paint(); } }, FT.map(([v, l]) => h('option', { value: v, selected: v === (x.t || 's') }, l)))), x.t === 'e' && field('Варианты через запятую', h('input.inp', { type: 'text', value: (x.opts || []).map(o => Array.isArray(o) ? o[1] : o).join(', '), oninput: e => { x.opts = e.target.value.split(',').map(v => v.trim()).filter(Boolean); } }), { wide: 1 }), h('label.fld.check', h('span.sw', h('input', { type: 'checkbox', role: 'switch', checked: !!x.list, onchange: e => { x.list = e.target.checked; } }), h('i')), h('span', 'Показывать в списке')), btn('', async () => { if (!x.key || await ask('Убрать поле?', `«${x.label}» исчезнет из карточек. Что было вписано раньше, останется только в истории изменений.`, 'Убрать', { danger: true })) { list.splice(i, 1); paint(); } }, { ic: 'trash', cls: 'icon', title: 'Убрать поле' })))) : h('p.none', `Своих полей в разделе «${KINDS[kind].many}» пока нет`),
    h('div.row', btn('Добавить поле', () => { list.push({ label: '', t: 's' }); paint(); }, { ic: 'plus' }), btn('Сохранить', async () => { try { const r = await call('extra', { kind, fields: list }, newKey()); S.org.extra = r.extra; toast('Сохранено. Поля уже в карточках.'); load(); } catch (e) { oops(e); } }, { cls: 'main' })));
  page(tab, 'Свои поля', 'Не хватает поля в карточке — добавьте сами. По ним работает поиск, их видно в истории изменений.', null, body); load();
}

// ————— журнал —————
async function logView(tab) {
  let user = null, rows = []; const out = h('div.wp'), tools = h('div.row');
  const draw = () => { const b = h('button', { type: 'button', class: 'pill' + (user ? ' on' : ''), onclick: () => pickPop(b, { t: 'r', ref: 'user', label: 'Кто' }, v => { user = v; draw(); load(); }, { value: user }) }, user ? nameOf('user', user) : 'Все сотрудники', icon('down')); put(tools, b); };
  const load = async more => { try { const r = await call('history', { user: user || undefined, limit: 100, before: more ? rows.at(-1)?.n : undefined }); rows = more ? [...rows, ...r.rows] : r.rows; put(out, historyList(rows, true), r.rows.length === 100 && btn('Показать ещё', () => load(true))); } catch (e) { oops(e); } };
  page(tab, 'Журнал действий', 'Кто, что и когда менял. Записи нельзя исправить или удалить из программы.', tools, out); draw(); put(out, spinner()); await load(); tab.refresh = () => { if (rows.length <= 100) load(); };
}

// ————— резервные копии —————
async function backupView(tab) {
  const out = h('div.wp'), size = n => n > 1048576 ? fmt(n / 1048576, 1) + ' МБ' : fmt(n / 1024) + ' КБ';
  const load = async () => { const r = await T.raw('backups'), dir = h('input.inp', { type: 'text', value: r.copyTo || '', placeholder: r.win ? 'E:\\StroyGood' : '/mnt/usb/zavod', spellcheck: 'false', autocapitalize: 'off' }); put(out, h('section.block', h('p', 'Копия базы делается сама каждый день при работе программы. Хранятся последние 30 дней и по одной копии за каждый прошлый месяц.'), h('dl.kv', h('div', h('dt', 'Папка с копиями'), h('dd', r.dir)), h('div', h('dt', 'Вторая копия'), h('dd', r.copyTo ? [r.copyTo, r.copyErr ? h('span.t-bad', ` — не записана: ${r.copyErr}. Проверьте, что диск или флешка на месте.`) : r.copyAt && ` — последняя ${fdt(r.copyAt)}`] : h('span.t-warn', 'не настроена: если сломается диск компьютера, пропадут и база, и копии.')))), !r.fixed && h('div.row.low', field('Папка для второй копии: флешка, другой диск или другой компьютер', dir), btn('Сохранить', async () => { try { const z = await T.raw('copyto', { dir: dir.value }); toast(!dir.value.trim() ? 'Вторая копия выключена' : z.same ? 'Записано, но это тот же диск. Надёжнее флешка или другой компьютер.' : 'Готово, первая копия уже там', z.same ? 'warn' : undefined); emit('change', { kind: 'backup' }); load(); } catch (e) { oops(e); } }))), r.rows.length ? h('div.scroll', h('table.grid', h('thead', h('tr', h('th', 'Когда'), h('th.r', 'Размер'), h('th'))), h('tbody', r.rows.map(x => h('tr', h('td.key', fdt(x.at)), h('td.r', { data: { l: 'Размер' } }, size(x.size)), h('td', { data: { l: '' } }, h('a', { href: 'api/backup/' + x.name, download: x.name }, 'Скачать'))))))) : h('p.none', 'Копий ещё нет')); };
  page(tab, 'Резервные копии', '', btn('Сделать копию сейчас', async () => { try { const r = await T.raw('backup'); r.warn ? toast('Копия готова, но вторая не записана: ' + r.warn, 'warn') : toast('Копия готова'); load(); } catch (e) { oops(e); } }, { ic: 'db', cls: 'main' }), out); await load();
}

// ————— как пользоваться —————
const HELP = [
  ['Продажа: от звонка до денег', ['Клиент позвонил — «Воронка продаж» → «Быстрая заявка». Программа напомнит, когда перезвонить.', 'В заявке впишите блоки и объём. Цена подставится из прайс-листа по объёму, поддоны посчитаются сами. «Печать» даст коммерческое предложение, «Написать» — готовый текст для WhatsApp.', 'Согласились — «Создать заказ», потом «Запустить в работу». Блоки встанут в резерв, а нехватка появится в плане производства.', 'Машина пришла — в заказе нажмите «Отгрузить», проверьте машину и объём, «Провести». Накладная, ТТН, паспорт качества и пропуск печатаются здесь же.', 'Пришли деньги — «Поступление денег» или «Выписка банка». Долг и оплата заказа пересчитаются сразу.'], 'deal'],
  ['Клиент приехал без звонка или недоволен', ['«Быстрая продажа»: выберите товар, отметьте оплату и машину. Заказ, деньги и отгрузка оформятся одной кнопкой.', '«Рекламация»: на что жалуется, из какой партии блоки, фото и решение. Скидка, возврат и замена создаются кнопкой и сразу попадают в расчёты с клиентом.'], 'claim'],
  ['Производство за день', ['Утром откройте «План и автоклавы». «Предложить план» посчитает, что залить под заказы.', 'После заливки — документ «Заливка»: сырьё спишется по рецептуре, факт можно поправить.', 'Загрузили автоклав — «Запарка». Программа покажет, когда пора выгружать.', 'Выгрузили и рассортировали — «Выпуск»: I сорт, II сорт и бой. Блоки появятся на складе с себестоимостью, а «Печать» даст ярлыки на поддоны с QR-кодом.', 'Лаборатория вносит пробы — из них печатается паспорт качества. «Партии» покажут, кому ушёл каждый выпуск.'], 'batch'],
  ['Склад и закупки', ['Пришло сырьё — «Поступление»: остаток и долг поставщику обновятся.', '«Что закупить» сравнит план, остатки и срок поставки и сам создаст заказы поставщикам.', 'Раз в месяц — «Инвентаризация»: кнопка «Заполнить» подставит остатки, впишите факт и проведите.', 'Клиент вернул поддоны — «Возврат поддонов»: залог уменьшит его долг.'], 'receipt'],
  ['Деньги', ['Счета за газ, свет и услуги внесите документом «Поступление» (таблица услуг) или платежом со статьёй затрат.', '«Реестр платежей»: отметьте, что оплатить сегодня, согласуйте и соберите файл для интернет-банка.', '«Выписка банка»: загрузите файл из банка — поступления сами найдут клиента по БИН и заказ по номеру в назначении платежа.', 'Выдали деньги на закупку — «Авансовый отчёт» покажет, кто за что ещё не отчитался.'], 'payin'],
  ['Зарплата и закрытие месяца', ['«Табель» заполнится по графику, отметьте отпуска и больничные. Потом «Начисление зарплаты» → «Заполнить по табелю и ставкам»: ОПВ, ВОСМС и ИПН посчитаются сами.', '«Закрытие месяца» проведёт по шагам: чего не хватает, что проверить, и поставит дату запрета.', '«Проверка учёта» найдёт ошибки и странности и откроет нужный документ.', 'Налоговая отчётность, ЭСФ и СНТ остаются в бухгалтерской программе.'], 'salary'],
  ['Отчёты для руководителя', ['«Неделя директора» — одна страница: крупнейшие клиенты, отгрузка, деньги и долги.', '«Прибыль и убытки», «Бюджет: план и факт» и «Себестоимость» считаются по проведённым документам в любой момент.', 'Нет нужного отчёта — соберите его в «Конструкторе отчётов»: выберите показатели, строки и колонки, сохраните и отправьте в Excel.'], 'budget'],
  ['Настройка под завод', ['«Настройки завода»: реквизиты, логотип, подпись и печать, лимиты и запреты.', '«Роли и права»: кто что видит и меняет. Можно создать свою роль и показать менеджеру только его клиентов.', '«Свои поля» добавят в карточки то, чего не хватает, «Загрузка из Excel» перенесёт справочники и долги.', '«Объединение дублей» соберёт две карточки одного клиента в одну вместе с долгами и документами.'], () => isBoss(S.user)],
  ['Клавиши и приёмы', ['Ctrl + K — поиск по всей программе: клиент, номер, БИН, телефон, раздел. Без текста покажет документы, которые вы открывали недавно.', 'Звёздочка рядом с поиском добавит страницу в «Избранное» — первую строку меню. Само меню можно свернуть внизу.', 'Ctrl + S — записать, Ctrl + Enter — провести, Alt + W — закрыть вкладку.', 'В таблицах Enter переходит к следующей ячейке и добавляет строку. Строки можно вставлять прямо из Excel.', 'В числах работает калькулятор: впишите 28*1,2.', 'Вкладка «Обсуждение и файлы» есть у каждого документа: напишите коллеге — ему придёт уведомление.', 'Ошиблись — откройте проведённый документ, исправьте и сохраните: учёт пересчитается, а прежние значения останутся в истории.'], null],
];
function helpView(tab) {
  page(tab, 'Как пользоваться', 'Коротко о главном. Подробности — в файле «Инструкция» рядом с программой.', null, h('div.help', HELP.filter(x => !x[2] || (typeof x[2] === 'function' ? x[2]() : can(S.user, x[2]))).map(([t, l], i) => h('details', { open: i === 0 }, h('summary', icon('down'), h('h3', t)), h('ol', l.map(x => h('li', x))))), h('p.hint', `${APP}, версия ${S.info.version || ''}`)));
}

const VIEWS = { roles: rolesView, import: importView, dupes: dupesView, fields: fieldsView, log: logView, backup: backupView, help: helpView };
export const adminView = tab => VIEWS[tab.name] ? VIEWS[tab.name](tab) : put(tab.el, empty('Такой страницы нет'));

/** Закончили знакомство с примером: убрать вымышленные данные и начать свой завод. */
export async function startClean() {
  const nm = h('input.inp', { type: 'text', value: 'ТОО «Stroygood»' }), w = h('input.inp', { type: 'text', placeholder: 'начать чисто' });
  return dialog({ title: 'Начать свой завод', body: [h('p', 'Все вымышленные клиенты, документы и пользователи удалятся. Останется ваш вход, примерный прайс и рецептура. Перед этим программа сделает резервную копию.'), field('Название завода', nm, { wide: 1 }), field('Для подтверждения напишите: начать чисто', w, { wide: 1 })], buttons: [{ label: 'Отмена' }, { label: 'Удалить пример и начать', danger: true, run: async () => { await T.raw('reset', { name: nm.value, confirm: w.value }); forget(); location.hash = ''; location.reload(); } }] });
}
