// Хранилище: общая база команды (когда страница открыта в Claude) или localStorage (когда файлы открыты напрямую).
// Приложение работает с объектом S в памяти; commit() находит изменённые документы и сохраняет только их.
const LOCAL_KEY = 'zavodpult-data';

const Store = {
  mode: 'boot',          // boot | local | db
  ready: false,
  empty: false,
  db: null, user: null, uid: null, meName: '',
  canWrite: true, canAdmin: true,
  saved: new Map(),      // ключ документа -> его канонический JSON, известный хранилищу
  remote: new Map(),     // последнее состояние из базы (для отката неудачной записи)
  undo: [],
  sync: 'ok', note: '',
  onChange: null,
  localFound: null,      // данные прошлой версии в этом браузере (можно перенести в общую базу)
  guest: false,          // открыто по ссылке без доступа к общей базе: своя демо-копия
};

// Канонический JSON: ключи по алфавиту — чтобы сравнение не зависело от порядка полей
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined && typeof v[k] !== 'function')
      .map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  if (typeof v === 'number' && !isFinite(v)) return 'null';
  return JSON.stringify(v === undefined ? null : v);
}

function stateKeys() {
  const m = new Map();
  m.set('config/main', canon(S.settings));
  COLLS.forEach((c) => S[c].forEach((it) => m.set(c + '/' + it.id, canon(it))));
  return m;
}

function setInState(key, json) {
  const i = key.indexOf('/');
  const coll = key.slice(0, i), id = key.slice(i + 1);
  if (coll === 'config') { S.settings = { ...DEFAULT_SETTINGS, ...(json ? JSON.parse(json) : {}) }; return; }
  if (!S[coll]) return;
  const at = S[coll].findIndex((x) => x.id === id);
  if (json === null) { if (at >= 0) S[coll].splice(at, 1); return; }
  const obj = JSON.parse(json);
  if (at >= 0) S[coll][at] = obj; else S[coll].push(obj);
}
const savedForm = (key) => (key === 'config/main' ? canon(S.settings) : null);

// Сохранить изменения, сделанные в S. label — подпись для «Отменить».
function commit(label) {
  DATA_REV++;
  const now = stateKeys();
  const changes = [];
  now.forEach((v, k) => { const b = Store.saved.has(k) ? Store.saved.get(k) : null; if (b !== v) changes.push({ key: k, before: b, after: v }); });
  Store.saved.forEach((b, k) => { if (!now.has(k)) changes.push({ key: k, before: b, after: null }); });
  Store.saved = now;
  if (!changes.length) return changes;
  if (label) { Store.undo.push({ label, changes }); if (Store.undo.length > 50) Store.undo.shift(); }
  if (Store.mode === 'local') saveLocal();
  else if (Store.mode === 'db') changes.forEach((c) => queueWrite(c.key, c.after));
  return changes;
}

function undoLast() {
  const u = Store.undo.pop();
  if (!u) return null;
  [...u.changes].reverse().forEach((c) => setInState(c.key, c.before));
  commit(null);
  return u.label;
}

function replaceAll(state, label) {
  S = normalizeState(state);
  return commit(label);
}

// ---------- локальный режим ----------
function readLocal() {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY)); } catch (e) { return null; }
}
function saveLocal() {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(S)); Store.sync = 'local'; }
  catch (e) { Store.sync = 'error'; Store.note = 'Браузер не дал сохранить данные'; }
}
function initLocal() {
  Store.mode = 'local';
  const raw = readLocal();
  S = migrate(raw) || seedData();
  Store.saved = stateKeys();
  if (!raw || raw.version !== DATA_VERSION) saveLocal();
  Store.sync = 'local';
  Store.ready = true;
}

