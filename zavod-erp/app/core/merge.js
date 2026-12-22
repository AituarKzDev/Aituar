// Объединение дублей: все документы переходят на главную карточку, лишняя помечается удалённой.
import { fail, nowISO, cmp, digits, norm, r2 } from './util.js';
import { KINDS, titleOf } from './schema.js';
import { isBoss } from './rights.js';

/** Что можно объединять и какие поля обязаны совпадать, чтобы учёт не исказился. */
const OK = { partner: [], contract: ['partner', 'side'], vehicle: [], employee: ['dept'], item: ['type', 'unit', 'grade'], article: ['acc'] };
export const MERGE = Object.keys(OK);

function plan(e, kind, from, to) {
  const list = [], F = Object.entries(KINDS).map(([k, K]) => [k, Object.entries(K.fields).filter(([, f]) => f.t === 'r' && f.ref === kind).map(x => x[0]), Object.entries(K.tables).map(([t, T]) => [t, Object.entries(T.cols).filter(([, f]) => f.t === 'r' && f.ref === kind).map(x => x[0])]).filter(x => x[1].length)]).filter(([, f, t]) => f.length || t.length);
  for (const [k, fs, ts] of F) for (const o of e.data[k].values()) {
    if (k === kind && o.id === from) continue; let n = null; const edit = () => n ||= structuredClone(o);
    for (const f of fs) if (o[f] === from) edit()[f] = k === kind && o.id === to ? null : to;
    for (const [t, cs] of ts) (o[t] || []).forEach((row, i) => { for (const c of cs) if (row[c] === from) edit()[t][i][c] = to; });
    if (n) list.push([k, o, n]);
  }
  for (const k of ['note', 'file']) for (const o of e.data[k].values()) if (o.of === kind + ':' + from) list.push([k, o, { ...structuredClone(o), of: kind + ':' + to }]);
  return list;
}

export function merge(e, kind, from, to, { user, force } = {}) {
  if (!OK[kind]) fail('Этот справочник объединять нельзя'); if (from === to) fail('Выберите две разные карточки');
  const a = e._need(kind, from), b = e._need(kind, to), K = KINDS[kind]; if (a._del || b._del) fail('Одна из карточек уже помечена на удаление');
  for (const f of OK[kind]) if ((a[f] ?? null) !== (b[f] ?? null)) fail(`Нельзя объединить: у карточек разное поле «${K.fields[f].label}»`);
  if (kind === 'partner' && a.bin && b.bin && digits(a.bin) !== digits(b.bin) && !force) fail(`БИН разные: ${a.bin} и ${b.bin}. Обычно это две разные компании, даже если хозяин один. Для них есть поле «Группа компаний». Всё равно объединить?`, { canForce: true });
  const list = plan(e, kind, from, to), lock = e.org?.lock;
  if (kind !== 'partner' && lock && !isBoss(user) && list.some(([, o]) => o.posted && o.date < lock)) fail('Есть документы в закрытом периоде. Объединить может директор или администратор.', { code: 'lock' });
  // чего не хватает в главной карточке — берём из лишней
  const main = structuredClone(b); let took = [];
  for (const [f, F] of Object.entries(K.fields)) if (!F.ro && F.t !== 'b' && f !== 'head' && (main[f] == null || main[f] === '') && a[f] != null && a[f] !== '') { main[f] = a[f]; took.push(F.label); }
  if (kind === 'partner') { if (a.role !== b.role && a.role !== 'other') main.role = b.role === 'other' ? a.role : 'both'; if (a.stop) { main.stop = true; main.stopWhy ||= a.stopWhy; } if (main.head === from || main.head === to) main.head = null; }
  for (const [t, T] of Object.entries(K.tables)) if (!T.ro && (kind === 'partner')) for (const row of a[t] || []) if (!(main[t] || []).some(x => norm(x.name) === norm(row.name))) (main[t] ||= []).push(row);
  const at = nowISO(), by = user?.id || null, stamp = (o, p) => Object.freeze({ ...o, rev: p.rev + 1, _upd: at, _updBy: by });
  const all = list.filter(([k, o]) => !(k === kind && o.id === to)).map(([k, p, o]) => [k, p, stamp(o, p)]); all.push([kind, b, stamp(main, b)], [kind, a, stamp({ ...structuredClone(a), _del: true }, a)]);
  const audit = all.map(([k, p, o]) => e._audit(k, o, p, 'merge', { user })), back = [];
  e.ledger.touch('0000-00-00');
  try { for (const [k, p, o] of all) { e._put(k, o, p); back.push([k, p, o]); } e.store?.save(all.map(([k, , o]) => [k, o]), audit); }
  catch (err) { for (const [k, p, o] of back.reverse()) e._put(k, p, o); e.ledger.touch('0000-00-00'); throw err; }
  e.onChange?.({ kind: '*', action: 'merge', by }); return { docs: list.length, took, name: titleOf(kind, main) };
}

/** Страница «Объединение дублей»: группы похожих карточек с тем, что поможет выбрать главную. */
export function dupeCards(e, groups) {
  return groups.map(g => ({ why: g.why, list: g.list.map(p => { const s = e.settle(p.id), docs = e.linked('partner', p.id); return { id: p.id, name: p.name, bin: p.bin || '', phone: p.phone || '', role: p.role, form: p.form, docs: docs.length, last: docs.reduce((m, x) => x.o.date > m ? x.o.date : m, ''), debt: s.debt, adv: r2(s.adv), manager: e.name('user', p.manager) }; }).sort((a, b) => b.docs - a.docs || cmp(b.bin, a.bin)) }));
}
