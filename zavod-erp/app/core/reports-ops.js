// Отчёты по работе завода: партии, лаборатория, рекламации, рейсы, подотчётные деньги.
import { r2, r3, sum, cmp, today, addDays, diffDays, monthOf, fdate, fday, fmonthSh, fmt, money, qty, count } from './util.js';
import { KINDS, CLAIMS, CAUSES, SOLVES, SHIFTS, docTitle, optLabel } from './schema.js';
import { sees } from './rights.js';
import { isM3 } from './rules.js';
import { P, C, kpi, table, sumRow, chart, monthsOf, period, inP, openLink, name, mgrOf } from './kit.js';
import { lotBook, traceOf, lotsFor, lotName } from './lots.js';

const pick = (list, v) => list.find(x => x[0] === v)?.[1] || '';
const mean = a => a.length ? sum(a, x => x) / a.length : null;
/** Коэффициент вариации, %: насколько пробы отличаются друг от друга. */
const vary = a => { const m = mean(a); return a.length > 2 && m ? Math.sqrt(sum(a, x => (x - m) ** 2) / (a.length - 1)) / m * 100 : null; };

/** Во что обошлась рекламация: скидка, замена, разница по возврату. Без НДС. */
export function claimCost(e, c) {
  let v = 0; for (const { kind, o } of e.linked('claim', c.id)) {
    if (!o.posted) continue; const en = e.ledger.entriesOf(kind, o.id);
    if (kind === 'offset') v += sum(en.filter(x => x.dr === '6020'), x => x.v);
    else if (kind === 'shipment') v += sum(en, x => x.dr === '7010' || x.dr === '7110' ? x.v : x.cr === '6010' ? -x.v : 0);
    else if (kind === 'return') v += sum(en, x => x.dr === '6020' ? x.v : x.cr === '7010' ? -x.v : 0);
  } return r2(v);
}
/** У кого на дату остались деньги под отчётом и когда их выдали в последний раз. */
export function heldAdvances(e, to) {
  const by = new Map(), at = id => by.get(id) || by.set(id, { id, v: 0, last: '' }).get(id);
  for (const x of e.ledger.ensure().entries) { if (x.date > to) break; if (x.dr === '1250' && x.a.employee) { const r = at(x.a.employee); r.v += x.v; if (x.kind === 'payout') r.last = x.date; } if (x.cr === '1250' && x.b.employee) at(x.b.employee).v -= x.v; }
  return [...by.values()].filter(r => r.v > 1).map(r => ({ ...r, v: r2(r.v), name: e.name('employee', r.id), late: !!r.last && r.last < addDays(to, -30) })).sort((a, b) => b.v - a.v);
}
export const claimOpen = c => ['new', 'check', 'agree'].includes(c.state);

