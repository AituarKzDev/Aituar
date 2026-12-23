// Ядро: хранит объекты в памяти, проверяет их, проводит документы и пишет историю.
// Работает и на сервере (данные в SQLite), и прямо в браузере (демо).
import { uid, nowISO, today, parseNum, parseDate, isDate, rnd, r2, r3, clone, fail, UserError, monthOf, fdate, fdt, money, fmt, norm, orgKey, digits, phoneKey, binOk, addDays, sum } from './util.js';
import { KINDS, DOCS, LOOKUPS, titleOf, docTitle, optLabel, itemAcc } from './schema.js';
import { calc, defaults, vatOn, listPrice } from './rules.js';
import { Ledger, settle, owes } from './ledger.js';
import { isBoss, applyRights } from './rights.js';
import { yearBefore } from './pay.js';
import { lineName } from './budget.js';

const INDEXED = new Set([...DOCS, 'partner', 'contract', 'employee', 'equipment', 'vehicle']);
const SYS = ['id', 'rev', '_at', '_by', '_upd', '_updBy', '_del', 'posted'];
const LEDGER_CATS = new Set(['item', 'recipe', 'asset', 'account', 'article', 'employee', 'org', 'contract', 'partner']);

/** Платят больше или не тому, чем согласовали. */
const payChanged = (o, p) => o.sum > p.sum + 0.009 || ['partner', 'employee', 'article'].some(f => (o[f] || null) !== (p[f] || null)) || JSON.stringify((o.staff || []).map(x => [x.employee, x.sum])) !== JSON.stringify((p.staff || []).map(x => [x.employee, x.sum]));
export class Engine {
  constructor(store = null) {
    this.store = store;
    this.data = {}; for (const k of Object.keys(KINDS)) this.data[k] = new Map();
    this.back = new Map();     // 'вид:id' → Set('вид:id') — кто ссылается
    this.talk = new Map();     // 'вид:id' → Set('note:id' | 'file:id') — обсуждение и файлы записи
    this.pm = new Map();       // месяц → Map(ключ → {kind, o}) проведённые документы
    this.seq = {};             // счётчики номеров
    this.version = 1; this.cache = new Map();
    this.ledger = new Ledger(this);
    this.bulk = false; this.txn = null;
    this.onChange = null; applyRights();
  }

