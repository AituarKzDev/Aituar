// Обсуждение, файлы и уведомления: прикрепляются к любой записи, доступ — такой же, как к самой записи.
import { fail, cmp, money, fdate } from './util.js';
import { KINDS, docTitle, titleOf, optLabel } from './schema.js';
import { can, closed, isBoss, baseOf } from './rights.js';

export const FILE_MAX = 25e6;
const key = (kind, id) => kind + ':' + id;
export const parent = x => { const i = x.of.indexOf(':'); return { kind: x.of.slice(0, i), id: x.of.slice(i + 1) }; };
export const canTalk = user => !!user && baseOf(user) !== 'viewer';
const parentTitle = (e, p) => { const o = e.get(p.kind, p.id); return o ? (KINDS[p.kind].type === 'doc' && !KINDS[p.kind].title ? docTitle(p.kind, o) : titleOf(p.kind, o)) : 'Запись удалена'; };

/** Сообщения и файлы записи по порядку. */
export function talkOf(e, kind, id) {
  const r = { notes: [], files: [] };
  for (const k of e.talk.get(key(kind, id)) || []) { const [kk, ii] = k.split(':'), o = e.data[kk].get(ii); if (o && !o._del) r[kk === 'note' ? 'notes' : 'files'].push(o); }
  r.notes.sort((a, b) => cmp(a._at, b._at)); r.files.sort((a, b) => cmp(a._at, b._at)); return r;
}
export const talkCount = (e, kind, id, user) => { const t = talkOf(e, kind, id); return { n: t.notes.length, f: t.files.length, un: t.notes.filter(x => unreadBy(x, user)).length }; };
const unreadBy = (x, user) => !!user && x.to?.includes(user.id) && !x.seen?.includes(user.id);

/** Кто причастен к записи: автор, менеджер, исполнитель и все, кто уже писал в обсуждении. */
function involved(e, kind, o) {
  const s = new Set([o._by, o.manager, o.who, o.resp]); for (const x of talkOf(e, kind, o.id).notes) if (!x.auto) s.add(x._by);
  if (o.partner && ['order', 'shipment', 'contract', 'deal', 'claim'].includes(kind)) s.add(e.get('partner', o.partner)?.manager); if (o.order) s.add(e.get('order', o.order)?.manager); return s;
}
const readers = (e, kind, o, ids, but) => [...new Set(ids)].filter(id => { const u = id && id !== but && e.get('user', id); return u && !u.off && !u._del && can(u, kind) && !closed(u, kind, o, e); });

/** Записать сообщение. auto — программа сообщает о событии сама. */
export function tell(e, kind, o, text, { user, to = [], at = [], auto = false } = {}) {
  const who = readers(e, kind, o, auto ? to : [...to, ...at, ...involved(e, kind, o)], user?.id);
  if (auto && !who.length) return null;
  return e.save('note', { of: key(kind, o.id), text, to: who, at: readers(e, kind, o, at, null), seen: [], auto }, { user, trusted: true, action: 'note' });
}
/** Всем руководителям: согласовать, решить. */
export const bosses = e => e.list('user', u => !u.off && isBoss(u)).map(u => u.id);

const show = (e, x, user) => ({ id: x.id, text: x.text, by: x._by, name: e.name('user', x._by) || 'Программа', at: x._at, auto: !!x.auto, to: (x.at || []).map(id => e.name('user', id)), mine: x._by === user.id && !x.auto, fresh: unreadBy(x, user) });
const file = (e, x, user) => ({ id: x.id, name: x.name, size: x.size, mime: x.mime, by: e.name('user', x._by), at: x._at, mine: x._by === user.id || isBoss(user) });

