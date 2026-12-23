// Роли и права. r — видеть, w — создавать и менять, p — проводить и отменять проведение, d — удалять.
import { KINDS } from './schema.js';

const cat = ks => ks.split(' ');
const grant = (map, ks, ops) => { for (const k of cat(ks)) map[k] = ops; return map; };
const g = (...pairs) => { const m = {}; for (const [ks, ops] of pairs) grant(m, ks, ops); return m; };
const ALL = Object.keys(KINDS).filter(k => !KINDS[k].sys && !KINDS[k].aux).join(' ');

export const ROLES = {
  admin: { name: 'Администратор', about: 'Всё, включая пользователей, настройки и резервные копии', can: g([ALL, 'rwpd']), see: ['cost', 'salary', 'seal'], reports: '*', force: true },
  director: { name: 'Директор', about: 'Видит всё, согласует заказы и платежи, меняет настройки завода', can: { ...g([ALL, 'rwpd']), user: 'r' }, see: ['cost', 'salary', 'seal'], reports: '*', force: true },
  sales: {
    name: 'Менеджер продаж', about: 'Заявки, клиенты, заказы, планирование отгрузок, долги клиентов',
    can: g(['partner contract deal task claim', 'rwd'], ['order', 'rwpd'], ['shipment', 'rw'], ['return palret payin lab plan warehouse item price vehicle account article employee user org recipe equipment', 'r']),
    see: ['seal'], reports: ['sales', 'debts', 'recon', 'top10', 'funnel', 'clients', 'abc', 'stock', 'portfolio', 'pallets', 'claims', 'lots', 'trips'],
  },
  warehouse: {
    name: 'Склад и отгрузка', about: 'Отгрузка машин, приход сырья, выпуск на склад, инвентаризация, поддоны',
    can: g(['shipment palret return transfer writeoff inventory receipt output', 'rwp'], ['vehicle task tabel', 'rwd'], ['claim', 'rw'], ['partner contract order purchase item warehouse user org article equipment employee lab price plan load batch recipe', 'r']),
    see: [], reports: ['stock', 'stale', 'moves', 'pallets', 'portfolio', 'output', 'lots', 'claims', 'trips'],
  },
  production: {
    name: 'Производство и ОТК', about: 'План выпуска, заливки, автоклавы, выпуск, лаборатория, ремонты, счётчики',
    can: g(['batch output repair', 'rwpd'], ['plan load lab downtime meter equipment recipe task tabel', 'rwd'], ['claim', 'rw'], ['item warehouse user org employee purchase article', 'r']),
    see: [], reports: ['output', 'materials', 'autoclaves', 'energy', 'stock', 'moves', 'lots', 'claims', 'quality'],
  },
  accountant: {
    name: 'Бухгалтерия', about: 'Деньги, поступления, договоры, взаиморасчёты, зарплата, отчёты',
    can: { ...g([ALL, 'r'], ['partner contract receipt payin payout advrep cashmove offset salary opening palret return writeoff inventory transfer', 'rwpd'], ['account article asset employee item task tabel budget', 'rwd'], ['order shipment', 'rwp'], ['claim', 'rw']), user: 'r', org: 'r' },
    see: ['cost', 'salary', 'seal'], reports: '*',
  },
  supply: {
    name: 'Снабжение', about: 'Потребность в сырье, заказы поставщикам, приход, заявки на оплату',
    can: g(['purchase task', 'rwd'], ['receipt', 'rwp'], ['partner contract item payout advrep', 'rw'], ['warehouse vehicle user org article account recipe plan equipment employee', 'r']),
    see: [], reports: ['stock', 'stale', 'moves', 'materials', 'suppliers'],
  },
  viewer: { name: 'Только просмотр', about: 'Видит документы и отчёты без себестоимости и зарплаты, ничего не меняет', can: { ...g([ALL, 'r']), salary: '', opening: '', tabel: '', budget: '' }, see: [], reports: ['sales', 'stock', 'moves', 'output', 'portfolio', 'autoclaves', 'top10'] },
};
// ————— настройка прав: стандартные роли + то, что изменил администратор (org.rights) —————
const copy = x => JSON.parse(JSON.stringify(x)), STD = copy(ROLES);
/** Директора и администратора не урезать: иначе программу можно закрыть от самих себя. */
export const FIXED = ['admin', 'director'];
export const stdRole = k => STD[k] || null;
/** Разделы, доступ к которым настраивается. Пользователей меняет только администратор, настройки завода — ещё и директор. */
export const AREAS = [
  ['Продажи', cat('deal order contract partner price claim')], ['Склад и отгрузка', cat('shipment return palret inventory transfer writeoff vehicle warehouse')],
  ['Производство', cat('plan batch load output lab downtime repair meter recipe equipment')], ['Снабжение', cat('purchase receipt')], ['Деньги', cat('payin payout cashmove advrep offset account article')],
  ['Зарплата и кадры', cat('salary tabel employee')], ['Учёт', cat('budget asset opening')], ['Общее', cat('item task')],
];
export const AREA_KINDS = AREAS.flatMap(x => x[1]);
/** Права в одном виде: порядок «видеть, менять, проводить, удалять»; без «видеть» остального не бывает. */
export const ops = (kind, v) => { const s = ['r', 'w', KINDS[kind]?.posts ? 'p' : '', 'd'].filter(x => x && String(v || '').includes(x)).join(''); return s && !s.includes('r') ? 'r' + s : s; };
/** Роли с учётом настройки. Хранятся только отличия, поэтому новые разделы следующих версий получают права сами. */
export function rolesOf(over) {
  const out = copy(STD);
  for (const [k, x] of Object.entries(over || {})) {
    if (FIXED.includes(k) || !x) continue; const b = STD[k] || (x.base !== 'admin' && STD[x.base]); if (!b) continue;
    out[k] = { ...copy(b), ...(STD[k] ? {} : { name: x.name || 'Роль', about: x.about || b.about, base: x.base }), can: { ...b.can, ...x.can }, see: ['cost', 'salary', 'seal'].filter(m => x.see?.[m] ?? b.see.includes(m)), rep: x.reports || {}, own: !!x.own };
  }
  return out;
}
/** Применить права завода. Зовут движок (загрузка и запись настроек) и браузер (вход и обновление). */
export function applyRights(over) {
  const now = rolesOf(over); for (const k of Object.keys(ROLES)) if (!now[k]) delete ROLES[k]; Object.assign(ROLES, now);
  KINDS.user.fields.role.opts = Object.entries(ROLES).map(([k, x]) => [k, x.name]);
}
applyRights();

