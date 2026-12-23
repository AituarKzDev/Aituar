// Закрытие месяца: что ещё внести, что проверить и когда запереть период от правок.
import { r2, r3, sum, cmp, fail, today, addDays, addMonths, monthOf, monthEnd, monthDays, fdate, fmonth, money, qty, fmt, count, plural } from './util.js';
import { KINDS, docTitle } from './schema.js';
import { isBoss, canReport } from './rights.js';
import { runChecks } from './check.js';
import { vatDue } from './reports-tax.js';
import { payDue } from './reports-pay.js';
import { tabelOf, taxName } from './pay.js';
import { heldAdvances } from './reports-ops.js';

const COST = new Set(['8110', '7110', '7210', '7310', '7470']);
const okMonth = m => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/** Статьи расходов по месяцам: по ним видно, что обычно бывает, а в этом месяце забыли. */
function costArticles(e, m) {
  const by = new Map();
  for (const x of e.ledger.ensure().entries) { const k = monthOf(x.date); if (k > m || k < addMonths(m, -3)) continue; if (COST.has(x.dr) && x.a.article && (x.kind === 'receipt' || x.kind === 'payout')) { const a = by.get(x.a.article) || by.set(x.a.article, new Map()).get(x.a.article); a.set(k, r2((a.get(k) || 0) + x.v)); } }
  const prev = [addMonths(m, -1), addMonths(m, -2)], miss = [];
  for (const [id, a] of by) if (!a.has(m) && prev.every(k => a.has(k))) miss.push({ id, name: e.name('article', id), was: a.get(prev[0]) });
  return miss.sort((a, b) => b.was - a.was);
}

