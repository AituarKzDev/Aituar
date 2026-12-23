// Рабочие места: главная, воронка, план производства, отгрузка, снабжение, банк.
import { today, nowISO, addDays, weekday, isDate, r2, r3, sum, cmp, fail, clone, fdate, fday, money, qty, plural, monthOf, monthStart, monthEnd, addMonths, fmonth, digits, orgKey, parseNum, parseDate, count, iikOk } from './util.js';
import { STAGES, KINDS, optLabel } from './schema.js';
import { needFor } from './rules.js';
import { can, sees, closed, canReport, isBoss, baseOf, ownOnly } from './rights.js';
import { remaining, nextService } from './service.js';
import { closeSteps, lockMonth } from './close.js';
import { runChecks } from './check.js';
import { claimOpen, heldAdvances } from './reports-ops.js';
import { planM3 } from './budget.js';
import { parseBank, learn, read, cleanIik, payee, lacks, needList, bankText, NAMES } from './bankfile.js';
import { taxName } from './pay.js';
import { tell } from './talk.js';

/** Для подписей на главной тиыны не нужны. */
const about = x => money(Math.round(x));
const workday = (d, org) => { const n = Number(org?.workdays || 7); return n >= 7 || weekday(d) < n; };

export class Work {
  constructor(eng, svc) { this.eng = eng; this.svc = svc; }

