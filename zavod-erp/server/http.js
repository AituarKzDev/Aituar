// Сеть: отдаёт экраны программы и принимает команды. Только встроенные средства Node.js, без чужих библиотек.
import { createServer } from 'node:http';
import { createServer as createSecure } from 'node:https';
import { readFileSync, readdirSync, statSync, createReadStream, createWriteStream, appendFileSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { join, extname, relative, sep, isAbsolute, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash, randomInt } from 'node:crypto';
import { Engine } from '../app/core/engine.js';
import { Service } from '../app/core/service.js';
import { can, closed, isBoss } from '../app/core/rights.js';
import { seedBase } from '../app/core/seed.js';
import { upgrade } from '../app/core/upgrade.js';
import { seedDemo, DEMO_USERS } from '../app/core/demo.js';
import { FILE_MAX, parent } from '../app/core/talk.js';
import { binOk, fail, nowISO, norm, uid } from '../app/core/util.js';
import { Auth, goodPass } from './auth.js';

export const VERSION = '2.0.0';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon' };
const HEAD = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Все файлы экранов читаются в память при старте: быстрее и нельзя выйти за пределы папки. */
function loadStatic(root) {
  const m = new Map();
  const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (TYPES[extname(f)]) { const b = readFileSync(p), t = TYPES[extname(f)]; m.set('/' + relative(root, p).split(sep).join('/'), { b, t, gz: b.length > 1000 && !/woff2|png|webp/.test(t) ? gzipSync(b) : null, tag: '"' + createHash('sha1').update(b).digest('base64url').slice(0, 16) + '"' }); } } };
  walk(root); m.set('/', m.get('/index.html')); return m;
}

