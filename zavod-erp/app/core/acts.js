// Кнопки процесса: что можно сделать с документом в его нынешнем состоянии.
import { can, isBoss } from './rights.js';

export function actsFor(kind, o, user) {
  if (!o || o._del || !o.rev) return [];
  const w = can(user, kind, 'w'), p = can(user, kind, 'p'), boss = isBoss(user), a = [];
  const add = (id, label, x = {}) => a.push({ id, label, ...x });
  switch (kind) {
    case 'deal':
      if (!w) break;
      if (!['won', 'lost'].includes(o.stage)) { if (can(user, 'order', 'w')) add('toOrder', 'Создать заказ', { main: 1 }); add('lose', 'Отказ', { ask: 'lost' }); }
      if (o.stage === 'lost') add('reopen', 'Вернуть в работу');
      break;
    case 'order':
      if (o.state === 'draft' && w) add('start', 'Запустить в работу', { main: 1 });
      if (o.state === 'approve' && boss) { add('approve', 'Согласовать', { main: 1 }); add('reject', 'Вернуть менеджеру', { ask: 'why' }); }
      if (o.state === 'work') {
        if (can(user, 'shipment', 'w')) add('ship', 'Отгрузить', { main: 1 });
        if (boss) o.allow ? add('disallow', 'Запретить отгрузку в долг') : add('allow', 'Разрешить отгрузку в долг');
        if (w) add('close', 'Закрыть заказ', { confirm: 'Закрыть заказ? Остаток снимется с резерва и плана.' });
      }
      if (['draft', 'approve', 'work'].includes(o.state) && w) add('cancel', 'Отменить заказ', { confirm: 'Отменить заказ? Резерв снимется.' });
      if (['done', 'cancel'].includes(o.state) && w) add('reopen', 'Вернуть в работу');
      break;
    case 'shipment':
      if (o.state === 'plan' && w) add('load', 'Поставить на погрузку');
      if (o.state === 'load' && w) add('plan', 'Вернуть в план');
      if (['plan', 'load'].includes(o.state) && w) add('cancel', 'Отменить', { confirm: 'Отменить отгрузку?' });
      if (o.state === 'done' && (w || p)) add('deliv', 'Доставлена');
      if (o.state === 'cancel' && w) add('plan', 'Вернуть в план');
      break;
    case 'claim':
      if (!w) break;
      if (o.state === 'new') add('take', 'Взять в работу', { main: 1 });
      if (['new', 'check'].includes(o.state)) { add('agree', 'Признать', { main: o.state === 'check' }); add('deny', 'Отклонить', { ask: 'why' }); }
      if (o.state === 'agree') { add('done', 'Закрыть рекламацию', { main: 1 }); add('take', 'Вернуть на проверку'); }
      if (['deny', 'done'].includes(o.state)) add('reopen', 'Открыть снова');
      break;
    case 'salary': if (o.posted && can(user, 'payout', 'w')) { add('payroll', 'Выплатить зарплату', { main: 1 }); add('paytax', 'Платежи по налогам'); } break;
    case 'payout':
      if (o.state === 'req' && boss) { add('approve', 'Согласовать', { main: 1 }); add('reject', 'Отклонить', { ask: 'why' }); }
      if (o.state === 'no' && w) add('again', 'Подать снова');
      if (o.state === 'ok' && boss) add('reject', 'Отклонить', { ask: 'why' });
      break;
    case 'repair': if (o.state === 'plan' && w) add('work', 'Начать'); break;
    case 'task': if (w || o.who === user?.id) add(o.done ? 'undo' : 'done', o.done ? 'Вернуть в работу' : 'Сделано', { main: !o.done }); break;
    case 'load':
      if (o.state === 'plan' && w) add('run', 'Запустить запарку', { main: 1 });
      if (o.state === 'run' && w) add('done', 'Выгрузить', { main: 1 });
      break;
    case 'purchase':
      if (o.state === 'draft' && w) add('sent', 'Отправлен поставщику', { main: 1 });
      if (o.state === 'sent' && w) add('done', 'Закрыть');
      break;
  }
  return a;
}
