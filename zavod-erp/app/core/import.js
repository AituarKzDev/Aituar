// Загрузка из Excel: справочники и начальные остатки. Экран сам сопоставляет колонки файла с полями.
import { r3, parseNum, parseDate, norm, orgKey, digits, binOk, today, fail, clone } from './util.js';
import { KINDS, UNITS } from './schema.js';
import { bornOf } from './pay.js';

const c = (key, label, req) => ({ key, label, req: !!req });
export const IMPORTS = [
  { id: 'partners', kind: 'partner', title: 'Клиенты и поставщики', about: 'Одна строка — один контрагент. Кто уже есть в программе (совпал БИН или название), тот обновится, а не задвоится.', cols: [c('name', 'Название', 1), c('bin', 'БИН / ИИН'), c('role', 'Кто: клиент или поставщик'), c('phone', 'Телефон'), c('email', 'E-mail'), c('address', 'Адрес'), c('terms', 'Условия: предоплата или отсрочка'), c('days', 'Отсрочка, дней'), c('limit', 'Лимит долга'), c('full', 'Полное название'), c('boss', 'Руководитель'), c('iik', 'ИИК (счёт)'), c('bank', 'Банк'), c('bik', 'БИК'), c('note', 'Заметки')] },
  { id: 'items', kind: 'item', title: 'Номенклатура', about: 'Блоки, сырьё, товары, услуги. Совпавшие по названию позиции обновятся.', cols: [c('name', 'Название', 1), c('type', 'Вид: продукция, сырьё, упаковка, товар, услуга, запчасти'), c('unit', 'Единица'), c('price', 'Цена с НДС'), c('sku', 'Артикул'), c('min', 'Минимальный остаток')] },
  { id: 'employees', kind: 'employee', title: 'Сотрудники', about: 'Совпавшие по ФИО сотрудники обновятся.', cols: [c('name', 'ФИО', 1), c('post', 'Должность'), c('dept', 'Подразделение: производство, продажи, управление'), c('phone', 'Телефон'), c('pay', 'Оплата: оклад, за смену, за час, сдельно'), c('rate', 'Ставка'), c('sched', 'График: пятидневка, шестидневка, 2 через 2, сутки'), c('hired', 'Дата приёма'), c('iin', 'ИИН'), c('iik', 'Счёт для зарплаты (IBAN)')] },
  { id: 'stock', kind: 'opening', title: 'Остатки склада на начало', about: 'Получится документ «Ввод остатков». Он не проведён: откройте, проверьте и проведите.', cols: [c('item', 'Номенклатура', 1), c('wh', 'Склад'), c('qty', 'Количество', 1), c('cost', 'Себестоимость единицы')] },
  { id: 'debts', kind: 'opening', title: 'Долги и авансы клиентов на начало', about: 'Получится документ «Ввод остатков». Новые клиенты и договоры заведутся сами. Один клиент может стоять в нескольких строках — по договорам и срокам.', cols: [c('partner', 'Клиент', 1), c('bin', 'БИН / ИИН'), c('contract', 'Договор'), c('debt', 'Он должен нам'), c('due', 'Оплатить до (или дата долга)'), c('adv', 'Мы должны ему (аванс)')] },
  { id: 'supdebts', kind: 'opening', title: 'Долги поставщикам на начало', about: 'Получится документ «Ввод остатков». Новые поставщики и договоры заведутся сами.', cols: [c('partner', 'Поставщик', 1), c('bin', 'БИН / ИИН'), c('contract', 'Договор'), c('debt', 'Мы должны ему'), c('due', 'Оплатить до (или дата долга)'), c('adv', 'Он должен нам (аванс)')] },
];

