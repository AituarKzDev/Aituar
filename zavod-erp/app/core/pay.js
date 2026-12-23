// Зарплата по законам Казахстана: ставки по годам, удержания, взносы завода, рабочий календарь, табель, средний заработок.
import { r2, r3, sum, cmp, today, monthOf, monthDays, monthEnd, addDays, addMonths, diffDays, weekday, digits } from './util.js';

/** То, что меняется каждый год. Поправить или добавить год можно без программиста: Настройки завода → «Налоги с зарплаты по годам». */
export const RATES = { 2026: { mrp: 4325, mzp: 85000, opvr: 3.5 }, 2027: { mrp: 4693, mzp: 110000, opvr: 4.5 } };
/** Остальное: проценты и границы. Вычет и порог — в МРП, границы взносов — в минимальных зарплатах (МЗП). */
const BASE = { opv: 10, opvMax: 50, vosms: 2, vosmsMax: 20, oosms: 3, oosmsMax: 40, so: 5, soMin: 1, soMax: 7, sn: 6, snMin: 14, ipn: 10, ipn2: 15, ipnFrom: 8500, ded: 30, dedYear: 360, opvrMax: 50, sick: 25 };

/** Ставки на дату. known = false: на этот год ничего не введено, взяты последние известные. */
export function payRates(org, date = today()) {
  const y = Number(String(date).slice(0, 4)), own = new Map((org?.pay || []).map(x => [x.year, Object.fromEntries(Object.entries(x).filter(([, v]) => v != null))])), years = [...new Set([...Object.keys(RATES).map(Number), ...own.keys()])].sort((a, b) => a - b);
  const from = years.filter(x => x <= y).pop() ?? years[0]; return { ...BASE, ...RATES[from], ...own.get(from), year: y, from, known: from === y };
}

/** Виды налогов и взносов: удерживаем из зарплаты / платит завод сверху. */
export const TAXES = [['opv', 'ОПВ', 'Пенсионные взносы работника', 1], ['vosms', 'ВОСМС', 'Медстрахование, взнос работника', 1], ['ipn', 'ИПН', 'Подоходный налог', 1], ['opvr', 'ОПВР', 'Пенсионные взносы завода', 0], ['so', 'СО', 'Социальные отчисления', 0], ['oosms', 'ООСМС', 'Медстрахование, отчисления завода', 0], ['sn', 'Соцналог', 'Социальный налог', 0]];
export const HELD = TAXES.filter(x => x[3]).map(x => x[0]), OVER = TAXES.filter(x => !x[3]).map(x => x[0]);
export const taxName = k => TAXES.find(x => x[0] === k)?.[1] || (k === 'hold' ? 'Прочие удержания' : 'Одной суммой');
/** Налоги за месяц платят до 25 числа следующего. */
export const taxTill = date => addMonths(monthOf(date), 1) + '-25';

/** Социальный вычет по закону, МРП в год, если в карточке не вписан другой. */
export const SOCIAL = { inv12: 5000, inv3: 882 };
const tg = x => Math.round(x + 1e-9), cap = (v, n, R) => Math.min(v, n * R.mzp);
/**
 * Налоги с начисленной за месяц суммы. em — карточка сотрудника, ytd — что уже учтено с начала года: {yt облагаемый доход, ys социальный вычет, yd базовый вычет}.
 * Неиспользованный вычет на следующий месяц не переносится — так с июля 2026 года разъясняет налоговый комитет.
 */