  // ————— главная: что важно сегодня именно этому человеку —————
  home(user) {
    const e = this.eng, L = e.ledger.ensure(), t = today(), tiles = [], todo = [], blocks = [];
    const mineOnly = baseOf(user) === 'sales' || ownOnly(user), my = o => !mineOnly || (o.manager ?? o.who) === user.id;
    const tile = (label, v, tt, o = {}) => tiles.push({ label, v, t: tt, ...o });
    const add = (tone, text, sub, open) => todo.push({ tone, text, sub, open });
    const who = id => e.name('partner', id);

    if (can(user, 'order')) {
      const work = e.list('order', o => o.state === 'work' && my(o));
      tile('Заказов в работе', work.length, 'i', { sub: `осталось отгрузить ${qty(sum(work, o => e.shipped(o.id).left))} м³`, open: { list: 'order', where: { state: ['work'] } } });
      for (const o of work) { const left = e.shipped(o.id).left; if (o.ship < t && left > 0) add('bad', `Срок отгрузки прошёл: ${who(o.partner)}`, `заказ ${o.no}, до ${fdate(o.ship)}, осталось ${qty(left)} м³`, { kind: 'order', id: o.id }); }
      if (isBoss(user)) for (const o of e.list('order', o => o.state === 'approve')) add('warn', `Согласовать заказ: ${who(o.partner)}`, `${o.no} на ${about(o.total)}`, { kind: 'order', id: o.id });
    }
    if (can(user, 'deal')) {
      const open = e.list('deal', d => !['won', 'lost'].includes(d.stage) && my(d));
      tile('Заявок в работе', open.length, 'i', { sub: about(sum(open, d => d.total)), open: { work: 'funnel' } });
      for (const d of open) {
        const name = who(d.partner) || d.contact || d.phone || 'заявка';
        if (d.next && d.next <= t) add(d.next < t ? 'bad' : 'warn', `${d.step || 'Связаться'}: ${name}`, d.next < t ? `надо было ${fdate(d.next)}` : 'сегодня', { kind: 'deal', id: d.id });
        else if (!d.next && d.date < t) add('warn', `Нет следующего шага: ${name}`, `заявка ${d.no} от ${fdate(d.date)}`, { kind: 'deal', id: d.id });
      }
    }
    if (can(user, 'task')) for (const k of e.list('task', k => !k.done && k.who === user.id && (!k.due || k.due <= t))) add(k.due && k.due < t ? 'bad' : 'warn', k.title, k.due ? (k.due < t ? `срок был ${fdate(k.due)}` : 'сегодня') : '', { kind: 'task', id: k.id });
    if (can(user, 'shipment')) {
      const sh = e.list('shipment', s => s.date === t && s.state !== 'cancel');
      tile('Отгрузка сегодня', sum(sh, s => s.vol), 'n', { unit: 'м³', sub: `уехало ${sh.filter(s => s.posted).length} из ${sh.length} машин`, open: { work: 'ship' } });
      if (can(user, 'shipment', 'w')) for (const s of e.list('shipment', s => !s.posted && s.state !== 'cancel' && s.date < t && !closed(user, 'shipment', s, e))) add('warn', `Не закрыта отгрузка: ${who(s.partner)}`, `${s.no} от ${fdate(s.date)}`, { kind: 'shipment', id: s.id });
    }
    if (canReport(user, 'debts')) {
      let debt = 0, over = 0; const worst = [];
      for (const p of e.list('partner')) { if (mineOnly && p.manager !== user.id) continue; const s = e.settle(p.id); debt += s.debt; over += s.over; if (s.over > Math.max(1, e.org?.tiny ?? 1000)) worst.push([p, s]); }
      tile('Долги клиентов', debt, 'm', { sub: over ? `просрочено ${about(over)}` : 'без просрочки', tone: over ? 'bad' : null, open: { report: 'debts' } });
      for (const [p, s] of worst.sort((a, b) => b[1].over - a[1].over).slice(0, 5)) add('bad', `Просрочен долг: ${p.name}`, `${about(s.over)} с ${fdate(s.oldest)}`, { kind: 'partner', id: p.id });
    }
    if (sees(user, 'cost')) {
      tile('Деньги на счетах', sum([...L.balBy('1030', 'account').values(), ...L.balBy('1010', 'account').values()], x => x.v), 'm', { open: { report: 'cash' } });
      let rev = 0, vol = 0; const ms = monthStart(t), plan = planM3(e, monthOf(t));
      for (const x of L.entries) if (x.date >= ms && x.date <= t) { if (x.cr === '6010') { rev += x.v; vol += x.q; } else if (x.dr === '6020') { rev -= x.v; vol -= x.q; } }
      tile('Продано за месяц', vol, 'n', { unit: 'м³', sub: `${about(rev)} без НДС${plan ? `, план ${qty(plan)} м³` : ''}`, pct: plan ? vol / plan * 100 : null, open: { report: 'sales' } });
    }
    if (can(user, 'batch') || can(user, 'output')) {
      const plan = e.list('plan', p => p.date === t)[0], out = e.list('output', o => o.posted && o.date === t), mas = sum(e.list('batch', b => b.posted && b.date === t), b => b.mas), now = nowISO().slice(0, 16);
      tile('Залито сегодня', mas, 'i', { unit: plural(mas, 'массив', 'массива', 'массивов'), sub: plan ? `план ${plan.mas}` : 'плана на сегодня нет', pct: plan?.mas ? mas / plan.mas * 100 : null, open: { work: 'plan' } });
      tile('Выпущено сегодня', sum(out, o => o.vol + o.vol2), 'n', { unit: 'м³', sub: sum(out, o => o.bad) ? `бой ${qty(sum(out, o => o.bad))} м³` : 'без боя', open: { report: 'output' } });
      for (const l of e.list('load', l => l.state === 'run' && l.end <= now)) add('warn', `Пора выгружать: ${e.name('equipment', l.eq)}`, `запарка закончилась ${fdate(l.end)} в ${l.end.slice(11)}`, { kind: 'load', id: l.id });
      for (const q of e.list('equipment')) {
        if (q.state === 'repair') add('bad', `В ремонте: ${q.name}`, '', { kind: 'equipment', id: q.id });
        const nx = nextService(q, e); if (nx && nx <= t && q.state !== 'off') add('warn', `Пора делать ТО: ${q.name}`, `срок ${fdate(nx)}`, { kind: 'equipment', id: q.id });
      }
    }
    if (canReport(user, 'stock')) {
      const st = e.stockNow(); let free = 0;
      for (const it of e.list('item', i => i.type === 'product')) free += st.get(it.id)?.free || 0;
      tile('Свободно блоков', free, 'n', { unit: 'м³', tone: free < 0 ? 'warn' : null, sub: free < 0 ? 'заказов больше, чем на складе' : 'на складе сверх заказов', open: { report: 'stock' } });
      if (can(user, 'purchase')) for (const it of e.list('item', i => i.min && !i.off && i.type !== 'product')) { const have = L.qtyOn(it.id); if (have < it.min) add('warn', `Мало на складе: ${it.name}`, `${qty(have)} ${it.unit}, минимум ${qty(it.min)}`, { work: 'supply' }); }
    }
    if (can(user, 'claim')) for (const c of e.list('claim', c => claimOpen(c) && (!mineOnly || c.who === user.id || c._by === user.id || e.get('partner', c.partner)?.manager === user.id))) {
      if (c.due && c.due < t) add('bad', `Не ответили на рекламацию: ${who(c.partner)}`, `${c.no}, срок был ${fdate(c.due)}`, { kind: 'claim', id: c.id });
      else if (c.state === 'new' || c.who === user.id) add('warn', `${c.state === 'agree' ? 'Закрыть рекламацию' : 'Рекламация'}: ${who(c.partner)}`, `${optLabel(KINDS.claim.fields.what, c.what).toLowerCase()}${c.due ? `, ответить до ${fdate(c.due)}` : ''}`, { kind: 'claim', id: c.id });
    }
    if (canReport(user, 'advances')) {
      const late = heldAdvances(e, t).filter(x => x.late);
      if (late.length) add('warn', `Не отчитались за деньги больше месяца: ${late.map(x => x.name).slice(0, 3).join(', ')}`, about(sum(late, x => x.v)), { report: 'advances' });
    }
    if (can(user, 'payout')) {
      const req = e.list('payout', p => p.state === 'req'), ok = e.list('payout', p => p.state === 'ok' && !p.posted);
      if (isBoss(user) && req.length) add('warn', `Согласовать платежи: ${req.length}`, about(sum(req, p => p.sum)), { work: 'pays' });
      if (can(user, 'payout', 'p') && ok.length) add('warn', `Оплатить согласованные платежи: ${ok.length}`, about(sum(ok, p => p.sum)), { work: 'pays' });
    }
    if (canReport(user, 'check') && sees(user, 'cost')) {
      const bad = runChecks(e).filter(c => c.level === 'bad' && c.rows.length);
      if (bad.length) add('bad', `Проверка учёта нашла ошибки: ${sum(bad, c => c.rows.length)}`, bad.map(c => c.title.toLowerCase()).join(', '), { report: 'check' });
      const m = addMonths(t.slice(0, 7), -1), end = monthEnd(m + '-01'), lock = e.org?.lock;
      if (Number(t.slice(8)) >= 5 && !(lock && lock > end) && (!e.openingDate() || e.openingDate() <= end) && L.entries.some(x => x.date <= end && x.date >= m + '-01')) add('warn', `Закрыть месяц: ${fmonth(m)}`, 'проверьте расходы и зарплату, затем закройте от правок', { work: 'close' });
    }
    if (can(user, 'order') || can(user, 'output')) {
      const x = [], a = new Map(), b = new Map(), from = addDays(t, -13);
      for (let d = from; d <= t; d = addDays(d, 1)) x.push(d);
      for (const s of e.all('shipment')) if (s.posted && !s._del && s.date >= from && s.date <= t) a.set(s.date, (a.get(s.date) || 0) + s.vol);
      for (const o of e.all('output')) if (o.posted && !o._del && o.date >= from && o.date <= t) b.set(o.date, (b.get(o.date) || 0) + o.vol + o.vol2);
      blocks.push({ type: 'chart', title: 'Отгрузка и выпуск за две недели, м³', x: x.map(fday), series: [{ name: 'Отгружено', data: x.map(d => r3(a.get(d) || 0)) }, { name: 'Выпущено', data: x.map(d => r3(b.get(d) || 0)) }], fmt: 'n', kind: 'bars' });
    }
    const rank = { bad: 0, warn: 1 };
    todo.sort((p, q) => (rank[p.tone] ?? 2) - (rank[q.tone] ?? 2));
    return { date: t, tiles, todo: todo.slice(0, 40), more: Math.max(0, todo.length - 40), blocks };
  }

