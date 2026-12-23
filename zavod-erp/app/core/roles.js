// Настройка ролей: администратор сам решает, кто что видит и делает. Хранятся только отличия от стандартных прав.
import { KINDS } from './schema.js';
import { AREA_KINDS, FIXED, ops, rolesOf, stdRole, ROLES } from './rights.js';
import { REPORTS } from './reports.js';
import { fail, norm, uid } from './util.js';

export const MASKS = { cost: 'Себестоимость, прибыль и деньги на счетах', salary: 'Зарплата сотрудников', seal: 'Подпись и печать завода в счетах и КП' };
const OPS = { r: 'видит', w: 'меняет', p: 'проводит', d: 'удаляет' }, text = v => [...(v || '')].map(x => OPS[x]).filter(Boolean).join(', ') || 'нет доступа';

/** Что изменилось в правах — словами, для журнала действий. */
export function rightsDiff(now, was) {
  const A = rolesOf(was), B = rolesOf(now), out = [];
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const a = A[k], b = B[k]; if (!a) { out.push({ f: 'Новая роль', a: '', b: `${b.name} (как «${stdRole(b.base).name}»)` }); } if (!b) { out.push({ f: 'Роль удалена', a: a.name, b: '' }); continue; }
    const from = a || stdRole(b.base), name = b.name; if (a && a.name !== b.name) out.push({ f: 'Название роли', a: a.name, b: b.name });
    for (const x of AREA_KINDS) if (ops(x, from.can[x]) !== ops(x, b.can[x])) out.push({ f: `${name}: ${KINDS[x].many}`, a: text(ops(x, from.can[x])), b: text(ops(x, b.can[x])) });
    for (const [m, l] of Object.entries(MASKS)) if (from.see.includes(m) !== b.see.includes(m)) out.push({ f: `${name}: ${l.toLowerCase()}`, a: from.see.includes(m) ? 'видит' : 'не видит', b: b.see.includes(m) ? 'видит' : 'не видит' });
    if (!!from.own !== !!b.own) out.push({ f: `${name}: клиенты`, a: from.own ? 'только свои' : 'все', b: b.own ? 'только свои' : 'все' });
    const has = (r, n) => r.rep?.[n] ?? (r.reports === '*' || r.reports.includes(n)), plus = [], minus = []; for (const [n, R] of Object.entries(REPORTS)) if (has(from, n) !== has(b, n)) (has(b, n) ? plus : minus).push(R.title);
    if (plus.length) out.push({ f: `${name}: открыты отчёты`, a: '', b: plus.join(', ') }); if (minus.length) out.push({ f: `${name}: закрыты отчёты`, a: minus.join(', '), b: '' });
  }
  return out;
}
KINDS.org.fields.rights.diff = rightsDiff;

/** Чтобы работать с документом, надо видеть справочники, из которых он заполняется. Что забыли открыть. */
export function blind(can) {
  const out = new Map();
  for (const k of AREA_KINDS) {
    if (!String(can[k] || '').includes('w')) continue; const K = KINDS[k], F = [...Object.values(K.fields), ...Object.values(K.tables).filter(T => !T.ro).flatMap(T => Object.values(T.cols))];
    for (const f of F) if (f.t === 'r' && f.req && f.ref !== k && !f.ro && !f.hide && !f.mask && AREA_KINDS.includes(f.ref) && KINDS[f.ref].type === 'cat' && !can[f.ref]) { const s = out.get(f.ref) || out.set(f.ref, new Set()).get(f.ref); s.add(k); }
  }
  return [...out].map(([kind, from]) => ({ kind, from: [...from] }));
}

const admin = user => { if (user.role !== 'admin') fail('Права меняет только администратор', { code: 'rights' }); };
export const ROLE_API = {
  /** Записать права роли. Пустой role — новая роль на основе base. */
  rightsave({ role, name, about, base, can = {}, see = {}, reports = {}, own } = {}, user) {
    admin(user); const e = this.eng, org = e.org; if (!org) fail('Сначала заполните настройки завода');
    if (FIXED.includes(role)) fail('Права администратора и директора не меняются: иначе программу можно закрыть от самих себя');
    const all = { ...(org.rights || {}) }, was = role && Object.hasOwn(all, role) ? all[role] : null, std = role ? stdRole(role) : null; if (role && !std && !was) fail('Такой роли нет');
    const from = std ? role : was?.base || base, B = from !== 'admin' && Object.hasOwn(ROLES, from || '') ? stdRole(from) : null; if (!B) fail('Выберите, на какую роль похожа новая', { code: 'fields', fields: { base: 'Выберите' } });
    const x = { can: {}, see: {}, reports: {}, own: !!own };
    for (const k of AREA_KINDS) { const v = ops(k, can[k] ?? B.can[k]); if (v !== ops(k, B.can[k])) x.can[k] = v; }
    for (const m of Object.keys(MASKS)) if (typeof see[m] === 'boolean' && see[m] !== B.see.includes(m)) x.see[m] = see[m];
    for (const n of Object.keys(REPORTS)) if (typeof reports[n] === 'boolean' && reports[n] !== (B.reports === '*' || B.reports.includes(n))) x.reports[n] = reports[n];
    let id = role;
    if (!std) {
      x.name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40); x.about = String(about || '').replace(/\s+/g, ' ').trim().slice(0, 160); x.base = from; id = role || 'x' + uid().replace(/[^a-z0-9]/g, '').slice(-10);
      if (!x.name) fail('Назовите роль', { code: 'fields', fields: { name: 'Пусто' } }); if (Object.entries(ROLES).some(([k, r]) => k !== id && norm(r.name) === norm(x.name))) fail(`Роль «${x.name}» уже есть`, { code: 'fields', fields: { name: 'Уже есть' } });
      if (!was && Object.values(all).filter(r => r.base).length >= 20) fail('Своих ролей может быть не больше двадцати');
    }
    const same = std && !Object.keys(x.can).length && !Object.keys(x.see).length && !Object.keys(x.reports).length && !x.own; if (same) delete all[id]; else all[id] = x;
    e.patch('org', 'main', { rights: all }, { user }); return { role: id, rights: e.org.rights };
  },
  /** Удалить свою роль; стандартной — вернуть обычные права. */
  rightdel({ role } = {}, user) {
    admin(user); const e = this.eng, all = { ...(e.org?.rights || {}) }; if (!Object.hasOwn(all, role)) return { rights: all };
    if (!stdRole(role)) { const who = e.list('user', u => u.role === role); if (who.length) fail(`Эту роль ещё носят: ${who.map(u => u.name).slice(0, 5).join(', ')}. Сначала дайте другую.`); }
    delete all[role]; e.patch('org', 'main', { rights: all }, { user }); return { rights: e.org.rights };
  },
};
