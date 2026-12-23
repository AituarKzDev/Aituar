// Обмен с интернет-банком в текстовом формате 1С (1CClientBankExchange): выписка и файл платежей.
import { r2, digits, fdate, today, nowISO, iikOk } from './util.js';

/** Как поля называются в файлах. Первым — привычное для казахстанских банков, дальше — другие варианты из выписок. */
const SIDE = w => ({
  Name: [w + 'Наименование', w + '1', w], Bin: [w + 'БИН_ИИН', w + 'БИНИИН', w + 'БИН', w + 'ИИН', w + 'ИНН'], Iik: [w + 'ИИК', w + 'РасчСчет', w + 'Счет'],
  Bank: [w + 'БанкНаименование', w + 'Банк1', w + 'Банк'], Bik: [w + 'БанкБИК', w + 'БИК'], Kbe: [w + 'КБЕ', w + 'Кбе', w + 'КБе', w + 'КОд'],
});
const pre = (p, o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [p + k, v]));
export const NAMES = {
  no: ['НомерДокумента', 'Номер'], date: ['ДатаДокумента', 'Дата'], sum: ['Сумма'], ...pre('pay', SIDE('Плательщик')), ...pre('rec', SIDE('Получатель')),
  purpose: ['НазначениеПлатежа'], knp: ['КодНазначенияПлатежа', 'КодНазПлатежа', 'КНП'], kbk: ['КодБК', 'КБК', 'ПоказательКБК'],
};
export const read = (d, role) => { for (const k of NAMES[role]) if (d[k]) return d[k]; return ''; };

/** Разбор файла. Названия полей у банков отличаются — берём все известные варианты. */
export function parseBank(text) {
  const head = {}, docs = []; let cur = null;
  for (const raw of String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const i = line.indexOf('='), key = (i < 0 ? line : line.slice(0, i)).trim(), val = i < 0 ? '' : line.slice(i + 1).trim();
    if (key === 'СекцияДокумент') { cur = { type: val }; continue; }
    if (key === 'КонецДокумента') { if (cur) docs.push(cur); cur = null; continue; }
    if (cur) cur[key] = val; else { head[key] = val; if (key === 'РасчСчет') (head.accounts ||= []).push(val); }
  }
  return { head, docs };
}
/** Чему научила выписка: как поля называет именно этот банк. По этим именам потом собираем файл платежей. */
export function learn({ head, docs }) {
  const names = {}; for (const [role, list] of Object.entries(NAMES)) { const k = list.find(n => docs.some(d => n in d)); if (k) names[role] = k; }
  const type = docs.find(d => /пор/i.test(d.type || ''))?.type || null, ver = /^[\d.]{1,8}$/.test(head['ВерсияФормата'] || '') ? head['ВерсияФормата'] : null;
  return names.payIik || names.recIik ? { names, ...(type ? { type } : {}), ...(ver ? { ver } : {}), on: today() } : null;
}
/** Имя поля: из выписки; если там его не было — по образцу соседнего (получатель ↔ плательщик), иначе привычное. */
function nameOf(role, fmt) {
  const n = fmt?.names || {}; if (n[role]) return n[role];
  const m = role.match(/^(pay|rec)(.+)$/); if (m) { const o = (m[1] === 'pay' ? 'rec' : 'pay') + m[2]; if (n[o]) return NAMES[role][NAMES[o].indexOf(n[o])]; }
  return NAMES[role][0];
}

/** КБе: первая цифра — резидент, вторая — сектор: 7 — компания, 9 — ИП и физлицо. */
export const kbeOf = p => p?.kbe || ({ too: '17', ao: '17', ip: '19', fl: '19' })[p?.form] || '';
export const cleanIik = s => String(s || '').replace(/\s/g, '').toUpperCase();
const line = s => String(s ?? '').replace(/[\r\n=]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Кому платим: компания или один сотрудник. */
export function payee(e, o) {
  if (o.partner) { const p = e.get('partner', o.partner); return p ? { kind: 'partner', id: p.id, name: p.full || p.name, bin: digits(p.bin), iik: cleanIik(p.iik), bank: p.bank || '', bik: cleanIik(p.bik), kbe: kbeOf(p) } : null; }
  if (o.employee) { const p = e.get('employee', o.employee); return p ? { kind: 'employee', id: p.id, name: p.name, bin: digits(p.iin), iik: cleanIik(p.iik), bank: '', bik: '', kbe: '19' } : null; }
  return null;
}
/** Взносы, которые банк принимает только со списком: кто, ИИН и сколько за каждого. */
export const LISTED = ['opv', 'opvr', 'so', 'oosms', 'vosms'];
export const needList = o => !!o.staff?.length || LISTED.includes(o.tax);
/** Чего не хватает, чтобы банк принял платёж. */
export function lacks(e, o) {
  const r = payee(e, o); if (needList(o)) return ['банку нужен список сотрудников']; if (!r) return ['не указано, кому платим'];
  const x = []; if (!r.iik) x.push('нет ИИК получателя'); else if (!iikOk(r.iik)) x.push('в ИИК получателя ошибка'); if (r.bin.length !== 12) x.push('нет БИН/ИИН получателя'); if (r.kind === 'partner' && !r.bik) x.push('нет БИК банка'); if (!r.kbe) x.push('нет КБе'); if (!/^\d{3}$/.test(o.knp || '')) x.push('нет КНП'); if (!line(o.purpose)) x.push('не написано, за что');
  return x;
}

/** Текст файла платежей. list — платежи с номером платёжки. */
export function bankText(e, account, list) {
  const org = e.org, f = account.fmt, d = fdate(today()), t = nowISO().slice(11, 19), N = r => nameOf(r, f), out = ['1CClientBankExchange', 'ВерсияФормата=' + (f?.ver || '2.00'), 'Кодировка=Windows', 'Отправитель=' + line(org.short || org.name), 'Получатель=' + line(account.bank), 'ДатаСоздания=' + d, 'ВремяСоздания=' + t, 'ДатаНачала=' + d, 'ДатаКонца=' + d, 'РасчСчет=' + cleanIik(account.iik), 'Документ=' + (f?.type || 'Платежное поручение')];
  for (const o of list) {
    const r = payee(e, o), put = (role, v) => { if (v) out.push(N(role) + '=' + line(v)); };
    out.push('СекцияДокумент=' + (f?.type || 'Платежное поручение'));
    put('no', o.doc); put('date', d); put('sum', r2(o.sum).toFixed(2));
    put('payName', org.name); put('payBin', digits(org.bin)); put('payIik', cleanIik(account.iik)); put('payBank', account.bank); put('payBik', cleanIik(account.bik)); put('payKbe', org.kbe || '17');
    put('recName', r.name); put('recBin', r.bin); put('recIik', r.iik); put('recBank', r.bank); put('recBik', r.bik); put('recKbe', r.kbe);
    put('purpose', line(o.purpose).slice(0, 420)); put('knp', o.knp); put('kbk', o.kbk);
    out.push('КонецДокумента');
  }
  out.push('КонецФайла'); return out.join('\r\n') + '\r\n';
}

/** Привычные коды назначения платежа. Остальные программа запоминает по прошлым платежам тому же получателю. */
export const KNP = { goods: '710', salary: '332', budget: '911', opv: '010', so: '012', oosms: '121', vosms: '122', ipn: '911', sn: '911' };
