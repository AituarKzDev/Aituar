// Отчёт «Зарплата и налоги» и список неуплаченных налогов по видам.
import { r2, sum, cmp, today, monthOf, monthEnd, fdate, fmonth, fmonthSh, money } from './util.js';
import { DEPTS, optLabel } from './schema.js';
import { P, C, kpi, table, sumRow, chart, period, acc, openLink, name, taxDue } from './kit.js';
import { TAXES, HELD, OVER, taxName, taxTill, payRates } from './pay.js';

const KEYS = [...TAXES.map(x => x[0]), 'hold', ''];
/** Начислено и не уплачено: по каждому налогу и месяцу, со сроком. planned — заявки на платёж, которые ещё не оплачены. */
export function payDue(e, planned = {}) {
  const lump = Math.max(0, r2(e.ledger.balance('3190', { tax: '' }).v)), rows = []; let extra = lump;
  for (const k of KEYS) for (const x of taxDue(e, '3190', null, monthOf, planned[k] || 0, z => (z.tax || '') === k)) { const z = Math.min(extra, x.left), left = r2(x.left - z); extra = r2(extra - z); if (left >= 1) rows.push({ tax: k, m: x.k, left, till: taxTill(x.k + '-01') }); }
  return rows.sort((a, b) => cmp(a.m, b.m) || KEYS.indexOf(a.tax) - KEYS.indexOf(b.tax));
}
/** Суммы строки ведомости одинаково для обоих способов расчёта. */
export const lineCost = (o, x) => { const gross = x.gross ?? r2((x.base || 0) + (x.bonus || 0)), held = r2(sum(HELD, k => x[k])), over = o.mode === 'flat' ? r2(gross * (o.tax || 0) / 100) : r2(sum(OVER, k => x[k])); return { gross, held, over, hold: x.hold || 0, sum: x.sum || 0, cost: r2(gross + over) }; };

