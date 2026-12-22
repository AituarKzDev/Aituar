// Обсуждение и файлы записи, колокольчик с уведомлениями.
import { h, icon, put, btn, menu, toast, oops, ask, dialog, popup, closePop, spinner, $ } from './dom.js';
import { S, T, call, newKey } from './api.js';
import { open } from './shell.js';
import { KINDS } from '../core/schema.js';
import { FILE_MAX } from '../core/talk.js';
import { fdt, fmt, today, count } from '../core/util.js';

export const initials = name => (String(name || '').match(/[a-zа-яёәғқңөұүһі]+/gi) || ['•']).slice(0, 2).map(x => x[0]).join('').toUpperCase();
const when = at => { const d = fdt(at); return at?.slice(0, 10) === today() ? 'сегодня, ' + d.split(' ').pop() : d; };
const size = n => n > 1e6 ? fmt(n / 1e6, 1) + ' МБ' : fmt(Math.max(1, n / 1e3)) + ' КБ';
const isPic = f => /^image\/(jpeg|png|webp|gif)$/.test(f.mime || '');
const ext = f => (f.name.match(/\.([a-zа-я0-9]{1,5})$/i)?.[1] || 'файл').toUpperCase();

/** Фото с телефона весит по 5–8 МБ: уменьшаем до разумного, чтобы не забивать диск. */
async function shrink(f) {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 700000 || !self.createImageBitmap) return f;
  try {
    const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, 2000 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close?.();
    const r = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85)); return r && r.size < f.size ? new File([r], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
  } catch { return f; }
}
const links = text => text.split(/(https?:\/\/[^\s<>"]+)/g).map((x, i) => i % 2 ? h('a', { href: x, target: '_blank', rel: 'noopener noreferrer' }, x) : x);

export function talkPart(kind, id, onchange) {
  const files = h('div.files'), list = h('ol.msgs'), foot = h('div'), box = h('div.talk-part', spinner()), call2 = new Set(); let d = null, seq = 0;
  const text = h('textarea.inp', { rows: 2, placeholder: 'Напишите сообщение', 'aria-label': 'Сообщение', onkeydown: e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); send(); } } });
  const load = async () => { const my = ++seq; let r; try { r = await call('talk', { kind, id }); } catch (e) { if (my === seq && !d) put(box, h('p.none', e.message)); return; } if (my !== seq) return; const first = !d; d = r; if (first) put(box, area, h('section.grp', h('h3', 'Обсуждение'), list, foot)); paint(); onchange?.(d); bellNow(); };
  const pick = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { up([...pick.files]); pick.value = ''; } });
  const area = h('section.grp.drop-in', { ondragover: e => { if (d?.can && e.dataTransfer.types.includes('Files')) { e.preventDefault(); area.classList.add('over'); } }, ondragleave: e => { if (!area.contains(e.relatedTarget)) area.classList.remove('over'); }, ondrop: e => { e.preventDefault(); area.classList.remove('over'); if (d?.can) up([...e.dataTransfer.files]); } });
  async function up(all) {
    if (!all.length) return; const b = $('.btn', area); if (b) b.disabled = true; let n = 0;
    for (const f0 of all) { try { const f = await shrink(f0); if (f.size > FILE_MAX) { toast(`«${f.name}» больше ${FILE_MAX / 1e6} МБ — не загружен`, 'bad'); continue; } if (b) b.lastChild.textContent = `Загружаем ${++n} из ${all.length}`; await T.upload(kind, id, f); } catch (e) { oops(e); } }
    if (n) toast(n > 1 ? `Прикреплено: ${count(n, 'файл', 'файла', 'файлов')}` : 'Файл прикреплён'); load();
  }
  const drop = async f => { if (await ask('Удалить файл?', `«${f.name}» исчезнет из карточки.`, 'Удалить', { danger: true })) try { await call('detach', { id: f.id }, newKey()); load(); } catch (e) { oops(e); } };
  const show = async f => {
    const u = await T.fileUrl(f.id); if (!u) return toast('В демо содержимое файлов живёт до обновления страницы', 'info');
    if (isPic(f)) return dialog({ title: f.name, cls: 'photo', body: h('img', { src: u, alt: f.name }), buttons: [{ label: 'Закрыть', main: true }] });
    const a = h('a', { href: u, download: f.name, target: '_blank', rel: 'noopener' }); if (f.mime === 'application/pdf' && S.mode === 'server') a.removeAttribute('download'); a.click();
  };
  const card = f => {
    const m = f.mine ? h('button.icon', { type: 'button', title: 'Удалить файл', 'aria-label': 'Удалить файл ' + f.name, onclick: () => drop(f) }, icon('x')) : null, pic = h('span.f-pic', ext(f));
    if (isPic(f)) Promise.resolve(T.fileUrl(f.id)).then(u => u && put(pic, h('img', { src: u, alt: '', loading: 'lazy' })));
    return h('div.file', h('button', { type: 'button', onclick: () => show(f) }, pic, h('span', h('b', f.name), h('small', `${size(f.size)} · ${f.by}, ${when(f.at)}`))), m);
  };
  const msg = x => h('li', { class: (x.auto ? 'auto' : x.mine ? 'mine' : '') + (x.fresh ? ' fresh' : '') }, x.auto ? h('span.m-ic', icon('info')) : h('span.ava', { 'aria-hidden': 'true' }, initials(x.name)), h('div', h('p.m-head', !x.auto && h('b', x.name), h('small', when(x.at)), x.to.length > 0 && !x.auto && h('small', 'для: ' + x.to.map(n => n.split(',')[0]).join(', '))), h('p.m-text', links(x.text))), (x.mine) && h('button.icon', { type: 'button', title: 'Удалить сообщение', 'aria-label': 'Удалить сообщение', onclick: async () => { if (await ask('Удалить сообщение?', x.text.slice(0, 200), 'Удалить', { danger: true })) try { await call('unsay', { id: x.id }, newKey()); load(); } catch (e) { oops(e); } } }, icon('x')));
  const whom = h('div.row.whom');
  const paintWhom = () => { const b = btn(call2.size ? 'Ещё' : 'Кому сообщить', () => menu(b, d.people.length ? d.people.map(p => ({ label: p.name, on: call2.has(p.id), run: () => { call2.has(p.id) ? call2.delete(p.id) : call2.add(p.id); paintWhom(); } })) : [{ head: 'Больше никому не видна эта запись' }]), { ic: 'person', cls: 'small ghost' }); put(whom, d.people.filter(p => call2.has(p.id)).map(p => h('button.pill.on', { type: 'button', title: 'Убрать', onclick: () => { call2.delete(p.id); paintWhom(); } }, p.name.split(',')[0], icon('x'))), b, h('span.grow'), btn('Отправить', send, { cls: 'main', title: 'Ctrl + Enter' })); };
  function paint() {
    put(area, h('header', h('h3', 'Файлы'), d.can && btn('Прикрепить', () => pick.click(), { ic: 'clip', cls: 'small' })), pick, d.files.length ? put(files, d.files.map(card)) : h('p.none', d.can ? 'Перетащите сюда скан накладной, фото или договор. С телефона можно сразу снять камерой.' : 'Файлов нет'));
    put(list, d.notes.map(msg)); if (!d.notes.length) put(list, h('li.none', 'Сообщений пока нет. Автор и менеджер записи увидят новое сообщение сразу.'));
    if (d.can && !foot.firstChild) put(foot, h('div.compose', text, whom)); if (d.can) paintWhom();
  }
  async function send() { const t = text.value.trim(); if (!t) return text.focus(); try { d = await call('say', { kind, id, text: t, at: [...call2] }, newKey()); text.value = ''; call2.clear(); paint(); onchange?.(d); text.focus(); } catch (e) { oops(e); } }
  load(); return { el: box, load, draft: () => !!text.value.trim() };
}

