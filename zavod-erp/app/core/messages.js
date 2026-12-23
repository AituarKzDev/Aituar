// Готовые сообщения клиентам и поставщикам. WhatsApp открывается уже с текстом — остаётся нажать «Отправить».
import { fdate, fday, money, qty, fmt, digits, today, addDays, phoneKey, phone, r2, cmp, plural, fail } from './util.js';
import { KINDS, MSG_KINDS, titleOf } from './schema.js';
import { isM3, priceDoc, listPrice } from './rules.js';

export const canWrite = kind => MSG_KINDS.some(x => x[0] === kind);
/** Имя для приветствия: только если в поле действительно имя, а не «Стройка у озера». */
export const firstName = s => { const m = /^\s*([А-ЯЁӘҒҚҢӨҰҮҺІ][а-яёәғқңөұүһі]+)(\s*$|\s*[,(])/.exec(String(s || '')); return m ? m[1] : ''; };
export const hello = name => name ? `Здравствуйте, ${name}!` : 'Здравствуйте!';
/** Сменить имя в приветствии, когда выбрали другого человека. */
export const greet = (text, name) => String(text || '').replace(/^Здравствуйте(, [^!\n]{1,40})?!/, hello(name));
export const waLink = (tel, text) => `https://wa.me/${digits(phoneKey(tel))}?text=${encodeURIComponent(text)}`;

const goods = (e, lines) => (lines || []).filter(l => l.item && l.qty).map(l => { const it = e.get('item', l.item); return `• ${it?.name || 'товар'} — ${qty(l.qty)} ${it?.unit || ''}${isM3(it) && l.pal ? `, ${l.pal} ${plural(l.pal, 'поддон', 'поддона', 'поддонов')}` : ''}`; }).join('\n');
/** Хватает ли на складе на то, что осталось отгрузить. */
const enough = (e, o, s) => { const st = e.stockNow(), need = new Map(); for (const l of o.lines || []) if (e.get('item', l.item)?.type !== 'service') need.set(l.item, (need.get(l.item) || 0) + l.qty); return [...need].every(([id, q]) => (st.get(id)?.have || 0) + 0.001 >= q - (s.qty.get(id) || 0)); };
/** Цены: одинаковые блоки — одним списком. */
function prices(e, pl, disc) {
  const by = new Map(); for (const l of pl?.lines || []) { const it = e.get('item', l.item); if (!it || it.off || it._del || !isM3(it)) continue; const steps = [[0, pl.m1], [pl.m1, 0, l.p1], [pl.m2, 0, l.p2], [pl.m3, 0, l.p3]].filter((x, i) => !i || (x[0] && x[2])), one = steps.length === 1, k = steps.map(([v, till]) => `• ${one ? '' : v ? `от ${qty(v)} м³ — ` : `до ${qty(till)} м³ — `}${money(listPrice(e, it.id, v, today(), disc))}`).join('\n'); if (!by.has(k)) by.set(k, []); by.get(k).push(it.name); }
  return [...by].map(([k, names]) => names.join('\n') + '\n' + k).join('\n\n');
}
const para = (...a) => a.filter(Boolean).join('\n\n');

function bankLines(e) {
  const g = e.org || {}, a = e.get('account', g.acc); return [g.name, g.bin && 'БИН ' + g.bin, a?.iik && 'ИИК ' + a.iik, a?.bank && 'Банк: ' + a.bank, a?.bik && 'БИК ' + a.bik, g.kbe && 'Кбе ' + g.kbe].filter(Boolean).join('\n');
}

/** Всё, что понадобится в текстах. */
function facts(e, kind, o) {
  const g = e.org || {}, nm = g.short || g.name || '', c = { me: `Это ${/завод|фабрика/i.test(nm) ? '' : 'завод '}${nm}.`, plant: nm, at: g.address || '', hours: g.hours || '', tel: g.phone ? phone(g.phone) : '' };
  const pid = kind === 'partner' ? o.id : o.partner; c.p = pid ? e.get('partner', pid) : null; c.sum = o.total || o.sum || 0; c.left = 0;
  if (kind === 'order') { const s = e.shipped(o.id); c.paid = e.paid(o.partner).get(o.id) || 0; c.need = Math.max(o.pay || 0, s.sum); c.left = r2(Math.max(0, c.need - c.paid)); c.sum = o.pay; c.rest = s.left; c.ship = s; }
  if (c.p) c.s = e.settle(c.p.id);
  return c;
}

const T = {
  deal(e, o, c) {
    const L = goods(e, o.lines), days = e.org?.quoteDays || 5, out = [];
    if (L && o.total) out.push(['quote', 'Посчитали цену', para(hello(), `${c.me} Посчитали по вашему запросу:\n${L}${o.deliv ? `\n• Доставка — ${money(o.deliv)}` : ''}`, `Итого ${money(o.total)}, с НДС. Цена действует до ${fdate(addDays(today(), days))}.`, 'Оформляем заказ?')]);
    out.push(['ask', 'Уточнить, что нужно', para(hello(), `${c.me} Спасибо, что обратились! Чтобы посчитать точно, подскажите:`, '1. Какая толщина блока: 100, 200 или 250 мм?\n2. Сколько кубов? Если не знаете — пришлите размеры дома, посчитаем.\n3. Заберёте сами или нужна доставка, и куда?\n4. К какому числу?')]);
    if (L) out.push(['remind', 'Напомнить о себе', para(hello(), `${c.me} Считали вам газоблок${o.total ? ` на ${money(o.total)}` : ''}. Подскажите, что решили? Если что-то изменилось по объёму или срокам, пересчитаем.`)]);
    return out;
  },
  order(e, o, c) {
    if (o.state === 'cancel') return []; const L = goods(e, o.lines), out = [], self = o.how !== 'deliv';
    if (c.left > 0) out.push(['pay', c.paid ? 'Остаток к оплате' : 'Счёт с реквизитами', para(hello(), `${c.me} Ваш заказ ${o.no} от ${fdate(o.date)}:\n${L}${o.deliv ? `\n• Доставка — ${money(o.deliv)}` : ''}`, `К оплате ${money(c.need)}${o.vatSum ? ', с НДС' : ''}${o.palSum ? `, из них залог за поддоны ${money(o.palSum)} — вернём, когда вернёте поддоны` : ''}.${c.paid ? `\nОплачено ${money(c.paid)}, осталось ${money(c.left)}.` : ''}`, `Реквизиты:\n${bankLines(e)}\nНазначение: Оплата по заказу ${o.no} от ${fdate(o.date)} за газоблок`, 'Когда оплатите, пришлите, пожалуйста, платёжку.')]);
    if (o.state === 'work' && c.rest > 0) out.push(['ready', (self ? 'Можно забирать' : 'Готовы везти') + (enough(e, o, c.ship) ? '' : ' (на складе не всё)'), self ? para(hello(), `${c.me} Заказ ${o.no} готов, можно забирать.`, [c.at && 'Адрес: ' + c.at, c.hours && 'Отгружаем: ' + c.hours, c.tel && 'Телефон: ' + c.tel].filter(Boolean).join('\n'), `Перед выездом пришлите, пожалуйста, номер машины и имя водителя.${c.p && c.p.form !== 'fl' ? ' Водителю нужна доверенность.' : ''}`) : para(hello(), `${c.me} Заказ ${o.no} готов, можем везти${o.object ? `: ${o.object}` : ''}.`, `Когда вам удобно принять? Нужны место и техника для разгрузки: ${o.pal} ${plural(o.pal, 'поддон', 'поддона', 'поддонов')}.`)]);
    if (o.state === 'work' && c.rest > 0 && o.ship) out.push(['term', 'Перенести срок', para(hello(), `${c.me} По заказу ${o.no} не успеваем к ${fdate(o.ship)}. Сможем отгрузить [впишите дату].`, 'Подойдёт ли вам эта дата? Простите за неудобство.')]);
    if (o.state === 'done') out.push(['thanks', 'Спасибо за заказ', para(hello(), `${c.me} Заказ ${o.no} выполнен. Спасибо, что выбрали нас!`, 'Если остались поддоны, привезите их — вернём залог. Будем рады новым заказам.')]);
    return out;
  },
  shipment(e, o, c) {
    if (o.state === 'cancel') return []; const L = goods(e, o.lines), when = `${fday(o.date)}${o.time ? ' в ' + o.time : ''}`, car = [o.car && 'Машина: ' + o.car, o.driver && 'Водитель: ' + o.driver, o.dphone && 'Телефон водителя: ' + phone(o.dphone)].filter(Boolean).join('\n'), n = `${o.pal} ${plural(o.pal, 'поддон', 'поддона', 'поддонов')}`, ord = o.order ? ' по заказу ' + e.get('order', o.order)?.no : '', out = [];
    if (!o.posted) out.push(o.how === 'deliv' ? ['plan', 'Когда привезём', para(hello(), `${c.me} Отгрузка${ord} — ${when}:\n${L}`, [car, o.object && 'Куда: ' + o.object].filter(Boolean).join('\n'), `Подготовьте, пожалуйста, место и технику для разгрузки: ${n}.`)] : ['plan', 'Ждём машину', para(hello(), `${c.me} Ждём вашу машину ${when}. Погрузим${ord}:\n${L}`, [c.at && 'Адрес: ' + c.at, c.hours && 'Отгружаем: ' + c.hours, car].filter(Boolean).join('\n'), c.p && c.p.form !== 'fl' ? 'Водителю нужна доверенность.' : '')]);
    if (o.posted && o.state === 'done' && o.how === 'deliv') out.push(['go', 'Машина выехала', para(hello(), `${c.me} Машина выехала${ord}:\n${L}`, car, `Встретьте, пожалуйста: разгружать ${n}.`)]);
    if (o.posted) out.push(['docs', 'Документы и поддоны', para(hello(), `${c.me} ${fdate(o.date)} отгрузили${ord}:\n${L}`, 'Накладную и паспорт качества отправляю следующим сообщением.', o.palSum ? `Поддоны возвратные: ${o.pal} шт., залог ${money(o.palSum)}. Привезёте — вернём.` : '')]);
    if (o.how === 'deliv' && o.dphone && o.state !== 'deliv') out.push(['driver', 'Водителю: куда ехать', para(hello(firstName(o.driver)), `${c.me} Рейс ${when}${o.car ? ', машина ' + o.car : ''}.`, [`Груз: ${n}, ${qty(o.vol)} м³${o.weight ? `, ${fmt(o.weight / 1000, 1)} т` : ''}`, c.at && 'Погрузка: ' + c.at, o.object && 'Куда: ' + o.object, c.p && `Получатель: ${c.p.name}${c.p.phone ? ', ' + phone(c.p.phone) : ''}`].filter(Boolean).join('\n')), 'driver']);
    return out;
  },
  partner(e, o, c) {
    const s = { ...c.s, over: c.s.over >= 1000 ? c.s.over : 0 }, out = [], pal = e.ledger.balance('1351', { partner: o.id }).q || 0; if (o.role === 'supplier') return [['hello', 'Запросить счёт', para(hello(), `${c.me} Пришлите, пожалуйста, счёт и напишите, когда сможете привезти.`)], ['recon', 'Акт сверки', para(hello(), `${c.me} Пришлите, пожалуйста, акт сверки на ${fdate(today())}. Сверим и подпишем.`)]];
    if (s.debt > 0) out.push(['debt', s.over > 0 ? 'Просрочена оплата' : 'Напомнить об оплате', para(hello(), `${c.me} По нашим данным, на ${fdate(today())} за вами долг ${money(s.debt)}${s.over > 0 ? s.debt - s.over < 1 ? `. Срок оплаты прошёл ${fdate(s.oldest)}` : `, из них просрочено ${money(s.over)}: срок оплаты прошёл ${fdate(s.oldest)}` : ''}.`, `${s.over > 0 ? 'Подскажите, когда ждать оплату?' : 'Напоминаем, чтобы вы успели запланировать платёж.'} Если уже оплатили, пришлите, пожалуйста, платёжку.`)]);
    out.push(['recon', 'Акт сверки', para(hello(), `${c.me} Отправляю акт сверки на ${fdate(today())}.${s.debt > 0 ? ` За вами ${money(s.debt)}.` : s.adv > 0 ? ` Ваш аванс у нас — ${money(s.adv)}.` : ''}`, 'Проверьте, пожалуйста, и пришлите подписанный. Если цифры не совпали — напишите, разберёмся вместе.')]);
    if (pal > 0) out.push(['pal', 'Вернуть поддоны', para(hello(), `${c.me} У вас наши поддоны: ${pal} шт. Привезите их${c.at ? ` на завод (${c.at})` : ' на завод'} — вернём залог или зачтём в следующий заказ.`)]);
    const L = prices(e, priceDoc(e), o.disc);
    if (L) out.push(['price', 'Прислать цены', para(hello(), `${c.me} Цены за м³ с НДС, если забираете сами:`, L, 'Сколько вам нужно и к какому числу?')]);
    const last = e.linked('partner', o.id, 'shipment').filter(x => x.posted).sort((a, b) => cmp(b.date, a.date))[0]; if (last && last.date < addDays(today(), -30)) out.push(['back', 'Давно не заказывали', para(hello(), `${c.me} Последний раз вы брали у нас газоблок ${fdate(last.date)}. Есть ли сейчас стройка? Подскажу цену и срок.`)]);
    return out;
  },
  claim(e, o, c) {
    const it = e.get('item', o.item), q = o.qty ? `${qty(o.qty)} ${it?.unit || ''}` : '', out = [];
    if (['new', 'check'].includes(o.state)) out.push(['got', 'Обращение приняли', para(hello(), `${c.me} Ваше обращение ${o.no} приняли. Разберёмся${o.due ? ` и ответим до ${fdate(o.due)}` : ' и ответим'}.`, 'Если ещё не присылали, пришлите, пожалуйста, фото блоков и бирки с поддона: по ней найдём партию.')]);
    if (['agree', 'done'].includes(o.state) && o.solve) out.push(['yes', 'Наше решение', para(hello(), `${c.me} Проверили ваше обращение ${o.no}. ${{ disc: `Сделаем скидку ${money(o.sum || 0)}: на эту сумму уменьшится ваш долг.`, replace: `Заменим ${q || 'плохие блоки'} за свой счёт. Напишите, когда удобно принять машину.`, back: `Заберём ${q || 'блоки'} обратно и вернём их стоимость.`, money: `Вернём вам ${money(o.sum || 0)}.`, none: 'Компенсации по нему не будет.' }[o.solve] || ''}`, 'Спасибо, что сообщили: это помогает нам работать лучше.')]);
    if (o.state === 'deny') out.push(['no', 'Объяснить отказ', para(hello(), `${c.me} Проверили ваше обращение ${o.no}.${o.found ? ' ' + o.found : ''}`, 'Поэтому компенсировать, к сожалению, не можем. Если есть новые фото или вопросы — напишите, посмотрим ещё раз.')]);
    return out;
  },
  payin(e, o, c) {
    if (!o.partner) return []; const ord = o.order && e.get('order', o.order), z = ord && facts(e, 'order', ord);
    return [['got', 'Оплату получили', para(hello(), `${c.me} Оплату ${money(o.sum)} от ${fdate(o.date)} получили, спасибо!`, z ? z.left > 0 ? `По заказу ${ord.no} осталось оплатить ${money(z.left)}.` : `Заказ ${ord.no} оплачен полностью.` : c.s?.debt > 0 ? `За вами осталось ${money(c.s.debt)}.` : '')]];
  },
  palret(e, o, c) { const n = (o.got || 0) + (o.bad || 0); return n ? [['got', 'Поддоны приняли', para(hello(), `${c.me} Приняли ваши поддоны: ${n} шт. Залог ${money(o.total)} учли в расчётах.`, 'Спасибо, что возвращаете!')]] : []; },
  purchase(e, o, c) { return [['order', 'Отправить заказ', para(hello(), `${c.me} Просим привезти к ${fdate(o.ship)}:\n${goods(e, o.lines)}`, c.at && 'Адрес: ' + c.at, 'Подтвердите, пожалуйста, цену и дату и пришлите счёт.')]]; },
};

/** Кому писать: телефоны клиента, его людей, водителя. */
function people(e, kind, o, c) {
  const list = [], add = (id, name, role, tel) => { const k = phoneKey(tel); if (k && !list.some(x => x.phone === k)) list.push({ id, name: firstName(name), label: [name, role].filter(Boolean).join(', '), phone: k }); };
  if (kind === 'deal') add('main', o.contact || c.p?.name, '', o.phone); if (kind === 'claim') add('main', o.contact || c.p?.name, '', o.phone);
  if (c.p) { add('partner', c.p.name, '', c.p.phone); for (const x of c.p.contacts || []) add('c' + list.length, x.name, x.role, x.phone); }
  if (kind === 'shipment') add('driver', o.driver || 'Водитель', 'водитель', o.dphone); return list;
}

/** Слова в фигурных скобках в собственных текстах завода. */
export function fillWords(e, kind, o, text, user) {
  const c = facts(e, kind, o), v = {
    'клиент': c.p?.name || o.contact || '', 'номер': o.no || '', 'дата': fdate(o.date || today()), 'сумма': money(c.sum || 0), 'осталось': money(c.left || 0), 'товар': goods(e, o.lines), 'объём': o.vol ? qty(o.vol) + ' м³' : '', 'поддоны': o.pal ? String(o.pal) : '', 'срок': o.ship || o.due ? fdate(o.ship || o.due) : '',
    'долг': money(c.s?.debt || 0), 'просрочено': money(c.s?.over || 0), 'адрес': o.object || c.p?.address || '', 'машина': o.car || '', 'водитель': o.driver || '', 'менеджер': e.name('user', o.manager || c.p?.manager) || user?.name || '', 'завод': c.plant, 'адрес завода': c.at, 'телефон завода': c.tel, 'реквизиты': bankLines(e),
  };
  return String(text || '').replace(/\{([^{}\n]{2,20})\}/g, (m, w) => { const k = w.trim().toLowerCase().replace('обьем', 'объём').replace('объем', 'объём'); return k in v ? v[k] : m; }).replace(/\\n/g, '\n');
}

/** Все тексты к записи: сначала готовые, потом свои из настроек завода. */
export function messagesFor(e, kind, o, user) {
  if (!canWrite(kind)) fail('По этой записи сообщений нет'); const c = facts(e, kind, o);
  const list = T[kind](e, o, c).map(([id, label, text, to]) => ({ id, label, text, to: to || null }));
  for (const [i, x] of (e.org?.msgs || []).entries()) if (x.kind === kind && x.text) list.push({ id: 'my' + i, label: x.name || 'Свой текст', text: fillWords(e, kind, o, x.text, user), to: null, own: true });
  return { title: KINDS[kind].type === 'doc' ? `${KINDS[kind].one} ${o.no || ''}`.trim() : titleOf(kind, o), people: people(e, kind, o, c), list };
}