export const TALK_API = {
  talk({ kind, id }, user, need) {
    need(user, kind); const e = this.eng, o = e.get(kind, id); if (!o) fail('Запись не найдена'); const t = talkOf(e, kind, id), notes = t.notes.map(x => show(e, x, user));
    for (const x of t.notes) if (unreadBy(x, user)) e.quiet('note', x.id, { seen: [...(x.seen || []), user.id] });
    return { notes, files: t.files.map(x => file(e, x, user)), can: canTalk(user), people: e.list('user', u => !u.off && u.id !== user.id && can(u, kind) && !closed(u, kind, o, e)).map(u => ({ id: u.id, name: u.name })) };
  },
  say({ kind, id, text, at }, user, need) {
    need(user, kind); const e = this.eng, o = e.get(kind, id); if (!o) fail('Запись не найдена'); if (!canTalk(user)) fail('Писать могут все, кроме роли «Только просмотр»', { code: 'rights' });
    text = String(text || '').trim(); if (!text) fail('Напишите сообщение'); if (text.length > 4000) fail('Слишком длинно: не больше 4000 знаков');
    tell(e, kind, o, text, { user, at: Array.isArray(at) ? at.map(String).slice(0, 30) : [] }); return TALK_API.talk.call(this, { kind, id }, user, need);
  },
  /** Сведения о файле; само содержимое сервер кладёт в папку data/files. */
  attach({ kind, id, name, size, mime, fid }, user, need) {
    need(user, kind); const e = this.eng, o = e.get(kind, id); if (!o) fail('Запись не найдена'); if (!canTalk(user)) fail('Прикреплять файлы могут все, кроме роли «Только просмотр»', { code: 'rights' });
    if (!/^[\w-]{8,40}$/.test(fid || '') || e.get('file', fid)) fail('Файл не загружен'); if (!(size > 0)) fail('Файл пустой'); if (size > FILE_MAX) fail(`Файл больше ${FILE_MAX / 1e6} МБ`);
    name = String(name || '').replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').replace(/ (\.\w+)$/, '$1').trim().slice(-120) || 'файл'; if (talkOf(e, kind, id).files.length >= 200) fail('К одной записи — не больше 200 файлов');
    return file(e, e.save('file', { id: fid, of: key(kind, id), name, size: Math.round(size), mime: /^[\w.+-]+\/[\w.+-]+$/.test(mime || '') ? mime : null }, { user, trusted: true, action: 'file' }), user);
  },
  detach({ id }, user) { const e = this.eng, x = e.get('file', id); if (!x || x._del) fail('Файл не найден'); if (x._by !== user.id && !isBoss(user)) fail('Удалить файл может тот, кто его прикрепил, или руководитель', { code: 'rights' }); e.remove('file', id, { user, action: 'unfile' }); return { ok: true }; },
  unsay({ id }, user) { const e = this.eng, x = e.get('note', id); if (!x || x._del) fail('Сообщение не найдено'); if ((x._by !== user.id || x.auto) && !isBoss(user)) fail('Удалить можно только своё сообщение', { code: 'rights' }); e.remove('note', id, { user, action: 'unnote' }); return { ok: true }; },
  /** Колокольчик: непрочитанное, адресованное этому человеку. */
  bell(p, user) {
    const e = this.eng, rows = []; for (const x of e.data.note.values()) if (!x._del && unreadBy(x, user)) { const of = parent(x); if (e.get(of.kind, of.id) && can(user, of.kind) && !closed(user, of.kind, e.get(of.kind, of.id), e)) rows.push({ nid: x.id, ...of, title: parentTitle(e, of), text: x.text.slice(0, 240), by: x.auto ? '' : e.name('user', x._by), at: x._at }); }
    rows.sort((a, b) => cmp(b.at, a.at)); return { n: rows.length, rows: rows.slice(0, 40) };
  },
  seen({ id }, user) { const e = this.eng; for (const x of id ? [e.get('note', id)] : [...e.data.note.values()]) if (x && unreadBy(x, user)) e.quiet('note', x.id, { seen: [...(x.seen || []), user.id] }); return { ok: true }; },
};

// ————— события, о которых программа сообщает сама —————
export const EVENTS = {
  task(e, o, prev, user) { if (o.who && o.who !== user?.id && prev?.who !== o.who && !o.done) tell(e, 'task', o, 'Вам поручена задача: ' + o.title + (o.due ? `, срок ${fdate(o.due)}` : ''), { user, to: [o.who], auto: true }); },
  /** Новая жалоба: тому, кому поручили, а если никому — производству и руководителям. */
  claim(e, o, prev, user) {
    if (!['new', 'check', 'agree'].includes(o.state) || (prev && (!o.who || prev.who === o.who)) || (o.who && o.who === user?.id)) return;
    const to = o.who ? [o.who] : e.list('user', u => !u.off && ['production', 'director'].includes(baseOf(u))).map(u => u.id);
    tell(e, 'claim', o, `Рекламация ${o.no}, ${e.name('partner', o.partner)}: ${optLabel(KINDS.claim.fields.what, o.what).toLowerCase()}${o.due ? `. Ответить до ${fdate(o.due)}` : ''}`, { user, to, auto: true });
  },
  payout(e, o, prev, user) { if (o.state === 'req' && prev?.state !== 'req' && !isBoss(user)) tell(e, 'payout', o, `Согласуйте платёж ${money(o.sum)}: ${e.name('partner', o.partner) || e.name('employee', o.employee) || o.purpose || e.name('article', o.article)}`, { user, to: bosses(e), auto: true }); },
};