  // ————— чтение —————
  get(kind, id) { return id ? this.data[kind]?.get(id) : undefined; }
  all(kind) { return this.data[kind].values(); }
  list(kind, f) { const r = []; for (const o of this.data[kind].values()) if (!o._del && (!f || f(o))) r.push(o); return r; }
  get org() { return this.data.org.get('main'); }
  memo(key, fn) { const c = this.cache.get(key); if (c && c.v === this.version) return c.r; const r = fn(); this.cache.set(key, { v: this.version, r }); return r; }
  get prices() { return this.memo('prices', () => this.list('price').sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : a._at < b._at ? 1 : -1)); }
  get recipes() { return this.memo('recipes', () => this.list('recipe')); }
  article(acc) { return this.memo('art' + acc, () => this.list('article', a => a.acc === acc && !a.off)[0]?.id || null); }
  vatNow(date) { return vatOn(this.org, date || today()); }
  postedMonths() { return this.pm; }
  openingDate() { return this.memo('opdate', () => { let d = null; for (const o of this.data.opening.values()) if (o.posted && !o._del && (!d || o.date < d)) d = o.date; return d; }); }
  isFirstOpening(o) { const d = this.openingDate(); let f = null; for (const x of this.data.opening.values()) if (x.posted && !x._del && x.date === d && (!f || x._at < f._at)) f = x; return f?.id === o.id; }
  linked(kind, id, only) {
    const s = this.back.get(kind + ':' + id), r = [];
    if (s) for (const k of s) { const [kk, ii] = k.split(':'); if (only && kk !== only) continue; const o = this.data[kk].get(ii); if (o && !o._del) r.push(only ? o : { kind: kk, o }); }
    return r;
  }
  settle(partner, asOf) { return this.memo('st' + partner + (asOf || ''), () => settle(this.ledger, this, partner, asOf)); }
  owe(partner) { return this.memo('owes', () => owes(this.ledger, this)).get(partner) || { lots: [], debt: 0, over: 0, oldest: null, adv: 0 }; }
  name(kind, id) { const o = this.get(kind, id); return o ? titleOf(kind, o) : ''; }

  // ————— индексы —————
  _refs(kind, o) {
    const K = KINDS[kind], s = new Set();
    const one = (F, v) => { if (F.t === 'r' && v && INDEXED.has(F.ref)) s.add(F.ref + ':' + v); };
    for (const [k, F] of Object.entries(K.fields)) one(F, o[k]);
    for (const [t, T] of Object.entries(K.tables)) for (const [k, F] of Object.entries(T.cols)) if (F.t === 'r' && INDEXED.has(F.ref)) for (const row of o[t] || []) one(F, row[k]);
    return s;
  }
  _put(kind, o, prev = this.data[kind].get(o.id)) {
    const key = kind + ':' + o.id;
    if (KINDS[kind].sys) { if (prev && prev.of !== o.of) this.talk.get(prev.of)?.delete(key); let s = this.talk.get(o.of); if (!s) this.talk.set(o.of, s = new Set()); s.add(key); this.data[kind].set(o.id, o); return; }
    if (prev) { for (const r of this._refs(kind, prev)) this.back.get(r)?.delete(key); if (prev.posted) this.pm.get(monthOf(prev.date))?.delete(key); }
    this.data[kind].set(o.id, o); if (kind === 'org') applyRights(o.rights);
    for (const r of this._refs(kind, o)) { let s = this.back.get(r); if (!s) this.back.set(r, s = new Set()); s.add(key); }
    if (o.posted && !o._del) { const m = monthOf(o.date); let p = this.pm.get(m); if (!p) this.pm.set(m, p = new Map()); p.set(key, { kind, o }); }
    if (o.no) { const n = Number(String(o.no).split('-').pop()); if (n > (this.seq[kind] || 0)) this.seq[kind] = n; }
    this.version++;
  }
  _drop(kind, id) {
    const o = this.data[kind].get(id), key = kind + ':' + id; if (!o) return;
    if (KINDS[kind].sys) { this.talk.get(o.of)?.delete(key); this.data[kind].delete(id); return; }
    for (const r of this._refs(kind, o)) this.back.get(r)?.delete(key);
    if (o.posted) this.pm.get(monthOf(o.date))?.delete(key);
    this.data[kind].delete(id); this.version++; if (kind === 'org') applyRights();
  }
  /** Загрузка готовых объектов из базы. */
  load(rows, over) {
    // ведомости прошлых версий считались одной ставкой — так и остаются
    for (const { kind, obj } of rows) if (this.data[kind]) this._put(kind, kind === 'salary' && !obj.mode ? { ...obj, mode: 'flat' } : obj, over ? undefined : null);
    this.ledger.touch('0000-00-00');
  }
  nextNo(kind) { const n = (this.seq[kind] || 0) + 1; this.seq[kind] = n; return `${KINDS[kind].prefix}-${String(n).padStart(5, '0')}`; }

  // ————— проверка полей —————
  _val(F, v, where, bad, trusted) {
    const err = m => { bad.push([where, `${F.label}: ${m}`]); return null; };
    if (v === undefined || v === null || v === '') return F.t === 'b' ? false : null;
    switch (F.t) {
      case 's': case 'ph': { const s = String(v).replace(/[\u0000-\u001f]+/g, ' ').trim(); if (F.max && s.length > F.max) return err(`не длиннее ${F.max} знаков`); return s.slice(0, 500) || null; }
      case 'tx': return String(v).replace(/\r/g, '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 5000) || null;
      case 'n': case 'm': case 'i': case 'p': {
        const x = parseNum(v); if (x == null) return err('нужно число');
        if (x < 0 && !F.ro) return err('не может быть меньше нуля');
        if (Math.abs(x) > 1e13) return err('слишком большое число');
        return F.t === 'i' ? Math.round(x) : F.t === 'n' ? rnd(x, F.dec ?? 3) : r2(x);
      }
      case 'd': { const d = isDate(v) ? v : parseDate(v); if (!d || d < '1950-01-01' || d > '2100-01-01') return err('нужна дата'); return d; }
      case 'dt': { const m = String(v).match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/); return m && isDate(m[1]) ? `${m[1]}T${m[2]}` : err('нужны дата и время'); }
      case 'tm': return /^([01]?\d|2[0-3]):[0-5]\d$/.test(v) ? String(v).padStart(5, '0') : err('нужно время, например 14:30');
      case 'b': return v === true || v === 'true' || v === 1 || v === '1';
      case 'e': return F.opts.some(x => x[0] === String(v)) ? String(v) : trusted ? null : err('нет такого варианта');
      case 'r': return this.data[F.ref].has(String(v)) ? String(v) : trusted ? null : err('запись не найдена');
      case 'img': return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(v) && v.length <= 700000 ? v : err('нужна картинка PNG или JPG до 500 КБ');
      case 'j': return v;
      default: return null;
    }
  }
  extra(kind) { return this.org?.extra?.[kind] || []; }

  clean(kind, raw, prev, { trusted } = {}) {
    const K = KINDS[kind], o = {}, bad = [];
    const def = defaults(kind, this);
    for (const [k, F] of Object.entries(K.fields)) {
      if (k === 'no') { o.no = trusted && raw.no ? String(raw.no) : (K.type === 'doc' ? prev?.no : raw.no != null ? String(raw.no).trim().slice(0, 60) : null) ?? null; continue; }
      let v = raw[k];
      if (F.ro && !trusted) v = prev ? prev[k] : (F.t === 'r' ? raw[k] : def[k]) ?? null;
      else if (v === undefined) v = prev && prev[k] !== undefined ? prev[k] : def[k];
      o[k] = this._val(F, v, k, bad, trusted);
    }
    for (const x of this.extra(kind)) o[x.key] = this._val(x, raw[x.key] === undefined ? prev?.[x.key] : raw[x.key], x.key, bad, trusted);
    for (const [t, T] of Object.entries(K.tables)) {
      const src = T.ro && !trusted ? prev?.[t] : raw[t] === undefined ? prev?.[t] : raw[t];
      const rows = [];
      if (Array.isArray(src)) for (const [i, row] of src.slice(0, 5000).entries()) {
        if (!row || typeof row !== 'object') continue;
        const cols = Object.entries(T.cols);
        const empty = cols.every(([k, F]) => F.ro || F.t === 'b' || row[k] == null || row[k] === '' || (F.t !== 's' && F.t !== 'tx' && F.t !== 'r' && F.t !== 'e' && Number(row[k]) === 0));
        if (empty) continue;
        const x = {};
        for (const [k, F] of cols) { x[k] = this._val(F, row[k], `${t}.${i}.${k}`, bad, trusted); if (F.req && x[k] == null && !trusted) bad.push([`${t}.${i}.${k}`, `${T.label}, строка ${i + 1}: ${F.label.toLowerCase()}`]); }
        rows.push(x);
      }
      o[t] = rows;
    }
    if (!trusted) {
      const miss = [];
      for (const [k, F] of Object.entries(K.fields)) if (F.req && !F.ro && (o[k] == null || o[k] === '') && (!F.show || F.show(o))) { miss.push(F.label.toLowerCase()); bad.push([k, null]); }
      const msgs = bad.map(x => x[1]).filter(Boolean);
      if (miss.length) msgs.unshift('Заполните: ' + miss.join(', '));
      if (msgs.length) fail(msgs.slice(0, 4).join('. ') + (msgs.length > 4 ? ` и ещё ${msgs.length - 4}` : ''), { code: 'fields', fields: Object.fromEntries(bad.map(x => [x[0], x[1] || 'Заполните'])) });
    }
    return o;
  }

  // ————— запись —————
  /**
   * Записать объект. opts: user, post (провести), rev (какую версию правили), force (да, я понимаю), trusted (служебная загрузка).
   */
  save(kind, raw, opts = {}) {
    if (kind !== 'shipment' || opts.trusted || this.bulk) return this._save(kind, raw, opts);
    return this.atomic(() => { const was = raw.id ? this.get(kind, raw.id) : null, o = this._save(kind, raw, opts); this._orderState(o, was, opts.user); return this.get(kind, o.id); });
  }
  /** Заказ отгружен целиком — закрывается сам. Отгрузку отменили или уменьшили — возвращается в работу. */
  _orderState(o, was, user) {
    const less = !!was?.posted && (!o.posted || o.vol < was.vol || o.order !== was.order);
    for (const id of new Set([o.order, was?.order])) {
      const z = this.get('order', id); if (!z || z._del || !z.lines.length) continue;
      const got = this.shipped(id).qty, need = new Map(); for (const l of z.lines) need.set(l.item, (need.get(l.item) || 0) + l.qty);
      const full = [...need].every(([k, q]) => (got.get(k) || 0) > q - 0.0005);
      if (full && z.state === 'work' && o.posted) this.patch('order', id, { state: 'done' }, { user, action: 'state' });
      else if (!full && z.state === 'done' && less) this.patch('order', id, { state: 'work' }, { user, action: 'state' });
    }
  }
  _save(kind, raw, opts = {}) {
    const K = KINDS[kind]; if (!K) fail('Неизвестный вид данных');
    const { user, trusted } = opts;
    if (K.single) raw = { ...raw, id: K.single };
    const prev = raw.id ? this.get(kind, raw.id) : null;
    if (raw.id && !prev && !K.single && !trusted) fail('Запись не найдена — возможно, её удалили');
    if (prev && opts.rev != null && prev.rev !== opts.rev) fail(`Пока вы правили, запись изменил ${this.name('user', prev._updBy) || 'другой пользователь'} (${fdt(prev._upd)}). Обновите карточку и повторите.`, { code: 'conflict' });
    if (prev?._del) fail('Запись помечена на удаление. Сначала снимите пометку.');
    const o = this.clean(kind, raw, prev, opts);
    o.id = prev?.id || raw.id || uid();
    o.rev = (prev?.rev || 0) + 1;
    o._at = prev?._at || (trusted && raw._at) || nowISO(); o._by = prev?._by || (trusted && raw._by) || user?.id || null;
    o._upd = trusted && raw._at ? raw._at : nowISO(); o._updBy = user?.id || (trusted && raw._by) || null;
    if (K.posts) o.posted = opts.post ?? (trusted ? !!raw.posted : prev?.posted) ?? false;
    calc(kind, o, this);
    this._server(kind, o, prev, opts);
    if (!trusted) this._check(kind, o, prev, opts);
    if (K.type === 'doc' && !o.no) o.no = this.nextNo(kind);
    if (K.postState) {
      const sf = K.stateField, done = K.postStates || [K.postState];
      if (o.posted && !done.includes(o[sf])) o[sf] = K.postState;
      if (!o.posted && done.includes(o[sf])) o[sf] = K.unpostState;
    }
    return this._commit(kind, o, prev, opts, opts.action || (!prev ? 'create' : o.posted && !prev.posted ? 'post' : !o.posted && prev.posted ? 'unpost' : 'edit'));
  }
  post(kind, id, opts = {}) { const o = this._need(kind, id); return this.save(kind, clone(o), { ...opts, post: true, rev: opts.rev ?? o.rev }); }
  unpost(kind, id, opts = {}) { const o = this._need(kind, id); if (!o.posted) return o; return this.save(kind, clone(o), { ...opts, post: false, rev: opts.rev ?? o.rev }); }
  _need(kind, id) { const o = this.get(kind, id); if (!o) fail('Запись не найдена'); return o; }
  /** Изменить служебные поля (состояние, согласование) без открытия карточки. */
  patch(kind, id, patch, opts = {}) {
    const prev = this._need(kind, id); if (prev._del) fail('Запись помечена на удаление');
    const o = { ...clone(prev), ...patch, rev: prev.rev + 1, _upd: nowISO(), _updBy: opts.user?.id || null };
    return this._commit(kind, o, prev, opts, opts.action || 'edit');
  }
  /** Служебная отметка без записи в журнал и без новой версии: «прочитано». */
  quiet(kind, id, patch) { const prev = this._need(kind, id), o = Object.freeze({ ...prev, ...patch }); this._put(kind, o, prev); this.store?.save([[kind, o]], []); return o; }
  remove(kind, id, opts = {}) {
    if (kind !== 'shipment') return this._remove(kind, id, opts);
    return this.atomic(() => { const was = this._need(kind, id), o = this._remove(kind, id, opts); this._orderState(o, was, opts.user); return o; });
  }
  _remove(kind, id, opts = {}) {
    const prev = this._need(kind, id); if (prev._del) return prev;
    if (KINDS[kind].single) fail('Настройки удалить нельзя');
    const uses = this.usedIn(kind, id);
    if (uses.length) fail(`Нельзя удалить: используется в ${uses.slice(0, 3).map(x => docTitle(x.kind, x.o)).join(', ')}${uses.length > 3 ? ` и ещё ${uses.length - 3}` : ''}`, { code: 'used' });
    if (kind === 'user') this._lastAdmin(id, null);
    this._lock(kind, prev, null, opts);
    const o = { ...clone(prev), _del: true, rev: prev.rev + 1, _upd: nowISO(), _updBy: opts.user?.id || null };
    if (o.posted) { o.posted = false; const sf = KINDS[kind].stateField; if (sf) o[sf] = KINDS[kind].unpostState; }
    return this._commit(kind, o, prev, opts, opts.action || 'delete');
  }
  restore(kind, id, opts = {}) {
    const prev = this._need(kind, id); if (!prev._del) return prev;
    const o = { ...clone(prev), _del: false, rev: prev.rev + 1, _upd: nowISO(), _updBy: opts.user?.id || null };
    return this._commit(kind, o, prev, opts, 'restore');
  }
  /** Где используется запись (без помеченных на удаление). */
  usedIn(kind, id) {
    if (INDEXED.has(kind)) return this.linked(kind, id).filter(x => !(x.kind === kind && x.o.id === id));
    const r = [];
    for (const [k, K] of Object.entries(KINDS)) {
      const F = Object.entries(K.fields).filter(([, f]) => f.t === 'r' && f.ref === kind).map(x => x[0]);
      const T = Object.entries(K.tables).map(([t, T]) => [t, Object.entries(T.cols).filter(([, f]) => f.t === 'r' && f.ref === kind).map(x => x[0])]).filter(x => x[1].length);
      if (!F.length && !T.length) continue;
      for (const o of this.data[k].values()) if (!o._del && o.id !== id && (F.some(f => o[f] === id) || T.some(([t, c]) => (o[t] || []).some(row => c.some(f => row[f] === id))))) { r.push({ kind: k, o }); if (r.length > 50) return r; }
    }
    return r;
  }

  _commit(kind, o, prev, opts, action) {
    const K = KINDS[kind];
    Object.freeze(o);
    const affects = (K.posts && (o.posted || prev?.posted)) || (LEDGER_CATS.has(kind) && this.pm.size > 0 && this._ledgerCat(kind, o, prev));
    const from = !affects ? null : K.type === 'cat' || kind === 'opening' ? '0000-00-00' : [prev?.posted ? prev.date : null, o.posted ? o.date : null].filter(Boolean).sort()[0];
    if (this.bulk) { this._put(kind, o, prev); this.bulk.push([kind, o]); if (from) this.ledger.touch(from); return o; }
    const strict = affects && K.posts && !this.org?.neg && !opts.trusted;
    let was = null;
    if (strict) { this.ledger.ensure(); was = new Set(this.ledger.neg.map(x => x.k)); }
    const undo = () => { if (prev) this._put(kind, prev, o); else this._drop(kind, o.id); if (from) this.ledger.touch(from); };
    this._put(kind, o, prev);
    if (from) this.ledger.touch(from);
    try {
      if (strict) {
        this.ledger.ensure();
        const fresh = this.ledger.neg.filter(x => !was.has(x.k) && x.item !== this.org?.pal);
        if (fresh.length) {
          const mine = fresh.filter(x => x.id === o.id), list = (mine.length ? mine : fresh).slice(0, 3);
          const txt = list.map(x => { const it = this.get('item', x.item); return `${it?.name}: на складе «${this.name('warehouse', x.wh)}» ${fmt(Math.max(0, r3(x.left + x.need)), 3)} ${it?.unit}, нужно ${fmt(x.need, 3)}`; }).join('; ');
          fail(mine.length ? `Не хватает товара. ${txt}.` : `Так склад уйдёт в минус в другом документе (${docTitle(list[0].kind, this.get(list[0].kind, list[0].id))}). ${txt}.`, { code: 'stock' });
        }
      }
      if (!this.txn) this.store?.save([[kind, o]], this._audit(kind, o, prev, action, opts));
    } catch (e) { undo(); throw e; }
    const c = { kind, id: o.id, action, by: opts.user?.id || null, title: docTitle(kind, o), ...(K.sys ? { of: o.of, ...(kind === 'note' && action === 'note' ? { to: o.to } : {}) } : {}) };
    if (this.txn) this.txn.push({ o, undo, c, a: this._audit(kind, o, prev, action, opts) }); else this.onChange?.(c);
    return o;
  }
  /** Несколько записей как одно целое: либо сохранятся все, либо не останется ни одной. */
  atomic(fn) {
    if (this.txn) return fn();
    const t = this.txn = [], seq = { ...this.seq }; let r;
    try { r = fn(); this.store?.save(t.map(x => [x.c.kind, x.o]), t.map(x => x.a)); }
    catch (e) { for (const x of t.reverse()) x.undo(); this.seq = seq; throw e; }
    finally { this.txn = null; }
    for (const x of t) this.onChange?.(x.c);
    return r;
  }
  _ledgerCat(kind, o, prev) {
    const same = (...f) => prev && f.every(k => JSON.stringify(o[k]) === JSON.stringify(prev[k]));
    if (!prev) return kind === 'asset';
    return !({ item: () => same('type', 'pair', '_del'), recipe: () => true, asset: () => false, account: () => same('type'), article: () => same('acc'), employee: () => same('dept'), org: () => same('raw', 'pal', 'vat'), contract: () => true, partner: () => true }[kind]());
  }
  /** Массовая загрузка: проверки и история не пишутся построчно, всё сохраняется разом. */
  batch(fn, note, user) {
    this.bulk = [];
    let err = null;
    try { fn(); } catch (e) { err = e; }
    const list = this.bulk; this.bulk = false;
    // даже при ошибке сохраняем то, что уже записано в память, — иначе память и база разойдутся
    const last = new Map(); for (const [k, o] of list) last.set(k + ':' + o.id, [k, o]);
    if (last.size) {
      this.store?.save([...last.values()], { at: nowISO(), user: user?.id || null, action: 'bulk', kind: null, id: null, title: note || 'Массовая загрузка', diff: [{ f: 'Записей', a: '', b: String(last.size) }] });
      this.onChange?.({ kind: '*', action: 'bulk', by: user?.id || null });
    }
    if (err) throw err;
    return last.size;
  }

  // ————— история изменений —————
  show(F, v, long) {
    if (v == null || v === '') return '';
    switch (F.t) {
      case 'r': return this.name(F.ref, v) || '?';
      case 'e': return optLabel(F, v);
      case 'b': return v ? 'да' : 'нет';
      case 'm': return money(v); case 'n': return fmt(v, F.dec ?? 3); case 'i': return fmt(v); case 'p': return fmt(v, 2) + ' %';
      case 'd': return fdate(v); case 'dt': return fdt(v);
      case 'j': return '…'; case 'img': return `картинка, ${Math.max(1, Math.round(String(v).length * .75 / 1024))} КБ`;
      default: return String(v).slice(0, long ? 5000 : 200);
    }
  }
  /** Изменения в таблице документа построчно: что добавили, что убрали, какая цифра поменялась. */
  _rows(T, was, now) {
    const cols = Object.entries(T.cols).filter(([, F]) => !F.hide), main = cols.find(([, F]) => F.t === 'r' || F.t === 's')?.[0], q = cols.find(([k]) => ['qty', 'fact', 'sum', 'q1', 'p0', 'mas', 'days'].includes(k)), out = [];
    const index = rows => { const n = new Map(), r = new Map(); for (const x of rows || []) { const k = String(main ? x[main] ?? '' : ''), i = (n.get(k) || 0) + 1; n.set(k, i); r.set(k + '\u0000' + i, x); } return r; }, name = x => (T.ui === 'budget' ? lineName(this.list('article'), x.key) : main && this.show(T.cols[main], x[main])) || 'строка';
    const line = x => name(x) + (q && x[q[0]] != null ? ` — ${this.show(q[1], x[q[0]])}` : ''), m = q?.[1].mask ? { m: q[1].mask } : {}, a = index(was), b = index(now), gone = [...a].filter(([k]) => !b.has(k)).map(x => x[1]), fresh = [...b].filter(([k]) => !a.has(k)).map(x => x[1]);
    const short = list => list.slice(0, 12).map(line).join('; ') + (list.length > 12 ? ` и ещё ${list.length - 12}` : '');
    if (gone.length) out.push({ f: `${T.label}: убрано`, a: short(gone), b: '—', ...m }); if (fresh.length) out.push({ f: `${T.label}: добавлено`, a: '', b: short(fresh), ...m });
    for (const [k, x] of b) {
      const p = a.get(k); if (!p) continue; const by = new Map();
      for (const [c, F] of cols) if (JSON.stringify(x[c] ?? null) !== JSON.stringify(p[c] ?? null)) { const g = by.get(F.mask || '') || by.set(F.mask || '', []).get(F.mask || ''); g.push(T.ui === 'tabel' && c === 'm' ? this._marks(p.m, x.m) : [`${F.label} ${this.show(F, p[c]) || 'пусто'}`, `${F.label} ${this.show(F, x[c]) || 'пусто'}`]); }
      for (const [mask, g] of by) out.push({ f: name(x), a: g.map(v => v[0]).join(', '), b: g.map(v => v[1]).join(', '), ...(mask ? { m: mask } : {}) });
    }
    return out;
  }
  _marks(a, b) { const x = String(a || '').split(','), y = String(b || '').split(','), d = Array.from({ length: Math.max(x.length, y.length) }, (_, i) => i).filter(i => (x[i] || '') !== (y[i] || '')), f = v => d.slice(0, 10).map(i => `${i + 1}: ${v[i] || 'пусто'}`).join(' · ') + (d.length > 10 ? '…' : ''); return [f(x), f(y)]; }
  diff(kind, o, prev) {
    const K = KINDS[kind], r = [];
    if (!prev) return r;
    for (const [k, F] of [...Object.entries(K.fields), ...this.extra(kind).map(x => [x.key, x])]) if (!F.hide && JSON.stringify(o[k] ?? null) !== JSON.stringify(prev[k] ?? null)) F.diff ? r.push(...F.diff(o[k], prev[k])) : r.push({ f: F.label, a: this.show(F, prev[k]), b: this.show(F, o[k]), ...(F.mask ? { m: F.mask } : {}) });
    for (const [t, T] of Object.entries(K.tables)) if (JSON.stringify(o[t] || []) !== JSON.stringify(prev[t] || [])) r.push(...this._rows(T, prev[t], o[t]));
    return r.length > 60 ? [...r.slice(0, 60), { f: 'Ещё изменений', a: '', b: String(r.length - 60) }] : r;
  }
  _audit(kind, o, prev, action, opts) {
    // сообщения и файлы попадают в историю той записи, к которой относятся
    if (KINDS[kind].sys && action !== 'merge') { const i = o.of.indexOf(':'), pk = o.of.slice(0, i), pi = o.of.slice(i + 1); return { at: nowISO(), user: opts.user?.id || null, action, kind: pk, id: pi, title: docTitle(pk, this.get(pk, pi)), diff: [{ f: kind === 'file' ? 'Файл' : 'Сообщение', a: '', b: kind === 'file' ? o.name : String(o.text).slice(0, 200) }] }; }
    return { at: nowISO(), user: opts.user?.id || null, action, kind, id: o.id, title: docTitle(kind, o), diff: this.diff(kind, o, prev) };
  }

  // ————— серверные дополнения при записи —————
  _server(kind, o, prev, opts = {}) {
    if (kind === 'payout' && !opts.trusted) {
      // согласовали одно, а платят другое: такой платёж снова ждёт согласования
      const more = prev && payChanged(o, prev), boss = isBoss(opts.user);
      if (prev?.sent && !o.posted && (more || ['sum', 'account', 'purpose', 'knp', 'kbk', 'doc'].some(f => (o[f] ?? null) !== (prev[f] ?? null)))) o.sent = null;
      if (!o.posted && o.state === 'ok' && more && !boss) o.state = 'req'; if (!prev && boss && o.state === 'req') o.state = 'ok';
    }
    if (kind === 'batch' || kind === 'output') for (const x of o.lines) {
      const p = prev?.lines?.find(l => l.item === x.item && l.cost != null);
      if (p) x.cost = p.cost;
      else if (x.cost == null) { if (!this.bulk) this.ledger.ensure(); const c = this.ledger.normCost(x.item); x.cost = r2(kind === 'batch' ? c.mat : c.total); }
    }
    if (kind === 'salary' && o.mode !== 'flat') { for (const x of o.lines) Object.assign(x, yearBefore(this, o, x.employee)); calc(kind, o, this); }
    if (kind === 'inventory' && !this.bulk) { const at = this.stockAt(o.date, o.wh, { kind, id: o.id }); for (const x of o.lines) { x.book = r3(at.get(x.item) || 0); x.diff = x.fact == null ? null : r3(x.fact - x.book); } }
  }
  /** Остатки склада на конец дня: Map(товар → кол-во). */
  stockAt(date, wh, skip) {
    this.ledger.ensure();
    const m = new Map(), put = (a, q) => { if (a.item && (!wh || a.wh === wh)) m.set(a.item, r3((m.get(a.item) || 0) + q)); };
    for (const e of this.ledger.entries) {
      if (e.date > date) break;
      if (!e.q || (skip && e.kind === skip.kind && e.id === skip.id)) continue;
      if (e.dr === '1310' || e.dr === '1320' || e.dr === '1330') put(e.a, e.q);
      if (e.cr === '1310' || e.cr === '1320' || e.cr === '1330') put(e.b, -e.q);
    }
    return m;
  }

  // ————— проверки смысла —————
  _lock(kind, prev, o, opts) {
    const lock = this.org?.lock;
    if (!lock || !(KINDS[kind].posts || KINDS[kind].locks) || opts.user?.role === 'admin' || opts.trusted) return; const on = x => x && (x.posted || KINDS[kind].locks) && x.date < lock;
    if (on(prev) || on(o)) fail(`Период до ${fdate(lock)} закрыт. Изменить может только администратор.`, { code: 'lock' });
  }
  _lastAdmin(id, o) {
    if (o && o.role === 'admin' && !o.off) return;
    const left = this.list('user', u => u.id !== id && u.role === 'admin' && !u.off);
    const was = this.get('user', id);
    if (was?.role === 'admin' && !was.off && !left.length) fail('Это последний администратор — без него никто не сможет настраивать программу');
  }
  _check(kind, o, prev, opts) {
    const K = KINDS[kind], org = this.org;
    this._lock(kind, prev, o, opts);
    for (const [t, T] of Object.entries(K.tables)) if (T.req && !o[t].length && (o.posted || !K.posts)) fail(`Таблица «${T.label}» пустая — добавьте хотя бы одну строку`, { code: 'fields', fields: { [t]: 'Пусто' } });
    if (o.contract && o.partner && this.get('contract', o.contract)?.partner !== o.partner) fail('Договор принадлежит другому контрагенту', { code: 'fields', fields: { contract: 'Другой контрагент' } });
    if (['order', 'shipment', 'purchase', 'transfer', 'writeoff', 'return'].includes(kind)) for (const x of o.lines) if (!(x.qty > 0)) fail(`${this.name('item', x.item)}: укажите количество`);
    CHECK[kind]?.(o, prev, this, opts);
  }
  /** Похожие контрагенты: тот же БИН, телефон или название. */
  dupes(o) {
    const name = orgKey(o.name), ph = phoneKey(o.phone), bin = digits(o.bin), r = [];
    for (const p of this.all('partner')) {
      if (p._del || p.id === o.id) continue;
      const why = bin && digits(p.bin) === bin ? 'тот же БИН' : ph && phoneKey(p.phone) === ph ? 'тот же телефон' : name && name.length > 2 && orgKey(p.name) === name ? 'то же название' : null;
      if (why) r.push({ id: p.id, name: p.name, why, bin: p.bin });
    }
    return r.sort((a, b) => a.why === 'тот же БИН' ? -1 : 1);
  }

  /** Сколько по заказу отгружено: {qty: Map(товар→кол-во), vol, sum}. */
  shipped(orderId) {
    return this.memo('sh' + orderId, () => {
      const qty = new Map(); let vol = 0, s = 0, plan = 0;
      const o = this.get('order', orderId);
      for (const x of this.linked('order', orderId, 'shipment')) { if (!x.posted) { if (x.state !== 'cancel') plan = r3(plan + (x.vol || 0)); continue; } s = r2(s + x.pay); for (const l of x.lines) { qty.set(l.item, r3((qty.get(l.item) || 0) + l.qty)); if (this.get('item', l.item)?.type === 'product') vol = r3(vol + l.qty); } }
      for (const x of this.linked('order', orderId, 'return')) if (x.posted) { s = r2(s - x.total); }
      let need = 0, got = 0; for (const l of o?.lines || []) { need += l.sum || 0; }
      const left = new Map(qty);
      for (const l of o?.lines || []) { const q = Math.min(l.qty, left.get(l.item) || 0); left.set(l.item, r3((left.get(l.item) || 0) - q)); got += q * (l.price || 0); }
      const p = need ? Math.min(100, got / need * 100) : 0;
      return { qty, vol, sum: s, plan, pct: p > 99.95 ? 100 : rnd(p, 1), left: r3(Math.max(0, (o?.vol || 0) - vol)) };
    });
  }
  /** Оплата по заказам клиента: сначала адресные платежи, потом авансы — по порядку дат. */
  paid(partner) {
    return this.memo('pd' + partner, () => {
      this.ledger.ensure();
      const orders = this.linked('partner', partner, 'order').filter(o => ['work', 'done'].includes(o.state) || this.shipped(o.id).sum > 0).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a._at < b._at ? -1 : 1);
      const direct = new Map(); let pool = 0;
      for (const i of this.ledger.byPartner.get(partner) || []) {
        const e = this.ledger.entries[i];
        if (e.cr === '1210' && e.b.partner === partner) { if (e.b.order) direct.set(e.b.order, r2((direct.get(e.b.order) || 0) + e.v)); else pool = r2(pool + e.v); }
        if (e.dr === '1210' && e.a.partner === partner && (!e.a.order || e.kind === 'offset' || e.kind === 'payout')) { if (e.a.order) direct.set(e.a.order, r2((direct.get(e.a.order) || 0) - e.v)); else pool = r2(pool - e.v); }
      }
      const res = new Map();
      for (const o of orders) { const d = direct.get(o.id) || 0, need = Math.max(o.pay, this.shipped(o.id).sum), x = Math.min(need, d); res.set(o.id, x); if (o.state === 'done' || d > need) pool = r2(pool + Math.max(0, d - need)); }
      for (const o of orders) { if (pool <= 0) break; const need = Math.max(o.pay, this.shipped(o.id).sum), x = Math.min(pool, r2(need - (res.get(o.id) || 0))); if (x > 0) { res.set(o.id, r2((res.get(o.id) || 0) + x)); pool = r2(pool - x); } }
      return res;
    });
  }
  /** Склад: есть, в резерве под заказы, свободно. */
  stockNow() {
    return this.memo('stocknow', () => {
      this.ledger.ensure();
      const r = new Map(), at = id => { let x = r.get(id); if (!x) r.set(id, x = { have: 0, res: 0, free: 0 }); return x; };
      for (const [id, s] of this.ledger.stock) at(id).have = s.q;
      for (const o of this.data.order.values()) if (!o._del && o.state === 'work') {
        const sh = this.shipped(o.id), left = new Map(sh.qty);
        for (const l of o.lines) { if (this.get('item', l.item)?.type === 'service') continue; const done = Math.min(l.qty, left.get(l.item) || 0); left.set(l.item, (left.get(l.item) || 0) - done); const need = r3(l.qty - done); if (need > 0) at(l.item).res = r3(at(l.item).res + need); }
      }
      for (const s of this.data.shipment.values()) if (!s._del && !s.posted && !s.order && ['plan', 'load'].includes(s.state)) for (const l of s.lines) if (this.get('item', l.item)?.type !== 'service') at(l.item).res = r3(at(l.item).res + l.qty);
      for (const x of r.values()) x.free = r3(x.have - x.res);
      return r;
    });
  }
  /** Условия расчётов: договор важнее карточки клиента. */
  terms(partner, contract) {
    const c = this.get('contract', contract), p = this.get('partner', partner) || {};
    const t = c && !c.closed ? c : p;
    return { terms: t.terms || 'prepay', days: t.days || 0, limit: t.limit || 0, stop: !!p.stop, stopWhy: p.stopWhy || '' };
  }
  /** Можно ли отгружать клиенту на сумму. Возвращает причину отказа или null. */
  creditBlock(partner, contract, add, orderId) {
    const t = this.terms(partner, contract), s = this.settle(partner), o = this.get('order', orderId);
    if (o?.allow) return null;
    if (t.stop) return `Отгрузка клиенту запрещена${t.stopWhy ? ': ' + t.stopWhy : ''}`;
    const after = r2(s.net + add), tiny = this.org?.tiny ?? 1000; // копейки и округления машину не останавливают
    if (t.terms === 'prepay') return after > Math.max(1, tiny) ? `Клиент работает по предоплате, не хватает ${money(Math.ceil(after))}` : null;
    if (s.over > Math.max(1, tiny)) return `У клиента просрочен долг ${money(Math.round(s.over))} с ${fdate(s.oldest)}`;
    if (t.limit && after > t.limit + 1) return `Долг станет ${money(Math.round(after))} — больше лимита ${money(t.limit)}`;
    return null;
  }
}

