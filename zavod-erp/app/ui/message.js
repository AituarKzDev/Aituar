// Сообщение клиенту: выбрать готовый текст, поправить, открыть WhatsApp.
import { h, toast, dialog, field, put } from './dom.js';
import { S, call, newKey } from './api.js';
import { phone, phoneKey } from '../core/util.js';
import { greet, waLink, canWrite } from '../core/messages.js';
import { baseOf } from '../core/rights.js';

export const mayWrite = (kind, o) => canWrite(kind) && baseOf(S.user) !== 'viewer' && !o._del;

/** Скопировать текст. Буфер обмена браузер даёт не всегда — тогда копируем по-старому, через выделение. */
export async function copyText(text, box) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* по обычному адресу в сети завода нового способа нет */ }
  const t = box || h('textarea', { value: text, style: { position: 'fixed', opacity: 0 } }); if (!box) document.body.append(t); t.focus(); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } if (!box) t.remove(); return ok;
}

const FILES = { recon: 'Акт сверки', docs: 'Накладную и паспорт', pay: 'Счёт', quote: 'Коммерческое предложение' };

export async function writeTo(kind, id) {
  const d = await call('texts', { kind, id }); if (!d.list.length) return dialog({ title: 'Написать клиенту', body: h('p', 'Для этой записи готовых сообщений нет.'), buttons: [{ label: 'Понятно', main: true }] });
  let cur = d.list[0], who = d.people[0] || null, touched = false, logged = null; const deal = kind === 'deal';
  const text = h('textarea.inp.msg-text', { rows: 13, 'aria-label': 'Текст сообщения', oninput: () => { touched = true; } }), tel = h('input.inp', { type: 'tel', inputmode: 'tel', placeholder: '+7 700 000 00 00', 'aria-label': 'Телефон', oninput: () => { sel.value = ''; } });
  const sel = h('select.inp', { 'aria-label': 'Кому', onchange: () => { who = d.people.find(p => p.id === sel.value) || null; tel.value = who ? phone(who.phone) : ''; text.value = greet(text.value, who?.name); if (!who) tel.focus(); } }, d.people.map(p => h('option', { value: p.id }, p.label)), h('option', { value: '' }, d.people.length ? 'Другой номер' : 'Введите номер'));
  const note = h('p.hint'), pills = h('div.pills.msg-list'), log = h('input', { type: 'checkbox', checked: true });
  const pick = async (x, user) => {
    if (user && touched && x !== cur && !(await dialog({ title: 'Заменить текст?', body: h('p', 'Вы поправили сообщение. Новый текст его заменит.'), buttons: [{ label: 'Оставить мой' }, { label: 'Заменить', main: true, value: true }] }))) return;
    cur = x; touched = false; const p = d.people.find(p => p.id === x.to) || (who?.id === 'driver' ? d.people[0] : who) || null; who = p; sel.value = p?.id || ''; tel.value = p ? phone(p.phone) : tel.value;
    text.value = p?.name ? greet(x.text, p.name) : x.text; put(note, FILES[x.id] ? `${FILES[x.id]} прикрепите в самом WhatsApp: здесь «Печать», затем «Сохранить как PDF».` : ''); note.hidden = !FILES[x.id];
    put(pills, d.list.map(y => h('button', { type: 'button', class: 'pill' + (y === cur ? ' on' : ''), 'aria-pressed': String(y === cur), onclick: () => pick(y, true) }, y.label)));
  };
  const done = async () => { if (log.checked && logged !== cur.id) { logged = cur.id; await call('texted', { kind, id, label: cur.label, text: deal ? '' : text.value }, newKey()); } return true; };
  await pick(cur);
  await dialog({
    title: 'Написать в WhatsApp', cls: 'wide msg', body: [h('p.hint', d.title), d.list.length > 1 && pills, h('div.fields', field('Кому', sel), field('Телефон', tel)), field('Сообщение', text, { wide: true }), note, h('label.mini-check', log, deal ? 'Записать в историю заявки' : 'Записать в обсуждение, что написали')],
    buttons: [{ label: 'Скопировать текст', ic: 'copy', run: async () => { if (!(await copyText(text.value, text))) return toast('Браузер не дал скопировать. Выделите текст и нажмите Ctrl + C.', 'info'), undefined; toast('Текст скопирован'); await done(); } },
      { label: 'Открыть WhatsApp', main: true, ic: 'chat', run: async () => {
        if (!text.value.trim()) return toast('Напишите сообщение', 'info'), undefined; const k = phoneKey(tel.value); if (!k) { tel.focus(); return toast('Введите номер телефона', 'info'), undefined; }
        if (S.mode === 'demo') toast('Это демо: номера вымышленные, поэтому WhatsApp не открываем. В рабочей программе он откроется с этим текстом.', 'info', { ms: 9000 }); else window.open(waLink(k, text.value), '_blank', 'noopener');
        return done();
      } }],
  });
  return !!logged;
}
