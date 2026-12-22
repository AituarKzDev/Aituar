// Помощник закрытия месяца: шаги сверху вниз, у каждого — что сделать и кнопка.
import { h, icon, put, btn, chip, toast, oops, ask, spinner, empty } from './dom.js';
import { S, work, call } from './api.js';
import { open, create } from './shell.js';
import { tiles, val } from './blocks.js';

const IC = { ok: 'ok', todo: 'dot', warn: 'warn', tip: 'info' }, WORD = { ok: 'готово', todo: 'сделать', warn: 'проверить', tip: 'по желанию' };
export async function closeView(tab) {
  let month = tab.opts?.month || null, seq = 0; const nav = h('div.row'), body = h('div.wp');
  const jump = x => x.make ? create(x.kind, { preset: x.preset }) : open(x);
  async function run() {
    const my = ++seq; if (!body.firstChild) put(body, spinner());
    let d; try { d = await work('close', { month }); } catch (e) { return my === seq && put(body, empty(e.message)); }
    if (my !== seq) return; month = d.month;
    put(nav, btn('', () => { month = d.prev; run(); }, { ic: 'left', cls: 'icon', title: 'Месяцем раньше' }), h('b.month', d.title), btn('', () => { month = d.next; run(); }, { ic: 'right', cls: 'icon', title: 'Месяцем позже', disabled: !d.next }));
    const lock = async on => {
      if (!on && !await ask(`Открыть ${d.title} для правок?`, 'Документы за этот месяц снова можно будет менять, и прибыль за него может измениться.', 'Открыть месяц')) return;
      if (on && d.left > 1 && !await ask(`Закрыть ${d.title}?`, 'Не все шаги выполнены. После закрытия документы за месяц сможет менять только администратор.', 'Всё равно закрыть')) return;
      try { await work('lockmonth', { month, open: !on }); S.org = { ...S.org, lock: on ? d.next ? d.next + '-01' : null : month + '-01' }; toast(on ? 'Месяц закрыт' : 'Месяц открыт'); run(); } catch (e) { oops(e); }
    };
    put(body, tiles(d.totals), h('ol.steps', d.steps.map(s => h('li', { class: 's-' + s.state },
      h('span.st-ic', icon(IC[s.state])), h('div', h('h3', s.title, h('small', WORD[s.state])), h('p', s.text),
        s.rows?.length > 0 && h('dl.st-rows', s.rows.map(r => h('div', h('dt', r.label, r.sub && h('small', r.sub)), h('dd', val(r.t, r.v))))),
        s.links?.length > 0 && h('p.st-links', s.links.map(l => h('button.link', { type: 'button', onclick: () => open({ kind: l.kind, id: l.id }) }, l.text)))),
      s.open && s.state !== 'ok' || s.open?.report ? btn(s.openLabel || 'Открыть', () => jump(s.open), { cls: 'small' }) : s.act === 'lock' ? btn('Закрыть месяц', () => lock(true), { cls: 'main', ic: 'lock' }) : s.act === 'unlock' ? btn('Открыть обратно', () => lock(false), { cls: 'small' }) : null))));
  }
  put(tab.el, h('div.page', h('div.bar', h('div', h('h1', 'Закрытие месяца'), h('p.hint', 'Пройдите шаги сверху вниз — и цифры за месяц можно показывать')), h('div.grow'), nav), body));
  tab.refresh = run; tab.reopen = o => { if (o.month) { month = o.month; run(); } }; await run();
}