const str = v => v == null ? '' : String(v).replace(/\s+/g, ' ').trim();
const num = (v, row, label, errs) => { if (v == null || str(v) === '') return null; const x = parseNum(v); if (x == null || x < 0) { errs.push(`${label}: «${str(v)}» — не число`); return null; } return x; };
const has = (t, ...words) => words.some(w => t.includes(w));
/** Excel срезает нули в начале БИН — возвращаем их, если сходится контрольный разряд. */
const BIN = v => { const d = digits(v), z = d.padStart(12, '0'); return d.length >= 8 && d.length < 12 && binOk(z) ? z : d; };
/** Строки «Итого» и «Всего» из отчётов 1С — не клиенты. */
const isSum = v => /^(итого|всего)([\s:.]|$)/.test(norm(v));
/** Форма собственности — по названию, а для людей — по ИИН: у БИН пятая цифра 4, 5 или 6. */
const FORM = (name, bin) => { const t = ` ${norm(name).replace(/[^а-яa-z]+/g, ' ')} `; return has(t, ' тоо ', ' товарищество с ', ' жшс ') ? 'too' : has(t, ' ип ', ' индивидуальный предприниматель ', ' кх ') ? 'ip' : has(t, ' ао ', ' акционерное общество ') ? 'ao' : has(t, ' гу ', ' кгу ', ' ргу ', ' гкп ', ' ргп ', ' кгп ', ' государственное ', ' коммунальное ') ? 'gu' : bin.length === 12 && !'456'.includes(bin[4]) ? 'fl' : null; };
/** «Договор поставки № 12/26 от 01.02.2026 г.» → номер и дата. «Без договора» и «Основной договор» — пусто. */
const DEAL = v => {
  const t = str(v); if (!t || /^(без договора|основной договор|основной|нет|-|—)$/i.test(t)) return null;
  const d = t.match(/(?:от\s*)?(\d{1,2}[./]\d{1,2}[./]\d{2,4})(?:\s*г\.?)?/), n = t.match(/(?:№|N|#)\s*([^\s,;]+)/i);
  return { no: (n ? n[1] : (d ? t.replace(d[0], '') : t).replace(/^договор\S*(\s+поставки)?\s*/i, '').trim() || t).slice(0, 60), date: d ? parseDate(d[1]) : null };
};
const TYPE = t => has(t, 'продук', 'блок') ? 'product' : has(t, 'упак', 'поддон', 'тара') ? 'pack' : has(t, 'товар') ? 'goods' : has(t, 'услуг') ? 'service' : has(t, 'запч', 'расходн') ? 'spare' : 'material';
const UNIT = t => { const x = t.replace(/[.\s]/g, '').replace('м3', 'м³').replace('м2', 'м²').replace(/^(тн|тонн.*)$/, 'т').replace(/^(штук.*)$/, 'шт').replace(/^кг.*$/, 'кг'); return UNITS.find(u => u === x) || null; };

export function importRows(eng, target, rows, { user, dry } = {}) {
  const T = IMPORTS.find(x => x.id === target); if (!T) fail('Неизвестный вид загрузки');
  if (!Array.isArray(rows) || !rows.length) fail('В файле нет строк с данными');
  if (rows.length > 20000) fail('Слишком много строк. Разбейте файл на части по 20 000.');
  const errors = [], ops = [], res = { dry: !!dry, created: 0, updated: 0, skipped: 0, errors, doc: null };
  const bad = (i, msg) => errors.push({ row: i + 2, msg });      // +2: строка заголовков и счёт с единицы

  const partnerIndex = () => { const bin = new Map(), name = new Map(); for (const p of eng.list('partner')) { if (p.bin) bin.set(digits(p.bin), p); name.set(orgKey(p.name), p); } return { bin, name }; };
  const findPartner = (ix, nameV, binV) => (binV && ix.bin.get(binV)) || ix.name.get(orgKey(nameV)) || null;

  if (target === 'partners') {
    const ix = partnerIndex(), seen = new Set();
    rows.forEach((r, i) => {
      const name = str(r.name), bin = BIN(r.bin), e = [];
      if (!name || isSum(name)) return void res.skipped++;
      if (bin && bin.length !== 12) e.push(`БИН «${str(r.bin)}» — должно быть 12 цифр`);
      const key = bin || orgKey(name); if (seen.has(key)) return bad(i, `${name}: повтор в файле`); seen.add(key);
      const role = norm(r.role), terms = norm(r.terms), days = num(r.days, i, 'Отсрочка', e), limit = num(r.limit, i, 'Лимит', e);
      if (e.length) return bad(i, `${name}: ${e.join('; ')}`);
      const old = findPartner(ix, name, bin && bin.length === 12 ? bin : ''), f = { name: name.slice(0, 200) };
      if (bin) f.bin = bin; if (role) f.role = has(role, 'постав') ? (has(role, 'клиент', 'покуп') ? 'both' : 'supplier') : 'client';
      if (str(r.phone)) f.phone = str(r.phone); for (const k of ['email', 'address', 'full', 'boss', 'iik', 'bank', 'bik', 'note']) if (str(r[k])) f[k] = str(r[k]);
      if (!old) { const form = FORM(name + ' ' + str(r.full), bin); if (form) f.form = form; }
      if (terms) f.terms = has(terms, 'отсроч') ? 'defer' : 'prepay'; if (days != null) { f.days = days; if (days > 0 && !terms) f.terms = 'defer'; } if (limit != null) f.limit = limit;
      ops.push({ kind: 'partner', old, f, i, name });
    });
  } else if (target === 'items') {
    const ix = new Map(eng.list('item').map(x => [norm(x.name), x])), seen = new Set();
    rows.forEach((r, i) => {
      const name = str(r.name), e = []; if (!name) return void res.skipped++;
      if (seen.has(norm(name))) return bad(i, `${name}: повтор в файле`); seen.add(norm(name));
      const unit = str(r.unit) ? UNIT(norm(r.unit)) : null, price = num(r.price, i, 'Цена', e), min = num(r.min, i, 'Минимальный остаток', e);
      if (str(r.unit) && !unit) e.push(`единица «${str(r.unit)}» не подходит, можно: ${UNITS.join(', ')}`);
      if (e.length) return bad(i, `${name}: ${e.join('; ')}`);
      const old = ix.get(norm(name)), f = { name: name.slice(0, 200) };
      if (str(r.type)) f.type = TYPE(norm(r.type)); else if (!old) f.type = TYPE(norm(name));
      if (unit) f.unit = unit; else if (!old) f.unit = f.type === 'product' ? 'м³' : 'шт';
      if (price != null) f.price = price; if (min != null) f.min = min; if (str(r.sku)) f.sku = str(r.sku);
      ops.push({ kind: 'item', old, f, i, name });
    });
  } else if (target === 'employees') {
    const ix = new Map(eng.list('employee').map(x => [norm(x.name), x])), seen = new Set();
    rows.forEach((r, i) => {
      const name = str(r.name), e = []; if (!name) return void res.skipped++;
      if (seen.has(norm(name))) return bad(i, `${name}: повтор в файле`); seen.add(norm(name));
      const rate = num(r.rate, i, 'Ставка', e), d = norm(r.dept), pay = norm(r.pay), sched = norm(r.sched), iin = str(r.iin) ? digits(r.iin).padStart(12, '0') : '', hired = str(r.hired) ? parseDate(r.hired instanceof Date || typeof r.hired === 'number' ? r.hired : str(r.hired)) : null;
      if (iin && !bornOf(iin)) e.push(`ИИН «${str(r.iin)}» с ошибкой`); if (str(r.hired) && !hired) e.push(`приём «${str(r.hired)}» — не дата`); if (e.length) return bad(i, `${name}: ${e.join('; ')}`);
      const f = { name: name.slice(0, 200) }; if (str(r.post)) f.post = str(r.post); if (str(r.phone)) f.phone = str(r.phone); if (rate != null) f.rate = rate;
      if (pay) f.pay = has(pay, 'сдел', 'м3', 'м³') ? 'piece' : has(pay, 'час') ? 'hour' : has(pay, 'смен', 'день', 'днев') ? 'day' : 'month';
      if (sched) f.sched = has(sched, 'сутк', '1/3', 'трое') ? '13' : has(sched, 'шест', '6') ? '6' : has(sched, 'пят', '5') ? '5' : has(sched, '2') ? '22' : '5';
      if (iin) { f.iin = iin; f.born = bornOf(iin); } if (hired) f.hired = hired; if (str(r.iik)) f.iik = str(r.iik).replace(/\s/g, '').toUpperCase();
      if (d) f.dept = has(d, 'произв', 'цех') ? 'prod' : has(d, 'прода', 'сбыт', 'отгруз', 'склад') ? 'sales' : 'admin';
      ops.push({ kind: 'employee', old: ix.get(norm(name)), f, i, name });
    });
  } else {
    // начальные остатки — одним документом
    const doc = { date: today(), note: `Загружено из Excel: ${T.title.toLowerCase()}` }, org = eng.org || {};
    if (target === 'stock') {
      const items = new Map(eng.list('item').map(x => [norm(x.name), x])), whs = new Map(eng.list('warehouse').map(x => [norm(x.name), x]));
      doc.stock = [];
      rows.forEach((r, i) => {
        const name = str(r.item), e = []; if (!name || isSum(name)) return void res.skipped++;
        const it = items.get(norm(name)), q = num(r.qty, i, 'Количество', e), cost = num(r.cost, i, 'Себестоимость', e);
        if (!it) e.push('такой номенклатуры нет — сначала загрузите номенклатуру'); else if (it.type === 'service') e.push('услугу нельзя положить на склад');
        const wh = str(r.wh) ? whs.get(norm(r.wh)) : eng.get('warehouse', it?.type === 'product' || it?.type === 'goods' ? org.fg : org.raw);
        if (!wh) e.push(str(r.wh) ? `склада «${str(r.wh)}» нет` : 'в настройках завода не выбраны склады');
        if (!(q > 0)) e.push('нет количества');
        if (e.length) return bad(i, `${name}: ${e.join('; ')}`);
        doc.stock.push({ item: it.id, wh: wh.id, qty: r3(q), cost: cost ?? 0 });
      });
      res.created = doc.stock.length;
    } else {
      const sup = target === 'supdebts', ix = partnerIndex(), table = sup ? 'suppliers' : 'clients', fresh = [], deals = new Map();
      doc[table] = [];
      rows.forEach((r, i) => {
        const name = str(r.partner), bin = BIN(r.bin), e = []; if (!name || isSum(name)) return void res.skipped++;
        const debt = num(r.debt, i, 'Долг', e), adv = num(r.adv, i, 'Аванс', e);
        if (bin && bin.length !== 12) e.push(`БИН «${str(r.bin)}» — должно быть 12 цифр`);
        const due = str(r.due) ? parseDate(r.due instanceof Date ? r.due : typeof r.due === 'number' ? r.due : str(r.due)) : null; if (str(r.due) && !due) e.push(`срок «${str(r.due)}» — не дата`);
        if (!debt && !adv) e.push('нет ни долга, ни аванса');
        if (e.length) return bad(i, `${name}: ${e.join('; ')}`);
        let p = findPartner(ix, name, bin);
        if (!p) { p = { id: null, name, bin }; fresh.push(p); ix.name.set(orgKey(name), p); if (bin) ix.bin.set(bin, p); }
        const z = DEAL(r.contract); let deal = null;
        if (z) { const k = (p.id || orgKey(p.name)) + '|' + norm(z.no); deal = deals.get(k) || (p.id && eng.linked('partner', p.id, 'contract').find(x => norm(x.no) === norm(z.no))) || { id: null, ...z, p }; deals.set(k, deal); }
        doc[table].push({ partner: p, contract: deal, debt: debt || 0, due: debt ? due : null, adv: adv || 0 });
      });
      const newDeals = [...deals.values()].filter(x => !x.id); res.created = doc[table].length; res.newPartners = fresh.length; res.newContracts = newDeals.length;
      if (!dry) for (const p of fresh) p.id = eng.save('partner', { name: p.name.slice(0, 200), bin: p.bin || null, form: FORM(p.name, p.bin || '') || 'too', role: sup ? 'supplier' : 'client' }, { user, force: true }).id;
      if (!dry) for (const x of newDeals) { const q = eng.get('partner', x.p.id); x.id = eng.save('contract', { partner: q.id, no: x.no, date: x.date, side: sup ? 'buy' : 'sale', terms: q.terms, days: q.days, limit: q.limit }, { user, force: true }).id; }
      if (!dry) for (const x of doc[table]) { x.partner = x.partner.id; x.contract = x.contract?.id || null; }
    }
    if (!dry && res.created) { const o = eng.save('opening', doc, { user }); res.doc = { kind: 'opening', id: o.id, no: o.no }; }
    return res;
  }

  for (const op of ops) {
    if (dry) { op.old ? res.updated++ : res.created++; continue; }
    try {
      if (op.old) { const cur = eng.get(op.kind, op.old.id); eng.save(op.kind, { ...clone(cur), ...op.f }, { user, rev: cur.rev, force: true }); res.updated++; }
      else { eng.save(op.kind, op.f, { user, force: true }); res.created++; }
    } catch (err) { if (!err.user) throw err; bad(op.i, `${op.name}: ${err.message}`); }
  }
  return res;
}
