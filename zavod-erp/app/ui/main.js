// Запуск программы.
import { h, put, $, btn, toast, oops, spinner, ask, local } from './dom.js';
import { S, T, on, boot } from './api.js';
import { mount, unmount, setViews, theme, go, current, drafts, restore, closeAll, forget } from './shell.js';
import { listView } from './list.js';
import { formView } from './form.js';
import { reportView } from './report.js';
import { cubeView } from './cube.js';
import { homeView, workView } from './work.js';
import { adminView, startClean } from './admin.js';
import { bell } from './talk.js';
import { loginView, setupView, passView, changePass, frame } from './auth.js';
import { ROLES } from '../core/rights.js';

const host = $('#app');
setViews({ home: homeView, l: listView, d: formView, n: formView, r: reportView, c: cubeView, w: workView, s: adminView }, bell);

async function start() {
  let st; try { st = await T.raw('state'); } catch (e) { return put(host, frame(h('h1', 'Программа не отвечает'), h('p', e.message), h('div', btn('Повторить', () => { put(host, spinner()); start(); }, { cls: 'main', ic: 'refresh' })))); }
  if (!st.ready) return setupView(host, st, start); if (!st.user) return loginView(host, st, start);
  await boot(); if (S.info.mustPass) return passView(host, start);
  const again = async () => { T.stop(); unmount(); put(host, spinner()); await start(); }, demo = S.mode === 'demo';
  mount(host, {
    password: !demo && changePass, logout: !demo && (async () => { if (!(await closeAll())) return; try { await T.raw('logout'); await again(); } catch (e) { oops(e); } }),
    roles: () => demo ? ['-', { head: 'Посмотреть глазами сотрудника' }, ...T.users.map(u => ({ label: (ROLES[u.role]?.name || ''), sub: u.name, ic: 'person', on: u.id === S.user.id, run: async () => { await T.raw('be', { id: u.id }); location.hash = ''; await again(); } }))] : S.org.demo && S.user.role === 'admin' ? [{ label: 'Закончить с примером, начать свой завод', ic: 'factory', run: startClean }] : [],
    reset: demo && (async () => { if (await ask('Вернуть демо к началу?', 'Всё, что вы здесь создали и изменили, пропадёт.', 'Вернуть')) { forget(); T.raw('reset'); } }),
  });
  T.live(); if (demo && T.full) toast('В памяти браузера кончилось место: новые изменения не переживут обновление страницы', 'warn');
}
let out = false; on('auth', async () => { if (out) return; out = true; T.stop(); unmount(); await start(); toast('Сеанс закончился. Войдите ещё раз.', 'info'); out = false; });
theme(); put(host, spinner()); const begun = start().catch(e => { console.error(e); put(host, frame(h('h1', 'Не получилось запустить'), h('p', e.message), h('div', btn('Обновить страницу', () => location.reload(), { cls: 'main' })))); });
// демо по ссылке: вышла новая версия — незаписанное возвращается на экран
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ drafts: drafts(), cur: current()?.route })); hot?.ready?.(d => begun.then(() => restore(d?.drafts, d?.cur)));
