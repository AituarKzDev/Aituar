// Проверка сервера: первый запуск, вход, права, сохранность данных, защита.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../server/store.js';

const main = join(dirname(fileURLToPath(import.meta.url)), '..', 'server.js');
async function start(dir) {
  const p = spawn(process.execPath, [main, '--port', '0', '--host', '127.0.0.1', '--data', dir], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; const url = await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('не запустился: ' + out)), 15000); p.stdout.on('data', d => { out += d; const m = out.match(/http:\/\/localhost:(\d+)/); if (m) { clearTimeout(t); ok('http://127.0.0.1:' + m[1]); } }); p.stderr.on('data', d => out += d); p.on('exit', c => { clearTimeout(t); no(new Error('вышел ' + c + ': ' + out)); }); });
  const client = () => {
    let cookie = '';
    const api = async (name, body = {}, h = {}) => { const r = await fetch(url + '/api/' + name, { method: 'POST', headers: { 'content-type': 'application/json', 'x-zavod': '1', cookie, ...h }, body: JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* пусто */ } return { status: r.status, ...(j || {}), cookieLine: c }; };
    return { api, call: async (m, p) => { const x = await api('call', { m, p }); if (x.error) throw Object.assign(new Error(x.error.message), x.error); return x.r; }, get: path => fetch(url + path, { headers: { cookie } }), send: (path, buf, h) => fetch(url + path, { method: 'POST', headers: { cookie, ...h }, body: buf }) };
  };
  return { url, client, stop: () => new Promise(ok => { p.on('exit', ok); p.kill('SIGTERM'); }) };
}

test('сервер: настройка, вход, права, перезапуск, копии', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zavod-')); let s = await start(dir);
  try {
    let a = s.client();
    assert.equal((await a.api('state')).r.ready, false);
    assert.equal((await a.api('call', { m: 'boot' })).status, 401);
    assert.match((await a.api('setup', { name: 'Мой завод', user: 'Босс', login: 'boss', password: '123' })).error.message, /не короче 6/);
    const st = await a.api('setup', { name: 'Мой завод', user: 'Босс', login: 'boss', password: 'секрет-123' }); assert.equal(st.r.ok, true); assert.match(st.cookieLine, /HttpOnly; SameSite=Strict/);
    assert.match((await a.api('setup', { login: 'hack', password: '1234567' })).error.message, /уже настроена/);
    const boot = await a.call('boot'); assert.equal(boot.org.name, 'Мой завод'); assert.equal(boot.user.role, 'admin'); assert.ok(boot.look.item.length > 5);
    const c = await a.call('save', { kind: 'partner', obj: { name: 'Клиент 1', role: 'client' } });
    await a.call('save', { kind: 'payin', obj: { partner: c.obj.id, sum: 1000 }, post: true });
    const u = await a.call('save', { kind: 'user', obj: { name: 'Продавец', login: 'prod', role: 'sales' } });
    assert.deepEqual((await a.call('boot')).noPass, [u.obj.id]);
    assert.equal((await a.api('setpass', { id: u.obj.id, password: 'пароль-1' })).r.ok, true);

    const b = s.client(); assert.match((await b.api('login', { login: 'prod', password: 'не тот' })).error.message, /Неверный/);
    assert.equal((await b.api('login', { login: 'PROD', password: 'пароль-1' })).r.ok, true); assert.equal((await b.call('boot')).mustPass, true);
    await assert.rejects(b.call('list', { kind: 'salary' }), /Нет доступа/);
    assert.match((await b.api('setpass', { id: 'x', password: '1234567' })).error.message, /администратор/); assert.equal((await b.get('/api/backup/zavod-2026-01-01.db')).status, 403);
    assert.equal((await b.api('password', { old: 'пароль-1', password: 'новый-пароль' })).r.ok, true); assert.equal((await b.call('boot')).mustPass, false);

    // чужой сайт и чужие пути
    assert.equal((await a.api('call', { m: 'boot' }, { origin: 'http://evil.example' })).status, 403);
    assert.equal((await a.api('call', { m: 'boot' }, { 'x-zavod': '' })).status, 403);
    assert.equal((await fetch(s.url + '/..%2f..%2fserver.js')).status, 404); assert.equal((await fetch(s.url + '/data/zavod.db')).status, 404);
    const page = await fetch(s.url + '/'); assert.equal(page.status, 200); assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);

    // подбор пароля тормозится
    const h = s.client(); let last; for (let i = 0; i < 7; i++) last = await h.api('login', { login: 'boss', password: 'x' + i }); assert.equal(last.error.code, 'wait');

    const bk = await a.api('backup'); assert.ok(bk.r.size > 1000); const file = await a.get('/api/backup/' + bk.r.name); assert.equal(file.status, 200); assert.equal(Buffer.from(await file.arrayBuffer()).subarray(0, 15).toString(), 'SQLite format 3');

    // вторая копия программы на той же базе не запускается
    await assert.rejects(start(dir), /уже открыта/);
    await s.stop(); s = await start(dir);
    a = s.client(); await new Promise(r => setTimeout(r, 10));
    assert.equal((await a.api('login', { login: 'boss', password: 'секрет-123' })).r.ok, true);
    assert.equal((await a.call('list', { kind: 'partner' })).rows[0]['@adv'], 1000, 'данные пережили перезапуск');
    const hist = await a.call('history', { kind: 'partner', id: c.obj.id }); assert.equal(hist.rows[0].action, 'create'); assert.equal(hist.rows[0].userName, 'Босс');
    await s.stop();
    const out = execFileSync(process.execPath, [main, '--data', dir, '--reset-password', 'boss'], { encoding: 'utf8' }); const pass = out.match(/: ([0-9a-f]{10})/)[1];
    execFileSync(process.execPath, [main, '--data', dir, '--restore', join(dir, 'backups', readdirSync(join(dir, 'backups'))[0])], { encoding: 'utf8' });
    s = await start(dir); a = s.client(); assert.match((await a.api('login', { login: 'boss', password: pass })).error.message, /Неверный/); assert.equal((await a.api('login', { login: 'boss', password: 'секрет-123' })).r.ok, true);
  } finally { await s.stop(); rmSync(dir, { recursive: true, force: true }); }
});