export const can = (user, kind, op = 'r') => !!ROLES[user?.role]?.can[kind]?.includes(op);
export const sees = (user, mask) => !mask || !!ROLES[user?.role]?.see.includes(mask);
/** Стандартная роль, от которой сделана своя. */
export const baseOf = user => ROLES[user?.role]?.base || user?.role;
export const isBoss = user => FIXED.includes(baseOf(user));
/** Роль видит только своих клиентов. */
export const ownOnly = user => !!ROLES[user?.role]?.own;
const BYCLIENT = cat('partner contract deal order shipment return palret claim payin offset');
/** Чужое для роли «только свои клиенты»: у записи или у клиента есть менеджер, и это другой человек. */
function foreign(user, kind, o, eng) {
  if (!ownOnly(user) || !BYCLIENT.includes(kind)) return false;
  const p = kind === 'partner' ? o : eng?.get('partner', o.partner); if (p?.role === 'supplier') return false;
  const who = [o.manager, p?.manager, eng?.get('order', o.order)?.manager].filter(Boolean); return who.length > 0 && !who.includes(user.id) && o._by !== user.id;
}
/** Записи, закрытые внутри доступного раздела: выплаты людям и налоги с зарплаты видят только те, кому видна зарплата, и тот, кто сам завёл платёж; чужих клиентов — роль «только свои». */
export const closed = (user, kind, o, eng) => !!o && ((kind === 'payout' && !sees(user, 'salary') && o._by !== user?.id && !!(o.staff?.length || o.salary || o.acc === '3350' || o.acc === '3190' || (o.employee && o.acc !== '1250'))) || foreign(user, kind, o, eng));
/** Отчёты со сведениями о клиентах. Роли «только свои» доступны те, где есть отбор по менеджеру, — он ставится сам. */
export const BYMANAGER = cat('sales debts funnel portfolio clients'), ALLCLIENTS = cat('top10 abc pallets trips claims lots cash payplan entries tb vat balance check moves');
export const canReport = (user, name) => { const r = ROLES[user?.role]; return !!r && (r.rep?.[name] ?? (r.reports === '*' || r.reports.includes(name))) && !(r.own && ALLCLIENTS.includes(name)); };