export const PAY = {
  payroll: {
    title: 'Зарплата и налоги', about: 'Начислено, на руки, налоги и взносы по видам: сколько начислили, сколько уплатили и к какому сроку остальное.',
    params: [P.period('year'), P.group([['employee', 'По сотрудникам'], ['dept', 'По подразделениям'], ['month', 'По месяцам']], 'employee')],
    run(e, p) {
      const pr = period(p, 'year'), g = p.group || 'employee', to = pr.to < today() ? pr.to : monthEnd(today()), docs = e.list('salary', o => o.posted && o.date >= pr.from && o.date <= to), rows = new Map(), mon = new Map(), got = new Map(), paid = new Map(), people = new Set(), T = { gross: 0, sum: 0, held: 0, over: 0, cost: 0, hold: 0 };
      for (const o of docs) for (const x of o.lines) {
        const em = e.get('employee', x.employee), m = monthOf(o.date), c = lineCost(o, x), k = g === 'month' ? m : g === 'dept' ? em?.dept || '' : x.employee, r = rows.get(k) || rows.set(k, { k, days: 0, gross: 0, opv: 0, vosms: 0, ipn: 0, hold: 0, sum: 0, over: 0, cost: 0, who: new Set() }).get(k), z = mon.get(m) || mon.set(m, { sum: 0, held: 0, over: 0 }).get(m);
        r.who.add(x.employee); people.add(x.employee); r.days = r2(r.days + (x.days || 0)); for (const f of HELD) r[f] = r2(r[f] + (x[f] || 0)); for (const f of ['gross', 'hold', 'sum', 'over', 'cost']) r[f] = r2(r[f] + c[f]);
        for (const f of Object.keys(T)) T[f] = r2(T[f] + c[f]); z.sum = r2(z.sum + c.sum + c.hold); z.held = r2(z.held + c.held); z.over = r2(z.over + c.over);
      }
      for (const x of e.ledger.ensure().entries) if (x.date >= pr.from && x.date <= to) { if (x.cr === '3190' && x.kind !== 'opening') acc(got, x.b.tax || '', x.v); if (x.dr === '3190') acc(paid, x.a.tax || '', x.v); }
      const months = [...mon.keys()].sort(), due = payDue(e), late = due.filter(x => x.till < today()), R = payRates(e.org, to), pct = { opv: R.opv, vosms: R.vosms, ipn: R.ipn, opvr: R.opvr, so: R.so, oosms: R.oosms, sn: R.sn };
      const list = [...rows.values()].map(r => ({ ...r, name: g === 'month' ? fmonth(r.k) : g === 'dept' ? optLabel({ opts: DEPTS }, r.k) || 'Без подразделения' : name(e, 'employee', r.k), post: g === 'employee' ? e.get('employee', r.k)?.post || '' : null, n: r.who.size, who: null, _open: g === 'employee' ? openLink('employee', r.k) : null })).sort((a, b) => g === 'month' ? cmp(a.k, b.k) : b.cost - a.cost);
      const taxes = KEYS.map(k => ({ k, name: k ? taxName(k) : 'Одной суммой', what: TAXES.find(x => x[0] === k)?.[2] || '', who: HELD.includes(k) || k === 'hold' ? 'из зарплаты' : 'платит завод', pct: pct[k] ?? null, got: got.get(k) || 0, paid: paid.get(k) || 0, left: r2(-e.ledger.balance('3190', { tax: k }).v), till: due.find(x => x.tax === k)?.till || null, _tone: late.some(x => x.tax === k) ? 'bad' : null })).filter(x => x.got || x.paid || Math.abs(x.left) >= 1);
      const owed = r2(-sum([...e.ledger.balBy('3350', 'employee').values()], x => x.v)), n = months.length || 1;
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Начислено', T.gross, 'm', { sub: people.size ? `${people.size} чел.` : '' }), kpi('На руки', T.sum), kpi('Налоги из зарплаты', T.held), kpi('Налоги и взносы завода', T.over), kpi('Всего обошлось', T.cost, 'm', { sub: T.sum ? `на 100 ₸ на руки — ${Math.round(T.cost / T.sum * 100)} ₸` : '' }), kpi('Не выплачено сейчас', owed, 'm', { tone: owed > 1 ? 'warn' : 'ok' }), kpi('Налоги к уплате', sum(due, x => x.left), 'm', { tone: late.length ? 'bad' : due.length ? 'warn' : 'ok', sub: late.length ? `просрочено с ${fdate(late[0].till)}` : due.length ? `до ${fdate(due[0].till)}` : '' })] },
        ...(months.length > 1 ? [chart('По месяцам', months.map(fmonthSh), [{ name: 'На руки', data: months.map(m => mon.get(m).sum) }, { name: 'Налоги из зарплаты', data: months.map(m => mon.get(m).held) }, { name: 'Налоги и взносы завода', data: months.map(m => mon.get(m).over) }], { fmt: 'm', kind: 'stack' })] : []),
        table('Налоги и взносы', [C.s('name', 'Налог'), C.s('what', 'Что это'), C.s('who', 'Откуда'), C.p('pct', 'Ставка'), C.m('got', 'Начислено'), C.m('paid', 'Уплачено'), C.m('left', 'Осталось заплатить'), C.d('till', 'Срок')], taxes, { sums: sumRow(taxes, ['got', 'paid', 'left']), note: `Начислено и уплачено — за выбранный период, осталось — на сегодня. МРП ${money(R.mrp)}, минимальная зарплата ${money(R.mzp)}${R.known ? '' : ` (на ${R.year} год не внесены, взяты за ${R.from})`}.` }),
        table(g === 'month' ? 'По месяцам' : g === 'dept' ? 'По подразделениям' : 'По сотрудникам', [C.s('name', g === 'month' ? 'Месяц' : g === 'dept' ? 'Подразделение' : 'Сотрудник'), ...(g === 'employee' ? [C.s('post', 'Должность')] : [C.i('n', 'Человек')]), C.n('days', 'Дней'), C.m('gross', 'Начислено'), C.m('opv', 'ОПВ'), C.m('vosms', 'ВОСМС'), C.m('ipn', 'ИПН'), C.m('hold', 'Прочее'), C.m('sum', 'На руки'), C.m('over', 'Взносы завода'), C.m('cost', 'Всего обошлось')], list, { sums: sumRow(list, ['days', 'gross', 'opv', 'vosms', 'ipn', 'hold', 'sum', 'over', 'cost']), note: people.size ? `В среднем на человека в месяц: начислено ${Math.round(T.gross / people.size / n).toLocaleString('ru-RU')} ₸, на руки ${Math.round(T.sum / people.size / n).toLocaleString('ru-RU')} ₸.` : 'Проведённых ведомостей за период нет.' }),
      ] };
    },
  },
};