test('сервер: демо-завод, живые обновления и переход на чистую базу', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zavod-')); const s = await start(dir);
  try {
    const a = s.client(); assert.equal((await a.api('setup', { mode: 'demo', login: 'admin', password: 'секрет-123' })).r.ok, true);
    const st = (await a.api('state')).r; assert.equal(st.demo, true); assert.ok(st.demoUsers.length >= 7);
    const b = s.client(); assert.equal((await b.api('login', { login: 'sales', password: 'demo-demo' })).r.ok, true); assert.ok((await b.call('list', { kind: 'order' })).total > 100);
    const ev = await b.get('/api/events'), rd = ev.body.getReader(); await rd.read();
    const p = await a.call('save', { kind: 'partner', obj: { name: 'Проверка обновлений' } }); let t = ''; while (!t.includes(p.obj.id)) t += Buffer.from((await rd.read()).value).toString(); await rd.cancel();
    assert.match((await a.api('reset', { confirm: 'да' })).error.message, /начать чисто/);
    assert.equal((await a.api('reset', { confirm: 'Начать чисто', name: 'Настоящий завод' })).r.ok, true);
    const boot = await a.call('boot'); assert.equal(boot.org.name, 'Настоящий завод'); assert.equal((await a.call('list', { kind: 'order' })).total, 0); assert.equal((await b.api('call', { m: 'boot' })).status, 401);
    assert.ok(readdirSync(join(dir, 'backups')).some(f => f.includes('pered-ochistkoj')));
  } finally { await s.stop(); rmSync(dir, { recursive: true, force: true }); }
});

