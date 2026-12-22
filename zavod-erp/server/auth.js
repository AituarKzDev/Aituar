// Вход в программу: пароли хранятся только в виде хеша scrypt, сессия — случайный ключ в cookie.
import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { fail, norm, nowISO } from '../app/core/util.js';

const sc = promisify(scrypt), DAYS = 30, N = 16384;
const sha = t => createHash('sha256').update(t).digest('hex');

export async function hashPass(p) { const salt = randomBytes(16); return ['s1', N, salt.toString('base64'), (await sc(p, salt, 32, { N })).toString('base64')].join('$'); }
export async function checkPass(p, h) {
  const [v, n, salt, key] = String(h || '').split('$'); if (v !== 's1') return false;
  const a = Buffer.from(key, 'base64'), b = await sc(String(p), Buffer.from(salt, 'base64'), a.length, { N: Number(n) });
  return a.length === b.length && timingSafeEqual(a, b);
}
export function goodPass(p, login) {
  p = String(p ?? '');
  if (p.length < 6) fail('Пароль — не короче 6 знаков', { code: 'fields', fields: { password: 'Не короче 6 знаков' } });
  if (p.length > 200) fail('Слишком длинный пароль');
  if (login && norm(p) === norm(login)) fail('Пароль не должен совпадать с логином', { code: 'fields', fields: { password: 'Совпадает с логином' } });
  return p;
}

export class Auth {
  constructor(eng, store) { this.eng = eng; this.store = store; this.fails = new Map(); this.dummy = hashPass(randomBytes(12).toString('hex')); }

  // Подбор пароля: после 5 ошибок — пауза, каждая следующая ошибка её удваивает (до 15 минут)
  _wait(key) { const f = this.fails.get(key); if (!f) return 0; if (Date.now() - f.at > 9e5 * 2) { this.fails.delete(key); return 0; } return f.n < 5 ? 0 : Math.max(0, f.at + Math.min(9e5, 15e3 * 2 ** (f.n - 5)) - Date.now()); }
  _fail(key) { const f = this.fails.get(key) || { n: 0 }; f.n++; f.at = Date.now(); this.fails.set(key, f); if (this.fails.size > 5000) this.fails.delete(this.fails.keys().next().value); }

  async login(login, password, ip, ua) {
    login = norm(login); const keys = ['u:' + login + '|' + ip, 'i:' + ip];
    const w = Math.max(this._wait(keys[0]), this.fails.get(keys[1])?.n > 30 ? this._wait(keys[1]) : 0);
    if (w > 0) fail(`Слишком много неверных попыток. Подождите ${Math.ceil(w / 1000)} с.`, { code: 'wait' });
    const u = this.eng.list('user', x => x.login === login)[0], a = u && this.store.q.getAuth.get(u.id);
    const ok = await checkPass(password, a?.hash || await this.dummy);      // время ответа одинаковое, есть такой логин или нет
    if (!ok || !a || !u) { keys.forEach(k => this._fail(k)); fail('Неверный логин или пароль', { code: 'login' }); }
    if (u.off) fail('Вход для этого пользователя закрыт. Обратитесь к администратору.', { code: 'login' });
    this.fails.delete(keys[0]);
    return { user: u, token: this.open(u.id, ip, ua) };
  }
  open(user, ip, ua) { const t = randomBytes(32).toString('base64url'), n = Date.now(); this.store.q.oldS.run(n - DAYS * 864e5); this.store.q.addS.run(sha(t), user, n, n, ip || '', String(ua || '').slice(0, 200)); return t; }
  /** Кто пришёл: пользователь по ключу из cookie или null. */
  who(token) {
    if (!token || token.length > 100) return null;
    const id = sha(token), s = this.store.q.getS.get(id); if (!s) return null;
    const n = Date.now(); if (n - s.seen > DAYS * 864e5) { this.store.q.delS.run(id); return null; }
    if (n - s.seen > 36e5) this.store.q.seenS.run(n, id);
    const u = this.eng.get('user', s.user);
    return u && !u._del && !u.off ? u : null;
  }
  logout(token) { if (token) this.store.q.delS.run(sha(token)); }
  must(user) { return !!this.store.q.getAuth.get(user.id)?.must; }
  has() { return new Set(this.store.q.withAuth.all().map(x => x.user)); }
  async set(userId, password, must, keep) {
    const u = this.eng.get('user', userId); if (!u) fail('Пользователь не найден');
    this.store.q.setAuth.run(userId, await hashPass(goodPass(password, u.login)), must ? 1 : 0, nowISO());
    this.store.q.delU.run(userId, keep ? sha(keep) : '');                    // остальные устройства выходят
  }
  async change(user, old, password, token) {
    const key = 'p:' + user.id, w = this._wait(key); if (w > 0) fail(`Подождите ${Math.ceil(w / 1000)} с.`, { code: 'wait' });
    if (!await checkPass(old, this.store.q.getAuth.get(user.id)?.hash)) { this._fail(key); fail('Старый пароль неверный', { code: 'fields', fields: { old: 'Неверный' } }); }
    await this.set(user.id, password, false, token);
  }
}
