// Quick add, and "Edit card".
import * as S from './store.js';
import { BUILT_IN, cardsOf, isUnfinished, newId } from './cards.js';
import { fromParts, toParts } from './blanks.js';
import { allPlaces, allSets } from './decks.js';
import { settle } from './pictures.js';
import { h, toast, button, section, count, field, pills, go, leave } from './ui.js';
import { sourceFields, sourceText, tagBox, tagList, bar, deckBox, kindBox, sheet, extras, note, makes, withIcon, BIN } from './form.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const area = (value, rows = 2, more = {}) => h('textarea', { value, rows, maxLength: 50000, ...more });
export const noDecks = title => [h('div', { className: 'one' }, h('h1', {}, title), section('', h('p', {}, 'Make a set for your cards first. It goes in a study area, in the Library.'), button('Library', () => go('/library'), true)))];

// ---- Quick add ----
export async function quickAdd() {
  const [decks, last] = await Promise.all([allSets(), S.local.get('quick')]);
  if (!decks.length) return noDecks('Quick add');
  let deck = decks.some(d => d.id === last?.deck) ? last.deck : decks[0].id;
  const front = area('', 2, { className: 'big', 'data-first': '' }), example = area('', 2), source = sourceFields(last?.source && { ...last.source, place: '' });
  leave.dirty = () => !!(front.value.trim() || example.value.trim());
  const save = async () => {
    if (!front.value.trim()) throw new Error('Write the word or question first');
    const ref = newId(), from = source.read(), set = { deck, layout: 'basic', fields: { front: { text: front.value.trim() } } };
    if (from?.title || from?.place) set.source = from;
    if (example.value.trim()) set.example = example.value.trim();
    await S.save([{ type: 'item', ref, set }]); await S.local.set('quick', { deck, source: from });
    leave.dirty = null; return ref;
  };
  return [h('div', { className: 'one' }, h('h1', {}, 'Quick add'),
    h('p', { className: 'dim' }, 'Set'), pills('Set', decks.map(d => [d.id, d.path]), deck, v => { deck = v; }),
    field('Word or question', front), source.box, h('p', { className: 'dim' }, 'The source is remembered for your next card.'), field('Sentence (optional)', example),
    h('div', { className: 'stack' }, button('Save, finish later', async () => { await save(); go('/quick'); toast('Saved under "To finish".'); }, true),
      button('Add the answer now', async () => { go('/item/' + await save()); })))];
}

// ---- Edit card ----
export async function editor(id) {
  const [item, all, layouts] = await Promise.all([S.find('item', id), allPlaces(), S.layouts()]);
  if (!item || item.deleted) return [h('div', { className: 'one' }, h('p', {}, 'That card is not here. It may have been deleted.'), button('Library', () => go('/library')))];
  const custom = BUILT_IN[item.layout] ? null : layouts.get(item.layout), parts = (custom || BUILT_IN.basic).fields;
  // A quick add waiting for its answer: the cursor goes straight to the first empty box.
  const finishing = isUnfinished(item, custom || undefined);
  let type = item.layout;
  const state = { text: Object.fromEntries(parts.map(f => [f.id, item.fields?.[f.id]?.text || ''])), pics: Object.fromEntries(parts.map(f => [f.id, item.fields?.[f.id]?.image ? { id: item.fields[f.id].image } : null])), draft: fromParts(item.fields?.passage?.parts) };
  const { place, box: deckPart } = deckBox(all, item.deck), tags = tagBox(item.tags), source = sourceFields(item.source), example = note(item.example, 'Example sentence'), notes = note(item.notes, 'Notes'), hint = note(item.hint, 'Your hint');

  // What is on the form now. Only what differs from the start is saved, so an edit that
  // arrived from another device meanwhile is not undone by boxes nobody touched.
  const read = () => {
    const fields = { ...item.fields };
    if (type === 'cloze') fields.passage = { ...fields.passage, parts: toParts(state.draft) };
    else for (const [k, v] of Object.entries(state.text)) if (v.trim() || fields[k] || state.pics[k]) {
      const { image, ...rest } = fields[k] || {}; fields[k] = { ...rest, text: v.trim(), ...(state.pics[k] && { image: state.pics[k].id }) };
    }
    return { deck: place.value, layout: type, fields, tags: tagList(tags), source: source.read(), example: example.read(), notes: notes.read(), hint: hint.read() };
  };
  const start = read(); leave.dirty = () => !same(read(), start);
  const cards = () => cardsOf({ id, ...read() }, custom || undefined).length;

  const total = h('p', { className: 'dim makes', 'aria-live': 'polite' }), changed = () => { total.textContent = makes(type, cards(), custom); };
  const card = sheet(state, { custom, fields: item.fields, first: finishing ? parts.find(f => !state.text[f.id].trim() && !state.pics[f.id])?.id || 'front' : null, onchange: changed });
  card.show(type); changed();

  const save = button('Save', async () => {
    const now = read();
    if (!Object.values(now.fields).some(f => f.text || f.image || f.sound || f.parts?.length)) throw new Error('Write something first');
    const set = Object.fromEntries(Object.entries(now).filter(([k]) => !same(now[k], start[k])));
    // Its reverse card goes to the Trash, and stays there until it is restored or both ways are chosen again.
    const drops = item.layout === 'both' && type === 'basic' && cardsOf(item).some(c => c.part === 'backward');
    if (drops && !confirm('Change to one way? The reverse card, which asks the back first, goes to the Trash. Its reviews are kept, and you can restore it there.')) return;
    // Without an answer or a blank there is nothing left to ask.
    if (!cards() && (await Promise.all(cardsOf(item, custom || undefined).map(c => S.stateOf(c.id)))).some(Boolean) && !confirm(type === 'cloze' ? 'Save without a blank? You have studied this card. It leaves your reviews and waits under "To finish". A blank you mark later starts as a new card.' : 'Save with an empty side? You have studied this card. It leaves your reviews and waits under "To finish" until both sides are filled in. Its past reviews are kept.')) return;
    if (drops) set.reverseOff = true; else if (item.reverseOff && type !== 'basic') set.reverseOff = false;
    if (Object.keys(set).length) { const { sets, files } = await settle([set], type === 'cloze' ? [] : Object.values(state.pics)); await S.save([{ type: 'item', ref: id, set: sets[0] }], files); }
    leave.dirty = null; const n = cards();
    go('/deck/' + now.deck); toast(n ? `Saved: ${count(n, 'card')}.` : 'Saved under "To finish".');
  }, true);
  // At the top on a wide screen, at the end on a phone.
  const trash = where => { const b = withIcon(button('Move to Trash', async () => {
    await S.remove('item', id); leave.dirty = null; go('/deck/' + item.deck);
    toast('Moved to the Trash.', async () => { await S.restore('item', id); go('/item/' + id); });
  }), BIN); b.className = 'quiet ' + where; return b; };
  return [h('div', { className: 'edit', onkeydown: e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save.click(); } } },
    bar(finishing ? 'Finish this card' : 'Edit card', '/deck/' + item.deck, save, trash('atop')), h('div', { className: 'side' }, deckPart),
    h('div', { className: 'work' }, card.box, card.under, custom ? h('p', { className: 'dim makes' }, custom.name) : kindBox(type, to => { type = to; card.show(to); changed(); }), total),
    h('div', { className: 'rest' }, extras([['Source', source.box, sourceText(source.read)], ['Tags', field('Tags', tags), () => tags.value.trim()], ['Example', example.box, example.read], ['Notes', notes.box, notes.read], ['Hint', hint.box, hint.read]])),
    trash('atend'))];
}
