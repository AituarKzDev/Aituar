// Связь экранов с данными. На заводе — по сети с сервером; в демо — всё прямо в браузере.
import { UserError, setToday, today, nowISO, binOk, uid } from '../core/util.js';
import { LOOKUPS } from '../core/schema.js';
import { applyRights } from '../core/rights.js';
import { local, later } from './dom.js';

const subs = new Map();
export const on = (ev, fn) => { let s = subs.get(ev); if (!s) subs.set(ev, s = new Set()); s.add(fn); return () => s.delete(fn); };
export const emit = (ev, x) => { for (const fn of subs.get(ev) || []) try { fn(x); } catch (e) { console.error(e); } };

export const S = { mode: document.documentElement.dataset.mode === 'demo' ? 'demo' : 'server', user: null, org: null, look: {}, maps: {}, names: new Map(), cards: new Map(), prices: [], info: {} };

// ————— сервер завода —————
const wait = ms => new Promise(r => setTimeout(r, ms));
async function net(name, body, tries = 1) {
  let r;
  try { r = await fetch('api/' + name, { method: 'POST', headers: { 'content-type': 'application/json', 'x-zavod': '1' }, body: JSON.stringify(body || {}) }); }
  catch { if (tries > 1) { await wait(800); return net(name, body, tries - 1); } throw new UserError('Нет связи с сервером завода. Проверьте сеть и повторите — то, что на экране, не пропало.', { code: 'net' }); }
  const j = await r.json().catch(() => null);
  if (!j) throw new UserError(`Сервер ответил непонятно (код ${r.status}). Повторите через минуту.`, { code: 'net' });
  if (j.error) { if (j.error.code === 'auth') emit('auth'); throw new UserError(j.error.message, j.error); }
  return j.r;
}
const server = {
  raw: net,
  async upload(kind, id, f) {
    let r; try { r = await fetch(`api/upload?${new URLSearchParams({ kind, id, name: f.name })}`, { method: 'POST', headers: { 'content-type': f.type || 'application/octet-stream', 'x-zavod': '1' }, body: f }); } catch { throw new UserError('Нет связи с сервером завода. Файл не загружен — повторите.', { code: 'net' }); }
    const j = await r.json().catch(() => null); if (!j) throw new UserError(`Файл не загружен (код ${r.status})`, { code: 'net' }); if (j.error) { if (j.error.code === 'auth') emit('auth'); throw new UserError(j.error.message, j.error); } return j.r;
  },
  fileUrl: id => 'api/file/' + id,
  call: (m, p, key) => net('call', { m, p, k: key }, key || !['save', 'post', 'act', 'import', 'work'].includes(m) ? 3 : 1),
  live() {
    let es, was = false;
    const open = () => { es = new EventSource('api/events'); es.onopen = () => { emit('online', true); if (was) emit('change', { kind: '*' }); was = true; }; es.onmessage = e => emit('change', JSON.parse(e.data)); es.onerror = () => { emit('online', false); if (es.readyState === 2) { es.close(); setTimeout(open, 4000); } }; };
    open(); this.stop = () => es.close();
  },
  stop() {},
};

