// Отчёты. Каждый отчёт возвращает блоки: показатели, графики, таблицы.
// Все цифры берутся из проводок и документов — ничего не хранится отдельно.
import { r2, r3, rnd, sum, by, cmp, today, addDays, diffDays, monthOf, monthStart, monthEnd, addMonths, weekStart, fdate, fmonth, fmonthSh, fday, money, qty, fmt, short, count, DAYS_SH } from './util.js';
import { KINDS, ACC, STAGES, LOST, SOURCES, DOWN, RES, optLabel, docTitle, itemAcc } from './schema.js';
import { sees, can } from './rights.js';
import { settle } from './ledger.js';
import { remaining } from './service.js';
import { P, C, kpi, table, sumRow, monthsOf, chart, period, inP, axis, series, acc, accq, openLink, name, mgrOf, headOf, groupOf, taxDue } from './kit.js';
import { TAX } from './reports-tax.js';
import { checkReport } from './check.js';
import { PLAN } from './reports-plan.js';
import { OPS } from './reports-ops.js';
import { planM3 } from './budget.js';
import { PAY, payDue } from './reports-pay.js';
import { taxName } from './pay.js';
export { period };

export const REPORTS = {
  sales: {
    title: 'Продажи', about: 'Отгружено за период без НДС: по клиентам, продукции, менеджерам, дням.',
    params: [P.period(), P.partner, P.manager, P.group([['partner', 'По клиентам'], ['head', 'По группам компаний'], ['item', 'По продукции'], ['manager', 'По менеджерам'], ['day', 'По дням']], 'partner')],
    run(e, p, user) {
      const pr = period(p), ax = axis(pr), g = p.group || 'partner', cost = sees(user, 'cost'), own = p.partner && (g === 'head' ? groupOf(e, p.partner) : new Set([p.partner])), of = e.memo('heads', () => new Map());
      const top = id => { let h = of.get(id); if (!h) of.set(id, h = headOf(e, id)); return h; };
      const rows = new Map(), tl = new Map(), tlQ = new Map(); let rev = 0, cogs = 0, vol = 0, pal = 0, vat = 0, docs = new Set();
      for (const x of e.ledger.entries) {
        const sale = x.cr === '6010', back = x.dr === '6020', cost = x.dr === '7010', undo = x.cr === '7010'; if (!sale && !back && !cost && !undo) continue;
        if (!inP(x, pr)) continue; const a = x.a, sgn = back || undo ? -1 : 1;
        if (own && !own.has(a.partner)) continue; if (p.manager && a.mgr !== p.manager) continue;
        const key = g === 'day' ? x.date : g === 'item' ? a.item : g === 'manager' ? a.mgr || '' : g === 'head' ? top(a.partner) : a.partner;
        let r = rows.get(key); if (!r) rows.set(key, r = { key, vol: 0, rev: 0, cogs: 0, docs: new Set() });
        if (cost || undo) { r.cogs = r2(r.cogs + sgn * x.v); cogs += sgn * x.v; continue; }
        r.rev = r2(r.rev + sgn * x.v); rev += sgn * x.v; acc(tl, ax.key(x.date), sgn * x.v);
        if (x.q) { r.vol = r3(r.vol + sgn * x.q); vol += sgn * x.q; accq(tlQ, ax.key(x.date), sgn * x.q); }
        if (sale) { r.docs.add(x.id); docs.add(x.id); }
      }
      const mine = s => s.posted && inP(s, pr) && (!own || own.has(s.partner)) && (!p.manager || mgrOf(e, s) === p.manager);
      for (const s of e.list('shipment', mine)) { pal += s.pal || 0; vat += s.vatSum || 0; } for (const k of ['return', 'offset']) for (const s of e.list(k, mine)) vat -= s.vatSum || 0;
      const list = [...rows.values()].map(r => ({ name: g === 'day' ? fdate(r.key) : g === 'item' ? (r.key === 'deliv' ? 'Доставка' : r.key === 'disc' ? 'Скидки после отгрузки' : name(e, 'item', r.key)) : g === 'manager' ? (r.key ? name(e, 'user', r.key) : 'Без менеджера') : name(e, 'partner', r.key), vol: r.vol, rev: r.rev, cogs: r.cogs, margin: r2(r.rev - r.cogs), pct: r.rev ? r2((r.rev - r.cogs) / r.rev * 100) : 0, docs: r.docs.size, avg: r.vol ? r2(r.rev / r.vol) : null, _open: g === 'partner' || g === 'head' ? openLink('partner', r.key) : g === 'item' && r.key !== 'deliv' && r.key !== 'disc' ? openLink('item', r.key) : null })).sort((a, b) => b.rev - a.rev);
      const cols = [C.s('name', { partner: 'Клиент', head: 'Клиент или группа', item: 'Продукция', manager: 'Менеджер', day: 'День' }[g]), C.n('vol', 'м³'), C.i('docs', 'Отгрузок'), C.m('rev', 'Выручка без НДС'), C.m('avg', 'Средняя цена за м³')];
      if (cost) cols.push(C.m('cogs', 'Себестоимость'), C.m('margin', 'Маржа'), C.p('pct', 'Маржа, %'));
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Отгружено', vol, 'n', { unit: 'м³' }), kpi('Выручка без НДС', rev), kpi('НДС в отгрузках', vat), kpi('Поддонов уехало', pal, 'i'), ...(cost ? [kpi('Маржа', rev - cogs, 'm', { sub: rev ? fmt((rev - cogs) / rev * 100, 1) + ' %' : '' })] : []), kpi('Отгрузок', docs.size, 'i')] },
        chart('Выручка без НДС', ax.keys.map(ax.label), [series(ax, 'Выручка', tl)], { fmt: 'm' }),
        chart('Объём, м³', ax.keys.map(ax.label), [series(ax, 'м³', tlQ)], { fmt: 'n' }),
        table('Детали', cols, list, { sums: { ...sumRow(list, ['vol', 'rev', 'cogs', 'margin']), docs: sum(list, x => x.docs) } }),
      ] };
    },
  },
  debts: {
    title: 'Долги клиентов', about: 'Кто сколько должен и как давно. Отдельно — авансы: за них мы ещё должны товар.',
    params: [P.manager, P.group([['partner', 'По клиентам'], ['head', 'По группам компаний'], ['contract', 'По договорам']], 'partner'), { name: 'only', label: 'Показать', t: 'e', opts: [['all', 'Всех'], ['debt', 'Только должников'], ['over', 'Только просроченных'], ['adv', 'Только авансы']], def: 'all' }],
    run(e, p, user) {
      const t = today(), rows = [], B = [0, 7, 30, 60, 1e9], bucket = [0, 0, 0, 0, 0]; let debt = 0, over = 0, adv = 0, lots = [];
      for (const pt of e.list('partner')) {
        if (p.manager && pt.manager !== p.manager) continue;
        const s = e.settle(pt.id); if (!s.debt && !s.adv) continue;
        if (p.only === 'debt' && !s.debt) continue; if (p.only === 'over' && !s.over) continue; if (p.only === 'adv' && !s.adv) continue;
        const add = (r, l) => { const d = l.due < t ? diffDays(l.due, t) : 0, i = d <= 0 ? 0 : d <= 7 ? 1 : d <= 30 ? 2 : d <= 60 ? 3 : 4; r['b' + i] = r2(r['b' + i] + l.left); if (d > 0) r._tone = 'bad'; return { d, i }; };
        const r = { pid: pt.id, name: pt.name, manager: name(e, 'user', pt.manager), terms: e.terms(pt.id).terms === 'defer' ? `отсрочка ${e.terms(pt.id).days} дн.` : 'предоплата', debt: s.debt, over: s.over, oldest: s.oldest, adv: s.adv, net: s.net, b0: 0, b1: 0, b2: 0, b3: 0, b4: 0, _open: openLink('partner', pt.id), _tone: s.over ? 'bad' : s.adv ? 'info' : null };
        for (const l of s.lots) { const { d, i } = add(r, l); bucket[i] += l.left; lots.push({ ...l, partner: pt.name, pid: pt.id, days: d }); }
        debt += s.debt; over += s.over; adv += s.adv;
        if (p.group !== 'contract') { rows.push(r); continue; }
        // по договорам: у каждого свой долг, свой срок и свой аванс
        for (const c of s.groups) if (c.debt || c.adv) {
          const k = e.get('contract', c.contract), T0 = k || pt, x = { ...r, name: pt.name, contract: k ? docTitle('contract', k) : 'Без договора', terms: T0.terms === 'defer' ? `отсрочка ${T0.days || 0} дн.` : 'предоплата', debt: c.debt, over: 0, oldest: null, adv: c.adv, net: r2(c.debt - c.adv), b0: 0, b1: 0, b2: 0, b3: 0, b4: 0, _tone: c.adv ? 'info' : null, _open: k ? openLink('contract', k.id) : r._open };
          for (const l of s.lots.filter(l => (l.contract || null) === c.contract)) { const { d } = add(x, l); if (d > 0) { x.over = r2(x.over + l.left); if (!x.oldest || l.due < x.oldest) x.oldest = l.due; } } rows.push(x);
        }
      }
      if (p.group === 'head') {
        const m = new Map(); for (const r of rows.splice(0)) { const h = headOf(e, r.pid), g = m.get(h); if (!g) { m.set(h, { ...r, name: name(e, 'partner', h), n: 1, _open: openLink('partner', h) }); continue; } for (const k of ['debt', 'over', 'adv', 'net', 'b0', 'b1', 'b2', 'b3', 'b4']) g[k] = r2(g[k] + r[k]); g.n++; if (r.oldest && (!g.oldest || r.oldest < g.oldest)) g.oldest = r.oldest; if (r.terms !== g.terms) g.terms = 'разные'; if (r._tone === 'bad') g._tone = 'bad'; }
        for (const g of m.values()) { if (g.n > 1) g.name += ` — группа, компаний: ${g.n}`; rows.push(g); }
      }
      rows.sort((a, b) => b.over - a.over || b.debt - a.debt || b.adv - a.adv);
      lots.sort((a, b) => b.days - a.days || b.left - a.left);
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Должны нам', debt), kpi('Из них просрочено', over, 'm', { tone: over ? 'bad' : 'ok' }), kpi('Авансы: мы должны товар', adv, 'm', { tone: 'info' }), kpi('Должников', rows.filter(x => x.debt).length, 'i')] },
        chart('Долг по срокам, дней просрочки', ['В срок', '1–7', '8–30', '31–60', '60+'], [{ name: 'Долг', data: bucket.map(r2) }], { fmt: 'm', kind: 'bars', tone: ['ok', 'warn', 'warn', 'bad', 'bad'] }),
        table({ contract: 'По договорам', head: 'По группам компаний' }[p.group] || 'По клиентам', [C.s('name', p.group === 'head' ? 'Клиент или группа' : 'Клиент'), ...(p.group === 'contract' ? [C.s('contract', 'Договор')] : []), C.s('manager', 'Менеджер'), C.s('terms', 'Условия'), C.m('debt', 'Долг'), C.m('b0', 'В срок'), C.m('b1', '1–7'), C.m('b2', '8–30'), C.m('b3', '31–60'), C.m('b4', '>60'), C.d('oldest', 'Просрочен с'), C.m('adv', 'Аванс')], rows, { sums: sumRow(rows, ['debt', 'b0', 'b1', 'b2', 'b3', 'b4', 'adv']) }),
        table('Неоплаченные отгрузки', [C.s('partner', 'Клиент'), C.s('doc', 'Документ'), C.d('date', 'Дата'), C.d('due', 'Срок оплаты'), C.i('days', 'Просрочка, дней'), C.m('v', 'Сумма'), C.m('left', 'Не оплачено')], lots.slice(0, 300).map(l => ({ ...l, doc: docTitle(l.kind, e.get(l.kind, l.id)), _open: openLink(l.kind, l.id), _tone: l.days > 0 ? 'bad' : null })), { sums: sumRow(lots, ['left']) }),
      ] };
    },
  },
  recon: {
    title: 'Акт сверки', about: 'Все отгрузки и оплаты по клиенту за период с остатком на начало и конец.',
    params: [P.period('year'), { ...P.partner, req: 1 }, { name: 'contract', label: 'Договор', t: 'r', ref: 'contract', dep: 'partner' }],
    print: 'recon',
    run(e, p, user) {
      if (!p.partner) return { params: this.params, blocks: [{ type: 'text', text: 'Выберите клиента' }] };
      const pr = period(p, 'year'), pt = e.get('partner', p.partner), rows = []; let open = 0, bal = 0, dr = 0, cr = 0;
      for (const i of e.ledger.byPartner.get(p.partner) || []) {
        const x = e.ledger.entries[i];
        const d = x.dr === '1210' && x.a.partner === p.partner && (!p.contract || x.a.contract === p.contract) ? x.v : 0, c = x.cr === '1210' && x.b.partner === p.partner && (!p.contract || x.b.contract === p.contract) ? x.v : 0;
        if (!d && !c) continue;
        if (x.date < pr.from) { open = r2(open + d - c); continue; } if (x.date > pr.to) continue;
        const last = rows[rows.length - 1];
        if (last && last.kind === x.kind && last.id === x.id) { last.dr = r2(last.dr + d); last.cr = r2(last.cr + c); }
        else rows.push({ date: x.date, kind: x.kind, id: x.id, doc: x.kind === 'offset' ? docTitle(x.kind, e.get(x.kind, x.id)) + ': ' + optLabel(KINDS.offset.fields.type, e.get('offset', x.id)?.type) : docTitle(x.kind, e.get(x.kind, x.id)), dr: d, cr: c, _open: openLink(x.kind, x.id) });
        dr += d; cr += c;
      }
      bal = open; for (const r of rows) { bal = r2(bal + r.dr - r.cr); r.bal = bal; }
      const w = v => v >= 0 ? `клиент должен ${money(v)}` : `мы должны (аванс) ${money(-v)}`;
      return { params: this.params, print: { kind: 'recon', data: { partner: pt, contract: e.get('contract', p.contract), from: pr.from, to: pr.to, open, close: bal, rows, dr, cr } }, blocks: [
        { type: 'kpi', items: [kpi('На начало: ' + w(open).split(' ').slice(0, -2).join(' '), Math.abs(open)), kpi('Отгружено и начислено', dr), kpi('Оплачено и зачтено', cr), kpi('На конец: ' + w(bal).split(' ').slice(0, -2).join(' '), Math.abs(bal), 'm', { tone: bal > 0 ? 'warn' : bal < 0 ? 'info' : 'ok' })] },
        table(`Расчёты с ${pt.name} за ${fdate(pr.from)} — ${fdate(pr.to)}`, [C.d('date', 'Дата'), C.s('doc', 'Документ'), C.m('dr', 'Долг +'), C.m('cr', 'Оплата −'), C.m('bal', 'Сальдо')], rows, { sums: { dr: r2(dr), cr: r2(cr) } }),
      ] };
    },
  },
  top10: {
    title: 'Неделя директора', about: 'Одна страница: продажи, деньги, выпуск, склад и десять главных клиентов за неделю.',
    params: [P.period('week'), P.group([['head', 'По группам компаний'], ['partner', 'По клиентам']], 'head')],
    run(e, p, user) {
      const one = new Map(), key = id => { if (p.group === 'partner') return id; let h = one.get(id); if (!h) one.set(id, h = headOf(e, id)); return h; };
      const pr = period(p, 'week'), prev = { from: addDays(pr.from, -(diffDays(pr.from, pr.to) + 1)), to: addDays(pr.from, -1) };
      const calc = pr => { let vol = 0, rev = 0, full = 0, cogs = 0, cash = 0, out = 0, bad = 0, raw = 0; const cl = new Map(), of = id => { const h = key(id); let c = cl.get(h); if (!c) cl.set(h, c = { vol: 0, rev: 0, full: 0, paid: 0 }); return c; }; for (const x of e.ledger.entries) { if (!inP(x, pr)) continue; const k = x.cr === '6010' ? 1 : x.dr === '6020' ? -1 : 0; if (k) { rev += k * x.v; vol += k * x.q; const c = of(x.a.partner); c.vol += k * x.q; c.rev += k * x.v; } if (x.kind === 'shipment' && x.dr === '1210' && x.cr !== '3390') { full += x.v; of(x.a.partner).full += x.v; } if ((x.kind === 'return' || x.kind === 'offset') && x.cr === '1210' && (x.dr === '6020' || x.dr === '3130')) { full -= x.v; of(x.b.partner).full -= x.v; } if (x.dr === '7010') cogs += x.v; if (x.cr === '7010') cogs -= x.v; if ((x.dr === '1030' || x.dr === '1010') && x.cr === '1210') { cash += x.v; of(x.b.partner).paid += x.v; } if (x.kind === 'batch' && x.dr === '8110') raw += x.v; } for (const o of e.list('output', o => o.posted && inP(o, pr))) { out += o.vol + o.vol2; bad += o.bad; } return { vol, rev, full, cogs, cash, out, bad, raw, cl }; };
      const a = calc(pr), b = calc(prev), d = (x, y) => y ? r2((x - y) / y * 100) : null;
      const owe = id => { const s = { debt: 0, over: 0, adv: 0 }; for (const x of p.group === 'partner' ? [id] : groupOf(e, id)) { const z = e.settle(x); s.debt += z.debt; s.over += z.over; s.adv += z.adv; } return s; };
      const top = [...a.cl].map(([id, c]) => { const s = owe(id); return { name: name(e, 'partner', id), vol: r3(c.vol), full: r2(c.full), rev: r2(c.rev), paid: r2(c.paid), debt: r2(s.debt), over: r2(s.over), adv: r2(s.adv), _open: openLink('partner', id), _tone: s.over ? 'bad' : null }; }).sort((x, y) => y.rev - x.rev).slice(0, 10);
      const st = e.stockNow(); let fg = 0, fgRes = 0; for (const it of e.list('item', i => i.type === 'product')) { const s = st.get(it.id); if (s) { fg += s.have; fgRes += s.res; } }
      const deals = e.list('deal', x => inP(x, pr)), won = deals.filter(x => x.stage === 'won').length;
      let debt = 0, over = 0, adv = 0; for (const pt of e.list('partner')) { const s = e.settle(pt.id); debt += s.debt; over += s.over; adv += s.adv; }
      const cashNow = sum([...e.ledger.balBy('1030', 'account').values(), ...e.ledger.balBy('1010', 'account').values()], x => x.v);
      const pay = sum(e.list('payout', x => !x.posted && ['req', 'ok'].includes(x.state)), x => x.sum);
      const items = [kpi('Отгружено', a.vol, 'n', { unit: 'м³', delta: d(a.vol, b.vol) }), kpi('Отгружено на сумму с НДС', a.full, 'm', { delta: d(a.full, b.full), sub: 'без НДС ' + short(a.rev) }), kpi('Получено денег', a.cash, 'm', { delta: d(a.cash, b.cash) }), kpi('Выпущено', a.out, 'n', { unit: 'м³', delta: d(a.out, b.out) }), kpi('Бой', a.out + a.bad ? a.bad / (a.out + a.bad) * 100 : 0, 'p', { tone: a.bad / ((a.out + a.bad) || 1) > 0.03 ? 'warn' : 'ok' }), kpi('Новых заявок', deals.length, 'i', { sub: `стали заказами: ${won}` })];
      if (sees(user, 'cost')) items.splice(2, 0, kpi('Маржа', a.rev - a.cogs, 'm', { sub: a.rev ? fmt((a.rev - a.cogs) / a.rev * 100, 1) + ' %' : '' }));
      return { params: this.params, blocks: [
        { type: 'kpi', items },
        { type: 'kpi', title: 'Сегодня', items: [kpi('Деньги на счетах', cashNow), kpi('Долги клиентов', debt, 'm', { sub: over ? 'просрочено ' + short(over) : 'без просрочки', tone: over ? 'bad' : 'ok' }), kpi('Авансы клиентов', adv, 'm', { tone: 'info', sub: 'мы должны товар' }), kpi('Блоков на складе', fg, 'n', { unit: 'м³', sub: `в резерве ${qty(fgRes)}` }), kpi('Платежей ждут оплаты', pay)] },
        table('Десять главных клиентов недели', [C.s('name', 'Клиент'), C.n('vol', 'Отгружено, м³'), C.m('full', 'На сумму с НДС'), C.m('rev', 'Выручка без НДС'), C.m('paid', 'Оплатил'), C.m('debt', 'Долг сейчас'), C.m('over', 'Просрочено'), C.m('adv', 'Аванс')], top, { sums: sumRow(top, ['vol', 'full', 'rev', 'paid', 'debt', 'over', 'adv']), note: 'Сравнивайте «Оплатил» с суммой с НДС: деньги приходят вместе с налогом, а выручка считается без него.' }),
      ] };
    },
  },
  funnel: {
    title: 'Источники заявок и отказы', about: 'Откуда приходят заявки, сколько доходит до заказа и почему отказываются.',
    params: [P.period('90'), P.manager],
    run(e, p) {
      const pr = period(p, '90'), deals = e.list('deal', x => inP(x, pr) && (!p.manager || x.manager === p.manager));
      const st = STAGES.map(([k, l]) => ({ k, l, n: 0, v: 0 })), src = new Map(), lost = new Map(), mg = new Map();
      for (const d of deals) {
        const s = st.find(x => x.k === d.stage); s.n++; s.v += d.total || 0;
        const a = src.get(d.source || 'other') || { n: 0, won: 0, v: 0 }; a.n++; if (d.stage === 'won') { a.won++; a.v += d.total || 0; } src.set(d.source || 'other', a);
        if (d.stage === 'lost') lost.set(d.lost || 'other', (lost.get(d.lost || 'other') || 0) + 1);
        const m = mg.get(d.manager || '') || { n: 0, won: 0, lost: 0, v: 0 }; m.n++; if (d.stage === 'won') { m.won++; m.v += d.total || 0; } if (d.stage === 'lost') m.lost++; mg.set(d.manager || '', m);
      }
      const won = st.find(x => x.k === 'won').n, lostN = st.find(x => x.k === 'lost').n, open = deals.length - won - lostN;
      const days = deals.filter(d => d.stage === 'won').map(d => { const o = e.linked('deal', d.id, 'order')[0]; return o ? diffDays(d.date, o.date) : null; }).filter(x => x != null);
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Заявок', deals.length, 'i'), kpi('Стали заказами', won, 'i', { sub: deals.length ? fmt(won / deals.length * 100, 0) + ' % конверсия' : '' , tone: 'ok' }), kpi('Отказались', lostN, 'i', { tone: lostN ? 'warn' : null }), kpi('В работе', open, 'i'), kpi('Дней до заказа', days.length ? sum(days) / days.length : 0, 'n')] },
        chart('Этапы', st.map(x => x.l), [{ name: 'Заявок', data: st.map(x => x.n) }], { fmt: 'i', kind: 'bars' }),
        table('Откуда приходят', [C.s('name', 'Источник'), C.i('n', 'Заявок'), C.i('won', 'Заказов'), C.p('conv', 'Конверсия'), C.m('v', 'Сумма заказов')], [...src].map(([k, a]) => ({ name: optLabel({ opts: SOURCES }, k) || 'Не указано', ...a, conv: a.n ? r2(a.won / a.n * 100) : 0 })).sort((a, b) => b.n - a.n)),
        table('Почему отказываются', [C.s('name', 'Причина'), C.i('n', 'Заявок')], [...lost].map(([k, n]) => ({ name: optLabel({ opts: LOST }, k), n })).sort((a, b) => b.n - a.n)),
        table('По менеджерам', [C.s('name', 'Менеджер'), C.i('n', 'Заявок'), C.i('won', 'Заказов'), C.i('lost', 'Отказов'), C.p('conv', 'Конверсия'), C.m('v', 'Сумма заказов')], [...mg].map(([k, m]) => ({ name: name(e, 'user', k) || 'Без менеджера', ...m, conv: m.n ? r2(m.won / m.n * 100) : 0 })).sort((a, b) => b.v - a.v)),
      ] };
    },
  },
  stock: {
    title: 'Остатки склада', about: 'Что лежит на складах сейчас, сколько зарезервировано под заказы и чего не хватает.',
    params: [P.wh, { name: 'type', label: 'Вид', t: 'e', opts: KINDS.item.fields.type.opts, def: '' }],
    run(e, p, user) {
      const L = e.ledger, now = e.stockNow(), cost = sees(user, 'cost'), rows = [];
      for (const it of e.list('item', i => i.type !== 'service' && (!p.type || i.type === p.type))) {
        const s = L.stock.get(it.id), n = now.get(it.id) || { have: 0, res: 0, free: 0 };
        const whs = s ? [...s.w].filter(([w, q]) => Math.abs(q) > 0.0005 && (!p.wh || w === p.wh)) : [];
        if (p.wh) { const q = s?.w.get(p.wh) || 0; if (!q && !n.res) continue; rows.push({ name: it.name, type: optLabel(KINDS.item.fields.type, it.type), unit: it.unit, wh: name(e, 'warehouse', p.wh), have: q, res: n.res, free: r3(q - n.res), min: it.min, avg: r2(L.avg(it.id)), sum: r2(L.avg(it.id) * q), _open: openLink('item', it.id), _tone: q < 0 ? 'bad' : q - n.res < 0 ? 'warn' : it.min && q < it.min ? 'warn' : null }); continue; }
        if (!n.have && !n.res && !it.min) continue;
        rows.push({ name: it.name, type: optLabel(KINDS.item.fields.type, it.type), unit: it.unit, wh: whs.length === 1 ? name(e, 'warehouse', whs[0][0]) : whs.map(([w, q]) => `${name(e, 'warehouse', w)}: ${qty(q)}`).join('; '), have: n.have, res: n.res, free: n.free, min: it.min, avg: r2(L.avg(it.id)), sum: r2(L.avg(it.id) * n.have), _open: openLink('item', it.id), _tone: n.have < -0.0005 ? 'bad' : n.free < -0.0005 ? 'warn' : it.min && n.have < it.min ? 'warn' : null });
      }
      const ord = KINDS.item.fields.type.opts.map(x => x[1]); rows.sort((a, b) => ord.indexOf(a.type) - ord.indexOf(b.type) || cmp(a.name, b.name));
      const fg = rows.filter(x => x.type === 'Продукция'), cols = [C.s('name', 'Номенклатура'), C.s('type', 'Вид'), C.s('unit', 'Ед.'), C.n('have', 'Остаток'), C.n('res', 'В резерве'), C.n('free', 'Свободно'), C.n('min', 'Минимум'), C.s('wh', 'Склад')];
      if (cost) cols.push(C.m('avg', 'Себестоимость ед.'), C.m('sum', 'Сумма'));
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Блоков всего', sum(fg, x => x.have), 'n', { unit: 'м³' }), kpi('Свободно к продаже', sum(fg, x => x.free), 'n', { unit: 'м³', tone: sum(fg, x => x.free) < 0 ? 'warn' : 'ok' }), kpi('В резерве', sum(fg, x => x.res), 'n', { unit: 'м³' }), ...(cost ? [kpi('Склад в деньгах', sum(rows, x => x.sum))] : []), kpi('Ниже минимума', rows.filter(x => x.min && x.have < x.min).length, 'i', { tone: rows.some(x => x.min && x.have < x.min) ? 'warn' : 'ok' })] },
        table('Остатки', cols, rows, { sums: cost ? sumRow(rows, ['sum']) : {} }),
      ] };
    },
  },
  moves: {
    title: 'Движение товара', about: 'Приход и расход по позиции: откуда пришло, куда ушло.',
    params: [P.period(), { ...P.item, req: 1 }, P.wh],
    run(e, p, user) {
      if (!p.item) return { params: this.params, blocks: [{ type: 'text', text: 'Выберите номенклатуру' }] };
      const pr = period(p), rows = [], cost = sees(user, 'cost'); let open = 0, inn = 0, out = 0;
      for (const x of e.ledger.entries) {
        if (!x.q) continue;
        const sa = ['1310', '1320', '1330'].includes(x.dr) && x.a.item === p.item && (!p.wh || x.a.wh === p.wh), sb = ['1310', '1320', '1330'].includes(x.cr) && x.b.item === p.item && (!p.wh || x.b.wh === p.wh);
        if (!sa && !sb) continue;
        const q = (sa ? x.q : 0) - (sb ? x.q : 0);
        if (x.date < pr.from) { open = r3(open + q); continue; } if (x.date > pr.to) continue;
        if (q > 0) inn += q; else out -= q;
        rows.push({ date: x.date, doc: docTitle(x.kind, e.get(x.kind, x.id)), what: x.a.text || x.b.text || (x.a.partner ? name(e, 'partner', x.a.partner || x.b.partner) : '') || (x.b.partner ? name(e, 'partner', x.b.partner) : ''), wh: name(e, 'warehouse', sa ? x.a.wh : x.b.wh), inn: q > 0 ? q : 0, out: q < 0 ? -q : 0, v: x.v, price: x.q ? r2(x.v / x.q) : null, _open: openLink(x.kind, x.id) });
      }
      let bal = open; for (const r of rows) { bal = r3(bal + r.inn - r.out); r.bal = bal; }
      const cols = [C.d('date', 'Дата'), C.s('doc', 'Документ'), C.s('what', 'Кто или что'), C.s('wh', 'Склад'), C.n('inn', 'Приход'), C.n('out', 'Расход'), C.n('bal', 'Остаток')];
      if (cost) cols.push(C.m('price', 'Цена ед.'), C.m('v', 'Сумма'));
      return { params: this.params, blocks: [{ type: 'kpi', items: [kpi('На начало', open, 'n'), kpi('Приход', inn, 'n'), kpi('Расход', out, 'n'), kpi('На конец', bal, 'n')] }, table(name(e, 'item', p.item), cols, rows, { sums: sumRow(rows, ['inn', 'out']) })] };
    },
  },
  portfolio: {
    title: 'Портфель заказов', about: 'Все заказы в работе: что осталось отгрузить, оплачено ли, хватает ли блоков на складе.',
    params: [P.manager],
    run(e, p) {
      const st = e.stockNow(), t = today(), rows = [], ask = []; const needM = new Map();
      for (const o of e.list('order', o => ['work', 'approve'].includes(o.state) && (!p.manager || o.manager === p.manager))) {
        const sh = e.shipped(o.id), paid = e.paid(o.partner).get(o.id) || 0, rem = remaining(o, e, false);
        let ok = true; for (const l of rem) { const it = e.get('item', l.item); if (it?.type !== 'product') continue; if (o.state === 'work') needM.set(l.item, (needM.get(l.item) || 0) + l.qty); if ((st.get(l.item)?.have || 0) < l.qty) ok = false; }
        const block = e.creditBlock(o.partner, o.contract, r2(Math.max(0, o.pay - sh.sum)), o.id);
        (o.state === 'work' ? rows : ask).push({ no: o.no, date: o.date, partner: name(e, 'partner', o.partner), ship: o.ship, vol: o.vol, left: sh.left, total: o.pay, paid, due: r2(Math.max(o.pay, sh.sum) - paid), stock: ok ? 'хватает' : 'не хватает', block: block || 'можно', _open: openLink('order', o.id), _tone: o.ship < t ? 'bad' : block ? 'warn' : null });
      }
      rows.sort((a, b) => cmp(a.ship, b.ship)); ask.sort((a, b) => cmp(a.ship, b.ship));
      const late = rows.filter(x => x.ship < t), cols = [C.s('no', '№'), C.d('date', 'Дата'), C.s('partner', 'Клиент'), C.d('ship', 'Отгрузить до'), C.n('vol', 'Заказано, м³'), C.n('left', 'Осталось, м³'), C.m('total', 'Сумма'), C.m('paid', 'Оплачено'), C.m('due', 'К оплате'), C.s('stock', 'Склад'), C.s('block', 'Отгрузка')], S = l => ({ sums: sumRow(l, ['vol', 'left', 'total', 'paid', 'due']) });
      const needRows = [...needM].map(([id, q]) => ({ name: name(e, 'item', id), need: r3(q), have: st.get(id)?.have || 0, diff: r3((st.get(id)?.have || 0) - q), _open: openLink('item', id), _tone: (st.get(id)?.have || 0) < q ? 'warn' : 'ok' }));
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Заказов в работе', rows.length, 'i', { sub: ask.length ? `ещё ${ask.length} на согласовании` : '' }), kpi('Осталось отгрузить', sum(rows, x => x.left), 'n', { unit: 'м³' }), kpi('Не оплачено по ним', sum(rows, x => x.due)), kpi('Просрочен срок отгрузки', late.length, 'i', { tone: late.length ? 'bad' : 'ok', sub: late.length ? qty(sum(late, x => x.left)) + ' м³' : '' })] },
        table('Нужно блоков под заказы', [C.s('name', 'Продукция'), C.n('need', 'Нужно, м³'), C.n('have', 'На складе'), C.n('diff', 'Разница')], needRows),
table('Заказы в работе', cols, rows, S(rows)), ...(ask.length ? [table('Ждут согласования', cols, ask, S(ask))] : []),
      ] };
    },
  },
  pallets: {
    title: 'Поддоны у клиентов', about: 'Сколько поддонов уехало и не вернулось, и сколько залога за них держим.',
    params: [],
    run(e) {
      const q = e.ledger.balBy('1351', 'partner'), v = e.ledger.balBy('3390', 'partner'), rows = [];
      for (const [id, x] of q) { if (Math.abs(x.q) < 0.5 && Math.abs((v.get(id)?.v || 0)) < 1) continue; const dep = -(v.get(id)?.v || 0); let last = null; for (const s of e.linked('partner', id, 'shipment')) if (s.posted && s.pal && (!last || s.date > last)) last = s.date; rows.push({ name: name(e, 'partner', id), qty: x.q, dep, days: last ? diffDays(last, today()) : null, ago: !last ? '' : last === today() ? 'сегодня' : `${fdate(last)}, ${diffDays(last, today())} дн.`, _open: openLink('partner', id), _tone: last && diffDays(last, today()) > 60 && x.q > 0 ? 'warn' : null }); }
      rows.sort((a, b) => b.qty - a.qty);
      const own = sum([...e.ledger.stock.get(e.org?.pal)?.w.values() || []]);
      return { params: this.params, blocks: [{ type: 'kpi', items: [kpi('Поддонов у клиентов', sum(rows, x => x.qty), 'i'), kpi('Залог за них', sum(rows, x => x.dep)), kpi('Поддонов на заводе', own, 'i'), kpi('Не возвращают больше 60 дней', rows.filter(x => x.days > 60 && x.qty > 0).length, 'i', { tone: rows.some(x => x.days > 60 && x.qty > 0) ? 'warn' : 'ok' })] }, table('По клиентам', [C.s('name', 'Клиент'), C.i('qty', 'Поддонов'), C.m('dep', 'Залог'), C.s('ago', 'Последняя отгрузка')], rows, { sums: { qty: sum(rows, x => x.qty), dep: r2(sum(rows, x => x.dep)) } })] };
    },
  },
  output: {
    title: 'Выпуск и качество', about: 'Сколько выпустили по дням и продуктам, доля II сорта и боя, план и факт.',
    params: [P.period()],
    run(e, p) {
      const pr = period(p), ax = axis(pr), outs = e.list('output', o => o.posted && inP(o, pr)), plans = e.list('plan', o => inP(o, pr)), batches = e.list('batch', o => o.posted && inP(o, pr));
      const t1 = new Map(), t2 = new Map(), tb = new Map(), tp = new Map(), items = new Map(), shifts = new Map();
      for (const o of outs) { acc(t1, ax.key(o.date), o.vol); acc(t2, ax.key(o.date), o.vol2); acc(tb, ax.key(o.date), o.bad); for (const l of o.lines) { const x = items.get(l.item) || { q1: 0, q2: 0, bad: 0, pal: 0 }; x.q1 += l.q1 || 0; x.q2 += l.q2 || 0; x.bad += l.bad || 0; x.pal += l.pal || 0; items.set(l.item, x); } const s = shifts.get(o.shift) || { q: 0, bad: 0 }; s.q += o.vol + o.vol2; s.bad += o.bad; shifts.set(o.shift, s); }
      for (const o of plans) acc(tp, ax.key(o.date), o.vol);
      const v1 = sum(outs, o => o.vol), v2 = sum(outs, o => o.vol2), bad = sum(outs, o => o.bad), all = v1 + v2 + bad, pl = sum(plans, o => o.vol), days = new Set(outs.map(o => o.date)).size;
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Выпущено I сорт', v1, 'n', { unit: 'м³' }), kpi('II сорт', v2, 'n', { unit: 'м³', sub: all ? fmt(v2 / all * 100, 1) + ' %' : '' }), kpi('Бой', bad, 'n', { unit: 'м³', sub: all ? fmt(bad / all * 100, 1) + ' %' : '', tone: all && bad / all > 0.03 ? 'warn' : 'ok' }), kpi('План', pl, 'n', { unit: 'м³', sub: pl ? fmt((v1 + v2) / pl * 100, 0) + ' % выполнен' : '' }), kpi('Залито массивов', sum(batches, b => b.mas), 'i'), kpi('В среднем за день', days ? (v1 + v2) / days : 0, 'n', { unit: 'м³' })] },
        chart('Выпуск, м³', ax.keys.map(ax.label), [series(ax, 'I сорт', t1), series(ax, 'II сорт', t2), series(ax, 'Бой', tb)], { fmt: 'n', kind: 'stack', ref: pl ? { name: 'План', data: ax.keys.map(k => r2(tp.get(k) || 0)) } : null }),
        table('По продукции', [C.s('name', 'Продукция'), C.n('q1', 'I сорт, м³'), C.n('q2', 'II сорт, м³'), C.n('bad', 'Бой, м³'), C.p('pbad', 'Бой, %'), C.i('pal', 'Поддонов')], [...items].map(([id, x]) => ({ name: name(e, 'item', id), ...x, pbad: x.q1 + x.q2 + x.bad ? r2(x.bad / (x.q1 + x.q2 + x.bad) * 100) : 0, _open: openLink('item', id) })), { sums: { q1: r3(v1), q2: r3(v2), bad: r3(bad), pal: sum(outs, o => o.pal) } }),
        table('По сменам', [C.s('name', 'Смена'), C.n('q', 'Выпуск, м³'), C.n('bad', 'Бой, м³'), C.p('p', 'Бой, %')], [...shifts].map(([k, s]) => ({ name: optLabel(KINDS.output.fields.shift, k), ...s, p: s.q + s.bad ? r2(s.bad / (s.q + s.bad) * 100) : 0 }))),
      ] };
    },
  },
  materials: {
    title: 'Расход сырья', about: 'Норма и факт по каждому материалу, перерасход в деньгах, расход на 1 м³.',
    params: [P.period()],
    run(e, p, user) {
      const pr = period(p), b = e.list('batch', x => x.posted && inP(x, pr)), o = e.list('output', x => x.posted && inP(x, pr)), m = new Map(), vol = sum(b, x => x.vol), cost = sees(user, 'cost');
      for (const x of b) for (const l of x.mats || []) { const r = m.get(l.item) || { norm: 0, fact: 0 }; r.norm += l.norm || 0; r.fact += l.fact || 0; m.set(l.item, r); }
      for (const x of o) for (const l of x.mats || []) { const r = m.get(l.item) || { norm: 0, fact: 0 }; r.norm += l._norm || l.fact || 0; r.fact += l.fact || 0; m.set(l.item, r); }
      const rows = [...m].map(([id, r]) => { const it = e.get('item', id), price = e.ledger.avg(id); return { name: it?.name, unit: it?.unit, norm: r3(r.norm), fact: r3(r.fact), diff: r3(r.fact - r.norm), pct: r.norm ? r2((r.fact - r.norm) / r.norm * 100) : null, per: vol ? r3(r.fact / vol) : null, price: r2(price), over: r2((r.fact - r.norm) * price), sum: r2(r.fact * price), _open: openLink('item', id), _tone: r.norm && (r.fact - r.norm) / r.norm > 0.05 ? 'warn' : null }; }).sort((a, b) => b.sum - a.sum);
      const cols = [C.s('name', 'Материал'), C.s('unit', 'Ед.'), C.n('norm', 'Норма'), C.n('fact', 'Факт'), C.n('diff', 'Разница'), C.p('pct', 'Отклонение, %'), C.n('per', 'На 1 м³')];
      if (cost) cols.push(C.m('price', 'Цена ед.'), C.m('sum', 'Сумма'), C.m('over', 'Перерасход, ₸'));
      return { params: this.params, blocks: [{ type: 'kpi', items: [kpi('Залито', vol, 'n', { unit: 'м³' }), kpi('Заливок', b.length, 'i'), ...(cost ? [kpi('Сырьё в деньгах', sum(rows, x => x.sum)), kpi('Перерасход', sum(rows, x => x.over), 'm', { tone: sum(rows, x => x.over) > 0 ? 'warn' : 'ok' }), kpi('Сырьё на 1 м³', vol ? sum(rows, x => x.sum) / vol : 0)] : [])] }, table('По материалам', cols, rows, { sums: cost ? sumRow(rows, ['sum', 'over']) : {} })] };
    },
  },
  autoclaves: {
    title: 'Автоклавы и простои', about: 'Загрузка каждого автоклава, часы работы и простои по причинам.',
    params: [P.period()],
    run(e, p) {
      const pr = period(p), hoursAll = (diffDays(pr.from, pr.to) + 1) * 24, loads = e.list('load', x => inP(x, pr)), downs = e.list('downtime', x => inP(x, pr));
      const rows = e.list('equipment', x => x.type === 'autoclave').map(eq => { const l = loads.filter(x => x.eq === eq.id), h = sum(l, x => Math.max(0, (new Date(x.end + ':00') - new Date(x.start + ':00')) / 36e5)), d = sum(downs.filter(x => x.eq === eq.id), x => x.mins) / 60; return { name: eq.name, loads: l.length, mas: sum(l, x => x.mas), vol: sum(l, x => x.vol), hours: r2(h), busy: r2(h / hoursAll * 100), down: r2(d), state: optLabel(KINDS.equipment.fields.state, eq.state), _open: openLink('equipment', eq.id), _tone: eq.state === 'repair' ? 'bad' : null }; });
      const why = new Map(); for (const d of downs) why.set(d.why, (why.get(d.why) || 0) + d.mins);
const byEq = by(downs, d => d.eq + '|' + d.why);
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Загрузок', loads.length, 'i'), kpi('Запарено', sum(loads, x => x.vol), 'n', { unit: 'м³' }), kpi('Загрузка автоклавов', rows.length ? sum(rows, x => x.busy) / rows.length : 0, 'p'), kpi('Простои всего', sum(downs, x => x.mins) / 60, 'n', { unit: 'ч', tone: downs.length ? 'warn' : 'ok' })] },
        table('Автоклавы', [C.s('name', 'Автоклав'), C.i('loads', 'Загрузок'), C.i('mas', 'Массивов'), C.n('vol', 'м³'), C.n('hours', 'Часов работы'), C.p('busy', 'Загрузка'), C.n('down', 'Простой, ч'), C.s('state', 'Состояние')], rows),
...(why.size > 1 ? [chart('Простои по причинам, часов', [...why.keys()].map(k => optLabel({ opts: DOWN }, k)), [{ name: 'Часов', data: [...why.values()].map(x => r2(x / 60)) }], { fmt: 'n', kind: 'bars' })] : []),
        table('Простои', [C.s('name', 'Оборудование'), C.s('why', 'Причина'), C.n('h', 'Часов'), C.i('n', 'Случаев')], [...byEq.values()].map(l => ({ name: name(e, 'equipment', l[0].eq), why: optLabel({ opts: DOWN }, l[0].why), h: r2(sum(l, d => d.mins) / 60), n: l.length, _open: openLink('equipment', l[0].eq) })).sort((a, b) => b.h - a.h)),
      ] };
    },
  },
  energy: {
    title: 'Энергия и ресурсы', about: 'Расход электричества, газа и воды по счётчикам и на 1 м³ выпуска.',
    params: [P.period()],
    run(e, p) {
      const pr = period(p), m = e.list('meter', x => inP(x, pr)), vol = sum(e.list('output', x => x.posted && inP(x, pr)), x => x.vol + x.vol2), ax = axis(pr), byRes = new Map(), tl = new Map();
      for (const d of m) for (const l of d.lines) { byRes.set(l.res, (byRes.get(l.res) || 0) + (l.used || 0)); if (l.res === 'el') acc(tl, ax.key(d.date), l.used || 0); }
      const rows = [...byRes].map(([k, v]) => ({ name: optLabel({ opts: RES }, k), used: r3(v), per: vol ? r3(v / vol) : null }));
      return { params: this.params, blocks: [{ type: 'kpi', items: [kpi('Выпуск', vol, 'n', { unit: 'м³' }), ...rows.slice(0, 4).map(r => kpi(r.name.split(', ')[0], r.used, 'n', { unit: r.name.split(', ')[1], sub: r.per != null ? `${fmt(r.per, 2)} на 1 м³` : '' }))] }, chart('Электроэнергия', ax.keys.map(ax.label), [series(ax, 'кВт·ч', tl)], { fmt: 'n' }), table('Ресурсы', [C.s('name', 'Ресурс'), C.n('used', 'Расход'), C.n('per', 'На 1 м³')], rows)] };
    },
  },
  suppliers: {
    title: 'Поставщики и долги им', about: 'Кому мы должны, сколько купили, какие счета не оплачены.',
    params: [P.period('90')],
    run(e, p) {
      const pr = period(p), bought = new Map(), rows = [], unpaid = [];
      for (const r of e.list('receipt', x => x.posted && inP(x, pr))) acc(bought, r.partner, r.total); for (const s of e.list('shipment', x => x.posted && x.trip && x.carrier && inP(x, pr))) acc(bought, s.carrier, s.trip);
      for (const pt of e.list('partner')) {
        const w = e.owe(pt.id), b = bought.get(pt.id) || 0; if (w.debt < 1 && w.adv < 1 && !b) continue;
        rows.push({ name: pt.name, bought: b, debt: w.debt, over: w.over, adv: w.adv, _open: openLink('partner', pt.id), _tone: w.over ? 'warn' : null });
        for (const l of w.lots) { const d = e.get(l.kind, l.id); unpaid.push({ date: l.date, doc: `${l.kind === 'shipment' ? 'Рейс: ' : ''}${docTitle(l.kind, d)}${d?.inv ? ' (' + d.inv + ')' : ''}`, partner: pt.name, due: l.due, total: (l.kind === 'shipment' ? d?.trip : d?.total) || l.left, left: l.left, _open: openLink(l.kind, l.id), _tone: l.due < today() ? 'bad' : null }); }
      }
      rows.sort((a, b) => b.debt - a.debt || b.bought - a.bought); unpaid.sort((a, b) => cmp(a.due, b.due));
      const late = unpaid.filter(x => x.due < today());
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Должны поставщикам', sum(rows, x => x.debt), 'm', { tone: 'warn' }), kpi('Срок оплаты прошёл', sum(late, x => x.left), 'm', { tone: late.length ? 'bad' : 'ok', sub: late.length ? `накладных: ${late.length}` : '' }), kpi('Наши авансы поставщикам', sum(rows, x => x.adv)), kpi('Куплено за период', sum(rows, x => x.bought))] },
        table('По поставщикам', [C.s('name', 'Поставщик'), C.m('bought', 'Куплено за период'), C.m('debt', 'Мы должны'), C.m('over', 'Срок прошёл'), C.m('adv', 'Наш аванс')], rows, { sums: sumRow(rows, ['bought', 'debt', 'over', 'adv']) }),
        table('Не оплачено', [C.d('due', 'Оплатить до'), C.s('partner', 'Поставщик'), C.s('doc', 'Документ'), C.m('total', 'Сумма документа'), C.m('left', 'Осталось оплатить')], unpaid, { note: 'Платежи закрывают сначала самые старые накладные.', sums: sumRow(unpaid, ['left']) }),
      ] };
    },
  },
  cash: {
    title: 'Движение денег', about: 'Откуда пришли и куда ушли деньги по статьям; остатки на счетах.',
    params: [P.period(), { name: 'account', label: 'Счёт', t: 'r', ref: 'account' }],
    run(e, p) {
      const pr = period(p), ax = axis(pr), inn = new Map(), out = new Map(), ti = new Map(), to = new Map(), acts = { oper: [0, 0], invest: [0, 0], fin: [0, 0] }; let open = 0, close = 0;
      const isCash = a => a === '1010' || a === '1030';
      for (const x of e.ledger.entries) {
        const di = isCash(x.dr) && (!p.account || x.a.account === p.account), ci = isCash(x.cr) && (!p.account || x.b.account === p.account);
        if (di && ci) continue; if (!di && !ci) continue;
        const v = di ? x.v : -x.v;
        if (x.date > pr.to) continue; if (x.date < pr.from || x.kind === 'opening') { open = r2(open + v); continue; } // ввод остатков — не приход
        close = r2(close + v);
        const art = x.a.article || x.b.article, key = art || (x.cr === '1210' || x.dr === '1210' ? 'клиенты' : x.dr === '3310' ? 'поставщики' : x.dr === '3350' ? 'зарплата' : 'прочее'), a = e.get('article', art)?.act || 'oper';
        if (v > 0) { acc(inn, key, v); acc(ti, ax.key(x.date), v); acts[a][0] += v; } else { acc(out, key, -v); acc(to, ax.key(x.date), -v); acts[a][1] -= v; }
      }
      const nm = k => e.get('article', k)?.name || k, flow = ([a, b]) => a || b ? [a && 'пришло ' + short(a), b && 'ушло ' + short(b)].filter(Boolean).join(', ') : 'движений не было';
      const mk = m => [...m].map(([k, v]) => ({ name: nm(k), v, _open: e.get('article', k) ? openLink('article', k) : null })).sort((a, b) => b.v - a.v);
      const I = mk(inn), O = mk(out), si = sum(I, x => x.v), so = sum(O, x => x.v);
      const accs = e.list('account').map(a => ({ name: a.name, v: (a.type === 'cash' ? e.ledger.balBy('1010', 'account') : e.ledger.balBy('1030', 'account')).get(a.id)?.v || 0, _open: openLink('account', a.id) }));
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Было на начало', open), kpi('Пришло', si, 'm', { tone: 'ok' }), kpi('Ушло', so, 'm'), kpi('Разница', si - so, 'm', { tone: si - so >= 0 ? 'ok' : 'bad' }), kpi('Стало на конец', open + close)] },
        chart('Приход и расход', ax.keys.map(ax.label), [series(ax, 'Пришло', ti), series(ax, 'Ушло', to)], { fmt: 'm', kind: 'bars' }),
        { type: 'kpi', title: 'По разделам', items: [kpi('Основная работа', acts.oper[0] - acts.oper[1], 'm', { sub: flow(acts.oper) }), kpi('Вложения в завод', acts.invest[0] - acts.invest[1], 'm', { sub: flow(acts.invest) }), kpi('Кредиты и владелец', acts.fin[0] - acts.fin[1], 'm', { sub: flow(acts.fin) })] },
        table('Пришло', [C.s('name', 'Статья'), C.m('v', 'Сумма')], I, { sums: { v: r2(si) } }),
        table('Ушло', [C.s('name', 'Статья'), C.m('v', 'Сумма')], O, { sums: { v: r2(so) } }),
        table('Остатки на счетах сейчас', [C.s('name', 'Счёт'), C.m('v', 'Остаток')], accs, { sums: sumRow(accs, ['v']) }),
      ] };
    },
  },
  payplan: {
    title: 'Платёжный календарь', about: 'Сколько денег придёт и уйдёт в ближайшие недели и хватит ли их.',
    params: [{ name: 'days', label: 'Дней вперёд', t: 'e', opts: [['14', '2 недели'], ['30', 'Месяц'], ['60', 'Два месяца'], ['90', 'Три месяца']], def: '30' }],
    run(e, p) {
      const t = today(), days = Number(p.days || 30), end = addDays(t, days), rows = [], late = [], wait = new Map(), waitAcc = {}, waitTax = {};
      const cash = sum([...e.ledger.balBy('1030', 'account').values(), ...e.ledger.balBy('1010', 'account').values()], x => x.v), soon = d => !d || d < t ? t : d;
      for (const pt of e.list('partner')) {
        const s = e.settle(pt.id); if (s.over) late.push({ name: pt.name, since: s.oldest, days: diffDays(s.oldest, t), v: s.over, _open: openLink('partner', pt.id), _tone: 'bad' });
        for (const l of s.lots) if (l.due >= t) rows.push({ date: l.due, what: `Долг: ${pt.name}`, doc: docTitle(l.kind, e.get(l.kind, l.id)), inn: l.left, out: 0, sure: 'по сроку', _open: openLink(l.kind, l.id) });
      }
      for (const o of e.list('order', o => o.state === 'work')) { const paid = e.paid(o.partner).get(o.id) || 0, need = r2(o.pay - paid - sum(e.settle(o.partner).lots.filter(l => l.order === o.id), l => l.left)); if (need > 1 && e.terms(o.partner, o.contract).terms === 'prepay') rows.push({ date: soon(o.ship), what: `Предоплата: ${name(e, 'partner', o.partner)}`, doc: `Заказ ${o.no}`, inn: need, out: 0, sure: 'ожидаем', _open: openLink('order', o.id) }); }
      // Заявка на платёж уже закрывает долг, поэтому сам долг второй раз не показываем
      for (const x of e.list('payout', x => !x.posted && ['req', 'ok'].includes(x.state))) {
        const ac = e.get('article', x.article)?.acc; if (ac === '3310' && x.partner) acc(wait, x.partner, x.sum); else if (ac === '3190') waitTax[x.tax || ''] = (waitTax[x.tax || ''] || 0) + x.sum; else if (ac) waitAcc[ac] = (waitAcc[ac] || 0) + x.sum;
        rows.push({ date: soon(x.due || x.date), what: `Платёж: ${name(e, 'partner', x.partner) || name(e, 'employee', x.employee) || (x.tax ? taxName(x.tax) : '') || name(e, 'article', x.article)}`, doc: x.no, inn: 0, out: x.sum, sure: x.state === 'ok' ? 'согласован' : 'ждёт согласования', _open: openLink('payout', x.id) });
      }
      for (const pt of e.list('partner')) { let w = wait.get(pt.id) || 0; const trips = new Map(); for (const l of e.owe(pt.id).lots) { const z = Math.min(w, l.left), left = r2(l.left - z); w = r2(w - z); if (left >= 1 && l.kind === 'shipment') { const k = l.due < t ? '' : l.due, x = trips.get(k) || trips.set(k, { due: l.due, n: 0, left: 0 }).get(k); x.n++; x.left = r2(x.left + left); continue; } if (left >= 1) rows.push({ date: soon(l.due), what: `Поставщик: ${pt.name}`, doc: docTitle(l.kind, e.get(l.kind, l.id)), inn: 0, out: left, sure: l.due < t ? 'срок прошёл' : 'по сроку', _open: openLink(l.kind, l.id), _tone: l.due < t ? 'warn' : null }); }
        for (const x of trips.values()) rows.push({ date: soon(x.due), what: `Перевозчик: ${pt.name}`, doc: count(x.n, 'рейс', 'рейса', 'рейсов'), inn: 0, out: x.left, sure: x.due < t ? 'срок прошёл' : 'по сроку', _open: { report: 'trips', params: { carrier: pt.id, period: '90' } }, _tone: x.due < t ? 'warn' : null }); }
      const sal = -sum([...e.ledger.balBy('3350', 'employee').values()], x => x.v) - (waitAcc[3350] || 0); if (sal > 1) rows.push({ date: t, what: 'Зарплата к выплате', doc: '', inn: 0, out: r2(sal), sure: 'начислена' });
      const quarter = d => `${d.slice(0, 4)}-${Math.ceil(d.slice(5, 7) / 3)}`, qEnd = k => `${k.slice(0, 4)}-${String(k.slice(5) * 3).padStart(2, '0')}`;
      for (const x of taxDue(e, '3130', '1420', quarter, waitAcc[3130])) rows.push({ date: soon(addMonths(qEnd(x.k), 2) + '-25'), what: `НДС за ${x.k.slice(5)} квартал`, doc: 'по данным на сегодня', inn: 0, out: x.left, sure: 'оценка' });
      for (const x of payDue(e, waitTax)) rows.push({ date: soon(x.till), what: x.tax ? `Налоги с зарплаты: ${taxName(x.tax)}` : 'Налоги с зарплаты', doc: fmonth(x.m), inn: 0, out: x.left, sure: x.till < t ? 'срок прошёл' : 'начислены', _tone: x.till < t ? 'warn' : null });
      const list = rows.filter(x => x.date <= end).sort((a, b) => cmp(a.date, b.date) || b.inn - a.inn); let bal = cash, low = cash, lowDay = t; for (const r of list) { bal = r2(bal + r.inn - r.out); r.bal = bal; if (bal < low) { low = bal; lowDay = r.date; } if (bal < 0) r._tone = 'bad'; }
      const weeks = new Map(); for (const r of list) { const k = weekStart(r.date); const w = weeks.get(k) || [0, 0]; w[0] += r.inn; w[1] += r.out; weeks.set(k, w); }
      const wk = [...weeks].sort((a, b) => cmp(a[0], b[0])); late.sort((a, b) => b.v - a.v);
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Деньги сейчас', cash), kpi('Придёт по срокам', sum(list, x => x.inn), 'm', { tone: 'ok' }), kpi('Предстоит заплатить', sum(list, x => x.out)), kpi('Останется через ' + days + ' дн.', bal, 'm', { tone: bal < 0 ? 'bad' : 'ok', sub: low < 0 ? `не хватит денег ${fdate(lowDay)}` : `меньше всего ${fday(lowDay)}: ${short(low)}` }), kpi('Клиенты просрочили', sum(late, x => x.v), 'm', { tone: late.length ? 'bad' : 'ok', sub: late.length ? 'в прогноз не входит' : '' })] },
        chart('По неделям', wk.map(x => 'с ' + fday(x[0])), [{ name: 'Приход', data: wk.map(x => r2(x[1][0])) }, { name: 'Расход', data: wk.map(x => r2(x[1][1])) }], { fmt: 'm', kind: 'bars' }),
        table('Календарь', [C.d('date', 'Дата'), C.s('what', 'Что'), C.s('doc', 'Документ'), C.s('sure', 'Уверенность'), C.m('inn', 'Приход'), C.m('out', 'Расход'), C.m('bal', 'Остаток')], list, { note: 'НДС и налоги с зарплаты посчитаны по учёту программы: точные суммы и сроки подтверждает бухгалтер.', sums: sumRow(list, ['inn', 'out']) }),
        table('Просроченные долги клиентов', [C.s('name', 'Клиент'), C.d('since', 'Просрочен с'), C.i('days', 'Дней'), C.m('v', 'Сумма')], late, { sums: sumRow(late, ['v']) }),
      ] };
    },
  },
  pnl: {
    title: 'Прибыль и убытки', about: 'Выручка без НДС, себестоимость, расходы по статьям и чистый результат по месяцам.',
    params: [P.period('year')],
    run(e, p, user) {
      const pr = period(p, 'year'), months = monthsOf(e, pr);
      const lines = [['rev', 'Выручка без НДС', 1], ['ret', 'Возвраты', -1], ['cogs', 'Себестоимость продаж', -1], ['var', 'Отклонения производства', -1], ['gross', 'Валовая прибыль', 0], ['sale', 'Расходы на продажу', -1], ['adm', 'Расходы на управление', -1], ['other', 'Прочие расходы и потери', -1], ['fin', 'Проценты по кредитам', -1], ['oth2', 'Прочие доходы', 1], ['tax', 'Налог на прибыль', -1], ['net', 'Чистая прибыль', 0]];
      const map = { 6010: 'rev', 6020: 'ret', 7010: 'cogs', 7011: 'var', 7110: 'sale', 7210: 'adm', 7470: 'other', 7310: 'fin', 6280: 'oth2', 7710: 'tax' };
      const data = {}; for (const [k] of lines) data[k] = Object.fromEntries(months.map(m => [m, 0]));
      const arts = new Map();
      for (const x of e.ledger.entries) {
        if (!inP(x, pr)) continue; const m = monthOf(x.date);
        if (map[x.cr] && ACC[x.cr].side === 'p') data[map[x.cr]][m] += x.v; if (map[x.dr] && ACC[x.dr].side === 'a') data[map[x.dr]][m] += x.v;
        if (map[x.dr] && ACC[x.dr].side === 'p') data[map[x.dr]][m] -= x.v; if (map[x.cr] && ACC[x.cr].side === 'a') data[map[x.cr]][m] -= x.v;
        if (['7110', '7210', '7470', '7310'].includes(x.dr)) { const k = x.a.article || x.a.text || 'Прочее'; acc(arts, k, x.v); } if (['7110', '7210', '7470', '7310'].includes(x.cr)) { const k = x.b.article || x.b.text || 'Прочее'; acc(arts, k, -x.v); }
      }
      for (const m of months) { data.gross[m] = data.rev[m] - data.ret[m] - data.cogs[m] - data.var[m]; data.net[m] = data.gross[m] - data.sale[m] - data.adm[m] - data.other[m] - data.fin[m] + data.oth2[m] - data.tax[m]; }
      const rows = lines.map(([k, l, s]) => ({ name: l, ...Object.fromEntries(months.map(m => [m, r2(data[k][m])])), total: r2(sum(months, m => data[k][m])), _bold: s === 0, _tone: s === 0 ? (sum(months, m => data[k][m]) >= 0 ? 'ok' : 'bad') : null }));
      const tot = k => sum(months, m => data[k][m]), rev = tot('rev') - tot('ret');
      const artRows = [...arts].map(([k, v]) => ({ name: e.get('article', k)?.name || k, v, pct: rev ? r2(v / rev * 100) : 0, _open: e.get('article', k) ? openLink('article', k) : null })).sort((a, b) => b.v - a.v);
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Выручка без НДС', rev), kpi('Валовая прибыль', tot('gross'), 'm', { sub: rev ? fmt(tot('gross') / rev * 100, 1) + ' %' : '' }), kpi('Расходы периода', tot('sale') + tot('adm') + tot('other') + tot('fin')), kpi('Чистая прибыль', tot('net'), 'm', { tone: tot('net') >= 0 ? 'ok' : 'bad', sub: rev ? fmt(tot('net') / rev * 100, 1) + ' %' : '' })] },
        chart('Выручка и прибыль по месяцам', months.map(fmonthSh), [{ name: 'Выручка', data: months.map(m => r2(data.rev[m] - data.ret[m])) }, { name: 'Валовая прибыль', data: months.map(m => r2(data.gross[m])) }, { name: 'Чистая прибыль', data: months.map(m => r2(data.net[m])) }], { fmt: 'm' }),
        table('Отчёт о прибыли', [C.s('name', ''), ...months.map(m => C.m(m, fmonthSh(m))), C.m('total', 'Итого')], rows),
        table('Расходы по статьям', [C.s('name', 'Статья'), C.m('v', 'Сумма'), C.p('pct', '% от выручки')], artRows, { sums: sumRow(artRows, ['v']) }),
      ] };
    },
  },
  balance: {
    title: 'Управленческий баланс', about: 'Чем владеет завод и кому должен — на сегодня. Актив всегда равен пассиву: это проверка, что учёт сходится.',
    params: [],
    run(e, p, user) {
      const L = e.ledger, b = acc => L.balance(acc).v, A = [], Pz = [];
      const row = (arr, name, v, open) => { if (Math.abs(v) >= 0.5) arr.push({ name, v: r2(v), _open: open || null }); };
      row(A, 'Деньги в кассе', b('1010'), { report: 'cash' }); row(A, 'Деньги в банке', b('1030'), { report: 'cash' });
      let debt = 0, adv = 0; for (const pt of e.list('partner')) { const s = e.settle(pt.id); debt += s.debt; adv += s.adv; }
      const b1210 = b('1210'), diff = r2(b1210 - (debt - adv)); // расхождение — у клиентов без карточки
      row(A, 'Долги клиентов', debt + (diff > 0 ? diff : 0), { report: 'debts' });
      row(A, 'Сырьё и материалы', b('1310'), { report: 'stock' }); row(A, 'Готовая продукция', b('1320'), { report: 'stock' }); row(A, 'Товары', b('1330'), { report: 'stock' }); row(A, 'Имущество, полученное в зачёт', b('1340')); row(A, 'Поддоны у клиентов', b('1351'), { report: 'pallets' }); row(A, 'НДС к зачёту', b('1420'));
      let sup = 0, supAdv = 0; for (const [, x] of L.balBy('3310', 'partner')) { if (x.v > 0) supAdv += x.v; else sup -= x.v; }
      let und = 0, undOwe = 0; for (const [, x] of L.balBy('1250', 'employee')) if (x.v > 0) und += x.v; else undOwe -= x.v;
      row(A, 'Авансы поставщикам', supAdv, { report: 'suppliers' }); row(A, 'Деньги под отчётом у сотрудников', und, { report: 'advances' }); row(A, 'Основные средства', b('2410') + b('2420'));
      row(Pz, 'Авансы клиентов (мы должны товар)', adv - (diff < 0 ? diff : 0), { report: 'debts' }); row(Pz, 'Долги поставщикам', sup, { report: 'suppliers' }); row(Pz, 'Залоги за поддоны', -b('3390'), { report: 'pallets' }); row(Pz, 'Зарплата к выплате', -b('3350')); row(Pz, 'Должны сотрудникам по авансовым отчётам', undOwe, { report: 'advances' }); row(Pz, 'Налоги с зарплаты', -b('3190')); row(Pz, 'НДС к уплате', -b('3130')); row(Pz, 'Прочие налоги', -b('3110')); row(Pz, 'Кредиты и займы', -b('3010')); row(Pz, 'Вложения владельца', -b('5010')); row(Pz, 'Остатки на начало учёта', -b('5510'));
      let pl = 0; for (const [k, x] of L.bal) { const a = k.split('|')[0]; if (ACC[a]?.pl) pl -= x[0]; }
      row(Pz, 'Накопленная прибыль', pl, { report: 'pnl' });
      const wip = -sum([...L.bal].filter(([k]) => k.startsWith('8110|')), ([, x]) => -x[0]); if (wip >= 0) row(A, 'Незавершённое производство', wip); else row(Pz, 'Затраты месяца, которые ещё не внесены (газ, свет, зарплата)', -wip);
      const sa = r2(sum(A, x => x.v)), sp = r2(sum(Pz, x => x.v)), ok = Math.abs(sa - sp) < 1;
      return { params: this.params, blocks: [{ type: 'kpi', items: [kpi('Актив: чем владеем', sa), kpi('Пассив: источники', sp), kpi(ok ? 'Баланс сходится' : 'Расхождение', ok ? 0 : sa - sp, 'm', { tone: ok ? 'ok' : 'bad' })] }, table('Актив', [C.s('name', ''), C.m('v', 'Сумма')], A, { sums: { v: sa } }), table('Пассив', [C.s('name', ''), C.m('v', 'Сумма')], Pz, { sums: { v: sp } })] };
    },
  },
  tb: {
    title: 'Оборотно-сальдовая ведомость', about: 'Для бухгалтера: остатки и обороты по всем счетам управленческого учёта за период.',
    params: [P.period()],
    run(e, p) {
      const pr = period(p), m = new Map(); const at = a => { let x = m.get(a); if (!x) m.set(a, x = { o: 0, d: 0, c: 0 }); return x; };
      for (const x of e.ledger.entries) { if (x.date < pr.from) { at(x.dr).o += x.v; at(x.cr).o -= x.v; continue; } if (x.date > pr.to) continue; at(x.dr).d += x.v; at(x.cr).c += x.v; }
      const rows = [...m].sort((a, b) => cmp(a[0], b[0])).map(([a, x]) => { const c = r2(x.o + x.d - x.c); return { acc: a, name: ACC[a]?.name || a, od: x.o > 0 ? r2(x.o) : 0, oc: x.o < 0 ? r2(-x.o) : 0, d: r2(x.d), c: r2(x.c), cd: c > 0 ? c : 0, cc: c < 0 ? -c : 0, _open: { report: 'entries', params: { acc: a, from: pr.from, to: pr.to } } }; });
      return { params: this.params, blocks: [table('Счета', [C.s('acc', 'Счёт'), C.s('name', 'Название'), C.m('od', 'Сальдо нач. Дт'), C.m('oc', 'Сальдо нач. Кт'), C.m('d', 'Оборот Дт'), C.m('c', 'Оборот Кт'), C.m('cd', 'Сальдо кон. Дт'), C.m('cc', 'Сальдо кон. Кт')], rows, { sums: sumRow(rows, ['od', 'oc', 'd', 'c', 'cd', 'cc']) })] };
    },
  },
  entries: {
    title: 'Проводки', about: 'Журнал проводок по счёту за период.',
    params: [P.period(), { name: 'acc', label: 'Счёт', t: 'e', opts: Object.entries(ACC).map(([k, v]) => [k, `${k} ${v.name}`]), def: '1210' }],
    run(e, p, user, svc) {
      const pr = period(p), a = p.acc || '1210', rows = e.ledger.entries.filter(x => inP(x, pr) && (x.dr === a || x.cr === a)).slice(0, 3000).map(x => ({ ...svc.entry(x), _open: x.kind === 'close' ? null : openLink(x.kind, x.id) }));
      return { params: this.params, blocks: [table(`${a} ${ACC[a]?.name}`, [C.d('date', 'Дата'), C.s('doc', 'Документ'), C.s('dr', 'Дт'), C.s('drAn', 'Аналитика Дт'), C.s('cr', 'Кт'), C.s('crAn', 'Аналитика Кт'), C.n('q', 'Кол-во'), C.m('v', 'Сумма')], rows, { sums: sumRow(rows, ['v']) })] };
    },
  },
  cost: {
    title: 'Себестоимость продукции', about: 'Из чего складывается стоимость 1 м³: сырьё, упаковка и передел — работа, энергия, износ. План рядом с фактом.',
    params: [P.period()],
    run(e, p, user) {
      const pr = period(p), L = e.ledger, outs = e.list('output', o => o.posted && inP(o, pr)), vol = sum(outs, o => o.vol + o.vol2);
      let raw = 0, pack = 0, conv = 0, dep = 0; const byArt = new Map();
      for (const x of L.entries) { if (!inP(x, pr) || x.dr !== '8110') continue; if (x.kind === 'batch') raw += x.v; else if (x.kind === 'output') pack += x.v; else { conv += x.v; const k = x.a.article ? e.get('article', x.a.article)?.name : x.a.text || 'Прочее'; acc(byArt, k || 'Прочее', x.v); if (x.a.asset) dep += x.v; } }
      const fact = vol ? (raw + pack + conv) / vol : 0;
      const rows = e.list('item', i => i.type === 'product' && i.grade !== '2' && !i.off).map(it => { const c = L.normCost(it.id); const o = outs.reduce((s, x) => s + sum(x.lines.filter(l => l.item === it.id), l => (l.q1 || 0) + (l.q2 || 0)), 0); return { name: it.name, mat: r2(c.mat), pack: r2(c.pack), conv: r2(c.conv), total: r2(c.total), avg: r2(L.avg(it.id)), price: r2(e.prices[0]?.lines.find(l => l.item === it.id)?.p0 / (1 + e.vatNow() / 100) || it.price / (1 + e.vatNow() / 100)), out: r3(o), _open: openLink('item', it.id) }; }).map(r => ({ ...r, margin: r.price ? r2((r.price - r.total) / r.price * 100) : null }));
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Выпущено', vol, 'n', { unit: 'м³' }), kpi('Сырьё на 1 м³ (факт)', vol ? raw / vol : 0), kpi('Упаковка на 1 м³', vol ? pack / vol : 0), kpi('Передел на 1 м³', vol ? conv / vol : 0, 'm', { sub: dep ? 'в т.ч. износ ' + money(vol ? dep / vol : 0) : '' }), kpi('Полная себестоимость 1 м³', fact)] },
        ...(vol && pr.to >= monthStart(today()) ? [{ type: 'text', text: 'Месяц ещё не закрыт: зарплата, газ и электричество обычно вносятся в конце месяца, поэтому факт сейчас ниже настоящего. Сравнивайте закрытые месяцы.' }] : []),
        table('Плановая себестоимость 1 м³ по продуктам', [C.s('name', 'Продукция'), C.m('mat', 'Сырьё'), C.m('pack', 'Упаковка'), C.m('conv', 'Передел'), C.m('total', 'Итого план'), C.m('avg', 'Средняя на складе'), C.m('price', 'Цена без НДС'), C.p('margin', 'Наценка, %'), C.n('out', 'Выпущено, м³')], rows),
        table('Затраты производства за период (кроме сырья)', [C.s('name', 'Статья'), C.m('v', 'Сумма'), C.m('per', 'На 1 м³')], [...byArt].map(([k, v]) => ({ name: k, v, per: vol ? r2(v / vol) : null })).sort((a, b) => b.v - a.v), { sums: { v: r2(conv) } }),
      ] };
    },
  },
  planfact: {
    title: 'План и факт', about: 'Выполнение плана продаж и выпуска по месяцам.',
    params: [P.period('year')],
    run(e, p) {
      const pr = period(p, 'year'), months = monthsOf(e, pr);
      const sold = new Map(), made = new Map(), rev = new Map();
      for (const x of e.ledger.entries) if (x.kind === 'shipment' && x.cr === '6010') { accq(sold, monthOf(x.date), x.q); acc(rev, monthOf(x.date), x.v); } else if (x.dr === '6020') { accq(sold, monthOf(x.date), -x.q); acc(rev, monthOf(x.date), -x.v); }
      for (const o of e.list('output', o => o.posted)) accq(made, monthOf(o.date), o.vol + o.vol2);
      const ps = months.map(m => planM3(e, m)), po = months.map(m => planM3(e, m, 'made'));
      const rows = months.map((m, i) => ({ name: fmonth(m), sold: sold.get(m) || 0, ps: ps[i], pctS: ps[i] ? r2((sold.get(m) || 0) / ps[i] * 100) : null, rev: rev.get(m) || 0, made: made.get(m) || 0, po: po[i], pctO: po[i] ? r2((made.get(m) || 0) / po[i] * 100) : null }));
      return { params: this.params, blocks: [chart('Продажи и выпуск, м³', months.map(fmonthSh), [{ name: 'Продано', data: months.map(m => r3(sold.get(m) || 0)) }, { name: 'Выпущено', data: months.map(m => r3(made.get(m) || 0)) }], { fmt: 'n', kind: 'bars', ref: ps.some(v => v) ? { name: 'План продаж', data: ps } : null }), table('По месяцам', [C.s('name', 'Месяц'), C.n('sold', 'Продано, м³'), C.n('ps', 'План продаж'), C.p('pctS', 'Выполнение'), C.m('rev', 'Выручка без НДС'), C.n('made', 'Выпущено, м³'), C.n('po', 'План выпуска'), C.p('pctO', 'Выполнение')], rows, { sums: sumRow(rows, ['sold', 'ps', 'rev', 'made', 'po']), note: 'План берётся из бюджета года; если бюджета нет — из настроек завода.' })] };
    },
  },
};
Object.assign(REPORTS, TAX, PAY, PLAN, OPS, { check: checkReport });
