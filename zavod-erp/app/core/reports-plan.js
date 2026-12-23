// План и анализ: бюджет с фактом, клиенты по прибыли и надёжности, ABC/XYZ, залежавшийся склад.
import { r2, r3, sum, cmp, today, monthOf, addMonths, addDays, monthEnd, monthStart, diffDays, quarterStart, quarterEnd, fmt, fdate, fmonth, fmonthSh, money, short, count, plural } from './util.js';
import { KINDS, optLabel, itemAcc } from './schema.js';
import { sees } from './rights.js';
import { settle } from './ledger.js';
import { priceDoc, tierOf, isM3 } from './rules.js';
import { P, C, kpi, table, sumRow, chart, period, inP, acc, name, mgrOf, headOf, openLink, monthsOf } from './kit.js';
import { SECTIONS, planFact, budgetOf } from './budget.js';

const year = () => Number(today().slice(0, 4));
const SPAN = [['ytd', 'С начала года'], ['m', 'Этот месяц'], ['prev', 'Прошлый месяц'], ['q', 'Этот квартал'], ['full', 'Весь год']];
/** Границы сравнения внутри выбранного года. */
function span(y, s) {
  const t = today(), cur = String(y) === t.slice(0, 4), m = monthOf(t); if (!cur || s === 'full') return [y + '-01', y + '-12'];
  if (s === 'm') return [m, m]; if (s === 'prev') { const p = addMonths(m, -1); return p.slice(0, 4) === String(y) ? [p, p] : [m, m]; } if (s === 'q') return [monthOf(quarterStart(t)), monthOf(quarterEnd(t))]; return [y + '-01', m];
}
const pct = (a, b) => b ? r2(a / b * 100) : null;