  // ————— закрытие месяца —————
  close(p, user) { return closeSteps(this.eng, p, user); }
  lockmonth(p, user) { return lockMonth(this.eng, p, user); }

  // ————— воронка продаж: карточки по этапам —————
  funnel({ manager, mine } = {}, user) {
    const e = this.eng, t = today(), from = addDays(t, -30);
    const stages = STAGES.map(([id, label, tone]) => ({ id, label, tone: tone || '', n: 0, sum: 0, deals: [] }));
    for (const d of e.all('deal')) {
      if (d._del || (manager && d.manager !== manager) || (mine && d.manager !== user.id) || closed(user, 'deal', d, e)) continue;
      const over = ['won', 'lost'].includes(d.stage);
      if (over && d.date < from && String(d._upd || '').slice(0, 10) < from) continue;
      const s = stages.find(x => x.id === d.stage); s.n++; s.sum = r2(s.sum + (d.total || 0));
      s.deals.push({ id: d.id, rev: d.rev, no: d.no, date: d.date, title: e.name('partner', d.partner) || d.contact || d.phone || 'Без имени', phone: d.phone || e.get('partner', d.partner)?.phone || '', total: d.total || 0, vol: d.vol || 0, next: d.next, step: d.step, manager: e.name('user', d.manager), late: !over && !!d.next && d.next < t, now: !over && d.next === t, idle: !over && !d.next });
    }
    for (const s of stages) s.deals.sort((a, b) => (b.late - a.late) || (b.now - a.now) || cmp(a.next, b.next) || cmp(b.date, a.date));
    return { stages, today: t };
  }

