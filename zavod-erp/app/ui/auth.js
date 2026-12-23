// Вход, первый запуск и смена пароля.
import { h, icon, put, btn, field, oops, toast, dialog, spinner } from './dom.js';
import { S, T } from './api.js';
import { ROLES } from '../core/rights.js';
import { logo, hero, SLOGAN } from './brand.js';

/** Рамка экранов входа: слева знак завода, справа форма. */
export const frame = (...kids) => h('div.auth', h('div.auth-hero', { 'aria-hidden': 'true' }, hero(), h('p', 'Заявки, производство, склад, отгрузка и деньги завода в одной программе')), h('div.auth-box', logo({ tag: true }), kids));
const pass = (o = {}) => { const i = h('input.inp', { type: 'password', autocomplete: 'current-password', ...o }), b = h('button.go', { type: 'button', 'aria-label': 'Показать пароль', onclick: () => { i.type = i.type === 'password' ? 'text' : 'password'; } }, icon('eye')); return { i, el: h('div.ref.has', i, b) }; };
/** Форма: Enter отправляет, ошибки показываются под полями. */
function form(F, main, run, ...extra) {
  const err = h('p.t-bad', { role: 'alert' }), b = h('button.btn.main', { type: 'submit' }, h('span', main));
  const f = h('form.auth-form', { novalidate: true, onsubmit: async e => { e.preventDefault(); err.textContent = ''; b.disabled = true; for (const x of f.querySelectorAll('.err-text')) x.remove(); try { await run(); } catch (x) { err.textContent = x.message; for (const [k, m] of Object.entries(x.fields || {})) F[k]?.closest('.fld')?.append(h('small.err-text', m)); } finally { b.disabled = false; } } }, extra, err, b); return f;
}
const shell = (host, ...kids) => { put(host, frame(kids)); host.querySelector('input:not([type=radio])')?.focus(); };

export function loginView(host, st, done) {
  const login = h('input.inp', { type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' }), p = pass(), go = async (l, pw) => { await T.raw('login', { login: l, password: pw }); await done(); };
  shell(host, h('h1', 'Вход'), (st.org.short || st.org.name) && h('p.hint', st.org.name || st.org.short), form({ login, password: p.i }, 'Войти', () => go(login.value, p.i.value), field('Логин', login, { wide: 1 }), field('Пароль', p.el, { wide: 1 })),
    st.demoUsers ? h('section.demo-in', h('h3', 'Пример завода: войти в роли'), h('div', st.demoUsers.map(u => h('button', { type: 'button', onclick: () => go(u.login, 'demo-demo').catch(oops) }, h('b', (ROLES[u.role]?.name || '')), h('small', u.name))))) : h('p.hint', 'Забыли пароль? Новый задаст администратор: «Настройки → Пользователи».'));
}

export function setupView(host, st, done) {
  let mode = 'demo'; const F = { name: h('input.inp', { type: 'text', value: 'ТОО «Stroygood»', autocomplete: 'organization' }), user: h('input.inp', { type: 'text', autocomplete: 'name' }), login: h('input.inp', { type: 'text', value: 'admin', autocomplete: 'username', autocapitalize: 'none' }), code: h('input.inp', { type: 'text', inputmode: 'numeric', autocomplete: 'off' }) }, p = pass({ autocomplete: 'new-password' }), nameBox = field('Название завода', F.name, { wide: 1 });
  const pick = (v, t, s) => h('label', h('input', { type: 'radio', name: 'mode', value: v, checked: v === mode, onchange: () => { mode = v; nameBox.hidden = v === 'demo'; } }), h('span', h('b', t), h('small', s))); nameBox.hidden = true;
  shell(host, h('h1', 'Первый запуск'), form({ ...F, password: p.i }, 'Начать работу', async () => { await T.raw('setup', { mode, name: F.name.value, user: F.user.value, login: F.login.value, password: p.i.value, code: F.code.value }); await done(); },
    h('div.modes', pick('demo', 'Сначала посмотреть на примере', 'Вымышленный завод с клиентами и документами за три месяца. Потом данные убираются одной кнопкой.'), pick('new', 'Сразу начать свой завод', 'Пустая база. Блоки, рецептура и прайс внесены как образец.')), nameBox,
    h('p.hint', 'Вы будете администратором. Остальным сотрудникам входы создадите внутри.'), field('Ваше имя', F.user, { wide: 1 }), h('div.two', field('Логин', F.login), field('Пароль, от 6 знаков', p.el)), !st.local && field('Код из окна программы на сервере', F.code, { wide: 1, hint: 'Его видно на том компьютере, где запущена программа' })));
}

export function passView(host, done) {
  const a = pass(), b = pass({ autocomplete: 'new-password' });
  shell(host, h('h1', 'Придумайте свой пароль'), form({ old: a.i, password: b.i }, 'Сохранить', async () => { await T.raw('password', { old: a.i.value, password: b.i.value }); toast('Пароль изменён'); await done(); }, h('p.hint', 'Временный пароль вам дал администратор. Новый будете знать только вы.'), field('Временный пароль', a.el, { wide: 1 }), field('Новый пароль', b.el, { wide: 1 })));
}
export async function changePass() {
  const a = pass(), b = pass({ autocomplete: 'new-password' });
  const r = await dialog({ title: 'Сменить пароль', body: [field('Нынешний пароль', a.el, { wide: 1 }), field('Новый пароль, от 6 знаков', b.el, { wide: 1 }), h('p.hint', 'На других устройствах нужно будет войти заново.')], buttons: [{ label: 'Отмена' }, { label: 'Сменить', main: true, run: async () => { await T.raw('password', { old: a.i.value, password: b.i.value }); return true; } }] }); if (r) toast('Пароль изменён');
}
