// Налоговые отчёты. Считаются по документам и сверяются с проводками.
import { r2, sum, cmp, today, addDays, addMonths, monthOf, quarterStart, quarterEnd, fdate, fquarter } from './util.js';
import { docTitle } from './schema.js';
import { P, C, kpi, table, sumRow, period, inP, openLink, name } from './kit.js';

/** Срок уплаты НДС — 25 число второго месяца после квартала. */
export const vatDue = d => addMonths(monthOf(quarterEnd(d)), 2) + '-25';
const legal = c => c.form !== 'fl';
/** Замечания к документу для реестра НДС. esf — на заводе уже записывают номера ЭСФ. */
export function vatIssues(e, kind, o, esf) {
  const c = e.get('partner', o.partner) || {}, r = [];
  if (!o.vatSum) return r;
  if (legal(c) && !c.bin) r.push('нет БИН');
  if (kind === 'receipt' ? !o.inv : false) r.push('нет документа поставщика');
  if (esf && legal(c) && !o.esf && kind !== 'return' && kind !== 'offset' && o.date < addDays(today(), kind === 'receipt' ? -15 : -12)) r.push('нет ЭСФ');
  return r;
}
export const usesEsf = (e, kind) => e.memo('esf' + kind, () => e.list(kind, o => o.posted && o.esf).length > 0);

export const TAX = {
  vat: {
    title: 'НДС: продажи и покупки', about: 'Реестр за квартал: НДС, начисленный покупателям, НДС поставщиков к зачёту и сколько остаётся заплатить. Основа для декларации 300.00.',
    params: [P.period('quarter'), { name: 'only', label: 'Документы', t: 'e', opts: [['all', 'Все'], ['warn', 'Только с замечаниями']], def: 'all' }],
    run(e, p) {
      const pr = period(p, 'quarter'), rates = new Map(), rate = v => { let x = rates.get(v); if (!x) rates.set(v, x = { rate: v, bo: 0, vo: 0, bi: 0, vi: 0 }); return x; };
      const reg = (kind, sign, side) => { const esf = usesEsf(e, kind); return e.list(kind, o => o.posted && inP(o, pr) && (kind !== 'offset' || o.type === 'disc')).map(o => {
        const c = e.get('partner', o.partner) || {}, v = r2(sign * (o.vatSum || 0)), all = r2(sign * (o.total ?? o.sum ?? 0)), R = rate(o.vatSum ? o.vat : 0), why = vatIssues(e, kind, o, esf);
        if (side) { R.bo = r2(R.bo + all - v); R.vo = r2(R.vo + v); } else { R.bi = r2(R.bi + all - v); R.vi = r2(R.vi + v); }
        return { date: o.date, doc: docTitle(kind, o), partner: c.name || '—', bin: c.bin || '', inv: o.inv || '', esf: o.esf || '', base: r2(all - v), vat: v, all, why: why.join(', '), _open: openLink(kind, o.id), _tone: why.length ? 'warn' : null };
      }); };
      const byDate = (a, b) => cmp(a.date, b.date) || cmp(a.doc, b.doc), only = l => p.only === 'warn' ? l.filter(x => x.why) : l;
      const trips = e.list('shipment', o => o.posted && o.trip && o.carrier && o.tripVat && o.vat && inP(o, pr)).map(o => { const c = e.get('partner', o.carrier) || {}, v = r2(o.trip * o.vat / (100 + o.vat)), R = rate(o.vat); R.bi = r2(R.bi + o.trip - v); R.vi = r2(R.vi + v); return { date: o.date, doc: 'Рейс: ' + docTitle('shipment', o), partner: c.name || '—', bin: c.bin || '', inv: '', esf: '', base: r2(o.trip - v), vat: v, all: o.trip, why: legal(c) && !c.bin ? 'нет БИН' : '', _open: openLink('shipment', o.id), _tone: legal(c) && !c.bin ? 'warn' : null }; });
      const out = [...reg('shipment', 1, 1), ...reg('return', -1, 1), ...reg('offset', -1, 1)].sort(byDate), inp = [...reg('receipt', 1, 0).filter(x => x.vat), ...trips].sort(byDate);
      const vo = r2(sum(out, x => x.vat)), vi = r2(sum(inp, x => x.vat)), due = r2(vo - vi); let lo = 0, li = 0, paid = 0, other = 0;
      for (const x of e.ledger.entries) if (inP(x, pr)) {
        if (x.cr === '3130') x.dr === '1210' ? lo += x.v : x.dr !== '1420' && (other += x.v); if (x.dr === '3130') x.cr === '1210' ? lo -= x.v : ['1010', '1030'].includes(x.cr) && (paid += x.v);
        if (x.dr === '1420' && x.cr === '3310') li += x.v;
      }
      const ok = Math.abs(lo - vo) < 1 && Math.abs(li - vi) < 1, whole = pr.from === quarterStart(pr.from) && quarterStart(pr.to) === pr.from, bad = [...out, ...inp].filter(x => x.why).length;
      const cols = side => [C.d('date', 'Дата'), C.s('doc', 'Документ'), C.s('partner', side ? 'Покупатель' : 'Поставщик'), C.s('bin', 'БИН / ИИН'), ...(side ? [] : [C.s('inv', 'Документ поставщика')]), C.s('esf', 'ЭСФ'), C.m('base', 'Без НДС'), C.m('vat', 'НДС'), C.m('all', 'С НДС'), C.s('why', 'Замечания')];
      return { params: this.params, blocks: [
        { type: 'kpi', items: [kpi('НДС с продаж', vo), kpi('НДС к зачёту', vi), due >= 0 ? kpi('К уплате', due, 'm', { sub: whole ? `${fquarter(pr.from)}, срок ${fdate(vatDue(pr.from))}` : '' }) : kpi('Превышение зачёта', -due, 'm', { sub: 'переходит на следующий квартал', tone: 'info' }), kpi('Уплачено в бюджет', paid, 'm', { sub: 'за выбранный период' }), kpi('Документов с замечаниями', bad, 'i', { tone: bad ? 'warn' : 'ok' }), kpi('Сверка с проводками', ok ? 'сходится' : `разница ${Math.round(Math.abs(lo - vo) + Math.abs(li - vi))} ₸`, 's', { tone: ok ? 'ok' : 'bad' })] },
        table('По ставкам', [C.p('rate', 'Ставка'), C.m('bo', 'Продажи без НДС'), C.m('vo', 'НДС с продаж'), C.m('bi', 'Покупки без НДС'), C.m('vi', 'НДС к зачёту')], [...rates.values()].sort((a, b) => b.rate - a.rate), { sums: sumRow([...rates.values()], ['bo', 'vo', 'bi', 'vi']) }),
        table('Продажи, возвраты и скидки', cols(1), only(out), { sums: sumRow(only(out), ['base', 'vat', 'all']) }),
        table('Покупки с НДС', cols(0), only(inp), { sums: sumRow(only(inp), ['base', 'vat', 'all']), note: 'НДС берут в зачёт по электронному счёту-фактуре поставщика. Для кварталов с 2026 года зачёт ещё отмечают в ИС ЭСФ — до 15 числа месяца после квартала.' }),
        ...(other ? [{ type: 'text', text: `Кроме документов, на счёт НДС попали ещё ${fdate(pr.from)} — ${fdate(pr.to)}: ${Math.round(other)} ₸ (ввод остатков или корректировки).` }] : []),
      ] };
    },
  },
};