const CHECK = {
  partner(o, prev, eng, opts) {
    if (o.bin && digits(o.bin).length !== 12) fail('БИН или ИИН — это 12 цифр', { code: 'fields', fields: { bin: '12 цифр' } });
    if (o.head === o.id) fail('Контрагент не может быть головным сам себе');
    const d = eng.dupes(o), same = d.find(x => x.why === 'тот же БИН');
    if (same) fail(`Такой БИН уже есть: ${same.name}`, { code: 'dupe', list: d });
    if (!prev && d.length && !opts.force) fail(`Похоже, такой контрагент уже есть: ${d.map(x => `${x.name} (${x.why})`).slice(0, 3).join(', ')}`, { code: 'dupe', list: d, canForce: true });
  },
  item(o, prev, eng) {
    if (o.pair && o.pair === o.id) fail('II сорт должен быть отдельной позицией');
    const same = eng.list('item', x => x.id !== o.id && norm(x.name) === norm(o.name))[0];
    if (same) fail('Позиция с таким названием уже есть', { code: 'fields', fields: { name: 'Уже есть' } });
    if (prev && prev.type !== o.type && itemAcc(prev) !== itemAcc(o) && eng.ledger.ensure().stock.has(o.id)) fail('По этой позиции уже были движения — вид менять нельзя, заведите новую');
  },
  user(o, prev, eng) {
    o.login = norm(o.login).replace(/\s/g, '');
    if (!/^[a-zа-яәғқңөұүһі0-9._-]{2,30}$/i.test(o.login)) fail('Логин: 2–30 букв или цифр без пробелов', { code: 'fields', fields: { login: 'Без пробелов' } });
    if (eng.list('user', x => x.id !== o.id && x.login === o.login).length) fail('Такой логин уже занят', { code: 'fields', fields: { login: 'Занят' } });
    if (prev) eng._lastAdmin(o.id, o);
  },
  org(o) { if (o.lock && o.lock > addDays(today(), 1)) fail('Дата запрета не может быть в будущем'); },
  deal(o) { if (o.stage === 'lost' && !o.lost) fail('Укажите причину отказа — потом увидите, где теряете клиентов', { code: 'fields', fields: { lost: 'Выберите' } }); if (!o.partner && !o.contact && !o.phone) fail('Укажите клиента или хотя бы имя и телефон', { code: 'fields', fields: { partner: 'Кто это?', phone: 'Телефон' } }); },
  order(o, prev, eng) {
    const sh = prev && eng.shipped(o.id);
    if (sh?.qty.size) { const now = new Map(); for (const l of o.lines) now.set(l.item, (now.get(l.item) || 0) + l.qty); for (const [it, q] of sh.qty) if ((now.get(it) || 0) + 0.0005 < q) fail(`${eng.name('item', it)}: уже отгружено ${fmt(q, 3)}, меньше поставить нельзя`); if (prev.partner !== o.partner) fail('По заказу есть отгрузки — клиента менять нельзя'); }
  },
  shipment(o, prev, eng, opts) {
    const ord = eng.get('order', o.order);
    if (ord && ord.partner !== o.partner) fail('Заказ принадлежит другому клиенту');
    if (!o.posted) return;
    if (ord && ord.state === 'cancel') fail('Заказ отменён');
    if (!o.car && !o.vehicle && !opts.force) fail('Укажите номер машины — он печатается в накладной', { code: 'car', canForce: true, fields: { car: 'Номер' } });
    if (o.date > today()) fail('Нельзя отгрузить будущим числом');
    if (o.carrier && o.carrier === o.partner) fail('Перевозчик и клиент — одна компания: рейс ей платить не нужно', { code: 'fields', fields: { carrier: 'Это клиент' } });
    if (prev?.posted && o.pay <= prev.pay + 0.01 && prev.partner === o.partner) return;
    const why = eng.creditBlock(o.partner, o.contract, r2(o.pay - (prev?.posted ? prev.pay : 0)), o.order);
    if (why && !(isBoss(opts.user) && opts.force)) fail(why + (isBoss(opts.user) ? '' : '. Разрешить может директор в карточке заказа.'), { code: 'credit', canForce: isBoss(opts.user) });
  },
  transfer(o) { if (o.wh === o.wh2) fail('Склады «откуда» и «куда» совпадают'); },
  cashmove(o) { if (o.from === o.to) fail('Счета «откуда» и «куда» совпадают'); if (!(o.sum > 0)) fail('Укажите сумму'); },
  palret(o, prev, eng) {
    if (!(o.got || o.bad || o.lost)) fail('Укажите, сколько поддонов');
    if (!o.posted) return;
    eng.ledger.ensure();
    const have = (eng.ledger.bal.get('1351|' + o.partner)?.[1] || 0) + (prev?.posted && prev.partner === o.partner ? (prev.got || 0) + (prev.bad || 0) + (prev.lost || 0) : 0);
    const n = (o.got || 0) + (o.bad || 0) + (o.lost || 0);
    if (n > have) fail(`У клиента числится ${fmt(have)} поддонов, а в документе ${fmt(n)}`);
  },
  payin(o, prev, eng) {
    if (!(o.sum > 0)) fail('Укажите сумму', { code: 'fields', fields: { sum: 'Сумма' } });
    if (o.acc === '1210' && !o.partner) fail('Укажите, от кого деньги', { code: 'fields', fields: { partner: 'Кто заплатил?' } });
    if (o.acc === '1250' && !o.employee) fail('Укажите, кто вернул подотчётные деньги', { code: 'fields', fields: { employee: 'Кто вернул?' } });
    const s = sum(o.lines, x => x.sum); if (s > o.sum + 0.01) fail(`Разнесли больше, чем пришло: ${money(s)} из ${money(o.sum)}`);
    for (const x of o.lines) if (x.order && eng.get('order', x.order)?.partner !== o.partner) fail('В таблице заказ другого клиента');
    if (o.order && eng.get('order', o.order)?.partner !== o.partner) fail('Заказ принадлежит другому клиенту');
  },
  payout(o, prev, eng, opts) {
    if (!(o.sum > 0)) fail('Укажите сумму', { code: 'fields', fields: { sum: 'Сумма' } });
    if (o.knp && !/^\d{3}$/.test(o.knp)) fail('КНП — это три цифры', { code: 'fields', fields: { knp: 'Три цифры' } });
    if (o.posted && !prev?.posted && eng.org?.payMin > 0 && o.sum >= eng.org.payMin && !opts?.fact && !isBoss(opts?.user) && !(prev?.state === 'ok' && !payChanged(o, prev))) fail(`Платежи от ${money(eng.org.payMin)} проводят после согласования директором. ${prev ? 'Этот ещё не согласован.' : 'Запишите заявку — директору придёт уведомление.'}`, { code: 'rights' });
    const a = eng.get('article', o.article)?.acc;
    if (a === '3310' && !o.partner) fail('Укажите поставщика', { code: 'fields', fields: { partner: 'Кому?' } });
    if (a === '1250' && !o.employee) fail('Укажите, кому выдаём деньги под отчёт', { code: 'fields', fields: { employee: 'Кому?' } });
    if (o.posted && !o.account) fail('Укажите, с какого счёта платим', { code: 'fields', fields: { account: 'Счёт' } });
    if (a === '3350' && !o.employee && !o.staff.length && o.posted) fail('Укажите сотрудника или заполните таблицу «Кому выплачиваем»', { code: 'fields', fields: { employee: 'Кому?' } });
  },
  offset(o) {
    if (!(o.sum > 0)) fail('Укажите сумму', { code: 'fields', fields: { sum: 'Сумма' } });
    if (o.type === 'move' && (o.partner2 || o.partner) === o.partner && o.contract === o.contract2 && o.order === o.order2) fail('Укажите, куда переносим: другого клиента, договор или заказ');
  },
  claim(o, prev, eng) {
    const s = eng.get('shipment', o.shipment); if (s && s.partner !== o.partner) fail('Отгрузка была другому клиенту', { code: 'fields', fields: { shipment: 'Другой клиент' } }); if (s && !s.posted) fail('Эта отгрузка ещё не проведена', { code: 'fields', fields: { shipment: 'Не проведена' } });
    if (o.order && eng.get('order', o.order)?.partner !== o.partner) fail('Заказ принадлежит другому клиенту', { code: 'fields', fields: { order: 'Другой клиент' } });
    if (s && o.item) { const q = sum(s.lines.filter(l => l.item === o.item), l => l.qty); if (!q) fail(`В этой отгрузке не было: ${eng.name('item', o.item)}`, { code: 'fields', fields: { item: 'Не грузили' } }); if (o.qty > q + 0.0005) fail(`Плохого больше, чем отгрузили: ${fmt(o.qty, 3)} из ${fmt(q, 3)}`, { code: 'fields', fields: { qty: `Отгрузили ${fmt(q, 3)}` } }); }
    if (s && o.sum > r2(s.total) + 0.01) fail(`Компенсация больше самой отгрузки: ${money(o.sum)} из ${money(s.total)}`, { code: 'fields', fields: { sum: 'Много' } });
    if (o.date > today()) fail('Дата рекламации в будущем');
  },
  advrep(o, prev, eng) {
    o.lines.forEach((x, i) => {
      const bad = (c, t) => fail(`Строка ${i + 1}: ${t}`, { code: 'fields', fields: { [`lines.${i}.${c}`]: `${i + 1}: ${t}` } });
      if (!x.item && !x.article) bad('article', 'выберите статью расхода или материал'); if (x.item && !(x.qty > 0)) bad('qty', 'сколько купили?'); if (!(x.sum > 0)) bad('sum', 'впишите сумму');
      const a = eng.get('article', x.article)?.acc; if (a === '3310' && !x.partner) bad('partner', 'какому поставщику заплатили?'); if (a === '1250') bad('article', 'выберите расход, а не «под отчёт»');
    });
  },
  load(o, prev, eng) {
    if (o.end <= o.start) fail('Конец запарки раньше начала');
    o.date = o.start.slice(0, 10);
    const hit = eng.list('load', x => x.id !== o.id && x.eq === o.eq && x.start < o.end && x.end > o.start)[0];
    if (hit) fail(`${eng.name('equipment', o.eq)} в это время занят: ${docTitle('load', hit)} (${fdt(hit.start)} — ${fdt(hit.end)})`);
    const cap = eng.get('equipment', o.eq)?.mas; if (cap && o.mas > cap) fail(`В автоклав входит ${cap} массивов, а указано ${o.mas}`);
  },
  plan(o, prev, eng) { const same = eng.list('plan', x => x.id !== o.id && x.date === o.date)[0]; if (same) fail(`План на ${fdate(o.date)} уже есть — откройте его и дополните`); },
  salary(o, prev, eng) {
    const m = monthOf(o.date), seen = new Set(), twice = o.lines.find(x => seen.has(x.employee) || !seen.add(x.employee)); if (twice) fail(`${eng.name('employee', twice.employee)} в ведомости указан дважды`);
    if (o.posted) for (const d of eng.list('salary', x => x.posted && x.id !== o.id && monthOf(x.date) === m)) { const hit = d.lines.find(x => seen.has(x.employee)); if (hit) fail(`${eng.name('employee', hit.employee)}: зарплата за этот месяц уже начислена в документе ${d.no}. Налоги считаются с суммы за весь месяц — дополните тот документ.`); }
    for (const x of o.lines) if (x.sum < 0) fail(`${eng.name('employee', x.employee)}: удержали больше, чем начислили`);
  },
  tabel(o, prev, eng) {
    const m = monthOf(o.date), seen = new Set(), twice = o.lines.find(x => seen.has(x.employee) || !seen.add(x.employee)); if (twice) fail(`${eng.name('employee', twice.employee)} в табеле указан дважды`);
    for (const d of eng.list('tabel', x => x.id !== o.id && monthOf(x.date) === m)) { const hit = d.lines.find(x => seen.has(x.employee)); if (hit) fail(`${eng.name('employee', hit.employee)} уже есть в другом табеле за этот месяц: ${d.no}`); }
  },
  budget(o, prev, eng) { if (!/^20\d\d$/.test(o.year)) fail('Год — четыре цифры, например 2027'); if (o.main) for (const x of eng.list('budget', x => x.main && x.year === o.year && x.id !== o.id)) eng.quiet('budget', x.id, { main: false }); },
  opening(o, prev, eng) { if (!Object.keys(KINDS.opening.tables).some(t => o[t].length)) fail('Все таблицы пустые'); },
  batch(o) { if (o.date > today()) fail('Нельзя списать сырьё будущим числом'); },
  output(o) { if (o.date > today()) fail('Нельзя выпустить продукцию будущим числом'); for (const x of o.lines) if (!(x.q1 || x.q2 || x.bad)) fail('Укажите объём выпуска'); },
  asset(o) { if (!o.months) fail('Укажите срок службы'); },
};
export { UserError, LOOKUPS, SYS };
