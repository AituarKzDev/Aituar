// База данных: один файл SQLite в папке data. Каждая запись сохраняется сразу, целиком или никак.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, statSync, unlinkSync, copyFileSync, existsSync, renameSync, rmSync, promises as fsp } from 'node:fs';
import { join, basename } from 'node:path';
import { today, nowISO } from '../app/core/util.js';

/** Лишние ежедневные копии убираем: остаются 30 последних и по одной за каждый месяц. Копии, сделанные кнопкой, не трогаем. */
function trim(dir) {
  const months = new Set();
  readdirSync(dir).filter(x => /^zavod-\d{4}-\d{2}-\d{2}\.db$/.test(x)).sort().reverse().forEach((x, i) => { const m = x.slice(6, 13), first = !months.has(m); months.add(m); if (i >= 30 && !first) unlinkSync(join(dir, x)); });
}

export class Store {
  constructor(dir) {
    mkdirSync(join(dir, 'backups'), { recursive: true });
    this.dir = dir; this.file = join(dir, 'zavod.db'); this.files = join(dir, 'files'); mkdirSync(this.files, { recursive: true });
    for (const x of readdirSync(this.files)) if (x.endsWith('.tmp')) rmSync(join(this.files, x), { force: true });
    try {
      this.db = new DatabaseSync(this.file);
      // EXCLUSIVE: вторая копия программы не сможет открыть ту же базу и испортить данные
      this.db.exec("PRAGMA locking_mode=EXCLUSIVE; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA temp_store=MEMORY;");
      this.db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS obj(kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY(kind, id)) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS audit(n INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, user TEXT, action TEXT, kind TEXT, id TEXT, title TEXT, diff TEXT);
        CREATE INDEX IF NOT EXISTS audit_obj ON audit(kind, id);
        CREATE TABLE IF NOT EXISTS auth(user TEXT PRIMARY KEY, hash TEXT NOT NULL, must INTEGER NOT NULL DEFAULT 0, upd TEXT);
        CREATE TABLE IF NOT EXISTS session(id TEXT PRIMARY KEY, user TEXT NOT NULL, at INTEGER NOT NULL, seen INTEGER NOT NULL, ip TEXT, ua TEXT);
        CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
        COMMIT;`);
    } catch (e) {
      if (/locked|busy/i.test(e.message)) throw Object.assign(new Error('База уже открыта другой копией программы. Закройте второе окно и запустите снова.'), { user: true });
      throw e;
    }
    const q = s => this.db.prepare(s);
    this.q = {
      put: q('INSERT INTO obj(kind, id, json) VALUES(?, ?, ?) ON CONFLICT(kind, id) DO UPDATE SET json = excluded.json'),
      all: q('SELECT kind, json FROM obj'),
      aud: q('INSERT INTO audit(at, user, action, kind, id, title, diff) VALUES(?, ?, ?, ?, ?, ?, ?)'),
      getAuth: q('SELECT hash, must FROM auth WHERE user = ?'), setAuth: q('INSERT INTO auth(user, hash, must, upd) VALUES(?, ?, ?, ?) ON CONFLICT(user) DO UPDATE SET hash = excluded.hash, must = excluded.must, upd = excluded.upd'), withAuth: q('SELECT user FROM auth'),
      addS: q('INSERT INTO session(id, user, at, seen, ip, ua) VALUES(?, ?, ?, ?, ?, ?)'), getS: q('SELECT user, seen FROM session WHERE id = ?'), seenS: q('UPDATE session SET seen = ? WHERE id = ?'), delS: q('DELETE FROM session WHERE id = ?'), delU: q('DELETE FROM session WHERE user = ? AND id <> ?'), oldS: q('DELETE FROM session WHERE seen < ?'),
      getM: q('SELECT v FROM meta WHERE k = ?'), setM: q('INSERT INTO meta(k, v) VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v'),
    };
  }
  tx(fn) { this.db.exec('BEGIN IMMEDIATE'); try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { try { this.db.exec('ROLLBACK'); } catch { /* транзакция уже снята */ } throw e; } }

  /** Вызывается ядром при каждом изменении. */
  save(list, a) {
    this.tx(() => {
      for (const [kind, o] of list) this.q.put.run(kind, o.id, JSON.stringify(o));
      for (const x of [].concat(a || [])) this.q.aud.run(x.at, x.user ?? null, x.action ?? null, x.kind ?? null, x.id ?? null, x.title ?? null, JSON.stringify(x.diff || []));
    });
  }
  rows() { const r = []; for (const x of this.q.all.iterate()) r.push({ kind: x.kind, obj: Object.freeze(JSON.parse(x.json)) }); return r; }
  audit({ kind, id, limit = 100, user, before } = {}) {
    const w = [], p = [];
    if (kind) { w.push('kind = ?'); p.push(kind); } if (id) { w.push('id = ?'); p.push(id); } if (user) { w.push('user = ?'); p.push(user); } if (before) { w.push('n < ?'); p.push(Number(before)); }
    return this.db.prepare(`SELECT n, at, user, action, kind, id, title, diff FROM audit ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY n DESC LIMIT ?`).all(...p, limit).map(x => ({ ...x, diff: JSON.parse(x.diff || '[]') }));
  }
  log(user, action, title) { this.q.aud.run(nowISO(), user ?? null, action, null, null, title, '[]'); }
  meta(k, v) { if (v === undefined) return this.q.getM.get(k)?.v ?? null; this.q.setM.run(k, String(v)); return v; }
  /** Стереть все данные завода (кроме паролей оставляемых пользователей). */
  wipe() { this.tx(() => this.db.exec('DELETE FROM obj; DELETE FROM audit; DELETE FROM auth; DELETE FROM session;')); for (const x of readdirSync(this.files)) rmSync(join(this.files, x), { force: true }); }

  // ————— резервные копии —————
  backup(tag = '') {
    const name = `zavod-${today()}${tag ? '-' + tag : ''}.db`, to = join(this.dir, 'backups', name), tmp = to + '.tmp';
    if (existsSync(tmp)) unlinkSync(tmp);
    this.db.prepare('VACUUM INTO ?').run(tmp);
    renameSync(tmp, to);
    return { name, file: to, size: statSync(to).size };
  }
  backups() {
    const d = join(this.dir, 'backups');
    return readdirSync(d).filter(f => /^zavod-.*\.db$/.test(f)).map(name => { const s = statSync(join(d, name)); return { name, size: s.size, at: nowISO(s.mtime) }; }).sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : a.name < b.name ? 1 : -1);
  }
  /** Вторая копия — на флешку или другой диск. Не вышло (флешку вынули) — запоминаем, чтобы предупредить. */
  second(b, dir) {
    try { if (!existsSync(dir)) mkdirSync(dir); copyFileSync(b.file, join(dir, b.name)); trim(dir); this.meta('copyAt', nowISO()); this.meta('copyErr', ''); this.syncing = this.copyFiles(dir); return null; }
    catch (e) { const why = { ENOENT: 'папка не найдена', ENOTDIR: 'папка не найдена', EEXIST: 'папка не найдена', EACCES: 'нет прав на запись', EPERM: 'нет прав на запись', EROFS: 'диск только для чтения', ENOSPC: 'на диске нет места' }[e.code] || e.message; this.meta('copyErr', why); return why; }
  }
  /** Файлы, прикреплённые к документам, докладываем в ту же папку: только новые, в фоне, чтобы программа не замирала. */
  async copyFiles(dir) {
    if (this.copying) return; this.copying = true; const to = join(dir, 'files');
    try {
      const mine = (await fsp.readdir(this.files)).filter(x => !x.endsWith('.tmp')); if (!mine.length) return;
      await fsp.mkdir(to, { recursive: true }); const have = new Set(await fsp.readdir(to));
      for (const x of mine) if (!have.has(x)) { const tmp = join(to, x + '.tmp'); await fsp.copyFile(join(this.files, x), tmp); await fsp.rename(tmp, join(to, x)); }
    } catch (e) { try { this.meta('copyErr', 'файлы к документам скопированы не все: ' + ({ ENOSPC: 'на диске нет места', EACCES: 'нет прав на запись', EPERM: 'нет прав на запись' }[e.code] || e.message)); } catch { /* база уже закрыта */ } }
    finally { this.copying = false; }
  }
  /** Ежедневная копия: храним 30 последних дней и по одной за каждый месяц. */
  daily(copyTo) {
    const name = `zavod-${today()}.db`;
    if (this.meta('backupDay') === today()) { if (copyTo && this.meta('copyErr') && this.path(name)) this.second({ file: this.path(name), name }, copyTo); return null; }
    const b = this.backup(); this.meta('backupDay', today());
    if (copyTo) b.warn = this.second(b, copyTo);
    trim(join(this.dir, 'backups')); return b;
  }
  path(name) { return /^zavod-[\w-]+\.db$/.test(name) && basename(name) === name && existsSync(join(this.dir, 'backups', name)) ? join(this.dir, 'backups', name) : null; }
  close() { try { this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); this.db.close(); } catch { /* уже закрыта */ } }
}