// ---------- общая база ----------
const W = { order: [], latest: new Map(), inflight: new Set(), tries: new Map(), MAX: 6 };
// то же, что в правилах базы (declare_capabilities): писать сюда может только администратор
const ADMIN_COLLS = ['config', 'products', 'materials', 'history', 'employees'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function queueWrite(key, json) {
  if (!W.latest.has(key)) W.order.push(key);
  W.latest.set(key, json);
  pump();
}
function pump() {
  while (W.inflight.size < W.MAX) {
    const at = W.order.findIndex((k) => !W.inflight.has(k));
    if (at < 0) break;
    const key = W.order.splice(at, 1)[0];
    const json = W.latest.get(key);
    W.latest.delete(key);
    W.inflight.add(key);
    runWrite(key, json).finally(() => { W.inflight.delete(key); pump(); syncState(); });
  }
  syncState();
}
async function runWrite(key, json) {
  const ref = Store.db.doc(key);
  for (;;) {
    try {
      if (json === null) await ref.delete(); else await ref.set(JSON.parse(json));
      W.tries.delete(key);
      return;
    } catch (e) {
      const code = (e && e.code) || 'unavailable';
      const n = (W.tries.get(key) || 0) + 1;
      W.tries.set(key, n);
      if ((code === 'unavailable' && n <= 1) || (code === 'resource_exhausted' && n <= 4)) {
        await sleep((code === 'unavailable' ? 400 : 1500 * n) + Math.random() * 1200);
        continue;
      }
      W.tries.delete(key);
      writeFailed(key, code);
      return;
    }
  }
}
function writeFailed(key, code) {
  if (W.latest.has(key)) { W.latest.delete(key); W.order = W.order.filter((k) => k !== key); }
  const json = Store.remote.has(key) ? Store.remote.get(key) : null;
  setInState(key, json);
  if (json === null) Store.saved.delete(key); else Store.saved.set(key, savedForm(key) || json);
  DATA_REV++;
  if (code === 'invalid_argument' && ADMIN_COLLS.includes(key.split('/')[0])) {
    // настройки и справочники закрыты правилами базы для всех, кроме администраторов
    Store.canAdmin = false;
    notify('Настройки и справочники меняет администратор — это изменение не сохранено');
  } else if (code === 'invalid_argument' || code === 'not_granted') {
    Store.canWrite = false; Store.sync = 'readonly';
    notify('Нет прав на изменение данных: попросите владельца дать вам доступ «Участник» или выше');
  } else if (code === 'quota_exceeded') {
    notify('База заполнена: удалите старые записи или выгрузите архив в настройках');
  } else if (code === 'revoked') {
    Store.canWrite = false; Store.sync = 'error'; Store.note = 'Связь с базой потеряна — изменения не сохраняются. Обновите страницу.';
  } else {
    notify('Не удалось сохранить изменение. Проверьте интернет и повторите.');
  }
  if (Store.onChange) Store.onChange();
}
function syncState() {
  if (Store.mode !== 'db') return;
  if (!Store.canWrite) Store.sync = Store.sync === 'error' ? 'error' : 'readonly';
  else Store.sync = W.inflight.size || W.order.length ? 'saving' : 'ok';
  if (typeof renderSync === 'function') renderSync();
}
const pendingWrites = () => W.inflight.size + W.order.length;

function applyRemote(key, obj) {
  const json = obj === null ? null : canon(obj);
  if (json === null) Store.remote.delete(key); else Store.remote.set(key, json);
  if (W.latest.has(key)) return false;               // у нас есть более новое локальное значение
  const cur = Store.saved.has(key) ? Store.saved.get(key) : null;
  if (cur === json) return false;
  setInState(key, json);
  if (json === null) Store.saved.delete(key); else Store.saved.set(key, savedForm(key) || json);
  return true;
}

function initDb(db) {
  Store.mode = 'db';
  Store.db = db;
  Store.canAdmin = false;
  S = normalizeState({});
  Store.saved = stateKeys();
  const parts = ['config', ...COLLS];
  const seen = new Set(), sure = new Set();
  let configExists = false;
  const timer = setTimeout(() => {
    if (sure.size < parts.length) { Store.note = 'База отвечает медленно: данные могут быть неполными'; if (Store.onChange) Store.onChange(); }
  }, 10000);
  const mark = (part, fromCache) => {
    seen.add(part);
    if (!fromCache) sure.add(part);
    if (!Store.ready && seen.size === parts.length) Store.ready = true;
    if (sure.size === parts.length) {
      clearTimeout(timer);
      if (Store.note.startsWith('База отвечает')) Store.note = '';
      Store.empty = !configExists && COLLS.every((c) => !S[c].length);
    }
    if (Store.onChange) Store.onChange();
  };
  const fail = (part, e, again) => {
    const code = (e && e.code) || 'unavailable';
    if (code === 'unavailable' && !again.done) { again.done = true; setTimeout(again, 2000); return; }
    if (part === 'employees' && code !== 'unavailable' && code !== 'revoked') {
      // зарплаты видят только администраторы — для остальных это не ошибка
      Store.noStaff = true; seen.add(part); sure.add(part);
      if (!Store.ready && seen.size === parts.length) Store.ready = true;
      if (Store.onChange) Store.onChange();
      return;
    }
    if (code === 'revoked') { Store.canWrite = false; Store.sync = 'error'; Store.note = 'Связь с базой потеряна. Обновите страницу.'; }
    else Store.note = 'Часть данных не загрузилась (' + part + ')';
    seen.add(part); sure.add(part);
    if (!Store.ready && seen.size === parts.length) Store.ready = true;
    if (Store.onChange) Store.onChange();
  };
  const subConfig = () => db.doc('config/main').onSnapshot((snap) => {
    configExists = snap.exists;
    if (applyRemote('config/main', snap.exists ? { ...DEFAULT_SETTINGS, ...snap.data() } : null)) DATA_REV++;
    mark('config', snap.metadata.fromCache);
  }, (e) => fail('config', e, subConfig));
  subConfig();
  COLLS.forEach((c) => {
    const sub = () => db.collection(c).onSnapshot((qs) => {
      let changed = false;
      qs.docChanges().forEach((ch) => {
        const obj = ch.type === 'removed' ? null : normalizeDoc(c, { ...ch.doc.data(), id: ch.doc.id });
        if (applyRemote(c + '/' + ch.doc.id, obj)) changed = true;
      });
      if (changed) DATA_REV++;
      mark(c, qs.metadata.fromCache);
    }, (e) => fail(c, e, sub));
    sub();
  });
  const raw = readLocal();
  if (raw && raw.version) Store.localFound = migrate(raw);
}

// Общую базу читает только команда (правило read: interact). Посетитель по публичной ссылке
// получает свою демо-копию в браузере: всё можно попробовать, но данные завода ему не видны.
function initGuest() {
  initLocal();
  Store.guest = true;
  Store.canAdmin = true;
}
async function initUser() {
  let u = null;
  try { u = await claude.use('user'); } catch (e) { u = null; }
  if (!u) { Store.canAdmin = true; if (Store.onChange) Store.onChange(); return; }
  Store.user = u;
  try { Store.uid = await u.id(); } catch (e) { /* без id */ }
  if (Store.guest) {
    try { const me = await u.me(); Store.meName = (me && me.name) || ''; } catch (e) { /* без имени */ }
    if (Store.onChange) Store.onChange();
    return;
  }
  try { const w = await u.can('data.write'); if (w === false) { Store.canWrite = false; Store.sync = 'readonly'; } } catch (e) { /* не сказали */ }
  try { Store.canAdmin = !!(await u.canEdit()); } catch (e) { Store.canAdmin = false; }
  try { const me = await u.me(); Store.meName = (me && me.name) || ''; } catch (e) { /* без имени */ }
  if (Store.onChange) Store.onChange();
}

// Имена сотрудников, сделавших записи (храним только id, имя узнаём при показе)
const Names = {
  map: {}, pending: new Set(), timer: null,
  get(id) {
    if (!id) return '';
    if (id in this.map) return this.map[id];
    this.pending.add(id);
    if (!this.timer) this.timer = setTimeout(() => this.flush(), 60);
    return '';
  },
  async flush() {
    this.timer = null;
    const ids = [...this.pending];
    this.pending.clear();
    if (!Store.user || !ids.length) { ids.forEach((i) => (this.map[i] = '')); return; }
    try {
      const ps = await Store.user.profiles(ids);
      ids.forEach((i) => (this.map[i] = (ps && ps[i] && ps[i].name) || ''));
    } catch (e) { ids.forEach((i) => (this.map[i] = '')); }
    if (Store.onChange) Store.onChange();
  },
};
// Оклады в общей базе видит только администратор (правило read: admin): для остальных список просто пуст
const staffHidden = () => Store.noStaff || (Store.mode === 'db' && !Store.canAdmin);
const byWho = (id) => (id && id === Store.uid ? 'вы' : Names.get(id) || '');

function notify(text) { if (typeof toast === 'function') toast(text); }