// ————— демо в браузере: тот же учёт, только данные лежат в памяти вкладки —————
const wipe = () => { for (const k of ['demo', 'tabs', ...local.keys('draft-'), ...local.keys('file-')]) local.set(k, null); };
const demo = {
  async start() {
    if (this.svc) return;
    const [{ Engine }, { Service }, D] = await Promise.all([import('../core/engine.js'), import('../core/service.js'), import('../core/demo.js')]);
    let kept = local.get('demo'); if (kept?.day !== today()) { kept = null; wipe(); }
    const now = kept?.now || nowISO().slice(0, 16); this.now = now; this.over = new Map(); this.log = kept?.log || [];
    const eng = this.eng = new Engine(null); D.seedDemo(eng, { now });
    if (kept) { eng.load(kept.objs.map(([kind, obj]) => ({ kind, obj })), true); for (const [k, o] of kept.objs) this.over.set(k + ':' + o.id, [k, o]); }
    let wait = false; const keep = later(() => { wait = false; return local.set('demo', { day: today(), now, objs: [...this.over.values()], log: this.log.slice(-400) }) || (this.full = true); }, 400); addEventListener('pagehide', () => wait && keep.now());
    eng.store = { save: (list, a) => { for (const [k, o] of list) this.over.set(k + ':' + o.id, [k, o]); for (const x of [].concat(a || [])) this.log.push({ ...x, n: this.log.length + 1 }); wait = true; keep(); } };
    eng.onChange = c => setTimeout(() => emit('change', c));
    this.svc = new Service(eng, { binOk, info: () => ({ mode: 'demo', version: 'демо' }), audit: q => this.log.filter(x => (!q.kind || x.kind === q.kind) && (!q.id || x.id === q.id) && (!q.user || x.user === q.user) && (!q.before || x.n < q.before)).slice(-(q.limit || 100)).reverse() });
    this.users = D.DEMO_USERS.map(([id, , login]) => eng.get('user', id)).filter(Boolean);
    this.me = eng.get('user', local.get('demoUser')) || eng.get('user', 'u-dir');
  },
  async call(m, p) { await null; return JSON.parse(JSON.stringify(this.svc.call(m, JSON.parse(JSON.stringify(p ?? {})), this.eng.get('user', this.me.id)) ?? null)); },
  async raw(name, p) {
    if (name === 'state') { await this.start(); return { ready: true, demo: true, user: this.me, org: this.eng.org }; }
    if (name === 'be') { this.me = this.eng.get('user', p.id); local.set('demoUser', p.id); return {}; }
    if (name === 'reset') { wipe(); location.hash = ''; location.reload(); return {}; }
    throw new UserError('В демо это отключено. В рабочей программе на вашем компьютере это работает.');
  },
  /** Содержимое файлов в демо живёт, пока открыта страница; небольшие запоминает браузер. */
  blobs: new Map(),
  async upload(kind, id, f) {
    const fid = uid(), r = await this.call('attach', { kind, id, name: f.name, mime: f.type, size: f.size, fid }); this.blobs.set(fid, URL.createObjectURL(f));
    if (f.size < 150000) { const rd = new FileReader(); rd.onload = () => local.set('file-' + fid, rd.result); rd.readAsDataURL(f); } return r;
  },
  fileUrl(id) { return this.blobs.get(id) || local.get('file-' + id) || null; },
  live() {}, stop() {},
};
export const T = S.mode === 'demo' ? demo : server;

/** Вызвать команду программы. key — ключ отправки, чтобы повтор не создал второй документ. */
export async function call(m, p, key) { const r = await T.call(m, p, key); if (r?.names) for (const [k, v] of Object.entries(r.names)) S.names.set(k, v); return r; }
export const work = (name, p) => call('work', { name, ...p });

export async function boot() {
  const b = await call('boot'); setToday(b.today); applyRights(b.org?.rights);
  Object.assign(S, { user: b.user, org: b.org || {}, look: b.look, prices: b.prices, info: b });
  for (const k of LOOKUPS) S.maps[k] = new Map((b.look[k] || []).map(o => [o.id, o]));
  S.cards.clear(); return b;
}
const again = later(() => boot().then(() => emit('look')).catch(() => {}), 300);
on('change', c => { if (c.kind === '*' || LOOKUPS.includes(c.kind) || ['org', 'price'].includes(c.kind)) again(); if (c.kind === 'partner' || c.kind === '*') S.cards.clear(); });

/** Данные для пересчёта документа прямо при вводе (те же правила, что на сервере). */
export const ctx = {
  get: (kind, id) => id ? S.maps[kind]?.get(id) || S.cards.get(kind + ':' + id) : undefined,
  get org() { return S.org; }, get prices() { return S.prices; }, get recipes() { return S.look.recipe || []; },
  article: acc => S.look.article?.find(a => a.acc === acc && !a.off)?.id || null, list: kind => S.look[kind] || [],
};
/** Карточка клиента нужна для его скидки. */
export async function card(kind, id) { const k = kind + ':' + id; if (!id) return null; if (!S.cards.has(k)) try { S.cards.set(k, (await call('get', { kind, id })).obj); } catch { S.cards.set(k, null); } return S.cards.get(k); }
export const nameOf = (kind, id) => !id ? '' : S.maps[kind]?.get(id)?.name || S.names.get(kind + ':' + id) || '…';
export const newKey = uid;
