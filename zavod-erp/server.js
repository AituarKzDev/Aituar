// Запуск программы: node server.js
//   --port 8080            порт (по умолчанию 8080)
//   --host 127.0.0.1       только этот компьютер (по умолчанию — вся сеть завода)
//   --data ПАПКА           где хранить базу (по умолчанию папка data рядом с программой)
//   --backup ПАПКА         куда ещё класть ежедневную копию (флешка, другой диск)
//   --cert ФАЙЛ --key ФАЙЛ включить https
//   --reset-password ЛОГИН задать новый пароль, если забыли
//   --restore ФАЙЛ         восстановить базу из резервной копии
import { existsSync, readFileSync, copyFileSync, renameSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { randomBytes } from 'node:crypto';

const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 13)) { console.error(`Нужен Node.js 22.13 или новее, а установлен ${process.versions.node}. Скачайте с nodejs.org`); process.exit(1); }
// встроенный SQLite помечен в Node как «экспериментальный» — это предупреждение только пугает
const emit = process.emitWarning; process.emitWarning = (w, ...a) => /SQLite/.test(String(w)) ? undefined : emit.call(process, w, ...a);

const here = dirname(fileURLToPath(import.meta.url)), arg = process.argv.slice(2);
const opt = (name, def) => { const i = arg.indexOf('--' + name); return i >= 0 ? arg[i + 1] : def; };
const dataDir = resolve(opt('data', join(here, 'data'))); mkdirSync(dataDir, { recursive: true });
const conf = existsSync(join(dataDir, 'config.json')) ? JSON.parse(readFileSync(join(dataDir, 'config.json'), 'utf8')) : {};
const port = Number(opt('port', conf.port ?? process.env.PORT ?? 8080)), host = opt('host', conf.host ?? '0.0.0.0'), backupDir = opt('backup', conf.backup ?? null);
const cert = opt('cert', conf.cert), key = opt('key', conf.key);

if (opt('restore')) {
  const from = resolve(opt('restore')), db = join(dataDir, 'zavod.db');
  if (!existsSync(from)) { console.error('Нет такого файла: ' + from); process.exit(1); }
  const { DatabaseSync } = await import('node:sqlite'); const t = new DatabaseSync(from, { readOnly: true }); t.prepare('SELECT count(*) n FROM obj').get(); t.close();
  if (existsSync(db)) { const old = db + '.do-vosstanovleniya'; rmSync(old, { force: true }); renameSync(db, old); console.log('Прежняя база сохранена: ' + old); }
  for (const x of ['-wal', '-shm']) rmSync(db + x, { force: true });
  copyFileSync(from, db); console.log('База восстановлена из ' + from + '. Теперь запустите программу как обычно.'); process.exit(0);
}

const { Store } = await import('./server/store.js'), { createApp, VERSION } = await import('./server/http.js');
let store; try { store = new Store(dataDir); } catch (e) { console.error('\n' + (e.user ? e.message : 'Не удалось открыть базу: ' + e.message) + '\n'); process.exit(1); }

if (opt('reset-password')) {
  const { Engine } = await import('./app/core/engine.js'), { Auth } = await import('./server/auth.js');
  const eng = new Engine(store); eng.load(store.rows()); const u = eng.list('user', x => x.login === String(opt('reset-password')).toLowerCase())[0];
  if (!u) { console.error('Нет пользователя с таким логином. Есть: ' + eng.list('user').map(x => x.login).join(', ')); store.close(); process.exit(1); }
  const p = randomBytes(5).toString('hex'); if (u.off) eng.save('user', { ...u, off: false }, { trusted: true }); await new Auth(eng, store).set(u.id, p, true);
  console.log(`\nНовый пароль для «${u.login}»: ${p}\nПосле входа программа попросит его сменить.\n`); store.close(); process.exit(0);
}

const app = createApp({ store, root: join(here, 'app'), dataDir, backupDir, tls: cert && key ? { cert: readFileSync(cert), key: readFileSync(key) } : null });
const daily = () => { try { const b = store.daily(backupDir); if (b) console.log('Резервная копия: ' + b.name + (b.warn ? `. ВНИМАНИЕ: вторая копия в ${backupDir} не записана — ${b.warn}` : '')); } catch (e) { console.error('Резервная копия не получилась: ' + e.message); } };
app.server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `\nПорт ${port} занят. Возможно, программа уже запущена. Или укажите другой порт: node server.js --port 8081\n` : e); store.close(); process.exit(1); });
app.server.listen(port, host, () => {
  const p = app.server.address().port, s = cert && key ? 'https' : 'http', ips = Object.values(networkInterfaces()).flat().filter(x => x.family === 'IPv4' && !x.internal).map(x => x.address);
  console.log(`\n  ЗаводПульт ERP ${VERSION} работает.\n\n  На этом компьютере:   ${s}://localhost:${p}`);
  if (host === '0.0.0.0') for (const ip of ips) console.log(`  С других в сети:      ${s}://${ip}:${p}`);
  if (!app.ready()) console.log(`\n  Первый запуск: откройте адрес и создайте администратора.\n  Код, если настраиваете с другого компьютера: ${app.setupCode}`);
  console.log(`\n  База и копии:         ${dataDir}\n  Чтобы остановить — закройте это окно или нажмите Ctrl+C.\n`);
  if (app.ready()) daily(); setInterval(() => app.ready() && daily(), 36e5).unref();
});
let off = false; const stop = () => { if (off) return; off = true; app.stop(); process.exit(0); };
for (const x of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(x, stop);
