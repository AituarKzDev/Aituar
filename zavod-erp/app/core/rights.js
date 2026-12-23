// Роли и права. r — видеть, w — создавать и менять, p — проводить и отменять проведение, d — удалять.
import { KINDS } from './schema.js';

const cat = ks => ks.split(' ');
const grant = (map, ks, ops) => { for (const k of cat(ks)) map[k] = ops; return map; };
const g = (...pairs) => { const m = {}; for (const [ks, ops] of pairs) grant(m, ks, ops); return m; };
const ALL = Object.keys(KINDS).filter(k => !KINDS[k].sys && !KINDS[k].aux).join(' ');

export const ROLES = {
  admin: { name: 'Администратор', about: 'Всё, включая пользователей, настройки и резервные копии', can: g([ALL, 'rwpd']), see: ['cost', 'salary'], reports: '*', force: true },
  director: { name: 'Директор', about: 'Видит всё, согласует заказы и платежи, меняет настройки завода', can: { ...g([ALL, 'rwpd']), user: 'r' }, see: ['cost', 'salary'], reports: '*', force: true },
  sales: {
    name: 'Менеджер продаж', about: 'Заявки, клиенты, заказы, планирование отгрузок, долги клиентов',
    can: g(['partner contract deal task claim', 'rwd'], ['order', 'rwpd'], ['shipment', 'rw'], ['return palret payin lab plan warehouse item price vehicle account article employee user org recipe equipment', 'r']),
    see: [], reports: ['sales', 'debts', 'recon', 'top10', 'funnel', 'clients', 'abc', 'stock', 'portfolio', 'pallets', 'claims', 'lots', 'trips'],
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
    see: ['cost', 'salary'], reports: '*',
  },
  supply: {
    name: 'Снабжение', about: 'Потребность в сырье, заказы поставщикам, приход, заявки на оплату',
    can: g(['purchase task', 'rwd'], ['receipt', 'rwp'], ['partner contract item payout advrep', 'rw'], ['warehouse vehicle user org article account recipe plan equipment employee', 'r']),
    see: [], reports: ['stock', 'stale', 'moves', 'materials', 'suppliers'],
  },
  viewer: { name: 'Только просмотр', about: 'Видит документы и отчёты без себестоимости и зарплаты, ничего не меняет', can: { ...g([ALL, 'r']), salary: '', opening: '', tabel: '', budget: '' }, see: [], reports: ['sales', 'stock', 'moves', 'output', 'portfolio', 'autoclaves', 'top10'] },
};
KINDS.user.fields.role.opts = Object.entries(ROLES).map(([k, x]) => [k, x.name]);

export const can = (user, kind, op = 'r') => !!ROLES[user?.role]?.can[kind]?.includes(op);
export const sees = (user, mask) => !mask || !!ROLES[user?.role]?.see.includes(mask);
/** Записи, закрытые внутри доступного раздела: выплаты людям и налоги с зарплаты видят только те, кому видна зарплата, и тот, кто сам завёл платёж. */
export const closed = (user, kind, o) => kind === 'payout' && !!o && !sees(user, 'salary') && o._by !== user?.id && !!(o.staff?.length || o.salary || o.acc === '3350' || o.acc === '3190' || (o.employee && o.acc !== '1250'));
export const canReport = (user, name) => { const r = ROLES[user?.role]?.reports; return r === '*' || !!r?.includes(name); };
export const isBoss = user => ['admin', 'director'].includes(user?.role);