test('вторая копия: пишется на другой диск, а если его нет — программа предупреждает и пробует снова', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zavod-')), usb = join(dir, 'usb'), blocked = join(dir, 'file'); writeFileSync(blocked, 'не папка');
  const s = new Store(join(dir, 'data'));
  try {
    const b = s.daily(join(blocked, 'copy')); assert.ok(b.name && b.warn, 'о неудаче нужно сказать'); assert.ok(s.meta('copyErr')); assert.equal(s.backups().length, 1, 'основная копия всё равно есть');
    assert.equal(s.daily(usb), null, 'вторая за день не делается'); assert.ok(readdirSync(usb).includes(b.name), 'но на флешку копия дописалась'); assert.equal(s.meta('copyErr'), ''); assert.ok(s.meta('copyAt'));
  } finally { s.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('вторая копия задаётся с экрана: проверяется сразу, чужих и бесполезных папок не принимает', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zavod-')), data = join(dir, 'data'), usb = join(dir, 'usb'); const s = await start(data);
  try {
    const a = s.client(); await a.api('setup', { name: 'Завод', user: 'Босс', login: 'boss', password: 'секрет-123' }); const set = async d => (await a.api('copyto', { dir: d })), now = async () => (await a.api('backups')).r;
    assert.match((await set('usb')).error.message, /путь целиком/); assert.match((await set(join(data, 'backups'))).error.message, /папка самой программы/); assert.match((await set(join(dir, 'нет', 'нет'))).error.message, /папка не найдена/);
    assert.deepEqual([(await now()).copyTo, (await now()).copyErr], [null, null], 'неудачная папка не запоминается');
    assert.equal((await set(usb)).r.ok, true); assert.equal(readdirSync(usb).length, 1, 'первая копия сразу на месте'); assert.equal((await now()).copyTo, usb);
    await new Promise(r => setTimeout(r, 1100)); assert.equal((await a.api('backup')).r.warn, null); assert.equal(readdirSync(usb).length, 2);
    await a.call('save', { kind: 'user', obj: { name: 'Продавец', login: 'prod', role: 'sales' } }).then(u => a.api('setpass', { id: u.obj.id, password: 'пароль-1' })); const b = s.client(); await b.api('login', { login: 'prod', password: 'пароль-1' });
    assert.match((await b.api('copyto', { dir: usb })).error.message, /администратор/);
    assert.equal((await set('')).r.ok, true); assert.equal((await now()).copyTo, null);
  } finally { await s.stop(); rmSync(dir, { recursive: true, force: true }); }
});

test('файлы к документам: загрузка, показ, права, вторая копия и восстановление', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zavod-')), data = join(dir, 'data'), usb = join(dir, 'usb'); let s = await start(data);
  try {
    const a = s.client(); await a.api('setup', { name: 'Завод', user: 'Босс', login: 'boss', password: 'секрет-123' });
    const c = (await a.call('save', { kind: 'partner', obj: { name: 'Клиент', role: 'client' } })).obj, sal = (await a.call('save', { kind: 'employee', obj: { name: 'Рабочий', dept: 'prod' } })).obj;
    const mk = async (login, role) => { const u = await a.call('save', { kind: 'user', obj: { name: login, login, role } }); await a.api('setpass', { id: u.obj.id, password: 'пароль-1' }); const b = s.client(); await b.api('login', { login, password: 'пароль-1' }); return b; };
    const sales = await mk('prod', 'sales'), look = await mk('gost', 'viewer'), png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const up = (cl, kind, id, name, buf, type, h = {}) => cl.send(`/api/upload?kind=${kind}&id=${id}&name=${encodeURIComponent(name)}`, buf, { 'content-type': type, 'x-zavod': '1', ...h });
    const f = await (await up(sales, 'partner', c.id, 'Схема проезда.png', png, 'image/png')).json(); assert.equal(f.r.name, 'Схема проезда.png'); assert.equal(f.r.size, 16);
    const g = await a.get('/api/file/' + f.r.id); assert.equal(g.headers.get('content-type'), 'image/png'); assert.match(g.headers.get('content-disposition'), /^inline/); assert.match(g.headers.get('content-security-policy'), /sandbox/); assert.deepEqual(Buffer.from(await g.arrayBuffer()), png);
    const html = (await (await up(a, 'partner', c.id, '../../злая.html', Buffer.from('<script>1</script>'), 'text/html')).json()).r, hg = await a.get('/api/file/' + html.id); assert.match(hg.headers.get('content-disposition'), /^attachment/); assert.equal(hg.headers.get('content-type'), 'application/octet-stream'); assert.doesNotMatch(html.name, /[\\/]/);
    assert.equal((await s.client().get('/api/file/' + f.r.id)).status, 401); assert.equal((await up(a, 'partner', c.id, 'x', png, 'image/png', { 'x-zavod': '' })).status, 403); assert.equal((await up(a, 'partner', c.id, 'x', png, 'image/png', { origin: 'http://evil.example' })).status, 403);
    assert.match((await (await up(look, 'partner', c.id, 'x.png', png, 'image/png')).json()).error.message, /Только просмотр/); assert.match((await (await up(sales, 'salary', 'нет', 'x.png', png, 'image/png')).json()).error.message, /Нет доступа/); assert.match((await (await up(a, 'partner', 'нет', 'x.png', png, 'image/png')).json()).error.message, /не найдена/);
    assert.match((await (await up(a, 'partner', c.id, 'большой.bin', Buffer.alloc(25e6 + 10), 'application/zip')).json()).error.message, /больше 25/); assert.match((await (await up(a, 'partner', c.id, 'пусто', Buffer.alloc(0), 'text/plain')).json()).error.message, /пустой/);
    assert.equal(readdirSync(join(data, 'files')).length, 2, 'лишнего на диске не остаётся'); assert.equal((await a.call('talk', { kind: 'partner', id: c.id })).files.length, 2); assert.equal((await a.call('history', { kind: 'partner', id: c.id })).rows.filter(x => x.action === 'file').length, 2);
    assert.match((await a.api('copyto', { dir: usb })).r.ok ? 'ok' : '', /ok/); for (let i = 0; i < 50 && !readdirSync(usb).includes('files'); i++) await new Promise(r => setTimeout(r, 40)); await new Promise(r => setTimeout(r, 100)); assert.equal(readdirSync(join(usb, 'files')).length, 2);
    await a.call('detach', { id: f.r.id }); assert.equal((await a.get('/api/file/' + f.r.id)).status, 404); await s.stop();
    // сгорел диск: поднимаем всё из второй копии на новом компьютере
    const fresh = join(dir, 'new'), db = readdirSync(usb).find(x => x.endsWith('.db')); execFileSync(process.execPath, [main, '--data', fresh, '--restore', join(usb, db)]); assert.equal(readdirSync(join(fresh, 'files')).length, 2);
    s = await start(fresh); const n = s.client(); await n.api('login', { login: 'boss', password: 'секрет-123' }); assert.equal((await n.get('/api/file/' + f.r.id)).status, 200);
  } finally { await s.stop().catch(() => {}); rmSync(dir, { recursive: true, force: true }); }
});

test('флешка не забивается: остаются 30 дней и по одной копии за месяц, ручные копии целы', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zavod-')), usb = join(dir, 'usb'); mkdirSync(usb); const s = new Store(join(dir, 'data'));
  try {
    for (let m = 1; m <= 6; m++) for (let d = 1; d <= 28; d++) writeFileSync(join(usb, `zavod-2020-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}.db`), 'x');
    writeFileSync(join(usb, 'zavod-2020-01-05-101010.db'), 'x'); writeFileSync(join(usb, 'фото.jpg'), 'x'); s.daily(usb); const left = readdirSync(usb);
    assert.ok(left.includes('фото.jpg') && left.includes('zavod-2020-01-05-101010.db')); const auto = left.filter(x => /^zavod-\d{4}-\d\d-\d\d\.db$/.test(x)).sort();
    assert.equal(auto.length, 34, 'сегодня + 29 дней и последние дни четырёх старых месяцев'); assert.deepEqual(auto.slice(0, 4), ['zavod-2020-01-28.db', 'zavod-2020-02-28.db', 'zavod-2020-03-28.db', 'zavod-2020-04-28.db']);
  } finally { s.close(); rmSync(dir, { recursive: true, force: true }); }
});