export function closeSteps(e, { month } = {}, user) {
  const t = today(), cur = monthOf(t), m = okMonth(month) && month <= cur ? month : addMonths(cur, -1), from = m + '-01', to = monthEnd(from), full = m < cur;
  const inM = o => o.date >= from && o.date <= to, L = e.ledger.ensure(), steps = [], add = (id, title, state, text, x = {}) => steps.push({ id, title, state, text, ...x });
  // 1. черновики
  const drafts = []; for (const [k, K] of Object.entries(KINDS)) if (K.posts) for (const o of e.all(k)) if (!o._del && !o.posted && inM(o) && !(k === 'shipment' && o.state === 'cancel') && !(k === 'repair' && o.state === 'plan') && !(k === 'payout' && o.state === 'no')) drafts.push([k, o]);
  add('drafts', 'Провести все документы', drafts.length ? 'todo' : 'ok', drafts.length ? `Не проведено: ${drafts.length}. В учёт они не попали.` : 'Непроведённых документов за месяц нет', { links: drafts.slice(0, 8).map(([k, o]) => ({ kind: k, id: o.id, text: docTitle(k, o) })) });
  // 2. регулярные расходы
  const miss = costArticles(e, m);
  add('costs', 'Внести расходы месяца: газ, электричество, аренду, услуги', miss.length ? 'todo' : 'ok', miss.length ? 'Были в двух прошлых месяцах, а в этом их нет:' : 'Все расходы, которые бывают каждый месяц, внесены', { rows: miss.map(x => ({ label: x.name, v: x.was, t: 'm', sub: 'было в прошлом месяце' })), open: { kind: 'receipt', make: 1 }, openLabel: 'Внести поступление' });
  // 3. табель, зарплата и налоги с неё
  const staff = e.list('employee', x => x.rate && !(x.fired && x.fired < from) && !(x.hired && x.hired > to)), sal = e.list('salary', o => o.posted && inM(o));
  const tabs = tabelOf(e, m), noTab = staff.filter(x => !tabs.has(x.id));
  if (staff.length) add('tabel', 'Заполнить табели', !noTab.length ? 'ok' : sal.length ? 'tip' : 'todo', !noTab.length ? `Отмечены все: ${count(staff.length, 'сотрудник', 'сотрудника', 'сотрудников')}` : `Без табеля: ${noTab.slice(0, 4).map(x => x.name).join(', ')}${noTab.length > 4 ? ` и ещё ${noTab.length - 4}` : ''}. Им начислится полная норма дней.`, { links: e.list('tabel', inM).map(o => ({ kind: 'tabel', id: o.id, text: docTitle('tabel', o) })), ...(noTab.length ? { open: { kind: 'tabel', make: 1, preset: { date: to } }, openLabel: 'Новый табель' } : {}) });
  if (staff.length || sal.length) add('salary', 'Начислить зарплату', sal.length ? 'ok' : 'todo', sal.length ? `Начислена, документов: ${sal.length}` : `Сотрудников со ставкой: ${staff.length}, начисления за месяц нет`, sal.length ? { links: sal.map(o => ({ kind: 'salary', id: o.id, text: docTitle('salary', o) })) } : { open: { kind: 'salary', make: 1, preset: { date: full ? to : t } }, openLabel: 'Начислить' });
  const late = payDue(e).filter(x => x.till <= to && x.till < t);
  if (staff.length || sal.length) add('paytax', 'Заплатить налоги с прошлой зарплаты', late.length ? 'warn' : 'ok', late.length ? `Просрочено: ${[...new Set(late.map(x => taxName(x.tax)))].join(', ')} — всего ${money(Math.round(sum(late, x => x.left)))}` : 'Просроченных налогов с зарплаты нет', { open: { report: 'payroll' }, openLabel: 'Зарплата и налоги' });
  // деньги под отчётом: пока сотрудник не отчитался, расхода в учёте нет
  const held = heldAdvances(e, to), lateA = held.filter(x => x.late);
  if (held.length || e.list('advrep', inM).length) add('advance', 'Собрать авансовые отчёты', lateA.length ? 'warn' : held.length ? 'tip' : 'ok', held.length ? `Под отчётом осталось ${money(Math.round(sum(held, x => x.v)))}: ${held.slice(0, 4).map(x => x.name).join(', ')}${held.length > 4 ? ` и ещё ${held.length - 4}` : ''}. ${lateA.length ? 'Дольше месяца — пора отчитаться или вернуть.' : 'Пока нет отчёта, эти деньги не попали в расходы.'}` : 'Все отчитались', { open: { report: 'advances' }, openLabel: 'Подотчётные деньги' });
  // 4. пересчёт склада и счётчики
  const inv = e.list('inventory', o => o.posted && o.date >= addDays(to, -5) && o.date <= addDays(to, 5));
  add('stock', 'Пересчитать склад', inv.length ? 'ok' : 'tip', inv.length ? 'Инвентаризация в конце месяца проведена' : 'Инвентаризации в конце месяца не было. Не обязательно, но так находят пересорт и потери.', inv.length ? { links: inv.map(o => ({ kind: 'inventory', id: o.id, text: docTitle('inventory', o) })) } : { open: { kind: 'inventory', make: 1 }, openLabel: 'Начать пересчёт' });
  const met = e.list('meter', inM); add('meter', 'Записать показания счётчиков', met.length ? 'ok' : 'tip', met.length ? `Записей за месяц: ${met.length}` : 'Показаний за месяц нет — отчёт по энергии будет пустым', met.length ? {} : { open: { kind: 'meter', make: 1 }, openLabel: 'Записать' });
  // 5. себестоимость: норма и факт
  let made = 0, v7011 = 0, conv = 0, vol = 0; for (const x of L.entries) { if (x.date < from || x.date > to) continue; if (x.dr === '1320' && x.cr === '8110') made += x.v; if (x.dr === '7011') v7011 += x.v; if (x.dr === '8110' && x.kind !== 'batch' && x.kind !== 'output') conv += x.v; }
  for (const o of e.all('output')) if (o.posted && !o._del && inM(o)) vol += o.vol + o.vol2;
  const rc = e.recipes.filter(r => !r.off && r.conv), plan = rc.length ? sum(rc, r => r.conv) / rc.length : 0, fact = vol ? conv / vol : 0, pct = made ? v7011 / made * 100 : 0;
  if (vol) add('cost', 'Сверить себестоимость с нормой', !full ? 'tip' : Math.abs(pct) > 10 ? 'warn' : 'ok', !full ? 'Месяц ещё идёт — сравнить можно будет после его конца' : Math.abs(pct) < 0.05 ? 'Факт совпал с нормой' : `Факт ${v7011 > 0 ? 'дороже' : 'дешевле'} нормы на ${fmt(Math.abs(pct), 1)} % (${money(Math.round(Math.abs(v7011)))}). Разница уже учтена в прибыли.`, { rows: [{ label: 'Передел на 1 м³ по факту', v: r2(fact), t: 'm' }, { label: 'В рецептурах (в среднем)', v: r2(plan), t: 'm' }], open: { report: 'cost', params: { from, to } }, openLabel: 'Подробно' });
  // 6. налоги
  if (Number(m.slice(5)) % 3 === 0) { let v = 0; const qf = addMonths(m, -2) + '-01'; for (const x of L.entries) if (x.date >= qf && x.date <= to) { if (x.cr === '3130' && x.dr === '1210') v += x.v; if (x.dr === '3130' && x.cr === '1210') v -= x.v; if (x.dr === '1420' && x.cr === '3310') v -= x.v; } add('vat', 'НДС за квартал', 'tip', v >= 0 ? `К уплате ${money(Math.round(v))}, срок ${fdate(vatDue(from))}. До 15 числа отметьте в ИС ЭСФ НДС, который берёте в зачёт.` : `Превышение зачёта ${money(Math.round(-v))} перейдёт на следующий квартал.`, { open: { report: 'vat', params: { from: qf, to } }, openLabel: 'Реестр НДС' }); }
  // 7. проверка
  const found = runChecks(e), bad = sum(found.filter(c => c.level === 'bad'), c => c.rows.length), warn = sum(found.filter(c => c.level === 'warn'), c => c.rows.length);
  add('check', 'Проверка учёта', bad ? 'todo' : warn ? 'warn' : 'ok', bad ? `Найдены ошибки: ${bad}. Исправьте до закрытия.` : warn ? `Ошибок нет, стоит посмотреть: ${warn}` : 'Замечаний нет', { open: { report: 'check' }, openLabel: 'Открыть проверку' });
  // 8. закрыть
  const lock = e.org?.lock, locked = !!lock && lock > to;
  add('lock', 'Закрыть месяц от правок', locked ? 'ok' : 'todo', locked ? `Закрыто всё до ${fdate(lock)}. Изменить может только администратор.` : full ? 'После закрытия цифры за месяц не поменяются задним числом' : 'Месяц ещё идёт — закрыть его можно будет после последнего дня', { act: full && !locked ? 'lock' : locked && isBoss(user) ? 'unlock' : null });
  // итоги месяца
  const T = {}; for (const x of L.entries) if (x.date >= from && x.date <= to) { for (const [a, k] of [[x.cr, 1], [x.dr, -1]]) T[a] = (T[a] || 0) + k * x.v; }
  const g = k => T[k] || 0, rev = g('6010') + g('6020'), gross = rev + g('7010') + g('7011'), net = gross + g('7110') + g('7210') + g('7310') + g('7470') + g('7710') + g('6280');
  return { month: m, title: fmonth(m), full, locked, steps, left: steps.filter(s => s.state === 'todo').length, prev: addMonths(m, -1), next: addMonths(m, 1) <= cur ? addMonths(m, 1) : null, totals: [{ label: 'Выпущено', v: r3(vol), t: 'n', unit: 'м³', open: { report: 'output', params: { from, to } } }, { label: 'Выручка без НДС', v: r2(rev), t: 'm', open: { report: 'sales', params: { from, to } } }, { label: 'Валовая прибыль', v: r2(gross), t: 'm', sub: rev ? fmt(gross / rev * 100, 1) + ' %' : '', open: { report: 'pnl', params: { from, to } } }, { label: 'Чистая прибыль', v: r2(net), t: 'm', tone: net < 0 ? 'bad' : 'ok', sub: rev ? fmt(net / rev * 100, 1) + ' %' : '', open: { report: 'pnl', params: { from, to } } }] };
}

/** Запереть месяц (или открыть обратно — только руководитель). */
export function lockMonth(e, { month, open }, user) {
  if (!okMonth(month)) fail('Выберите месяц'); const next = addMonths(month, 1) + '-01', lock = e.org?.lock || null;
  if (open) { if (!isBoss(user)) fail('Открыть закрытый месяц может директор или администратор', { code: 'rights' }); e.patch('org', 'main', { lock: month + '-01' }, { user, action: 'state' }); return { lock: month + '-01' }; }
  if (next > today()) fail('Месяц ещё не закончился');
  if (lock && lock >= next) return { lock };
  const bad = runChecks(e).filter(c => c.level === 'bad' && c.rows.length); if (bad.length && !isBoss(user)) fail(`Сначала исправьте ошибки: ${bad.map(c => c.title.toLowerCase()).join(', ')}`);
  e.patch('org', 'main', { lock: next }, { user, action: 'state' }); return { lock: next };
}
