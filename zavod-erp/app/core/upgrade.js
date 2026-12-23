// Дополняет базу, созданную прежней версией программы. Можно вызывать сколько угодно раз: уже добавленное не трогает.
import { ARTICLES } from './seed.js';

/** Статьи, без которых не работают новые функции: [код, для какого счёта]. */
const NEED = [['advance', '1250']];

export function upgrade(eng) {
  const done = []; if (!eng.org) return done;      // пустая база: всё нужное создаст первый запуск
  for (const [id, acc] of NEED) {
    if (eng.get('article', 'ar-' + id) || eng.list('article', a => a.acc === acc).length) continue; // удалённую руками статью не возвращаем
    const [, name, dir, act] = ARTICLES.find(a => a[0] === id); eng.save('article', { id: 'ar-' + id, name, dir, act, acc }, { trusted: true, action: 'upgrade' }); done.push(name);
  }
  return done;
}
