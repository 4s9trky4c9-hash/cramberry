// Deleted decks and cards, and bringing them back. Nothing is ever erased here.
import * as S from './store.js';
import { studyDay } from './format.js';
import { ups, inOrder, gone as goneDecks } from './tree.js';
import { NAMES, kindsOf } from './places.js';
import { picture } from './pictures.js';
import { h, toast, button, count, field } from './ui.js';
import { allSets, choice, holds, summary, layoutOf, back } from './decks.js';

// The study day it was deleted on, as on the Today screen.
const when = t => new Date(studyDay(new Date(t)) + 'T12:00').toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });

// Everything the deleted copy holds, including edits another device made without knowing it was deleted.
function contents(item, layouts) {
  const names = new Map(layoutOf(item, layouts)?.fields.map(f => [f.id, f.name]));
  const text = f => (f.parts ? f.parts.map(p => p.blank ? `[${p.text}]` : p.text).join('') : f.text || '') + (f.sound ? ' (sound)' : '');
  const rows = [...Object.entries(item.fields || {}).map(([k, f]) => [names.get(k) || k, text(f), f.image]), ['Example', item.example], ['Notes', item.notes], ['Hint', item.hint], ['Tags', item.tags?.join(', ')], ['Source', [item.source?.title, item.source?.place].filter(Boolean).join(', ')]];
  return h('details', {}, h('summary', {}, 'Show what is in it'), rows.filter(r => r[1]?.trim() || r[2]).map(([k, v, image]) => [h('p', { className: 'dim' }, k), image && picture(image), v?.trim() && h('p', { className: 'whole' }, v)]));
}

export async function trashScreen(render) {
  const [all, layouts, decks, every] = await Promise.all([S.trash(), S.layouts(), allSets(), S.everyDeck()]), known = inOrder(every), kinds = kindsOf(known, [...await S.all('item'), ...all.flatMap(t => t.inside || [])]);
  const names = new Map(known.filter(d => !goneDecks(every).has(d.id)).map(d => [d.id, d.path])), list = all.filter(t => ['deck', 'item', S.REVERSE].includes(t.type));
  const off = goneDecks(every), up = ups(every), gone = new Map(every.filter(d => off.has(d.id)).map(d => [d.id, d.name]));
  // A deck inside it that was deleted before has its own place in this list.
  const apart = id => { const n = list.filter(t => t.type === 'deck' && up.get(t.record.id) === id).length; return n ? `. ${n} more from it ${n === 1 ? 'was' : 'were'} deleted separately` : ''; };
  const entry = t => {
    const r = t.record, isDeck = t.type === 'deck', reverse = t.type === S.REVERSE, home = names.get(r.deck);
    // An item whose deck is gone too needs another deck, or its own deck restored first.
    const place = !isDeck && !home && decks.length ? h('select', {}, h('option', { value: '' }, 'Choose a set'), decks.map(choice)) : null;
    const alone = isDeck && off.has(up.get(r.id)); // the deck it was in is deleted as well
    const restore = button('Restore', async () => {
      if (place && !place.value) throw new Error('Choose a set for it, or restore its old set first');
      await S.restore(t.type, r.id, place?.value || undefined); await render();
      toast(alone ? `Restored "${r.name}" ${kinds.get(r.id) === 'set' ? 'under "Not in an area yet"' : 'as a study area'}, because the place it was in is still deleted.` : reverse ? 'Restored the reverse card.' : isDeck ? `Restored "${r.name}".` : `Restored to "${home || names.get(place.value)}".`);
    });
    return h('li', { className: 'card' }, h('div', { className: 'head' }, h('div', {}, h('p', { className: 'clip' }, isDeck ? r.name : summary(r)),
      h('p', { className: 'dim' }, (isDeck ? `${NAMES[kinds.get(r.id)][1]} with ${holds(t.around, kinds, t.inside, layouts) || 'nothing in it'}${apart(r.id)}${alone ? ` · was in ${gone.get(up.get(r.id))}, also deleted` : ''}` : reverse ? `Reverse card only · ${home}` : home || (gone.has(r.deck) ? `${gone.get(r.deck)}, also deleted` : 'Its set is not here')) + ` · deleted ${when(t.deletedAt)}`)), restore),
      place && field('Its set was deleted too. Restore it to', place), !isDeck && !reverse && contents(r, layouts));
  };
  const box = h('ul', { className: 'items' }), more = button('Show more', () => add()); let at = 0;
  const add = () => { box.append(...list.slice(at, at + 50).map(entry)); at += 50; more.hidden = at >= list.length; }; add();
  return [h('div', { className: 'one' }, back('/library', 'Library'), h('h1', {}, 'Trash'),
    h('p', { className: 'dim' }, list.length ? 'Restoring brings back the cards with their reviews. Nothing is erased from here on its own.' : 'The Trash is empty.'), box, more)];
}