export function createApp({ store, root, dataDir, tls, backupDir }) {
  const eng = new Engine(store); eng.load(store.rows()); upgrade(eng);
  const auth = new Auth(eng, store), files = loadStatic(root), live = new Set();
  const svc = new Service(eng, {
    binOk, audit: a => store.audit(a),
    info: user => ({ mode: 'server', version: VERSION, mustPass: auth.must(user), ...(user.role === 'admin' ? { noPass: eng.list('user').filter(u => !auth.has().has(u.id)).map(u => u.id) } : {}) }),
  });
  const log = (msg, e) => { try { appendFileSync(join(dataDir, 'errors.log'), `${nowISO()} ${msg}\n${e?.stack || e || ''}\n`); } catch { /* диск недоступен */ } };
  const setupCode = String(randomInt(100000, 999999)), copyTo = () => backupDir || store.meta('copyTo') || null;
  const ready = () => eng.list('user').length > 0;

  // ————— мгновенные обновления на всех экранах —————
  let ev = 0;
  eng.onChange = c => { ev++; for (const x of live) { const u = eng.get('user', x.user); if (!u || u.off || u._del) { x.res.end(); live.delete(x); continue; } if (c.kind === '*' || can(u, c.of ? c.of.split(':')[0] : c.kind)) x.res.write(`data: ${JSON.stringify({ ...c, n: ev })}\n\n`); } };
  const beat = setInterval(() => { for (const x of live) x.res.write(': ok\n\n'); }, 25000); beat.unref();

  const ipOf = req => (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  const isLocal = req => ['127.0.0.1', '::1'].includes(ipOf(req));
  const cookie = req => /(?:^|;\s*)zp=([\w-]+)/.exec(req.headers.cookie || '')?.[1] || null;
  const setCookie = (res, t) => res.setHeader('Set-Cookie', `zp=${t || ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${t ? 2592000 : 0}${tls ? '; Secure' : ''}`);
  const send = (req, res, code, data) => {
    let b = Buffer.from(JSON.stringify(data)); const h = { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' };
    if (b.length > 2000 && /gzip/.test(req.headers['accept-encoding'] || '')) { b = gzipSync(b, { level: 4 }); h['Content-Encoding'] = 'gzip'; }
    res.writeHead(code, { ...h, 'Content-Length': b.length }); res.end(b);
  };
  const body = (req, max = 25e6) => new Promise((ok, no) => {
    const a = []; let n = 0, big = false;
    req.on('data', c => { n += c.length; if (n > max) { big = true; a.length = 0; } else if (!big) a.push(c); });
    req.on('end', () => { try { if (big) fail('Слишком большой файл'); ok(a.length ? JSON.parse(Buffer.concat(a).toString('utf8')) : {}); } catch (e) { no(e.user ? e : Object.assign(new Error('Непонятный запрос'), { user: true })); } });
    req.on('error', no);
  });
  const admin = u => { if (u?.role !== 'admin') fail('Это может только администратор', { code: 'rights' }); return u; };

  const sent = new Map();
  const API = {
    async state(p, u, req) { return { ready: ready(), local: isLocal(req), org: { name: eng.org?.name || '', short: eng.org?.short || '' }, demo: !!eng.org?.demo, user: u ? { id: u.id, name: u.name, role: u.role } : null, demoUsers: ready() && eng.org?.demo ? eng.list('user', x => DEMO_USERS.some(d => d[0] === x.id) && !x.off).map(x => ({ login: x.login, name: x.name, role: x.role })) : null, version: VERSION }; },
    async setup(p, u, req, res) {
      if (ready()) fail('Программа уже настроена');
      if (!isLocal(req) && String(p.code || '') !== setupCode) fail('Введите код из окна программы на сервере', { code: 'fields', fields: { code: 'Код с сервера' } });
      const login = norm(p.login || 'admin').replace(/\s/g, ''), name = String(p.user || '').trim() || 'Администратор'; goodPass(p.password, login);
      if (p.mode === 'demo') {
        seedDemo(eng); for (const [id, , l] of DEMO_USERS) if (l !== login) await auth.set(id, 'demo-demo', false);
        const old = eng.list('user', x => x.login === login)[0];
        const a = eng.save('user', { ...(old || {}), name, login, role: 'admin' }, { trusted: true }); await auth.set(a.id, p.password, false); setCookie(res, auth.open(a.id, ipOf(req), req.headers['user-agent'])); return { ok: true };
      }
      if (!eng.org) seedBase(eng, { name: String(p.name || '').trim().slice(0, 150) || 'Мой завод' });
      const a = eng.save('user', { name, login, role: 'admin' }, { user: null }); await auth.set(a.id, p.password, false); setCookie(res, auth.open(a.id, ipOf(req), req.headers['user-agent'])); return { ok: true };
    },
    async login(p, u, req, res) { const r = await auth.login(p.login, String(p.password ?? ''), ipOf(req), req.headers['user-agent']); setCookie(res, r.token); store.log(r.user.id, 'login', 'Вход в программу'); return { ok: true }; },
    async logout(p, u, req, res) { auth.logout(cookie(req)); setCookie(res, null); return { ok: true }; },
    /** k — ключ отправки: если ответ потерялся в сети и команда пришла второй раз, она не выполнится дважды. */
    async call(p, u) {
      const k = typeof p.k === 'string' && p.k.length < 60 ? u.id + ':' + p.k : null; if (k && sent.has(k)) return sent.get(k);
      const r = svc.call(p.m, p.p, u); if (k) { sent.set(k, r); if (sent.size > 300) sent.delete(sent.keys().next().value); } return r;
    },
    async password(p, u, req) { await auth.change(u, String(p.old ?? ''), p.password, cookie(req)); return { ok: true }; },
    async setpass(p, u) { admin(u); await auth.set(p.id, p.password, p.id !== u.id); store.log(u.id, 'password', 'Задан пароль: ' + eng.name('user', p.id)); return { ok: true }; },
    async backups(p, u) { admin(u); return { rows: store.backups(), dir: join(dataDir, 'backups'), copyTo: copyTo(), fixed: !!backupDir, win: process.platform === 'win32', copyAt: store.meta('copyAt') || null, copyErr: store.meta('copyErr') || null }; },
    async backup(p, u) { admin(u); const b = store.backup(nowISO().slice(11, 19).replace(/:/g, '')), warn = copyTo() ? store.second(b, copyTo()) : null; store.log(u.id, 'backup', 'Резервная копия ' + b.name); return { name: b.name, size: b.size, warn }; },
    /** Куда класть вторую копию. Сразу пробуем записать: ошибка видна сейчас, а не когда копия понадобится. */
    async copyto(p, u) {
      admin(u); if (backupDir) fail('Папка второй копии задана при запуске программы, поменяйте её там же');
      const dir = String(p.dir || '').trim().replace(/^"(.*)"$/, '$1'); if (!dir) { store.meta('copyTo', ''); store.meta('copyErr', ''); store.log(u.id, 'backup', 'Вторая копия выключена'); return { ok: true }; }
      if (!isAbsolute(dir)) fail(process.platform === 'win32' ? 'Напишите путь целиком, например E:\\StroyGood' : 'Напишите путь целиком, например /mnt/usb/zavod');
      const real = d => { try { d = realpathSync.native(d); } catch { d = resolve(d); } return (process.platform === 'win32' ? d.toLowerCase() : d) + sep; };
      if (real(dir).startsWith(real(dataDir))) fail('Это папка самой программы. Нужен другой диск, флешка или другой компьютер.');
      const b = store.backup(nowISO().slice(11, 19).replace(/:/g, '')), why = store.second(b, dir); if (why) { store.meta('copyErr', ''); fail(`Не получилось записать в «${dir}»: ${why}`); }
      store.meta('copyTo', dir); store.log(u.id, 'backup', 'Вторая копия: ' + dir); return { ok: true, same: statSync(dir).dev === statSync(dataDir).dev };
    },
    /** Закончили знакомство: демо-данные убрать, начать с чистого завода. Перед этим делается копия. */
    async reset(p, u, req, res) {
      admin(u); if (norm(p.confirm) !== 'начать чисто') fail('Напишите слова «начать чисто»', { code: 'fields', fields: { confirm: 'начать чисто' } });
      const hash = store.q.getAuth.get(u.id)?.hash; store.backup('pered-ochistkoj-' + nowISO().slice(11, 19).replace(/:/g, ''));
      const keep = { name: u.name, login: u.login, role: 'admin', phone: u.phone };
      store.wipe(); const fresh = new Engine(store), cb = eng.onChange; Object.assign(eng, { data: fresh.data, back: fresh.back, talk: fresh.talk, pm: fresh.pm, seq: fresh.seq, cache: fresh.cache, version: eng.version + 1 }); eng.ledger.reset(); eng.onChange = null;
      seedBase(eng, { name: String(p.name || '').trim().slice(0, 150) || 'Мой завод' });
      const a = eng.save('user', keep, { user: null }); store.q.setAuth.run(a.id, hash, 0, nowISO()); eng.onChange = cb; cb({ kind: '*', action: 'bulk', by: null }); setCookie(res, auth.open(a.id, ipOf(req), req.headers['user-agent'])); return { ok: true };
    },
  };
  const OPEN = new Set(['state', 'setup', 'login', 'logout']);
  /** Чужой сайт не сможет отправить команду от имени вошедшего человека. */
  const own = req => { const from = req.headers.origin; return req.headers['x-zavod'] === '1' && (!from || new URL(from).host === req.headers.host); };

  // ————— файлы к документам: содержимое лежит в папке data/files, сведения — в базе —————
  function upload(req, user, q) {
    const fid = uid(), to = join(store.files, fid), tmp = to + '.tmp'; let n = 0, big = false;
    return new Promise((ok, no) => {
      const w = createWriteStream(tmp), bad = e => { w.destroy(); rmSync(tmp, { force: true }); no(e); };
      req.on('data', c => { n += c.length; if (n > FILE_MAX) big = true; else if (!w.write(c)) { req.pause(); w.once('drain', () => req.resume()); } });
      req.on('error', bad); req.on('aborted', () => bad(Object.assign(new Error('Загрузка прервалась'), { user: true }))); w.on('error', bad);
      req.on('end', () => w.end(() => { try { if (big) fail(`Файл больше ${FILE_MAX / 1e6} МБ`); const r = svc.call('attach', { kind: q.get('kind'), id: q.get('id'), name: q.get('name'), mime: String(req.headers['content-type'] || '').split(';')[0], size: n, fid }, user); renameSync(tmp, to); ok(r); } catch (e) { bad(e); } }));
    });
  }
  const SHOW = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);
  function sendFile(res, user, fid) {
    const no = (code, text) => { res.writeHead(code, { 'Content-Type': TYPES['.txt'] }); res.end(text); };
    if (!user) return no(401, 'Войдите в программу'); const f = eng.get('file', fid), p = f && parent(f); if (!f || f._del) return no(404, 'Файл не найден'); if (!can(user, p.kind) || closed(user, p.kind, eng.get(p.kind, p.id), eng)) return no(403, 'Нет доступа');
    let size; try { size = statSync(join(store.files, f.id)).size; } catch { return no(404, 'Содержимое файла не найдено на диске'); }
    // на экран выводим только картинки и PDF, остальное — сохранить: чужая страница не должна открыться внутри программы
    const see = SHOW.has(f.mime); if (f.mime !== 'application/pdf') res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox"); else res.removeHeader('Content-Security-Policy');
    res.writeHead(200, { 'Content-Type': see ? f.mime : 'application/octet-stream', 'Content-Length': size, 'Cache-Control': 'private, max-age=600', 'Content-Disposition': `${see ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))}` });
    createReadStream(join(store.files, f.id)).on('error', () => res.destroy()).pipe(res);
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://x'), path = decodeURIComponent(url.pathname);
    for (const [k, v] of Object.entries(HEAD)) res.setHeader(k, v);
    if (!path.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      const f = files.get(path); if (!f) { res.writeHead(404, { 'Content-Type': TYPES['.txt'] }); return res.end('Нет такой страницы'); }
      if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, { ETag: f.tag }); return res.end(); }
      const gz = f.gz && /gzip/.test(req.headers['accept-encoding'] || '');
      res.writeHead(200, { 'Content-Type': f.t, ETag: f.tag, 'Cache-Control': 'no-cache', ...(gz ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}), 'Content-Length': (gz ? f.gz : f.b).length });
      return res.end(req.method === 'HEAD' ? undefined : gz ? f.gz : f.b);
    }
    const name = path.slice(5), user = auth.who(cookie(req));
    if (req.method === 'GET' && name === 'events') {
      if (!user) { res.writeHead(401); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }); res.write(': ok\n\n');
      const x = { res, user: user.id }; live.add(x); req.on('close', () => live.delete(x)); return;
    }
    if (req.method === 'GET' && name.startsWith('backup/')) {
      if (user?.role !== 'admin') { res.writeHead(403, { 'Content-Type': TYPES['.txt'] }); return res.end('Только администратор'); }
      const f = store.path(name.slice(7)); if (!f) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name.slice(7)}"`, 'Content-Length': statSync(f).size }); return createReadStream(f).pipe(res);
    }
    if (req.method === 'GET' && name.startsWith('file/')) return sendFile(res, user, name.slice(5));
    try {
      if (name === 'upload' && req.method === 'POST') { if (!own(req)) { res.writeHead(403); return res.end(); } if (!user) return send(req, res, 401, { error: { message: 'Войдите в программу', code: 'auth' } }); return send(req, res, 200, { r: await upload(req, user, url.searchParams) }); }
      if (!Object.hasOwn(API, name) || req.method !== 'POST') { res.writeHead(404); return res.end(); }
      if (!own(req) || !/^application\/json/.test(req.headers['content-type'] || '')) { res.writeHead(403); return res.end(); }
      const p = await body(req);
      if (!OPEN.has(name) && !user) return send(req, res, 401, { error: { message: 'Войдите в программу', code: 'auth' } });
      send(req, res, 200, { r: await API[name](p, user, req, res) ?? null });
    } catch (e) {
      if (e?.user) { const { message, code, fields, canForce, list } = e; return send(req, res, 200, { error: { message, code, fields, canForce, list } }); }
      log('Ошибка в ' + name, e); if (process.platform !== 'win32') console.error(e); send(req, res, 500, { error: { message: 'Внутренняя ошибка программы. Запись — в файле errors.log.', code: 'server' } });
    }
  }
  const h = (req, res) => handle(req, res).catch(e => { log('Сбой запроса', e); if (!res.headersSent) res.writeHead(500); res.end(); });
  const server = tls ? createSecure(tls, h) : createServer(h);
  server.headersTimeout = 20000; server.requestTimeout = 120000;
  return { server, eng, svc, auth, setupCode, ready, copyTo, log, stop() { clearInterval(beat); for (const x of live) x.res.end(); server.close(); server.closeAllConnections?.(); store.close(); } };
}
export { isBoss };
