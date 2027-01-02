// The answers of one review, sorted: how many of each while it runs, and which cards at the end.
// s.sorted: card id -> { g: 1, 2 or 3, almost: typed right but for an accent, missed: missed earlier in this review }.
// A card is in one group only, that of its latest answer.
import { cardsOf } from './cards.js';
import { layoutOf } from './decks.js';
import { nameOf, answerOf } from './progress.js';
import { h, count } from './ui.js';

export function sort(s, id, g, almost) {
  const was = s.sorted.get(id); s.sorted.delete(id); // the latest goes last
  s.sorted.set(id, { g: Math.min(g, 3), almost, missed: !!was && (was.missed || was.g === 1) });
}
const groups = s => {
  const all = [...s.sorted], of = g => all.filter(([, x]) => x.g === g);
  return (s.extra ? [[1, 'Missed it'], [3, 'Got it']] : [[1, 'Didn\u2019t know'], [2, of(2).some(([, x]) => x.almost) ? 'Guessed or almost' : 'Guessed it'], [3, 'Knew it']]).map(([g, label]) => ({ g, label, cards: of(g) }));
};
export const sortedRow = s => h('div', { className: 'sorted', role: 'group', 'aria-label': 'Your answers so far' }, groups(s).map(({ g, label, cards }) => h('span', { className: 'c' + g + (cards.length ? '' : ' none') }, h('b', {}, String(cards.length)), ' ' + label)));
export function sortedList(s) {
  const items = new Map(s.items.map(i => [i.id, i]));
  return groups(s).map(({ g, label, cards }) => {
    const rows = cards.map(([id, x]) => { const item = items.get(id.split('/')[0]), card = item && cardsOf(item, layoutOf(item, s.layouts)).find(c => c.id === id);
      return card && h('li', {}, h('strong', { className: 'clip' }, nameOf(item, card, s.layouts)), h('span', { className: 'clip' }, answerOf({ item, card })), x.missed && g > 1 && h('span', { className: 'dim' }, 'Missed earlier in this review')); }).filter(Boolean);
    return rows.length > 0 && h('section', { className: 'pile c' + g }, h('h2', {}, h('span', {}, label), h('span', { className: 'dim' }, count(rows.length, 'card'))), h('ul', {}, rows));
  }).filter(Boolean);
}