// ————— колокольчик —————
let bellNow = () => {};
export function bell() {
  let last = { n: 0, rows: [] }, was = null; const b = h('button.icon.bell', { type: 'button', title: 'Сообщения и уведомления', 'aria-label': 'Сообщения и уведомления', onclick: show }, icon('bell'));
  const paint = () => { put(b, icon('bell'), last.n > 0 && h('b', last.n > 99 ? '99+' : last.n)); b.setAttribute('aria-label', last.n ? `Непрочитанных сообщений: ${last.n}` : 'Сообщения и уведомления'); b.classList.toggle('on', last.n > 0); };
  const load = async loud => { try { last = await call('bell'); } catch { return; } paint(); const x = last.rows[0]; if (loud && x && x.nid !== was) toast(`${x.by ? x.by + ': ' : ''}${x.text}`, 'info', { action: 'Открыть', onaction: () => go1(x), ms: 9000 }); was = x?.nid || null; };
  const go1 = x => { closePop(); open({ kind: x.kind, id: x.id, sub: 'talk' }); };
  function show() {
    const el = h('div.bell-list', h('header', h('b', 'Уведомления'), last.n > 0 && h('button.link', { type: 'button', onclick: async () => { try { await call('seen', {}, newKey()); closePop(); load(); } catch (e) { oops(e); } } }, 'Всё прочитано')), last.rows.length ? last.rows.map(x => h('button', { type: 'button', onclick: () => go1(x) }, icon(KINDS[x.kind].icon), h('span', h('b', x.title), h('span', (x.by ? x.by.split(',')[0] + ': ' : '') + x.text), h('small', when(x.at))))) : h('p.none', 'Новых сообщений нет. Здесь появятся ответы в обсуждениях, согласования и поручения.'));
    popup(b, el, { width: 360, align: 'right' });
  }
  bellNow = () => load(); load(); return { el: b, load };
}