  // ————— производство: спрос, план по дням, автоклавы —————
  /** Что нужно под заказы, что есть, что в работе и в плане. */
  demand() {
    const e = this.eng, st = e.stockNow(), t = today(), m = new Map();
    const at = id => { let x = m.get(id); if (!x) m.set(id, x = { item: id, need: 0, late: 0, have: 0, wip: 0, plan: 0, first: null }); return x; };
    for (const it of e.list('item', i => i.type === 'product' && i.grade !== '2' && !i.off)) at(it.id).have = r3(st.get(it.id)?.have || 0);
    for (const o of e.all('order')) if (!o._del && o.state === 'work') for (const l of remaining(o, e, false)) {
      if (!m.has(l.item)) continue;
      const x = at(l.item); x.need = r3(x.need + l.qty); if (o.ship < t) x.late = r3(x.late + l.qty); if (!x.first || o.ship < x.first) x.first = o.ship;
    }
    // в производстве (оценка): залито за три дня минус выпущено за два
    const poured = new Map();
    for (const b of e.all('batch')) if (b.posted && !b._del && b.date >= addDays(t, -2)) for (const l of b.lines) { if (m.has(l.item)) at(l.item).wip += l.qty; if (b.date === t) poured.set(l.item, (poured.get(l.item) || 0) + l.qty); }
    for (const o of e.all('output')) if (o.posted && !o._del && o.date >= addDays(t, -1)) for (const l of o.lines) if (m.has(l.item)) at(l.item).wip -= (l.q1 || 0) + (l.q2 || 0) + (l.bad || 0);
    for (const p of e.all('plan')) if (!p._del && p.date >= t) for (const l of p.lines) { if (!m.has(l.item)) continue; let q = l.qty; if (p.date === t) { const d = Math.min(q, poured.get(l.item) || 0); poured.set(l.item, (poured.get(l.item) || 0) - d); q -= d; } at(l.item).plan = r3(at(l.item).plan + q); }
    return [...m.values()].map(x => { const it = e.get('item', x.item); x.wip = r3(Math.max(0, x.wip)); const rest = x.have + x.wip + x.plan - x.need, min = it.min || 0; return { ...x, name: it.name, n: it.n || 0, min, free: r3(x.have - x.need), deficit: r3(Math.max(0, -rest)), refill: r3(Math.max(0, min - Math.max(0, rest))) }; }).sort((a, b) => b.deficit - a.deficit || b.need - a.need || cmp(a.name, b.name));
  }
  capacity() {
    const e = this.eng, eqs = e.list('equipment', x => x.type === 'autoclave' && x.state !== 'off').sort((a, b) => cmp(a.name, b.name)).map(x => ({ id: x.id, name: x.name, mas: x.mas || 0, hours: x.hours || 12, state: x.state }));
    return { eqs, capDay: Math.round(sum(eqs.filter(x => x.state === 'ok'), x => x.mas) * (e.org?.loads || 1)), masVol: e.org?.mas || 0 };
  }
  plan({ from, days = 14 } = {}) {
    const e = this.eng, t = today(), org = e.org || {}; from = isDate(from) ? from : addDays(t, -2); days = Math.min(Math.max(Number(days) || 14, 3), 62);
    const to = addDays(from, days - 1), rows = [], plans = new Map(e.list('plan', p => p.date >= from && p.date <= to).map(p => [p.date, p]));
    const agg = (kind, f) => { const m = new Map(); for (const o of e.all(kind)) if (o.posted && !o._del && o.date >= from && o.date <= to) { const x = m.get(o.date) || {}; f(x, o); m.set(o.date, x); } return m; };
    const poured = agg('batch', (x, o) => { x.mas = (x.mas || 0) + o.mas; x.vol = r3((x.vol || 0) + o.vol); });
    const out = agg('output', (x, o) => { x.vol = r3((x.vol || 0) + o.vol + o.vol2); x.bad = r3((x.bad || 0) + o.bad); });
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const p = plans.get(d);
      rows.push({ date: d, work: workday(d, org), plan: p ? { id: p.id, mas: p.mas, vol: p.vol, note: p.note, lines: p.lines.map(l => ({ item: l.item, name: e.name('item', l.item), mas: l.mas, qty: l.qty, note: l.note })) } : null, poured: poured.get(d) || null, out: out.get(d) || null });
    }
    const loads = e.list('load', x => x.end >= from + 'T00:00' && x.start <= to + 'T23:59').map(x => ({ id: x.id, no: x.no, eq: x.eq, start: x.start, end: x.end, state: x.state, mas: x.mas, vol: x.vol, title: x.lines.map(l => `${e.name('item', l.item)} — ${l.mas} масс.`).join(', ') }));
    return { from, to, today: t, now: nowISO().slice(0, 16), ...this.capacity(), demand: this.demand(), days: rows, loads };
  }
  /** Предложить план: закрыть нехватку под заказы, начиная с самых срочных. */
  autoplan({ days = 7 } = {}) {
    const e = this.eng, t = today(), org = e.org || {}, { capDay, masVol } = this.capacity();
    if (!masVol) fail('В настройках завода не указан выход годного с массива, м³');
    if (!capDay) fail('Нет работающих автоклавов — проверьте справочник оборудования');
    // сначала то, чего не хватает под заказы, потом — пополнение минимального остатка
    const up = v => Math.ceil(v / masVol - 1e-6), dem = this.demand(), queue = [
      ...dem.filter(x => x.deficit > 0).sort((a, b) => cmp(a.first, b.first) || b.deficit - a.deficit).map(x => ({ item: x.item, name: x.name, mas: up(x.deficit), note: `под заказы до ${fdate(x.first)}` })),
      ...dem.filter(x => up(x.deficit + x.refill) > up(x.deficit)).sort((a, b) => b.refill - a.refill).map(x => ({ item: x.item, name: x.name, mas: up(x.deficit + x.refill) - up(x.deficit), note: 'в запас' }))];
    const busy = new Set(e.list('plan', p => p.date >= t).map(p => p.date)), out = [];
    let d = t, guard = 0;
    while (queue.length && out.length < Math.min(Number(days) || 7, 31) && guard++ < 120) {
      if (workday(d, org) && !busy.has(d)) {
        let cap = capDay; const lines = [];
        while (cap > 0 && queue.length) { const q = queue[0], n = Math.min(cap, q.mas), l = lines.find(x => x.item === q.item); if (l) { l.mas += n; l.qty = r3(l.mas * masVol); l.note += ' и ' + q.note; } else lines.push({ item: q.item, name: q.name, mas: n, qty: r3(n * masVol), note: q.note }); cap -= n; q.mas -= n; if (!q.mas) queue.shift(); }
        out.push({ date: d, lines, mas: sum(lines, l => l.mas), vol: r3(sum(lines, l => l.qty)) });
      }
      d = addDays(d, 1);
    }
    return { days: out, capDay, masVol, left: sum(queue, q => q.mas), note: !out.length ? 'Всего хватает: склад, производство и уже готовые планы покрывают заказы и минимальный остаток.' : queue.length ? 'Мощности на выбранный срок не хватает — часть спроса осталась без плана.' : '' };
  }
  applyplan({ days } = {}, user) {
    const e = this.eng; let made = 0;
    for (const d of days || []) {
      if (!isDate(d.date) || d.date < today()) fail('План ставится на сегодня и вперёд');
      const lines = (d.lines || []).filter(l => l.mas > 0).map(l => ({ item: l.item, mas: l.mas, note: l.note || null }));
      if (!lines.length) continue;
      const ex = e.list('plan', x => x.date === d.date)[0];
      if (ex) e.save('plan', { ...clone(ex), lines: [...ex.lines, ...lines] }, { user, rev: ex.rev }); else e.save('plan', { date: d.date, lines }, { user });
      made++;
    }
    return { made };
  }

  // ————— отгрузка: доска на день и заказы, готовые к отгрузке —————
  ship({ date } = {}, user) {
    const e = this.eng, t = today(), L = e.ledger.ensure(), st = e.stockNow(); date = isDate(date) ? date : t;
    const text = l => `${l.item === 'deliv' ? 'Доставка' : e.name('item', l.item)} — ${qty(l.qty)} ${e.get('item', l.item)?.unit || ''}`;
    const cols = { plan: [], load: [], done: [] };
    for (const s of e.all('shipment')) {
      if (s._del || s.state === 'cancel' || closed(user, 'shipment', s, e)) continue;
      const late = !s.posted && s.date < date && date === t;
      if (s.date !== date && !late) continue;
      const short = s.posted ? [] : s.lines.filter(l => e.get('item', l.item)?.type !== 'service' && L.qtyOn(l.item, s.wh) + 0.0005 < l.qty).map(l => e.name('item', l.item));
      cols[s.state === 'deliv' ? 'done' : s.state].push({ id: s.id, no: s.no, date: s.date, time: s.time, partner: e.name('partner', s.partner), order: e.get('order', s.order)?.no || null, car: s.car || e.name('vehicle', s.vehicle) || '', driver: s.driver, dphone: s.dphone, vol: s.vol, pal: s.pal, cap: e.get('vehicle', s.vehicle)?.pal || e.org?.minTruck || 28, total: s.pay, state: s.state, how: s.how, object: s.object, lines: s.lines.map(text), late, short, block: s.posted ? null : e.creditBlock(s.partner, s.contract, s.pay, s.order) });
    }
    for (const k of Object.keys(cols)) cols[k].sort((a, b) => cmp(a.date, b.date) || cmp(a.time, b.time) || cmp(a.no, b.no));
    const ready = [];
    for (const o of e.all('order')) {
      if (o._del || o.state !== 'work' || closed(user, 'order', o, e)) continue;
      const rem = remaining(o, e, true); if (!rem.length) continue;
      const sh = e.shipped(o.id);
      ready.push({ id: o.id, no: o.no, partner: e.name('partner', o.partner), ship: o.ship, how: o.how, object: o.object, vol: r3(sum(rem, l => e.get('item', l.item)?.type === 'product' ? l.qty : 0)), lines: rem.map(text), late: o.ship < t, stockOk: rem.every(l => e.get('item', l.item)?.type === 'service' || (st.get(l.item)?.have || 0) + 0.0005 >= l.qty), block: e.creditBlock(o.partner, o.contract, r2(Math.max(0, o.pay - sh.sum)), o.id) });
    }
    ready.sort((a, b) => cmp(a.ship, b.ship) || cmp(a.no, b.no));
    const all = [...cols.plan, ...cols.load, ...cols.done];
    return { date, today: t, cols, ready, totals: { cars: all.length, vol: r3(sum(all, x => x.vol)), pal: sum(all, x => x.pal), done: cols.done.length, doneVol: r3(sum(cols.done, x => x.vol)) } };
  }

  // ————— снабжение: чего и сколько купить —————
  supply({ days = 14 } = {}) {
    const e = this.eng, t = today(), L = e.ledger.ensure(); days = Math.min(Math.max(Number(days) || 14, 1), 90);
    const to = addDays(t, days - 1), need = new Map(), used = new Map(), inc = new Map(), from = addDays(t, -30); let planned = 0;
    for (const p of e.all('plan')) if (!p._del && p.date >= t && p.date <= to) { planned++; for (const what of ['material', 'pack']) for (const [k, v] of needFor(e, p.lines, what)) need.set(k, r3((need.get(k) || 0) + v)); }
    for (const x of L.entries) if (x.date >= from && x.cr === '1310' && x.q && x.kind !== 'transfer') used.set(x.b.item, (used.get(x.b.item) || 0) + x.q);
    for (const p of e.all('purchase')) if (!p._del && p.state === 'sent') {
      const got = new Map(); for (const r of e.linked('purchase', p.id, 'receipt')) if (r.posted) for (const l of r.lines) got.set(l.item, (got.get(l.item) || 0) + l.qty);
      for (const l of p.lines) { const d = Math.min(l.qty, got.get(l.item) || 0); got.set(l.item, (got.get(l.item) || 0) - d); if (l.qty - d > 0.0005) inc.set(l.item, r3((inc.get(l.item) || 0) + l.qty - d)); }
    }
    const rows = [];
    for (const it of e.list('item', i => ['material', 'pack', 'spare', 'goods'].includes(i.type) && !i.off)) {
      const have = r3(L.qtyOn(it.id)), daily = (used.get(it.id) || 0) / 30, nd = planned ? need.get(it.id) || 0 : r3(daily * days), min = it.min || 0, incoming = inc.get(it.id) || 0, lead = it.lead || 0;
      if (!have && !nd && !min && !incoming && !daily) continue;
      const step = it.unit === 'шт' || it.unit === 'меш.' ? 10 : 1;
      let buy = Math.max(0, nd + min - have - incoming); buy = buy > 0 ? Math.ceil(buy / step - 1e-9) * step : 0;
      const price = it.price || r2(L.avg(it.id) * (1 + e.vatNow() / 100)), left = daily > 0 ? Math.floor(Math.max(0, have) / daily) : null;
      rows.push({ item: it.id, name: it.name, unit: it.unit, have, need: r3(nd), incoming, min, buy, daily: r3(daily), daysLeft: left, lead, supplier: it.supplier || null, supplierName: e.name('partner', it.supplier), price, sum: r2(buy * price), tone: have < 0 ? 'bad' : buy > 0 && left != null && left <= lead ? 'bad' : buy > 0 ? 'warn' : null });
    }
    rows.sort((a, b) => (b.buy > 0) - (a.buy > 0) || (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9) || cmp(a.name, b.name));
    return { days, planned, rows, total: r2(sum(rows, x => x.sum)) };
  }
  /** Создать черновики заказов поставщикам по потребности. */
  orderneeds({ days, items } = {}, user) {
    const e = this.eng, rows = this.supply({ days }).rows.filter(x => x.buy > 0 && (!items || items.includes(x.item)));
    if (!rows.length) fail('Закупать нечего — сырья хватает');
    const lost = rows.filter(x => !x.supplier);
    if (lost.length) fail(`Не указан основной поставщик: ${lost.map(x => x.name).join(', ')}. Откройте карточку номенклатуры и выберите поставщика.`);
    const groups = new Map(); for (const r of rows) { const g = groups.get(r.supplier); if (g) g.push(r); else groups.set(r.supplier, [r]); }
    const made = [];
    for (const [sup, list] of groups) {
      const o = e.save('purchase', { partner: sup, ship: addDays(today(), Math.max(1, ...list.map(x => x.lead || 0))), lines: list.map(x => ({ item: x.item, qty: x.buy, price: x.price, sum: r2(x.buy * x.price) })) }, { user });
      made.push({ id: o.id, no: o.no, partner: e.name('partner', sup), total: o.total });
    }
    return { made };
  }

  // ————— быстрая продажа: клиент приехал сам, платит и сразу забирает —————
  /** Заказ, оплата и отгрузка за один раз. Не хватит товара или денег — не останется ничего, половины продажи не бывает. */
  sale({ partner, who, phone, lines, how, object, deliv, withPal, byList, account, sum: got, pay, ship, car, driver, note } = {}, user) {
    const e = this.eng, t = today(), P = k => can(user, k, 'p'), take = pay !== false && Number(got) > 0;
    if (take && !P('payin')) fail('Деньги принимает бухгалтерия — снимите галочку «Деньги получены»', { code: 'rights' });
    if (ship && !P('shipment')) fail('Отгрузку закрывает склад — снимите галочку «Отгрузить сейчас»', { code: 'rights' });
    return e.atomic(() => {
      let p = partner;
      if (!p) {
        const nm = String(who || '').trim(), ph = String(phone || '').trim(), d = ph ? e.dupes({ phone: ph }).find(x => x.why === 'тот же телефон') : null;
        const shop = !nm && !ph && e.list('partner', x => x.name === 'Розничный покупатель')[0];
        p = d?.id || shop?.id || e.save('partner', { name: nm || (ph ? 'Покупатель ' + ph : 'Розничный покупатель'), form: 'fl', role: 'client', phone: ph || null, source: 'visit', terms: 'prepay' }, { user, force: true }).id;
      }
      let o = e.save('order', { partner: p, how: how === 'deliv' ? 'deliv' : 'self', object: object || null, deliv: deliv || 0, withPal: withPal !== false, byList: byList !== false, lines, ship: t, manager: user.id, note: note || null }, { user });
      o = this.svc.act('order', o.id, 'start', {}, user);
      if (o.state !== 'work' && (ship || take)) fail('Такую продажу согласует директор: цена ниже прайса или клиенту запрещена отгрузка. Оформите обычный заказ.');
      const r = { order: { id: o.id, no: o.no }, total: o.pay, partner: { id: p, name: e.name('partner', p) } };
      if (take) { const m = e.save('payin', { date: t, account, sum: got, partner: p, article: e.article('1210'), order: o.id, purpose: `Оплата по заказу ${o.no}` }, { user, post: true }); r.payin = { id: m.id, no: m.no }; }
      if (o.state === 'work') { const s = this.svc.make('shipment', { base: { kind: 'order', id: o.id }, preset: { car: car || (ship ? 'самовывоз' : null), driver: driver || null } }, user), x = e.save('shipment', s, { user, post: !!ship }); r.shipment = { id: x.id, no: x.no, posted: x.posted }; }
      r.debt = e.settle(p).net; return r;
    });
  }

  // ————— банк: разбор выписки и создание платежей —————
  bankparse({ text } = {}) {
    const e = this.eng, file = parseBank(text), { head, docs } = file;
    if (!docs.length) fail('В файле не нашлось платежей. Нужна выписка в формате «1С» (текстовый файл, начинается со слов 1CClientBankExchange).');
    const iik = cleanIik, accounts = e.list('account', a => a.type !== 'cash');
    const own = new Set([...(head.accounts || []).map(iik), ...accounts.map(a => iik(a.iik))].filter(Boolean)), ownBin = digits(e.org?.bin);
    const byBin = new Map(), byName = new Map();
    for (const p of e.list('partner')) { if (p.bin) byBin.set(digits(p.bin), p); byName.set(orgKey(p.name), p); if (p.full) byName.set(orgKey(p.full), p); }
    const accBy = new Map(accounts.filter(a => a.iik).map(a => [iik(a.iik), a])), fee = e.get('article', 'ar-bankfee') && !e.get('article', 'ar-bankfee')._del ? 'ar-bankfee' : null;
    // статью берём из прошлого платежа этому же контрагенту
    const past = (dir, id) => { if (!id) return null; const l = e.linked('partner', id, dir === 'out' ? 'payout' : 'payin').filter(o => o.posted).sort((a, b) => cmp(b.date, a.date))[0]; return l && !e.get('article', l.article)?._del ? l.article : null; };
    const seen = new Set();
    for (const k of ['payin', 'payout']) for (const o of e.all(k)) if (!o._del) seen.add([k, o.date, o.sum, o.doc || ''].join('|'));
    const side = (d, w) => ({ name: read(d, w + 'Name'), bin: digits(read(d, w + 'Bin')), iik: iik(read(d, w + 'Iik')), bank: read(d, w + 'Bank'), bik: read(d, w + 'Bik'), kbe: read(d, w + 'Kbe') });
    // согласованные заявки, которые ждут оплаты: списание в выписке закрывает их, а не создаёт второй платёж
    const wait = e.list('payout', o => !o.posted && ['ok', 'req'].includes(o.state) && e.get('account', o.account)?.type !== 'cash'), used = new Set();
    const bid = r => {
      let best = null, top = 0; const same = wait.filter(o => !used.has(o.id) && Math.abs(o.sum - r.sum) < 0.01);
      for (const o of same) { const w = payee(e, o), no = !!r.no && !!o.doc && digits(o.doc) === digits(r.no); let s = no ? 4 : 0;
        if (w) { if (!(o.partner && o.partner === r.partner) && !(w.bin && w.bin === r.bin) && !(w.iik && w.iik === r.iik)) continue; s += 3; } else if (!no && (r.partner || same.filter(x => !payee(e, x)).length > 1)) continue;
        s += (o.sent ? 2 : 0) + (o.state === 'ok' ? 1 : 0) + 0.5; if (s > top) { best = o; top = s; } }
      if (best) used.add(best.id); return best;
    };
    const rows = docs.map((d, n) => {
      const pay = side(d, 'pay'), rec = side(d, 'rec');
      const a1 = accBy.get(pay.iik), a2 = accBy.get(rec.iik), move = a1 && a2 && a1.id !== a2.id ? { from: a1.id, to: a2.id, name: `${a1.name} → ${a2.name}` } : null;
      const dir = own.has(rec.iik) ? 'in' : own.has(pay.iik) ? 'out' : ownBin && rec.bin === ownBin ? 'in' : ownBin && pay.bin === ownBin ? 'out' : d['ДатаПоступило'] ? 'in' : d['ДатаСписано'] ? 'out' : null;
      const other = dir === 'out' ? rec : pay, date = parseDate(d[dir === 'out' ? 'ДатаСписано' : 'ДатаПоступило'] || d['ДатаОперации'] || read(d, 'date')), amount = parseNum(read(d, 'sum'));
      const purpose = [read(d, 'purpose'), d['НазначениеПлатежа1'], d['НазначениеПлатежа2']].filter(Boolean).join(' ').slice(0, 1000), no = read(d, 'no');
      const p = (other.bin && byBin.get(other.bin)) || byName.get(orgKey(other.name)) || null;
      let order = null; const m = purpose.match(/ЗК[-\s№]*0*(\d{1,6})/i) || purpose.match(/(?:сч[её]т|заказ)[а-яё]*\.?\s*(?:на оплату\s*)?(?:№|N|No)?\s*0*(\d{1,6})(?![\d.])/i);
      if (m && p && dir === 'in') order = e.linked('partner', p.id, 'order').find(o => Number(String(o.no).split('-').pop()) === Number(m[1])) || null;
      const dup = !!date && (move ? e.list('cashmove', o => o.date === date && Math.abs(o.sum - amount) < 0.01 && o.from === move.from && o.to === move.to).length > 0 : seen.has([dir === 'out' ? 'payout' : 'payin', date, r2(amount || 0), no].join('|')));
      const bad = !dir ? 'не понял, приход это или расход' : !date ? 'нет даты' : !(amount > 0) ? 'нет суммы' : null;
      const r = { n: n + 1, dir, date, sum: r2(amount || 0), no, name: other.name, bin: other.bin, iik: other.iik, purpose, knp: read(d, 'knp'), bank: other.bank, bik: other.bik, kbe: other.kbe, partner: p?.id || null, partnerName: p?.name || '', order: order?.id || null, orderNo: order?.no || '', article: null, dup, bad, take: !dup && !bad, move };
      const b = dir === 'out' && !dup && !bad && !move ? bid(r) : null; if (b) Object.assign(r, { req: b.id, reqNo: b.no });
      r.article = b?.article || (dir === 'out' && /^(010|012|121|122)$/.test(r.knp) ? e.article('3190') : null) || (dir === 'out' && /комисси/i.test(purpose) && !p && fee) || past(dir, p?.id) || e.article(dir === 'out' ? '3310' : '1210'); return r;
    });
    const acc = accounts.find(a => a.iik && own.has(iik(a.iik)) && (head.accounts || []).map(iik).includes(iik(a.iik)));
    return { account: acc?.id || null, fmt: learn(file), from: parseDate(head['ДатаНачала']), to: parseDate(head['ДатаКонца']), rows, stats: { all: rows.length, inn: r2(sum(rows.filter(r => r.dir === 'in'), r => r.sum)), out: r2(sum(rows.filter(r => r.dir === 'out'), r => r.sum)), dup: rows.filter(r => r.dup).length, unknown: rows.filter(r => !r.partner && !r.bad && !r.move && !r.req).length } };
  }
  bankimport({ rows, account, fmt } = {}, user) {
    const e = this.eng, A = e.get('account', account); if (!A) fail('Выберите счёт, по которому пришла выписка');
    let made = 0, closedN = 0; const errors = [];
    // как этот банк называет поля: пригодится, когда будем собирать файл платежей
    if (fmt?.names && typeof fmt.names === 'object' && JSON.stringify(fmt.names) !== JSON.stringify(A.fmt?.names)) { const names = {}; for (const [k, v] of Object.entries(fmt.names)) if (NAMES[k]?.includes(v)) names[k] = v; e.patch('account', account, { fmt: { names, on: today(), ...(/пор/i.test(fmt.type || '') ? { type: String(fmt.type).slice(0, 40) } : {}), ...(/^[\d.]{1,8}$/.test(fmt.ver || '') ? { ver: fmt.ver } : {}) } }, { user }); }
    for (const r of rows || []) {
      try {
        if (r.move) { e.save('cashmove', { date: r.date, from: r.move.from, to: r.move.to, sum: r.sum, note: r.purpose || null }, { user, post: true }); made++; continue; }
        const bid = r.req && r.dir === 'out' ? e.get('payout', r.req) : null;
        if (bid && !bid.posted && !bid._del) { e.save('payout', { ...clone(bid), date: r.date, account, sum: r.sum, doc: r.no || bid.doc, knp: bid.knp || (/^\d{3}$/.test(r.knp || '') ? r.knp : null) }, { user, post: true, fact: true }); made++; closedN++; continue; }
        let partner = r.partner || null;
        if (!partner && r.create && r.name) { const d = e.dupes({ name: r.name, bin: r.bin })[0]; partner = d ? d.id : e.save('partner', { name: String(r.name).slice(0, 200), full: r.name, bin: r.bin || null, role: r.dir === 'in' ? 'client' : 'supplier', iik: r.iik || null, bank: r.bank || null, bik: r.bik || null, kbe: /^\d{2}$/.test(r.kbe || '') ? r.kbe : null }, { user, force: true }).id; }
        // в карточке не было счёта — возьмём из выписки, чтобы потом платить без ручного ввода
        if (partner && r.iik && iikOk(r.iik) && can(user, 'partner', 'w')) { const p = e.get('partner', partner); if (!p.iik) e.patch('partner', partner, { iik: r.iik, bank: p.bank || r.bank || null, bik: p.bik || r.bik || null, kbe: p.kbe || (/^\d{2}$/.test(r.kbe || '') ? r.kbe : null) }, { user }); }
        if (r.dir === 'in') e.save('payin', { date: r.date, account, sum: r.sum, partner, article: r.article || e.article('1210'), order: r.order || null, doc: r.no || null, purpose: r.purpose || null }, { user, post: true });
        else e.save('payout', { date: r.date, account, sum: r.sum, partner, article: r.article || e.article('3310'), doc: r.no || null, purpose: r.purpose || null, who: user.id, knp: /^\d{3}$/.test(r.knp || '') ? r.knp : null, tax: { '010': 'opv', '012': 'so', 121: 'oosms', 122: 'vosms' }[r.knp] && e.get('article', r.article)?.acc === '3190' ? { '010': 'opv', '012': 'so', 121: 'oosms', 122: 'vosms' }[r.knp] : null }, { user, post: true, fact: true });
        made++;
      } catch (err) { if (!err.user) throw err; errors.push({ n: r.n, msg: err.message }); }
    }
    return { made, closed: closedN, errors };
  }

  // ————— реестр платежей: согласовать, собрать файл для банка, отметить оплату —————
  payreg({ account } = {}, user) {
    const e = this.eng, t = today(), accs = e.list('account', a => !a.off), main = accs.find(a => a.id === e.org?.acc) || accs[0] || null, cur = accs.find(a => a.id === account) || main;
    const all = e.list('payout', o => !o.posted && ['req', 'ok'].includes(o.state) && !closed(user, 'payout', o, e)), of = o => accs.some(a => a.id === o.account) ? o.account : main?.id, bank = !!cur && cur.type !== 'cash';
    const rows = all.filter(o => of(o) === cur?.id).map(o => {
      const w = payee(e, o); return { id: o.id, no: o.no, state: o.state, due: o.due || o.date, late: !!o.due && o.due < t, sum: o.sum, name: w?.name || (o.staff?.length ? `Зарплата, ${count(o.staff.length, 'человек', 'человека', 'человек')}` : o.tax ? taxName(o.tax) : e.name('article', o.article)), sub: bank && w ? [w.iik, w.bank].filter(Boolean).join(', ') : '', purpose: o.purpose || '', article: e.name('article', o.article), knp: o.knp || '', doc: o.doc || '', sent: o.sent || null, list: needList(o) && (o.staff?.length || o.salary) ? 1 : 0, who: e.name('user', o.who), lacks: bank ? lacks(e, o) : [] };
    }).sort((a, b) => cmp(a.due, b.due) || cmp(a.no, b.no));
    return { accounts: accs.map(a => ({ id: a.id, name: a.name, bank: a.type !== 'cash', bal: this.svc.vcol('account', 'bal', a), n: all.filter(o => of(o) === a.id).length })), account: cur?.id || null, name: cur?.name || '', bank, iik: !!cur && iikOk(cur.iik) && !!cur.iik, bal: cur ? this.svc.vcol('account', 'bal', cur) : 0, rows, boss: isBoss(user), pay: can(user, 'payout', 'p'), learned: cur?.fmt?.on || null };
  }
  _pays(ids, user, state) {
    const list = [...new Set(Array.isArray(ids) ? ids : [])].slice(0, 300).map(id => this.eng.get('payout', id)).filter(o => o && !o._del && !o.posted && !closed(user, 'payout', o, this.eng)); if (!list.length) fail('Выберите платежи');
    const no = list.find(o => !state.includes(o.state)); if (no) fail(`Платёж ${no.no} ещё не согласован`); return list;
  }
  payapprove({ ids } = {}, user) {
    if (!isBoss(user)) fail('Согласует директор', { code: 'rights' }); const e = this.eng, list = this._pays(ids, user, ['req', 'ok']).filter(o => o.state === 'req'); if (!list.length) return { n: 0 }; const S = r2(sum(list, o => o.sum));
    e.atomic(() => {
      for (const o of list) { e.patch('payout', o.id, { state: 'ok' }, { user, action: 'state' }); tell(e, 'payout', o, `Платёж ${o.no} на ${money(o.sum)} согласован`, { user, to: [o._by], auto: true }); }
      tell(e, 'payout', list[0], list.length > 1 ? `Согласованы платежи: ${list.length} на ${money(S)}` : `Платёж ${list[0].no} на ${money(S)} согласован`, { user, to: e.list('user', u => !u.off && u.role === 'accountant').map(u => u.id), auto: true });
    });
    return { n: list.length, sum: S };
  }
  /** Файл для интернет-банка: даём платёжкам номера и помечаем, что они уже в файле. */
  bankfile({ account, ids } = {}, user) {
    const e = this.eng, a = e.get('account', account); if (!a || a.type === 'cash') fail('Выберите банковский счёт'); if (!a.iik || !iikOk(a.iik)) fail(`Проверьте ИИК в карточке счёта «${a.name}»`); if (!e.org?.bin) fail('Заполните БИН завода в настройках');
    const list = this._pays(ids, user, ['ok']); for (const o of list) { const x = lacks(e, o); if (x.length) fail(`${o.no}, ${payee(e, o)?.name || e.name('article', o.article)}: ${x.join(', ')}`); }
    const y = today().slice(0, 4), num = o => /^\d{1,5}$/.test(o.doc || '') ? Number(o.doc) : 0; /* длинные номера банк ставит сам */ let n = 0; for (const o of e.all('payout')) if (!o._del && o.account === a.id && (o.posted ? o.date : (o.sent || '')).startsWith(y)) n = Math.max(n, num(o));
    const at = nowISO(), out = e.atomic(() => list.map(o => e.patch('payout', o.id, { account: a.id, doc: o.doc || String(++n), sent: at }, { user })));
    return { name: `Платежи ${today()}.txt`, text: bankText(e, a, out), n: out.length, sum: r2(sum(out, o => o.sum)) };
  }
  /** Банк всё исполнил, а выписку грузить не хотят: проводим одной датой. */
  paydone({ account, ids, date } = {}, user) {
    const e = this.eng; if (!isDate(date)) fail('Укажите дату оплаты'); if (!e.get('account', account)) fail('Выберите счёт'); const errors = []; let n = 0, S = 0;
    for (const o of this._pays(ids, user, ['ok'])) try { e.save('payout', { ...clone(o), date, account }, { user, post: true }); n++; S += o.sum; } catch (err) { if (!err.user) throw err; errors.push({ id: o.id, no: o.no, msg: err.message }); }
    return { n, sum: r2(S), errors };
  }
}

