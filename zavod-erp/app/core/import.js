// Загрузка из Excel: справочники и начальные остатки. Экран сам сопоставляет колонки файла с полями.
import { r2, r3, parseNum, norm, orgKey, digits, today, fail, clone } from './util.js';
import { KINDS, UNITS } from './schema.js';

const c = (key, label, req) => ({ key, label, req: !!req });
export const IMPORTS = [
  { id: 'partners', kind: 'partner', title: 'Клиенты и поставщики', about: 'Одна строка — один контрагент. Кто уже есть в программе (совпал БИН или название), тот обновится, а не задвоится.', cols: [c('name', 'Название', 1), c('bin', 'БИН / ИИН'), c('role', 'Кто: клиент или поставщик'), c('phone', 'Телефон'), c('address', 'Адрес'), c('terms', 'Условия: предоплата или отсрочка'), c('days', 'Отсрочка, дней'), c('limit', 'Лимит долга'), c('note', 'Заметки')] },
  { id: 'items', kind: 'item', title: 'Номенклатура', about: 'Блоки, сырьё, товары, услуги. Совпавшие по названию позиции обновятся.', cols: [c('name', 'Название', 1), c('type', 'Вид: продукция, сырьё, упаковка, товар, услуга, запчасти'), c('unit', 'Единица'), c('price', 'Цена с НДС'), c('sku', 'Артикул'), c('min', 'Минимальный остаток')] },
  { id: 'employees', kind: 'employee', title: 'Сотрудники', about: 'Совпавшие по ФИО сотрудники обновятся.', cols: [c('name', 'ФИО', 1), c('post', 'Должность'), c('dept', 'Подразделение: производство, продажи, управление'), c('phone', 'Телефон'), c('rate', 'Ставка')] },
  { id: 'stock', kind: 'opening', title: 'Остатки склада на начало', about: 'Получится документ «Ввод остатков». Он не проведён: откройте, проверьте и проведите.', cols: [c('item', 'Номенклатура', 1), c('wh', 'Склад'), c('qty', 'Количество', 1), c('cost', 'Себестоимость единицы')] },
  { id: 'debts', kind: 'opening', title: 'Долги и авансы клиентов на начало', about: 'Получится документ «Ввод остатков». Новые клиенты заведутся сами.', cols: [c('partner', 'Клиент', 1), c('bin', 'БИН / ИИН'), c('debt', 'Он должен нам'), c('adv', 'Мы должны ему (аванс)')] },
  { id: 'supdebts', kind: 'opening', title: 'Долги поставщикам на начало', about: 'Получится документ «Ввод остатков». Новые поставщики заведутся сами.', cols: [c('partner', 'Поставщик', 1), c('bin', 'БИН / ИИН'), c('debt', 'Мы должны ему'), c('adv', 'Он должен нам (аванс)')] },
];

const str = v => v == null ? '' : String(v).replace(/\s+/g, ' ').trim();
const num = (v, row, label, errs) => { if (v == null || str(v) === '') return null; const x = parseNum(v); if (x == null || x < 0) { errs.push(`${label}: «${str(v)}» — не число`); return null; } return x; };
const has = (t, ...words) => words.some(w => t.includes(w));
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
      const name = str(r.name), bin = digits(r.bin), e = [];
      if (!name) return void res.skipped++;
      if (bin && bin.length !== 12) e.push(`БИН «${str(r.bin)}» — должно быть 12 цифр`);
      const key = bin || orgKey(name); if (seen.has(key)) return bad(i, `${name}: повтор в файле`); seen.add(key);
      const role = norm(r.role), terms = norm(r.terms), days = num(r.days, i, 'Отсрочка', e), limit = num(r.limit, i, 'Лимит', e);
      if (e.length) return bad(i, `${name}: ${e.join('; ')}`);
      const old = findPartner(ix, name, bin && bin.length === 12 ? bin : ''), f = { name: name.slice(0, 200) };
      if (bin) f.bin = bin; if (role) f.role = has(role, 'постав') ? (has(role, 'клиент', 'покуп') ? 'both' : 'supplier') : 'client';
      if (str(r.phone)) f.phone = str(r.phone); if (str(r.address)) f.address = str(r.address); if (str(r.note)) f.note = str(r.note);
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
      const rate = num(r.rate, i, 'Ставка', e), d = norm(r.dept); if (e.length) return bad(i, `${name}: ${e.join('; ')}`);
      const f = { name: name.slice(0, 200) }; if (str(r.post)) f.post = str(r.post); if (str(r.phone)) f.phone = str(r.phone); if (rate != null) f.rate = rate;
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
        const name = str(r.item), e = []; if (!name) return void res.skipped++;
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
      const sup = target === 'supdebts', ix = partnerIndex(), table = sup ? 'suppliers' : 'clients', fresh = [];
      doc[table] = [];
      rows.forEach((r, i) => {
        const name = str(r.partner), bin = digits(r.bin), e = []; if (!name) return void res.skipped++;
        const debt = num(r.debt, i, 'Долг', e), adv = num(r.adv, i, 'Аванс', e);
        if (bin && bin.length !== 12) e.push(`БИН «${str(r.bin)}» — должно быть 12 цифр`);
        if (!debt && !adv) e.push('нет ни долга, ни аванса');
        if (e.length) return bad(i, `${name}: ${e.join('; ')}`);
        let p = findPartner(ix, name, bin);
        if (!p) { p = { id: null, name, bin }; fresh.push(p); ix.name.set(orgKey(name), p); if (bin) ix.bin.set(bin, p); }
        doc[table].push({ partner: p, debt: debt || 0, adv: adv || 0 });
      });
      res.created = doc[table].length; res.newPartners = fresh.length;
      if (!dry) for (const p of fresh) p.id = eng.save('partner', { name: p.name.slice(0, 200), bin: p.bin || null, role: sup ? 'supplier' : 'client' }, { user, force: true }).id;
      if (!dry) for (const x of doc[table]) x.partner = x.partner.id;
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