export const OPS = {
  lots: {
    title: 'Партии: откуда и куда', about: 'Каждый выпуск — партия. Видно смену, автоклав, пробу, кому ушли блоки и сколько ещё лежит на складе.',
    params: [P.period('month'), P.item, { name: 'only', label: 'Показать', t: 'e', opts: [['all', 'Все партии'], ['left', 'Что ещё на складе'], ['claim', 'С рекламациями'], ['test', 'Без своей пробы']], def: 'all' }],
    run(e, p) {
      const pr = period(p, 'month'), book = lotBook(e), claims = new Map(), t = today();
      for (const c of e.list('claim')) for (const x of lotsFor(e, 'claim', c.id)) if (x.lot) claims.set(x.lot.key, (claims.get(x.lot.key) || 0) + 1);
      const all = [...book.lots.values()].filter(l => l.q > 0.0005 && (!p.item || l.item === p.item)), rows = [];
      for (const l of all) {
        const old = p.only === 'left' && l.left > 0.0005; if (!inP(l, pr) && !old) continue; if (p.only === 'left' && !old) continue; const bad = claims.get(l.key) || 0; if (p.only === 'claim' && !bad) continue;
        const x = traceOf(e, l, t); if (p.only === 'test' && (x.own || l.kind !== 'output')) continue; const to = new Set(l.gone.filter(g => g.kind === 'shipment' && g.q > 0).map(g => e.get('shipment', g.id)?.partner));
        rows.push({ no: lotName(e, l), date: l.date, shift: x.out ? pick(SHIFTS, x.out.shift) : '', eq: x.load ? name(e, 'equipment', x.load.eq) : '', master: name(e, 'employee', x.batch?.master || x.out?.who) || '', item: name(e, 'item', l.item), q: l.q, left: Math.max(0, l.left), days: l.left > 0.0005 ? diffDays(l.date, t) : null, test: x.lab ? `${x.lab.dens || '—'} кг/м³, ${x.lab.mpa ? fmt(x.lab.mpa, 1) : '—'} МПа${x.own ? '' : ' (ближайшая)'}` : 'нет пробы', to: to.size || null, claims: bad || null, _open: openLink(l.kind, l.id), _tone: bad ? 'bad' : x.own && x.lab.res !== 'ok' ? 'warn' : null });
      }
      rows.sort((a, b) => cmp(b.date, a.date) || cmp(b.no, a.no)); const here = all.filter(l => l.left > 0.0005), old = here.reduce((m, l) => !m || l.date < m.date ? l : m, null), age = [[0, 7, 'до недели'], [8, 14, '8–14 дней'], [15, 30, '15–30 дней'], [31, 60, '1–2 месяца'], [61, 1e9, 'дольше']];
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Партий в списке', rows.length, 'i'), kpi('Выпущено в них', sum(rows, r => r.q), 'n', { unit: 'м³' }), kpi('Сейчас на складе', sum(here, l => l.left), 'n', { unit: 'м³', sub: count(here.length, 'партия', 'партии', 'партий') }), kpi('Самая старая на складе', old ? diffDays(old.date, t) : 0, 'i', { unit: 'дн.', sub: old ? `${lotName(e, old)}, ${name(e, 'item', old.item)}` : 'склад пуст', tone: old && diffDays(old.date, t) > 60 ? 'warn' : null }), kpi('С рекламациями', rows.filter(r => r.claims).length, 'i', { tone: rows.some(r => r.claims) ? 'bad' : 'ok' })] },
        chart('Сколько блоков лежит и как давно, м³', age.map(a => a[2]), [{ name: 'На складе', data: age.map(([a, b]) => r3(sum(here.filter(l => { const d = diffDays(l.date, t); return d >= a && d <= b; }), l => l.left))) }], { fmt: 'n', kind: 'bars' }),
        table('Партии', [C.s('no', 'Выпуск'), C.d('date', 'Дата'), C.s('shift', 'Смена'), C.s('eq', 'Автоклав'), C.s('master', 'Мастер'), C.s('item', 'Продукция'), C.n('q', 'Выпущено'), C.n('left', 'На складе'), C.i('days', 'Лежит, дней'), C.s('test', 'Проба ОТК'), C.i('to', 'Клиентов'), C.i('claims', 'Рекламаций')], rows, { sums: sumRow(rows, ['q', 'left']), note: 'Если кладовщик не указал партию, блоки списываются по очереди: раньше выпустили — раньше отгрузили. Партию из накладной видно в карточке отгрузки справа.' }),
      ] };
    },
  },
  quality: {
    title: 'Лаборатория', about: 'Плотность и прочность по пробам ОТК: среднее, разброс, кто и на чём делает лучше.',
    params: [P.period('90'), P.item, P.group([['item', 'По продукции'], ['eq', 'По автоклавам'], ['master', 'По мастерам'], ['shift', 'По сменам']], 'item')],
    run(e, p) {
      const pr = period(p, '90'), g = p.group || 'item', L = e.list('lab', l => inP(l, pr) && (!p.item || l.item === p.item)).sort((a, b) => cmp(a.date, b.date) || cmp(a.no, b.no)), m = new Map(), days = new Map();
      const of = l => { const o = e.get('output', l.output), z = e.get('load', o?.load), b = e.get('batch', z?.batch); return g === 'item' ? name(e, 'item', l.item) : g === 'eq' ? (z ? name(e, 'equipment', z.eq) : 'Не указан') : g === 'master' ? name(e, 'employee', b?.master || o?.who) || 'Не указан' : o ? pick(SHIFTS, o.shift) : 'Не указана'; };
      for (const l of L) { const k = of(l); (m.get(k) || m.set(k, []).get(k)).push(l); (days.get(l.date) || days.set(l.date, []).get(l.date)).push(l); }
      const num = (a, k) => a.map(l => l[k]).filter(v => v > 0), D = num(L, 'dens'), M = num(L, 'mpa'), ok = L.filter(l => l.res === 'ok').length, X = [...days], rows = [...m].map(([k, a]) => { const d = num(a, 'dens'), s = num(a, 'mpa'); return { name: k, n: a.length, dens: mean(d), dmin: d.length ? Math.min(...d) : null, dmax: d.length ? Math.max(...d) : null, mpa: r2(mean(s) || 0) || null, smin: s.length ? Math.min(...s) : null, v: vary(s) == null ? null : r2(vary(s)), hum: r2(mean(num(a, 'hum')) || 0) || null, ok: r2(a.filter(l => l.res === 'ok').length / a.length * 100) }; }).sort((a, b) => b.n - a.n), bad = L.filter(l => l.res !== 'ok').reverse();
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Проб', L.length, 'i'), kpi('Средняя плотность', D.length ? Math.round(mean(D)) : 0, 'i', { unit: 'кг/м³', sub: D.length ? `от ${Math.min(...D)} до ${Math.max(...D)}` : '' }), kpi('Средняя прочность', mean(M) || 0, 'n', { unit: 'МПа', sub: M.length ? `самая низкая ${fmt(Math.min(...M), 2)}` : '' }), kpi('Разброс прочности', vary(M) || 0, 'p', { sub: 'коэффициент вариации' }), kpi('Годных проб', L.length ? ok / L.length * 100 : 0, 'p', { tone: L.length && ok / L.length < 0.95 ? 'warn' : 'ok' })] },
        ...(X.length > 1 ? [chart('Прочность по дням, МПа', X.map(x => fday(x[0])), [{ name: 'Средняя прочность', data: X.map(x => r2(mean(num(x[1], 'mpa')) || 0) || null) }], { fmt: 'n', kind: 'line', zoom: 1 }), chart('Плотность по дням, кг/м³', X.map(x => fday(x[0])), [{ name: 'Средняя плотность', data: X.map(x => Math.round(mean(num(x[1], 'dens')) || 0) || null) }], { fmt: 'n', kind: 'line', zoom: 1 })] : []),
        table('Средние значения', [C.s('name', { item: 'Продукция', eq: 'Автоклав', master: 'Мастер', shift: 'Смена' }[g]), C.i('n', 'Проб'), C.n('dens', 'Плотность, кг/м³'), C.n('dmin', 'от'), C.n('dmax', 'до'), C.n('mpa', 'Прочность, МПа'), C.n('smin', 'самая низкая'), C.p('v', 'Разброс'), C.n('hum', 'Влажность, %'), C.p('ok', 'Годных')], rows.map(r => ({ ...r, dens: r.dens == null ? null : Math.round(r.dens) })), { note: 'Мастер и автоклав берутся из выпуска, к которому привязана проба: выпуск → загрузка автоклава → заливка.' }),
        table('Не прошли', [C.d('date', 'Дата'), C.s('no', 'Проба'), C.s('item', 'Продукция'), C.n('dens', 'Плотность'), C.n('mpa', 'Прочность'), C.s('res', 'Решение'), C.s('note', 'Комментарий')], bad.map(l => ({ date: l.date, no: l.no, item: name(e, 'item', l.item), dens: l.dens, mpa: l.mpa, res: optLabel(KINDS.lab.fields.res, l.res), note: l.note || '', _open: openLink('lab', l.id), _tone: l.res === 'bad' ? 'bad' : 'warn' }))),
      ] };
    },
  },
  claims: {
    title: 'Рекламации и причины', about: 'На что жалуются, где это случилось, какая доля отгрузок с претензиями и во что они обошлись.',
    params: [P.period('year'), P.partner, P.item],
    run(e, p, user) {
      const pr = period(p, 'year'), cost = sees(user, 'cost'), t = today(), L = e.list('claim', c => inP(c, pr) && (!p.partner || c.partner === p.partner) && (!p.item || c.item === p.item)).sort((a, b) => cmp(b.date, a.date) || cmp(b.no, a.no)), ms = monthsOf(e, pr);
      let vol = 0, trips = 0; for (const s of e.list('shipment', s => s.posted && !s.claim && inP(s, pr) && (!p.partner || s.partner === p.partner))) { const v = sum(s.lines, l => isM3(e.get('item', l.item)) && (!p.item || l.item === p.item) ? l.qty : 0); if (!v) continue; vol += v; trips++; }
      const real = L.filter(c => c.state !== 'deny'), m3 = c => isM3(e.get('item', c.item)) ? c.qty || 0 : 0, badVol = sum(real, m3), money1 = new Map(L.map(c => [c.id, claimCost(e, c)])), open = L.filter(claimOpen), late = open.filter(c => c.due && c.due < t), done = L.filter(c => c.closed), ships = new Set(real.map(c => c.shipment).filter(Boolean));
      const group = (opts, key) => opts.map(([k, l]) => { const a = L.filter(c => (c[key] || '') === k); return { name: l, n: a.length, share: L.length ? r2(a.length / L.length * 100) : 0, vol: r3(sum(a, m3)), cost: r2(sum(a, c => money1.get(c.id))) }; }).filter(r => r.n).sort((a, b) => b.n - a.n);
      const why = group(CLAIMS, 'what'), where = group([...CAUSES, ['', 'Ещё не разобрались']], 'cause'), cols = l => [C.s('name', l), C.i('n', 'Рекламаций'), C.p('share', 'Доля'), C.n('vol', 'Плохих блоков, м³'), ...(cost ? [C.m('cost', 'Обошлось')] : [])], by = new Map();
      for (const c of real) for (const x of lotsFor(e, 'claim', c.id)) { if (!x.out) continue; const k = `${name(e, 'employee', x.batch?.master || x.out.who) || 'Мастер не указан'}${x.load ? ', ' + name(e, 'equipment', x.load.eq) : ''}`; (by.get(k) || by.set(k, new Set()).get(k)).add(c.id); }
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Рекламаций', L.length, 'i', { sub: L.length ? `отклонили ${L.length - real.length}` : '' }), kpi('Отгрузок с претензией', trips ? ships.size / trips * 100 : 0, 'p', { sub: `${ships.size} из ${trips}`, tone: trips && ships.size / trips > 0.03 ? 'warn' : 'ok' }), kpi('Плохих блоков', vol ? badVol / vol * 100 : 0, 'p', { sub: `${qty(badVol)} из ${qty(vol)} м³` }), ...(cost ? [kpi('Обошлись заводу', sum([...money1.values()], v => v), 'm', { sub: 'скидки, замены, возвраты без НДС' })] : []), kpi('Ждут решения', open.length, 'i', { sub: late.length ? `срок прошёл: ${late.length}` : 'в срок', tone: late.length ? 'bad' : open.length ? 'warn' : 'ok' }), kpi('Закрываем в среднем за', done.length ? Math.round(sum(done, c => diffDays(c.date, c.closed)) / done.length) : 0, 'i', { unit: 'дн.' })] },
        ...(why.length > 1 ? [chart('На что жалуются', why.map(r => r.name), [{ name: 'Рекламаций', data: why.map(r => r.n) }], { fmt: 'i', kind: 'rows' })] : []),
        ...(ms.length > 1 && L.length ? [chart('Рекламации по месяцам', ms.map(fmonthSh), [{ name: 'Рекламаций', data: ms.map(m => L.filter(c => monthOf(c.date) === m).length) }], { fmt: 'i', kind: 'bars' })] : []),
        table('На что жалуются', cols('Причина'), why, { sums: { n: L.length, vol: r3(sum(why, r => r.vol)), cost: r2(sum(why, r => r.cost)) } }), table('Где это случилось', cols('Где'), where, { sums: { n: L.length, vol: r3(sum(where, r => r.vol)), cost: r2(sum(where, r => r.cost)) } }),
        table('Чьи партии', [C.s('name', 'Мастер и автоклав'), C.i('n', 'Рекламаций')], [...by].map(([k, s]) => ({ name: k, n: s.size })).sort((a, b) => b.n - a.n), { note: 'По партиям, из которых собрана отгрузка. Если в машине были блоки нескольких партий, рекламация попадёт в каждую.' }),
        table('Все рекламации', [C.s('no', 'Номер'), C.d('date', 'Дата'), C.s('partner', 'Клиент'), C.s('what', 'На что жалуются'), C.s('item', 'Товар'), C.n('qty', 'Плохого'), C.s('cause', 'Где случилось'), C.s('solve', 'Решение'), ...(cost ? [C.m('cost', 'Обошлось')] : []), C.d('due', 'Ответить до'), C.s('state', 'Состояние')], L.map(c => ({ no: c.no, date: c.date, partner: name(e, 'partner', c.partner), what: pick(CLAIMS, c.what), item: name(e, 'item', c.item), qty: c.qty, cause: pick(CAUSES, c.cause), solve: pick(SOLVES, c.solve), cost: money1.get(c.id) || null, due: claimOpen(c) ? c.due : null, state: optLabel(KINDS.claim.fields.state, c.state), _open: openLink('claim', c.id), _tone: late.includes(c) ? 'bad' : claimOpen(c) ? 'warn' : null }))),
      ] };
    },
  },
  trips: {
    title: 'Рейсы и перевозчики', about: 'Сколько берём с клиентов за доставку, сколько платим за машины и что остаётся.',
    params: [P.period('month'), P.group([['carrier', 'По перевозчикам'], ['car', 'По машинам'], ['driver', 'По водителям'], ['partner', 'По клиентам'], ['day', 'По дням']], 'carrier'), { name: 'carrier', label: 'Перевозчик', t: 'r', ref: 'partner' }],
    run(e, p) {
      const pr = period(p, 'month'), g = p.group || 'carrier', m = new Map(), list = [], net = (v, vat) => vat ? r2(v - v * vat / (100 + vat)) : v || 0;
      for (const s of e.list('shipment', s => s.posted && (s.how === 'deliv' || s.trip) && inP(s, pr) && (!p.carrier || s.carrier === p.carrier)).sort((a, b) => cmp(a.date, b.date) || cmp(a.no, b.no))) {
        const v = e.get('vehicle', s.vehicle), key = g === 'carrier' ? s.carrier || (v?.own ? '*own' : '') : g === 'car' ? s.car || v?.name || '' : g === 'driver' ? s.driver || '' : g === 'partner' ? s.partner : s.date;
        const label = g === 'carrier' ? (s.carrier ? name(e, 'partner', s.carrier) : v?.own ? 'Свои машины' : 'Перевозчик не указан') : g === 'partner' ? name(e, 'partner', s.partner) : g === 'day' ? fdate(s.date) : key || 'Не указано';
        const x = { inn: r2(net(s.deliv, s.vat)), out: r2(s.tripVat ? net(s.trip, s.vat) : s.trip || 0), full: s.trip || 0 }; let r = m.get(key); if (!r) m.set(key, r = { name: label, n: 0, vol: 0, inn: 0, out: 0, full: 0, _key: key, _open: g === 'carrier' && s.carrier ? openLink('partner', s.carrier) : g === 'partner' ? openLink('partner', s.partner) : null }); r.n++; r.vol = r3(r.vol + s.vol); for (const k of ['inn', 'out', 'full']) r[k] = r2(r[k] + x[k]);
        list.push({ date: s.date, no: docTitle('shipment', s).replace(/ от .*/, ''), partner: name(e, 'partner', s.partner), to: s.object || '', car: s.car || '', carrier: s.carrier ? name(e, 'partner', s.carrier) : v?.own ? 'своя' : '', vol: s.vol, ...x, left: r2(x.inn - x.out), _open: openLink('shipment', s.id), _tone: x.out > x.inn + 1 ? 'warn' : !s.carrier && !v?.own ? 'info' : null });
      }
      const rows = [...m.values()].map(r => ({ ...r, left: r2(r.inn - r.out), per: r.vol && r.out ? r2(r.out / r.vol) : null, debt: g === 'carrier' && r._key && r._key[0] !== '*' ? e.owe(r._key).debt : null })).sort(g === 'day' ? (a, b) => cmp(a._key, b._key) : (a, b) => b.n - a.n), S = k => r2(sum(rows, r => r[k])), none = list.filter(x => x._tone === 'info').length;
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Рейсов', list.length, 'i', { sub: none ? `без перевозчика: ${none}` : '' }), kpi('Увезли', sum(rows, r => r.vol), 'n', { unit: 'м³', sub: list.length ? `в среднем ${qty(r3(sum(rows, r => r.vol) / list.length))} м³ за рейс` : '' }), kpi('Взяли с клиентов', S('inn'), 'm', { sub: 'без НДС' }), kpi('Платим за машины', S('out'), 'm', { sub: 'без НДС' }), kpi('Осталось на доставке', S('left'), 'm', { tone: S('left') < 0 ? 'bad' : 'ok' })] },
        table({ carrier: 'По перевозчикам', car: 'По машинам', driver: 'По водителям', partner: 'По клиентам', day: 'По дням' }[g], [C.s('name', { carrier: 'Перевозчик', car: 'Машина', driver: 'Водитель', partner: 'Клиент', day: 'День' }[g]), C.i('n', 'Рейсов'), C.n('vol', 'м³'), C.m('inn', 'Взяли с клиентов'), C.m('out', 'Платим за рейсы'), C.m('left', 'Разница'), C.m('per', 'Рейс на 1 м³'), ...(g === 'carrier' ? [C.m('full', 'К оплате с НДС'), C.m('debt', 'Должны сейчас')] : [])], rows, { sums: sumRow(rows, ['n', 'vol', 'inn', 'out', 'left', 'full', 'debt']), note: 'Сверьте «К оплате с НДС» с актом перевозчика за тот же период: долг уже записан по каждому рейсу, вносить акт отдельным поступлением не нужно.' }),
        table('Рейсы', [C.d('date', 'Дата'), C.s('no', 'Отгрузка'), C.s('partner', 'Клиент'), C.s('to', 'Куда'), C.s('car', 'Машина'), C.s('carrier', 'Перевозчик'), C.n('vol', 'м³'), C.m('inn', 'Взяли'), C.m('out', 'Платим'), C.m('left', 'Разница')], list.slice().reverse(), { sums: sumRow(list, ['vol', 'inn', 'out', 'left']) }),
      ] };
    },
  },
  advances: {
    title: 'Подотчётные деньги', about: 'Кому выдали деньги под отчёт, кто отчитался и у кого остаток.',
    params: [P.period('month'), { name: 'employee', label: 'Сотрудник', t: 'r', ref: 'employee' }],
    run(e, p) {
      const pr = period(p, 'month'), m = new Map(), list = [], t = today(), at = id => m.get(id) || m.set(id, { id, open: 0, got: 0, rep: 0, back: 0, last: null }).get(id);
      for (const x of e.ledger.entries) {
        const d = x.dr === '1250', c = x.cr === '1250'; if (!d && !c) continue; const id = (d ? x.a : x.b).employee; if (!id || (p.employee && id !== p.employee)) continue; const r = at(id), v = d ? x.v : -x.v; if (x.date > pr.to) continue;
        if (d && x.kind === 'payout') r.last = x.date; if (x.date < pr.from) { r.open = r2(r.open + v); continue; }
        if (d) r.got = r2(r.got + x.v); else if (x.kind === 'payin') r.back = r2(r.back + x.v); else r.rep = r2(r.rep + x.v); const z = list.at(-1); if (z && z._k === x.kind + x.id && z._e === id) { z.v = r2(z.v + v); continue; }
        list.push({ date: x.date, who: name(e, 'employee', id), doc: docTitle(x.kind, e.get(x.kind, x.id)), text: x.a.text || '', v, _k: x.kind + x.id, _e: id, _open: openLink(x.kind, x.id) });
      }
      const rows = [...m.values()].map(r => { const bal = r2(r.open + r.got - r.rep - r.back), days = bal > 1 && r.last ? diffDays(r.last, t) : null; return { name: name(e, 'employee', r.id), ...r, bal, days, _open: openLink('employee', r.id), _tone: days > 30 ? 'bad' : bal < -1 ? 'warn' : null }; }).filter(r => r.open || r.got || r.rep || r.back).sort((a, b) => b.bal - a.bal), late = rows.filter(r => r.days > 30);
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('Сейчас под отчётом', sum(rows.filter(r => r.bal > 0), r => r.bal), 'm', { sub: count(rows.filter(r => r.bal > 1).length, 'человек', 'человека', 'человек') }), kpi('Выдали за период', sum(rows, r => r.got)), kpi('Отчитались', sum(rows, r => r.rep)), kpi('Вернули', sum(rows, r => r.back)), kpi('Не отчитались больше месяца', late.length, 'i', { tone: late.length ? 'bad' : 'ok', sub: late.length ? money(sum(late, r => r.bal)) : '' })] },
        table('По сотрудникам', [C.s('name', 'Сотрудник'), C.m('open', 'Было на начало'), C.m('got', 'Выдали'), C.m('rep', 'Отчитался'), C.m('back', 'Вернул'), C.m('bal', 'Осталось'), C.i('days', 'Дней с последней выдачи')], rows, { sums: sumRow(rows, ['open', 'got', 'rep', 'back', 'bal']), note: 'Остаток с минусом — сотрудник потратил свои деньги: завод должен ему вернуть (платёж со статьёй «Деньги под отчёт»).' }),
        table('Движения', [C.d('date', 'Дата'), C.s('who', 'Сотрудник'), C.s('doc', 'Документ'), C.s('text', 'За что'), C.m('v', 'Сумма')], list.slice().reverse()),
      ] };
    },
  },
};