export function payTax(gross, em = {}, R, ytd = {}) {
  const c = em.cat || 'std', free = c === 'pens' || c === 'inv12', med = c === 'std'; gross = r2(gross); if (!(gross > 0)) return { opv: 0, vosms: 0, ipn: 0, opvr: 0, so: 0, oosms: 0, sn: 0, inc: 0, soc: 0, ded: 0 };
  const opv = free ? 0 : tg(cap(gross, R.opvMax, R) * R.opv / 100), vosms = med ? tg(cap(gross, R.vosmsMax, R) * R.vosms / 100) : 0, base = Math.max(0, gross - opv - vosms);
  const ded = r2(em.ded === false ? 0 : Math.min(base, R.ded * R.mrp, Math.max(0, R.dedYear * R.mrp - (ytd.yd || 0)))), soc = r2(Math.min(base - ded, Math.max(0, (em.dedx ?? SOCIAL[c] ?? 0) * R.mrp - (ytd.ys || 0))));
  const inc = r2(base - ded - soc), lim = R.ipnFrom * R.mrp, tax = x => Math.min(x, lim) * R.ipn / 100 + Math.max(0, x - lim) * R.ipn2 / 100, was = ytd.yt || 0;
  return {
    opv, vosms, ipn: tg(tax(was + inc) - tax(was)), inc, soc, ded,
    opvr: free || (em.born && em.born < '1975-01-01') ? 0 : tg(cap(gross, R.opvrMax, R) * R.opvr / 100),
    so: c === 'pens' ? 0 : tg(Math.min(Math.max(gross - opv, R.soMin * R.mzp), R.soMax * R.mzp) * R.so / 100),
    oosms: med ? tg(cap(gross, R.oosmsMax, R) * R.oosms / 100) : 0,
    sn: tg(Math.max(base, R.snMin * R.mrp) * R.sn / 100),
  };
}

/** Что уже начислено сотруднику с начала года до этого документа. */
export function yearBefore(eng, o, employee) {
  const r = { yt: 0, ys: 0, yd: 0 }, y = String(o.date).slice(0, 4);
  for (const d of eng.list('salary', x => x.posted && x.id !== o.id && x.date.slice(0, 4) === y && (x.date < o.date || (x.date === o.date && x._at < (o._at || '9'))))) for (const x of d.lines) if (x.employee === employee) { r.yt = r2(r.yt + (x.inc || 0)); r.ys = r2(r.ys + (x.soc || 0)); r.yd = r2(r.yd + (x.ded || 0)); }
  return r;
}

