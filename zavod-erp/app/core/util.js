// Общие функции: числа, даты, деньги прописью. Работают и на сервере, и в браузере.

const p10 = [1, 10, 100, 1000, 1e4, 1e5, 1e6];
export function rnd(x, dec = 2) {
  const v = Number(x);
  if (!Number.isFinite(v)) return 0;
  const k = p10[dec];
  // поправка на двоичную дробь: 1.005 → 1.01
  const r = Math.round((Math.abs(v) + 1e-9) * k) / k;
  return v < 0 ? -r || 0 : r;
}
export const r2 = x => rnd(x, 2);
export const r3 = x => rnd(x, 3);

/** Понимает «1 234,56», «1234.56», «12 %». Пустое и мусор — null. */
export function parseNum(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  if (s == null) return null;
  let t = String(s).replace(/[\s\u00a0\u202f'’₸%]/g, '').replace(/−/g, '-');
  if (!t) return null;
  const c = t.lastIndexOf(','), d = t.lastIndexOf('.');
  if (c >= 0 && d >= 0) t = c > d ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (c >= 0) t = (t.match(/,/g).length > 1) ? t.replace(/,/g, '') : t.replace(',', '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  return Number(t);
}

const NB = '\u00a0', TH = '\u202f';
export function fmt(x, dec = 0, minDec = 0) {
  if (x == null || x === '' || !Number.isFinite(Number(x))) return '';
  let s = Math.abs(rnd(x, dec)).toFixed(dec);
  if (dec > minDec) {
    while (s.length && s.endsWith('0') && s.split('.')[1].length > minDec) s = s.slice(0, -1);
    if (s.endsWith('.')) s = s.slice(0, -1);
  }
  let [a, b] = s.split('.');
  a = a.replace(/\B(?=(\d{3})+(?!\d))/g, TH);
  const neg = Number(x) < 0 && Number(s) !== 0;
  return (neg ? '−' : '') + a + (b ? ',' + b : '');
}
export const money = (x, sign = true) => x == null || x === '' ? '' : fmt(x, 2, Math.abs(r2(x) % 1) > 0.001 ? 2 : 0) + (sign ? NB + '₸' : '');
export const qty = x => fmt(x, 3);
/** Крупные суммы коротко: 12,4 млн ₸ */
export function short(x, sign = true) {
  const v = Number(x) || 0, a = Math.abs(v), t = sign ? NB + '₸' : '';
  if (a >= 1e9) return fmt(v / 1e9, 2) + NB + 'млрд' + t;
  if (a >= 1e6) return fmt(v / 1e6, a >= 1e8 ? 0 : 1) + NB + 'млн' + t;
  if (a >= 1e4) return fmt(v / 1e3, 0) + NB + 'тыс.' + t;
  return fmt(v, 0) + t;
}
export function plural(n, one, few, many) {
  const a = Math.abs(Math.trunc(n)) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
export const count = (n, one, few, many) => fmt(n) + NB + plural(n, one, few, many);

// --- даты: строки ГГГГ-ММ-ДД по местному времени, без сдвига часовых поясов ---
const pad = n => String(n).padStart(2, '0');
export const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
let fakeToday = null;
export const setToday = s => { fakeToday = s; };
export const today = () => fakeToday || iso(new Date());
export const nowISO = (d = new Date()) => iso(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
export const toDate = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(toDate(s)) === s;
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
/** «2026-12-22T10:00» + часы. */
export const addHours = (t, h) => { const d = new Date(t.slice(0, 16) + ':00'); d.setMinutes(d.getMinutes() + Math.round(h * 60)); return iso(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
export const diffDays = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const monthOf = s => String(s).slice(0, 7);
export const monthStart = s => monthOf(s) + '-01';
export const addMonths = (m, n) => { const [y, k] = m.split('-').map(Number); const d = new Date(y, k - 1 + n, 1, 12); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
export const monthDays = m => { const [y, k] = m.split('-').map(Number); return new Date(y, k, 0, 12).getDate(); };
export const monthEnd = s => monthOf(s) + '-' + pad(monthDays(monthOf(s)));
export const quarterStart = s => s.slice(0, 5) + pad(Math.floor((Number(s.slice(5, 7)) - 1) / 3) * 3 + 1) + '-01';
export const quarterEnd = s => monthEnd(addMonths(monthOf(quarterStart(s)), 2));
/** «4 квартал 2026» */
export const fquarter = s => `${Math.floor((Number(s.slice(5, 7)) - 1) / 3) + 1} квартал ${s.slice(0, 4)}`;
export const weekday = s => (toDate(s).getDay() + 6) % 7; // 0 — понедельник
export const weekStart = s => addDays(s, -weekday(s));
export const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
export const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const MONTHS_SH = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
export const DAYS_SH = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
export const fdate = s => s ? String(s).slice(8, 10) + '.' + String(s).slice(5, 7) + '.' + String(s).slice(0, 4) : '';
export const fday = s => s ? Number(String(s).slice(8, 10)) + NB + MONTHS_SH[Number(String(s).slice(5, 7)) - 1] : '';
export const fdateLong = s => s ? Number(s.slice(8, 10)) + ' ' + MONTHS_GEN[Number(s.slice(5, 7)) - 1] + ' ' + s.slice(0, 4) + ' г.' : '';
export const fdt = s => s ? fdate(s) + (s.length > 10 ? ' ' + s.slice(11, 16) : '') : '';
export const fmonth = m => m ? MONTHS[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) : '';
export const fmonthSh = m => m ? MONTHS_SH[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(2, 4) : '';
/** Разбирает 21.12.2026, 21.12.26, 2026-12-21, число Excel. */
export function parseDate(s) {
  if (s == null || s === '') return null;
  if (typeof s === 'number') return s > 20000 && s < 80000 ? iso(new Date(1899, 11, 30 + Math.floor(s), 12)) : null;
  const t = String(s).trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) { const r = m[1] + '-' + pad(m[2]) + '-' + pad(m[3]); return isDate(r) ? r : null; }
  m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; const r = y + '-' + pad(m[2]) + '-' + pad(m[1]); return isDate(r) ? r : null; }
  if (/^\d{5}(\.\d+)?$/.test(t)) return parseDate(Number(t));
  return null;
}

// --- прочее ---
const ABC = '0123456789abcdefghijklmnopqrstuvwxyz';
let uidLast = 0;
export function uid() {
  let t = Math.max(Date.now(), uidLast + 1); uidLast = t;
  let a = '';
  while (t > 0) { a = ABC[t % 36] + a; t = Math.floor(t / 36); }
  const b = new Uint8Array(6); globalThis.crypto.getRandomValues(b);
  return a + Array.from(b, x => ABC[x % 36]).join('');
}
export const isId = s => typeof s === 'string' && /^[a-z0-9_-]{1,40}$/i.test(s);
export const clone = o => o == null ? o : structuredClone(o);
export const cmp = (a, b) => a === b ? 0 : a == null || a === '' ? 1 : b == null || b === '' ? -1 : typeof a === 'string' ? a.localeCompare(b, 'ru', { numeric: true }) : a < b ? -1 : 1;
export const sum = (arr, f) => { let s = 0; for (const x of arr) s += Number(f ? f(x) : x) || 0; return s; };
export const by = (arr, f) => { const m = new Map(); for (const x of arr) { const k = f(x); const a = m.get(k); if (a) a.push(x); else m.set(k, [x]); } return m; };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const norm = s => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"'`„“”]/g, '').replace(/\s+/g, ' ').trim();
/** Имя организации без формы собственности и кавычек — для поиска дублей. */
export const orgKey = s => norm(s).replace(/(^|[\s,.])(тоо|ип|ао|зао|оао|ооо|гу|гкп|рг?п|кх|llp|жшс|товарищество с ограниченной ответственностью|индивидуальный предприниматель)(?=$|[\s,.])/g, ' ').replace(/[^a-zа-яәғқңөұүһі0-9]+/g, '');
export const digits = s => String(s ?? '').replace(/\D/g, '');
/** Телефон к виду +7XXXXXXXXXX (для сравнения и ссылок). */
export function phoneKey(s) {
  let d = digits(s);
  if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
  if (d.length === 10) d = '7' + d;
  return d.length >= 10 ? '+' + d : '';
}
export function phone(s) {
  const k = phoneKey(s);
  const m = k.match(/^\+7(\d{3})(\d{3})(\d{2})(\d{2})$/);
  return m ? `+7 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : String(s ?? '');
}
/** Контрольный разряд БИН/ИИН. Пустая строка — допустимо. */
export function binOk(s) {
  const d = digits(s);
  if (!s) return true;
  if (d.length !== 12) return false;
  const a = [...d].map(Number);
  let k = 0;
  for (let i = 0; i < 11; i++) k += a[i] * (i + 1);
  k %= 11;
  if (k === 10) { k = 0; const w = [3, 4, 5, 6, 7, 8, 9, 10, 11, 1, 2]; for (let i = 0; i < 11; i++) k += a[i] * w[i]; k %= 11; }
  return k !== 10 && k === a[11];
}
const mod97 = s => { let m = 0; for (const c of s) for (const d of String(parseInt(c, 36))) m = (m * 10 + Number(d)) % 97; return m; };
/** Номер счёта (ИИК): KZ, две контрольные цифры и ещё 16 знаков. Проверка та же, что у международных IBAN. */
export function iikOk(s) {
  const t = String(s ?? '').replace(/\s/g, '').toUpperCase(); return !t || /^KZ\d{2}[A-Z0-9]{16}$/.test(t) && mod97(t.slice(4) + t.slice(0, 4)) === 1;
}
/** Придуманный счёт для примеров: банка с кодом 000 не бывает, а контрольные цифры сходятся. */
export const sampleIik = n => { const b = '000DEMO' + String(n).padStart(9, '0'); return 'KZ' + String(98 - mod97(b + 'KZ00')).padStart(2, '0') + b; };
/** Текст в кодировке windows-1251: её ждут банки. Казахские буквы, которых там нет, заменяем похожими. */
export function to1251(s) {
  const kz = { Ә: 'А', ә: 'а', Ғ: 'Г', ғ: 'г', Қ: 'К', қ: 'к', Ң: 'Н', ң: 'н', Ө: 'О', ө: 'о', Ұ: 'У', ұ: 'у', Ү: 'У', ү: 'у', Һ: 'Х', һ: 'х', '₸': 'тг', '−': '-', '×': 'x', '³': '3', '²': '2' }, one = { Ё: 168, ё: 184, '№': 185, '«': 171, '»': 187, '—': 151, '–': 150, '…': 133, '“': 147, '”': 148, '„': 132, '’': 146, '‘': 145, І: 178, і: 179, '°': 176, '§': 167, '•': 149 };
  const out = []; for (const c of String(s).replace(/[ӘәҒғҚқҢңӨөҰұҮүҺһ₸−×³²]/g, c => kz[c])) { const n = c.codePointAt(0); out.push(n < 128 ? n : n >= 0x410 && n <= 0x44F ? n - 0x410 + 192 : n === 160 || n === 0x202F ? 32 : one[c] ?? 63); }
  return Uint8Array.from(out);
}

// --- сумма прописью ---
const U = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
const T = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
const H = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];
const R = [['', '', '', 0], ['тысяча', 'тысячи', 'тысяч', 1], ['миллион', 'миллиона', 'миллионов', 0], ['миллиард', 'миллиарда', 'миллиардов', 0], ['триллион', 'триллиона', 'триллионов', 0]];
export function words(n, fem = false) {
  n = Math.trunc(Math.abs(n));
  if (!n) return 'ноль';
  const out = [];
  for (let k = 0; n > 0; k++, n = Math.floor(n / 1000)) {
    const x = n % 1000;
    if (!x) continue;
    const f = k === 0 ? fem : R[k][3], p = [];
    p.push(H[Math.floor(x / 100)]);
    const y = x % 100;
    if (y < 20) p.push(f && y < 3 ? ['', 'одна', 'две'][y] : U[y]);
    else { p.push(T[Math.floor(y / 10)]); const z = y % 10; p.push(f && z < 3 ? ['', 'одна', 'две'][z] : U[z]); }
    if (k) p.push(plural(x, R[k][0], R[k][1], R[k][2]));
    out.unshift(p.filter(Boolean).join(' '));
  }
  return out.join(' ');
}
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
export function moneyWords(x) {
  const v = r2(Math.abs(x)), a = Math.floor(v + 1e-9), t = Math.round((v - a) * 100);
  return cap(words(a)) + ' тенге ' + pad(t) + ' тиын';
}
/** Количество прописью: «Тридцать три целых шесть десятых». */
export const qtyWords = x => {
  const v = r3(Math.abs(x)), a = Math.floor(v + 1e-9); let f = Math.round((v - a) * 1000), k = 3; if (!f) return cap(words(a)); while (f % 10 === 0) { f /= 10; k--; }
  return `${cap(words(a, true))} ${plural(a, 'целая', 'целых', 'целых')} ${words(f, true)} ${plural(f, ...[['десятая', 'десятых', 'десятых'], ['сотая', 'сотых', 'сотых'], ['тысячная', 'тысячных', 'тысячных']][k - 1])}`;
};
export { cap };

/** Ошибка, текст которой можно показать человеку. */
export class UserError extends Error {
  constructor(msg, extra) { super(msg); this.name = 'UserError'; this.user = true; Object.assign(this, extra); }
}
export const fail = (msg, extra) => { throw new UserError(msg, extra); };