export const PLAN = {
  budget: {
    title: 'Бюджет: план и факт', about: 'Продажи, расходы и прибыль рядом с планом. Прогноз: прошедшие месяцы — факт, будущие — план.',
    params: [{ name: 'year', label: 'Год', t: 'e', get opts() { const y = year(); return [y - 1, y, y + 1].map(v => [String(v), `${v} год`]); }, get def() { return String(year()); } }, { name: 'span', label: 'Период', t: 'e', opts: SPAN, def: 'ytd' }],
    run(e, p) {
      const y = p.year || String(year()), [from, to] = span(y, p.span || 'ytd'), R = planFact(e, y, from, to);
      if (!R) return { params: this.params, blocks: [{ type: 'text', text: `Бюджета на ${y} год ещё нет. Программа может составить черновик сама — по факту прошлых месяцев, останется поправить.`, act: { create: 'budget', label: 'Составить бюджет', values: { year: y } } }] };
      const { L, plan, fact, guess } = R, line = k => L.find(x => x.key === k), cur = monthOf(today()), z = (x, v) => x.t === 'n' ? r3(v || 0) : r2(v || 0);
      const inc = v => r2((v.rev || 0) + sum(L, x => x.plus ? v[x.key] || 0 : 0)), rows = [];
      for (const [sec, title] of SECTIONS) {
        const list = L.filter(x => x.sec === sec && [plan, fact, R.year, guess].some(v => Math.abs(v[x.key] || 0) >= 0.5)); if (!list.length) continue; rows.push({ name: title, _bold: true, _head: true });
        for (const x of list) {
          const a = z(x, plan[x.key]), b = z(x, fact[x.key]), d = r2(b - a), off = a ? d / Math.abs(a) * 100 : b ? 100 : 0, worse = x.good && (x.good > 0 ? off < 0 : off > 0) ? Math.abs(off) : 0;
          rows.push({ name: x.name + (x.per ? ', ₸' : ''), plan: a || null, fact: b || null, diff: d || null, pct: x.t === 'p' || !a ? null : pct(b, a), year: z(x, R.year[x.key]) || null, guess: z(x, guess[x.key]) || null, _bold: !!x.bold, _tone: Math.abs(d) < 1 || worse < 5 ? null : worse >= 20 ? 'bad' : 'warn' });
        }
      }
      const T = (label, k, o = {}) => { const x = line(k), a = k === 'rev' ? inc(plan) : plan[k] || 0, b = k === 'rev' ? inc(fact) : fact[k] || 0; return kpi(label, b, x.t === 'n' ? 'n' : 'm', { sub: a ? `план ${x.t === 'n' ? fmt(a) + ' м³' : short(a)}` : 'без плана', pct: a > 0 ? b / a * 100 : null, tone: a && x.good && (x.good > 0 ? b < a * 0.9 : b > a * 1.1) ? 'warn' : null, ...o }); };
      const M = R.months, val = (v, f) => v == null ? 0 : r2(f(v)), F = f => R.byMonth.map(m => val(m.fact, f)), Pl = f => R.byMonth.map(m => val(m.plan, f)), sg = guess.net - R.year.net;
      return { params: this.params, blocks: [
        { type: 'kpi', items: [T('Продано блоков', 'vol', { unit: 'м³' }), T('Выручка без НДС', 'rev'), T('Все расходы', 'exp'), T('Чистая прибыль', 'net', { tone: fact.net < 0 ? 'bad' : fact.net < plan.net * 0.9 ? 'warn' : 'ok' }), kpi(`Прибыль за ${y} год: прогноз`, guess.net, 'm', { sub: `план ${short(R.year.net)}, ${sg >= 0 ? 'лучше' : 'хуже'} на ${short(Math.abs(sg))}`, tone: sg >= 0 ? 'ok' : 'warn' })] },
        chart('Выручка по месяцам, без НДС', M.map(fmonthSh), [{ name: 'Факт', data: F(inc) }], { fmt: 'm', ref: { name: 'План', data: Pl(inc) } }),
        chart('Чистая прибыль по месяцам', M.map(fmonthSh), [{ name: 'Факт', data: F(v => v.net) }], { fmt: 'm', ref: { name: 'План', data: Pl(v => v.net) } }),
        table(from === to ? `План и факт за ${fmonth(from)}` : `План и факт: ${fmonth(R.span[0] || from)} — ${fmonth(R.span.at(-1) || to)}`, [C.s('name', 'Показатель'), C.m('plan', 'План'), C.m('fact', 'Факт'), C.m('diff', 'Разница'), C.p('pct', 'Факт к плану'), C.m('year', `План на ${y}`), C.m('guess', `Прогноз на ${y}`)], rows, { note: [R.late, cur >= from && cur <= to ? 'Текущий месяц ещё не закончился, поэтому факт в нём неполный.' : ''].filter(Boolean).join(' ') || null }),
      ] };
    },
  },
  clients: {
    title: 'Прибыль по клиентам', about: 'Кто приносит прибыль, кто платит вовремя и кому мы даём слишком большую скидку.',
    params: [P.period('year'), P.manager, P.group([['partner', 'По клиентам'], ['head', 'По группам компаний']], 'partner')],
    run(e, p, user) {
      const pr = period(p, 'year'), grp = p.group === 'head', key = id => grp ? headOf(e, id) : id, cost = sees(user, 'cost'), m = new Map(), get = id => m.get(key(id)) || m.set(key(id), { id: key(id), vol: 0, rev: 0, blocks: 0, list: 0, cogs: 0, ret: 0, ways: 0, trips: 0 }).get(key(id));
      const okm = (a, id) => !p.manager || (a?.mgr ?? e.get('partner', id)?.manager) === p.manager;
      for (const x of e.ledger.entries) {
        if (!inP(x, pr)) continue; const a = x.a, id = a.partner; if (!id) continue;
        if (x.cr === '6010' || x.dr === '6020') { if (!okm(a, id)) continue; const s = x.cr === '6010' ? 1 : -1, r = get(id); r.rev += s * x.v; if (x.q) r.vol += s * x.q; if (s < 0) r.ret += x.v; }
        else if ((x.dr === '7010' || x.cr === '7010') && okm(a, id)) get(id).cogs += (x.dr === '7010' ? 1 : -1) * x.v;
      }
      // скидка: насколько цена в отгрузке ниже первой цены прайса на ту же дату
      for (const s of e.list('shipment', s => s.posted && inP(s, pr))) { const r = m.get(key(s.partner)); if (!r || (p.manager && mgrOf(e, s) !== p.manager)) continue; r.trips++; const pl = priceDoc(e, s.date); for (const l of s.lines) { const it = e.get('item', l.item); if (!isM3(it) || it.grade === '2') continue; const top = pl?.lines.find(z => z.item === l.item)?.p0; if (top) { r.list += top * l.qty; r.blocks += l.sum; } } }
      const pay = id => { const r = payDays(e, grp ? e.list('partner', x => headOf(e, x.id) === id).map(x => x.id) : [id], pr); return r; };
      const rows = [...m.values()].filter(r => Math.abs(r.rev) >= 1).map(r => {
        const ids = grp ? e.list('partner', x => headOf(e, x.id) === r.id).map(x => x.id) : [r.id], S = ids.map(id => e.settle(id)), debt = sum(S, s => s.debt), over = sum(S, s => s.over), d = pay(r.id), mar = r.rev - r.cogs, pc = r.rev ? mar / r.rev * 100 : 0;
        return { name: name(e, 'partner', r.id), vol: Math.round(r.vol * 10) / 10, rev: r2(r.rev), avg: r.vol ? r2(r.rev / r.vol) : null, disc: r.list ? r2((1 - r.blocks / r.list) * 100) : null, margin: r2(mar), pct: r2(pc), ret: r.rev ? r2(r.ret / (r.rev + r.ret) * 100) || null : null, days: d == null ? 'нет оплат' : d <= 0 ? 'заранее' : `через ${Math.round(d)} дн.`, _days: d, debt: r2(debt), over: r2(over), _open: openLink('partner', r.id), _tone: over > 0 ? 'bad' : cost && pc < 0 ? 'bad' : d > 30 ? 'warn' : null };
      }).sort((a, b) => cost ? b.margin - a.margin : b.rev - a.rev);
      const rev = sum(rows, r => r.rev), mar = sum(rows, r => r.margin), top = rows.slice(0, 10), list = sum([...m.values()], r => r.list), fact = sum([...m.values()], r => r.blocks), late = rows.filter(r => r._days > 0), wd = sum(late, r => r.rev);
      const cols = [C.s('name', grp ? 'Клиент или группа' : 'Клиент'), C.n('vol', 'м³'), C.m('rev', 'Выручка без НДС'), C.m('avg', 'Цена 1 м³'), C.p('disc', 'Скидка'), ...(cost ? [C.m('margin', 'Маржа'), C.p('pct', 'Маржа, %')] : []), C.p('ret', 'Возвраты'), C.s('days', 'Платит'), C.m('debt', 'Долг сейчас'), C.m('over', 'Просрочено')];
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Клиентов с покупками', rows.length, 'i'), kpi('Выручка без НДС', rev), ...(cost ? [kpi('Маржа', mar, 'm', { sub: rev ? fmt(mar / rev * 100, 1) + ' %' : '' })] : []), kpi('Средняя скидка от прайса', list ? (1 - fact / list) * 100 : 0, 'p', { sub: list > fact ? `не получено ${short((list - fact) / 1.16)}` : '' }), kpi('Платят в среднем через', wd ? Math.round(sum(late, r => r._days * r.rev) / wd) : 0, 'i', { unit: 'дн.', sub: `в долг берут ${late.length} из ${rows.length}` }), kpi('Просрочено сейчас', sum(rows, r => r.over), 'm', { tone: rows.some(r => r.over > 0) ? 'bad' : 'ok' })] },
        chart(cost ? 'Маржа: десять лучших' : 'Выручка: десять крупнейших', top.map(r => r.name), [{ name: cost ? 'Маржа' : 'Выручка', data: top.map(r => cost ? r.margin : r.rev) }], { fmt: 'm', kind: 'rows', open: top.map(r => r._open) }),
        table('Все клиенты', cols, rows, { sums: { ...sumRow(rows, ['vol', 'rev', 'margin', 'debt', 'over']) }, note: 'Скидка считается от первой (самой высокой) цены прайса на день отгрузки. «Платит» — средний срок от отгрузки до оплаты за выбранный период; «заранее» — работает по предоплате.' }),
      ] };
    },
  },
  abc: {
    title: 'ABC/XYZ-анализ', about: 'Кто и что кормит завод. A — дают 80 % денег, B — ещё 15 %, C — остальное. X — берут ровно каждый месяц, Z — от случая к случаю.',
    params: [P.period('year'), P.group([['partner', 'Клиенты'], ['head', 'Группы компаний'], ['item', 'Продукция']], 'partner'), { name: 'by', label: 'Считать по', t: 'e', opts: [['rev', 'По выручке'], ['margin', 'По марже'], ['vol', 'По объёму']], def: 'rev' }],
    run(e, p, user) {
      const pr = period(p, 'year'), g = p.group || 'partner', cost = sees(user, 'cost'), by = p.by === 'margin' && !cost ? 'rev' : p.by || 'rev', ms = monthsOf(e, pr), t = today(), last = ms.at(-1), m = new Map(); let cut = false;
      const full = ms.length > 1 && last === monthOf(t) && t < monthEnd(t) ? (cut = true, ms.slice(0, -1)) : ms, half = Math.min(3, Math.floor(full.length / 2)); // неполный текущий месяц портит оценку ровности
      for (const x of e.ledger.entries) {
        const s = x.cr === '6010' ? 1 : x.dr === '6020' ? -1 : 0, c = x.dr === '7010' ? 1 : x.cr === '7010' ? -1 : 0; if ((!s && !c) || !inP(x, pr)) continue; const k = g === 'item' ? x.a.item : g === 'head' ? headOf(e, x.a.partner) : x.a.partner; if (!k || k === 'deliv' || k === 'disc') continue;
        let r = m.get(k); if (!r) m.set(k, r = { k, rev: 0, margin: 0, vol: 0, mon: new Map(), last: null }); const mo = monthOf(x.date), add = v => r.mon.set(mo, (r.mon.get(mo) || 0) + v);
        if (s) { r.rev += s * x.v; r.margin += s * x.v; r.vol += s * (x.q || 0); if (by === 'vol') add(s * (x.q || 0)); else add(s * x.v); if (s > 0) r.last = x.date; } else { r.margin -= c * x.v; }
      }
      const list = [...m.values()].map(r => ({ ...r, v: r[by] })).filter(r => r.v > 0.5).sort((a, b) => b.v - a.v), all = sum(list, r => r.v); let run = 0;
      const rows = list.map(r => {
        const before = run / (all || 1); run += r.v; const cls = before < 0.8 ? 'A' : before < 0.95 ? 'B' : 'C', data = full.map(x => r.mon.get(x) || 0), avg = sum(data, v => v) / (data.length || 1), dev = avg > 0 && data.length > 1 ? Math.sqrt(sum(data, v => (v - avg) ** 2) / data.length) / avg * 100 : null, xyz = dev == null ? '?' : dev <= 25 ? 'X' : dev <= 60 ? 'Y' : 'Z', now = sum(data.slice(-half), v => v), was = sum(data.slice(-2 * half, -half), v => v), gone = r.last ? diffDays(r.last, t < pr.to ? t : pr.to) : null;
        return { name: name(e, g === 'item' ? 'item' : 'partner', r.k), cls: cls + (xyz === '?' ? '' : xyz), _c: cls, _x: xyz, v: r2(r.v), share: r2(r.v / all * 100), cum: r2(run / all * 100), dev: dev == null ? null : r2(dev), months: data.filter(v => v > 0).length, trend: half && was > 0 ? r2((now / was - 1) * 100) : null, last: r.last, _open: openLink(g === 'item' ? 'item' : 'partner', r.k), _tone: cls === 'A' && g !== 'item' && gone > 45 ? 'bad' : cls === 'A' && half && was > 0 && now / was < 0.7 ? 'warn' : null };
      });
      const T = by === 'vol' ? 'n' : 'm', grid = ['A', 'B', 'C'].map(c => { const o = { name: `${c} — ${{ A: 'главные', B: 'средние', C: 'мелкие' }[c]}` }; for (const x of ['X', 'Y', 'Z']) { const s = rows.filter(r => r._c === c && r._x === x); o[x] = s.length ? `${s.length} · ${fmt(sum(s, r => r.share), 1)} %` : ''; } const s = rows.filter(r => r._c === c); o.n = s.length; o.v = r2(sum(s, r => r.v)); o.share = r2(sum(s, r => r.share)); return o; });
      const A = rows.filter(r => r._c === 'A'), lost = A.filter(r => r._tone === 'bad'), fall = A.filter(r => r._tone === 'warn'), what = { partner: ['клиент', 'клиента', 'клиентов'], head: ['группа', 'группы', 'групп'], item: ['позиция', 'позиции', 'позиций'] }[g], of = by === 'vol' ? 'объёма' : by === 'margin' ? 'маржи' : 'выручки';
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi(`Дают 80 % ${of}`, A.length, 'i', { unit: plural(A.length, ...what), sub: `из ${rows.length}` }), kpi('Самый крупный', rows[0]?.share || 0, 'p', { sub: rows[0]?.name || '', tone: rows[0]?.share > 30 && g !== 'item' ? 'warn' : null }), ...(g === 'item' ? [] : [kpi('Главные, которые пропали', lost.length, 'i', { sub: lost.length ? 'не брали больше 45 дней' : 'все на месте', tone: lost.length ? 'bad' : 'ok' })]), kpi('Главные, которые падают', fall.length, 'i', { sub: 'спад больше 30 %', tone: fall.length ? 'warn' : 'ok' })] },
        table('Сколько их и какая доля', [C.s('name', 'Класс'), C.s('X', 'X — берут ровно'), C.s('Y', 'Y — с перерывами'), C.s('Z', 'Z — разово'), C.i('n', 'Всего'), col1(T, by), C.p('share', 'Доля')], grid.filter(r => r.n), { sums: { n: rows.length, v: r2(all), share: 100 } }),
        table('Список', [C.s('name', { partner: 'Клиент', head: 'Клиент или группа', item: 'Продукция' }[g]), C.s('cls', 'Класс'), col1(T, by), C.p('share', 'Доля'), C.p('cum', 'Нарастающим'), C.i('months', 'Месяцев с покупками'), C.p('dev', 'Разброс по месяцам'), C.p('trend', half < 2 ? 'К прошлому месяцу' : `Последние ${half} мес. к прежним ${half}`), C.d('last', 'Последняя покупка')], rows, { note: `Разброс — насколько месяцы отличаются друг от друга: до 25 % — X, до 60 % — Y, больше — Z.${cut ? ` Неполный ${fmonth(last)} в разбросе не участвует.` : ''}${full.length < 3 ? ' Для надёжной оценки X, Y, Z нужно хотя бы три полных месяца.' : ''}` }),
      ] };
    },
  },
  stale: {
    title: 'Залежавшийся склад', about: 'Что лежит без движения, сколько в этом денег и на сколько дней хватит запаса.',
    params: [P.wh, { name: 'type', label: 'Вид', t: 'e', opts: KINDS.item.fields.type.opts.filter(x => x[0] !== 'service').map(x => x.slice(0, 2)) }],
    run(e, p, user) {
      const L = e.ledger, cost = sees(user, 'cost'), t = today(), from = addDays(t, -89), B = [[30, 'до 30 дней'], [60, '31–60 дней'], [90, '61–90 дней'], [1e9, 'больше 90 дней']], moves = new Map(), bucket = [0, 0, 0, 0]; let start = t;
      const get = id => moves.get(id) || moves.set(id, { in: [], out: 0, last: null }).get(id), store = a => a === '1310' || a === '1320' || a === '1330';
      for (const x of L.entries) {
        if (!x.q) continue; const a = store(x.dr) ? x.a : null, b = store(x.cr) ? x.b : null; if (!a && !b) continue; if (x.date < start) start = x.date;
        if (a && b && a.item === b.item && (!p.wh || (a.wh === p.wh) === (b.wh === p.wh))) continue;
        if (a?.item && (!p.wh || a.wh === p.wh)) get(a.item).in.push([x.date, x.q]); if (b?.item && (!p.wh || b.wh === p.wh)) { const m = get(b.item); m.last = x.date; if (x.date >= from) m.out += x.q; }
      }
      const days = Math.max(1, Math.min(90, diffDays(start, t) + 1)), rows = [];
      for (const it of e.list('item', i => i.type !== 'service' && (!p.type || i.type === p.type))) {
        const q = r3(p.wh ? L.bal(`${itemAcc(it)}|${it.id}|${p.wh}`)?.[1] ?? L.qtyOn(it.id, p.wh) : L.qtyOn(it.id)); if (q <= 0.0005) continue; const m = get(it.id), avg = L.avg(it.id); let left = q, old = 0, oldest = null;
        for (const [d, n] of [...m.in].reverse()) { if (left <= 0.0005) break; const take = Math.min(left, n), age = diffDays(d, t); bucket[B.findIndex(b => age <= b[0])] += take * avg; if (age > 90) old += take; oldest = d; left -= take; }
        const per = m.out / days, idle = m.last ? diffDays(m.last, t) : oldest ? diffDays(oldest, t) : null;
        rows.push({ name: it.name, type: optLabel(KINDS.item.fields.type, it.type), q, unit: it.unit, v: r2(q * avg), oldest, last: m.last, idle, cover: per > 0 ? Math.round(q / per) : null, old: r3(old) || null, _v: q * avg, _old: old * avg, _open: openLink('item', it.id), _tone: idle > 90 || old >= q * 0.5 ? 'bad' : idle > 45 || (per > 0 && q / per > 120) ? 'warn' : null });
      }
      rows.sort((a, b) => (b._old - a._old) || (b.idle || 0) - (a.idle || 0) || b._v - a._v); const all = sum(rows, r => r._v), old = sum(rows, r => r._old), idle = rows.filter(r => r._tone);
      const cols = [C.s('name', 'Номенклатура'), C.s('type', 'Вид'), C.n('q', 'Остаток'), C.s('unit', 'Ед.'), ...(cost ? [C.m('v', 'Стоимость')] : []), C.d('last', 'Последний расход'), C.i('idle', 'Дней без движения'), C.i('cover', 'Хватит на дней'), C.d('oldest', 'Самая старая партия'), C.n('old', 'Старше 90 дней')];
      return { params: this.params, blocks: [
        { type: 'kpi', items: [...(cost ? [kpi('Денег в запасах', all), kpi('Из них старше 90 дней', old, 'm', { tone: old > 0 ? 'warn' : 'ok', sub: all ? fmt(old / all * 100, 1) + ' %' : '' })] : []), kpi('Позиций на складе', rows.length, 'i'), kpi('Требуют внимания', idle.length, 'i', { tone: idle.length ? 'warn' : 'ok', sub: 'лежат без движения или запас на 4 месяца и больше' })] },
        ...(cost ? [chart('Деньги в запасах по возрасту', B.map(b => b[1]), [{ name: 'Стоимость', data: bucket.map(r2) }], { fmt: 'm' })] : []),
        table('Запасы: сначала самые старые', cols, rows, { sums: cost ? sumRow(rows, ['v']) : {}, note: `Возраст считается так, будто первым расходуется самое старое. Расход в день — средний за последние ${count(days, 'день', 'дня', 'дней')}.` }),
      ] };
    },
  },
};
const col1 = (T, by) => T === 'n' ? C.n('v', 'Объём, м³') : C.m('v', by === 'margin' ? 'Маржа' : 'Выручка без НДС');

/** Через сколько дней в среднем платят за отгрузку. Деньги закрывают отгрузки по очереди; предоплата — ноль или меньше. */
export function payDays(e, ids, pr) {
  let w = 0, s = 0;
  for (const id of ids) {
    const buy = [], pay = []; for (const i of e.ledger.byPartner.get(id) || []) { const x = e.ledger.entries[i]; if (x.dr === '1210' && x.a.partner === id && x.kind !== 'payout') buy.push([x.date, x.v]); if (x.cr === '1210' && x.b.partner === id) (x.kind === 'return' || x.dr === '6020' || x.dr === '3130' ? null : pay.push([x.date, x.v])); }
    let k = 0, have = pay[0]?.[1] || 0; for (const [d, v] of buy) { let need = v; while (need > 0.005 && k < pay.length) { const take = Math.min(need, have); if (d >= pr.from && d <= pr.to && take > 0) { w += take * Math.max(-30, diffDays(d, pay[k][0])); s += take; } need -= take; have -= take; if (have <= 0.005) { k++; have = pay[k]?.[1] || 0; } } if (k >= pay.length) break; }
  }
  return s ? w / s : null;
}