// ————— рабочий календарь —————
const HOLY = ['01-01', '01-02', '03-08', '03-15', '03-21', '03-22', '03-23', '05-01', '05-07', '05-09', '07-06', '10-25', '12-16'];
/** Курбан-айт каждый год в другой день; 7 января и Курбан-айт — выходные без переноса. */
const KURBAN = { 2026: '05-27', 2027: '05-16' }, years = new Map();
/** Праздники года вместе с переносами с субботы и воскресенья. */
export function holidays(y) {
  if (years.has(y)) return years.get(y); const s = new Set(HOLY.filter(x => !(y === 2026 && x === '03-15')).map(x => y + '-' + x));
  for (const d of [...s].sort()) if (weekday(d) > 4) { let n = d; while (weekday(n) > 4 || s.has(n)) n = addDays(n, 1); s.add(n); }
  s.add(y + '-01-07'); if (KURBAN[y]) s.add(y + '-' + KURBAN[y]); years.set(y, s); return s;
}
/** Нерабочий ли день для пятидневки или шестидневки. Переносы, введённые в настройках завода, важнее календаря. */
export function dayOff(org, d, week = 5) { const own = org?.offs?.find(x => x.date === d); return own ? !own.work : weekday(d) >= week || holidays(Number(d.slice(0, 4))).has(d); }
export const daysOf = m => Array.from({ length: monthDays(m) }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`);
export const workDays = (org, m, week = 5) => daysOf(m).filter(d => !dayOff(org, d, week)).length;

export const SCHED = [['5', 'Пятидневка', 8], ['6', 'Шестидневка', 7], ['22', 'Два дня через два', 11], ['13', 'Сутки через трое', 22]];
/** Сколько часов человек должен отработать в этот день по графику. */
export function planned(em, d, org) {
  if (!em || (em.hired && d < em.hired) || (em.fired && d > em.fired)) return 0; const s = em.sched || '5', h = em.hours || SCHED.find(x => x[0] === s)[2];
  if (s === '5') return dayOff(org, d, 5) ? 0 : h; if (s === '6') return dayOff(org, d, 6) ? 0 : weekday(d) === 5 ? em.hours || 5 : h;
  const n = ((diffDays(em.anchor || '2026-01-01', d) % 4) + 4) % 4; return s === '22' ? (n < 2 ? h : 0) : n === 0 ? h : 0;
}
/** Часы по графику на каждый день месяца. */
export const planOf = (em, m, org) => daysOf(m).map(d => planned(em, d, org));
/** Норма смен сотрудника за месяц: по его графику, без учёта приёма и увольнения в середине. */
export const normOf = (em, m, org) => planOf({ ...em, hired: null, fired: null }, m, org).filter(Boolean).length;

// ————— табель —————
/** Отметки: число — часы работы; буквы — почему человека не было. */
export const MARKS = [['О', 'Отпуск', 'vac'], ['Б', 'Больничный', 'sick'], ['К', 'Командировка', 'trip'], ['С', 'Без содержания', 'free'], ['Н', 'Неявка', 'miss'], ['Р', 'Декрет', 'baby']];
const CODES = new Set(MARKS.map(x => x[0]));
export const parseMarks = (s, n) => { const a = String(s || '').split(','); return Array.from({ length: n }, (_, i) => markOf(a[i])); };
/** Одна клетка: «8», «11,5» → часы, «о» → «О», прочее — пусто. */
export function markOf(v) { v = String(v ?? '').trim().toUpperCase().replace('O', 'О').replace('K', 'К').replace('C', 'С').replace('H', 'Н').replace('P', 'Р').replace('B', 'Б'); if (CODES.has(v)) return v; const x = parseFloat(v.replace(',', '.')); return x > 0 && x <= 24 ? String(r2(x)) : ''; }
/** Итоги строки. Отпуск и больничный оплачиваются за рабочие дни по графику, выходные внутри них не считаются. */
export function tally(marks, plan = []) {
  const r = { days: 0, hours: 0, vac: 0, sick: 0, miss: 0 };
  marks.forEach((x, i) => { const on = plan[i] > 0; if (x === 'О') r.vac += on; else if (x === 'Б') r.sick += on; else if (x === 'К') { r.days++; r.hours += plan[i] || 8; } else if (x === 'С' || x === 'Н' || x === 'Р') r.miss += on; else if (x) { r.days++; r.hours += Number(x); } });
  r.hours = r2(r.hours); return r;
}
/** Табели месяца, сведённые по сотрудникам. */
export function tabelOf(eng, m) {
  const r = new Map(), n = monthDays(m); for (const t of eng.list('tabel', x => monthOf(x.date) === m)) for (const x of t.lines) { const marks = parseMarks(x.m, n); if (marks.some(Boolean)) r.set(x.employee, { ...tally(marks, planOf(eng.get('employee', x.employee), m, eng.org)), marks }); } return r;
}

/** Средний дневной заработок за 12 месяцев до месяца m; если начислений ещё нет — из ставки. */
export function avgDay(eng, em, m) {
  const from = addMonths(m, -12); let v = 0, d = 0; for (const o of eng.list('salary', x => x.posted && monthOf(x.date) >= from && monthOf(x.date) < m)) for (const x of o.lines) if (x.employee === em.id) { v += (x.base || 0) + (x.bonus || 0); d += x.days || 0; }
  if (d > 0) return r2(v / d); if (em.pay === 'day') return em.rate || 0; if (em.pay === 'hour') return r2((em.rate || 0) * (em.hours || 8)); return em.pay === 'month' || !em.pay ? r2((em.rate || 0) / (normOf(em, m, eng.org) || 22)) : 0;
}

/** Начисление за месяц одному сотруднику: табель важнее нормы, введённые руками премия и удержание сохраняются. */
export function accrue(eng, em, { m, tab, vol, byDay, R, old = {} }) {
  const org = eng.org, norm = normOf(em, m, org), plan = planOf(em, m, org).filter(Boolean).length, days = tab ? tab.days : old.days ?? plan, hours = tab ? tab.hours : r2(days * (em.hours || SCHED.find(x => x[0] === (em.sched || '5'))[2])), rate = em.rate || 0, part = norm ? Math.min(1, days / norm) : 1;
  const base = em.pay === 'day' ? rate * days : em.pay === 'hour' ? rate * hours : em.pay === 'piece' ? rate * (tab ? sum(daysOf(m).filter((d, i) => /\d/.test(tab.marks[i])), d => byDay.get(d) || 0) : vol) : rate * part, avg = tab && (tab.vac || tab.sick) ? avgDay(eng, em, m) : 0;
  return { employee: em.id, days, base: Math.round(base), bonus: old.bonus || 0, vac: Math.round(avg * (tab?.vac || 0)), sick: Math.round(Math.min(avg * (tab?.sick || 0), R.sick * R.mrp)), hold: old.hold || 0 };
}
/** Заполнить ведомость: все, кто работал в этом месяце. */
export function staffPay(eng, o) {
  const m = monthOf(o.date), R = payRates(eng.org, o.date), tabs = tabelOf(eng, m), byDay = new Map(); for (const x of eng.list('output', x => x.posted && monthOf(x.date) === m)) byDay.set(x.date, r3((byDay.get(x.date) || 0) + (x.vol || 0)));
  const vol = o.m3 || r3(sum([...byDay.values()])), old = new Map((o.lines || []).map(x => [x.employee, x]));
  const lines = eng.list('employee', e => !(e.fired && e.fired < m + '-01') && !(e.hired && e.hired > monthEnd(o.date))).sort((a, b) => cmp(a.dept, b.dept) || cmp(a.name, b.name)).map(em => accrue(eng, em, { m, tab: tabs.get(em.id), vol, byDay, R, old: old.get(em.id) })).filter(x => x.base || x.bonus || x.hold || x.vac || x.sick);
  return { m3: vol, work: workDays(eng.org, m), lines };
}
/** Кому сколько ещё не выплатили. */
export const staffDue = eng => [...eng.ledger.balBy('3350', 'employee')].map(([employee, x]) => ({ employee, sum: r2(-x.v) })).filter(x => x.employee && x.sum >= 1).sort((a, b) => cmp(eng.name('employee', a.employee), eng.name('employee', b.employee)));
/** Табель по графику: новые люди добавляются, пустые строки заполняются, отмеченное вручную не трогаем. */
export function fillTabel(eng, o) {
  const m = monthOf(o.date), other = new Set(eng.list('tabel', x => x.id !== o.id && monthOf(x.date) === m).flatMap(x => x.lines.map(l => l.employee))), have = new Map((o.lines || []).map(x => [x.employee, x]));
  const list = eng.list('employee', e => (!o.dept || e.dept === o.dept) && !other.has(e.id) && !have.has(e.id) && !(e.fired && e.fired < m + '-01') && !(e.hired && e.hired > monthEnd(o.date))).sort((a, b) => cmp(a.name, b.name));
  const byPlan = id => planOf(eng.get('employee', id), m, eng.org).map(h => h ? String(h) : '').join(',');
  o.lines = [...(o.lines || []).map(x => /[^,\s]/.test(x.m || '') ? x : { ...x, m: byPlan(x.employee) }), ...list.map(e => ({ employee: e.id, m: byPlan(e.id) }))];
}
/** Дата рождения из ИИН: первые шесть цифр — дата, седьмая — век и пол. */
export function bornOf(iin) { const x = digits(iin); if (x.length !== 12) return null; const c = Number(x[6]), y = (c <= 2 ? 1800 : c <= 4 ? 1900 : 2000) + Number(x.slice(0, 2)), s = `${y}-${x.slice(2, 4)}-${x.slice(4, 6)}`; return c >= 1 && c <= 6 && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) ? s : null; }
