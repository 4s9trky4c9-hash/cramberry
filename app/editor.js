// Quick add, and the full card editor with its preview.
import * as S from './store.js';
import { BUILT_IN, cardsOf, isUnfinished, newId } from './cards.js';
import { fromParts, toParts, edit as retype } from './blanks.js';
import { passageEditor, question } from './passage.js';
import { allDecks } from './decks.js';
import { h, toast, button, section, count, field, pills, go, leave } from './ui.js';

const KINDS = [['book', 'Book'], ['lesson', 'Lesson'], ['song', 'Song'], ['case', 'Case'], ['other', 'Other']];
const TYPES = [['basic', 'One way'], ['both', 'Both directions'], ['cloze', 'Fill in the blank']];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const area = (value, rows = 2, more = {}) => h('textarea', { value, rows, maxLength: 50000, ...more });
const noDecks = title => [h('div', { className: 'one' }, h('h1', {}, title), section('', h('p', {}, 'Make a deck first.'), button('New deck', () => go('/deck-new'), true)))];

// Where it came from: kind, title, page. Returns the boxes and a function that reads them.
function sourceFields(source) {
  const kind = h('select', { 'aria-label': 'Kind of source' }, KINDS.map(([v, t]) => h('option', { value: v }, t))); kind.value = source?.kind || 'book';
  if (!kind.value) { kind.append(h('option', { value: source.kind }, source.kind)); kind.value = source.kind; }
  const title = h('input', { value: source?.title || '', maxLength: 1000 }), place = h('input', { value: source?.place || '', maxLength: 1000 });
  return { box: h('div', { className: 'source' }, field('Source', kind), field('Title', title), field('Page or place', place)),
    read: () => title.value.trim() || place.value.trim() ? { ...source, kind: kind.value, title: title.value.trim(), place: place.value.trim() } : null };
}

// ---- Quick add ----
export async function quickAdd() {
  const [decks, last] = await Promise.all([allDecks(), S.local.get('quick')]);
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
    h('p', { className: 'dim' }, 'Deck'), pills('Deck', decks.map(d => [d.id, d.path]), deck, v => { deck = v; }),
    field('Word or question', front), source.box, h('p', { className: 'dim' }, 'The source is remembered for your next card.'), field('Sentence (optional)', example),
    h('div', { className: 'stack' }, button('Save, finish later', async () => { await save(); go('/quick'); toast('Saved under "To finish".'); }, true),
      button('Add the answer now', async () => { go('/item/' + await save()); })))];
}

// ---- Editor ----
export async function editor({ id, deck }) {
  const [item, decks, layouts] = await Promise.all([id ? S.find('item', id) : null, allDecks(), S.layouts()]);
  if (id && (!item || item.deleted)) return [h('div', { className: 'one' }, h('p', {}, 'That card is not here. It may have been deleted.'), button('Library', () => go('/library')))];
  if (!decks.length) return noDecks('Add a card');
  const custom = item && !BUILT_IN[item.layout] ? layouts.get(item.layout) : null;
  // A quick add waiting for its answer: the cursor goes straight to the first empty box.
  const finishing = !!item && isUnfinished(item, custom || undefined);
  const remembered = await S.local.get('type');
  let type = item?.layout || (BUILT_IN[remembered] ? remembered : 'basic');

  const text = Object.fromEntries((custom || BUILT_IN.basic).fields.map(f => [f.id, item?.fields?.[f.id]?.text || '']));
  let draft = fromParts(item?.fields?.passage?.parts);
  const place = h('select', {}, decks.map(d => h('option', { value: d.id }, d.path))); place.value = item?.deck || deck || decks[0].id;
  if (!place.value) place.value = decks[0].id;
  const tags = h('input', { value: (item?.tags || []).join(', '), placeholder: 'Separate with commas' }), example = area(item?.example || ''), notes = area(item?.notes || ''), source = sourceFields(item?.source);

  // What is on the form now. Only what differs from the start is saved, so an edit that
  // arrived from another device meanwhile is not undone by boxes nobody touched.
  const read = () => {
    const fields = { ...item?.fields };
    if (type === 'cloze') fields.passage = { ...fields.passage, parts: toParts(draft) };
    else for (const [k, v] of Object.entries(text)) if (v.trim() || fields[k]) fields[k] = { ...fields[k], text: v.trim() };
    return { deck: place.value, layout: type, fields, tags: [...new Set(tags.value.split(',').map(t => t.trim()).filter(Boolean))], source: source.read(), example: example.value.trim(), notes: notes.value.trim() };
  };
  const start = read(); leave.dirty = () => !same(read(), start);

  const main = h('div'), preview = h('div', { className: 'preview' });
  const showPreview = () => {
    const now = { id: id || 'new', ...read() }, cards = cardsOf(now, custom || undefined);
    const side = ids => ids.map(f => now.fields[f].text).filter(Boolean).join('\n') || '(picture or sound)';
    preview.replaceChildren(h('h2', {}, cards.length ? `Makes ${count(cards.length, 'card')}` : 'No card yet'),
      cards.length ? '' : h('p', { className: 'dim' }, type === 'cloze' ? 'Mark at least one blank. You can also save now and finish later.' : 'It needs a front and a back. You can also save now and finish later.'),
      ...cards.map(c => c.blank ? question(draft, c.blank, d => { draft = d; showMain(); }) : h('div', { className: 'card' }, h('p', { className: 'ask' }, side(c.front)), h('p', { className: 'answer' }, side(c.back)))));
  };
  const showMain = () => {
    if (type === 'cloze') main.replaceChildren(passageEditor(draft, d => { draft = d; showPreview(); }));
    else main.replaceChildren(...(custom || BUILT_IN.basic).fields.map((f, n, all) => field(f.name, area(text[f.id], 3, { className: 'big', 'data-first': (finishing ? f === all.find(x => !text[x.id].trim()) : !n && !id) ? '' : null, oninput: e => { text[f.id] = e.target.value; showPreview(); } }))));
    showPreview();
  };
  const pick = next => {
    // Carry the text over when switching, so nothing has to be typed twice.
    if (next === 'cloze' && !draft.text && text.front) draft = retype(draft, text.front);
    if (next !== 'cloze' && type === 'cloze' && !text.front) text.front = draft.text;
    type = next; showMain();
  };
  const save = async () => {
    const now = read(), ref = id || newId();
    if (!Object.values(now.fields).some(f => f.text || f.image || f.sound || f.parts?.length)) throw new Error('Write something first');
    const keep = k => id ? !same(now[k], start[k]) : ['deck', 'layout', 'fields'].includes(k) || (Array.isArray(now[k]) ? now[k].length : now[k]);
    const set = Object.fromEntries(Object.entries(now).filter(([k]) => keep(k)));
    // Its reverse card goes to the Trash, and stays there until it is restored or both directions are chosen again.
    const drops = id && item.layout === 'both' && type === 'basic' && cardsOf(item).some(c => c.part === 'backward');
    if (drops && !confirm('Change to one way? The reverse card, which asks the back first, goes to the Trash. Its reviews are kept, and you can restore it there.')) return null;
    if (drops) set.reverseOff = true; else if (item?.reverseOff && type !== 'basic') set.reverseOff = false;
    if (Object.keys(set).length) await S.save([{ type: 'item', ref, set }]);
    if (!custom) await S.local.set('type', type);
    leave.dirty = null; const n = cardsOf({ id: ref, ...now }, custom || undefined).length;
    return { deck: now.deck, said: n ? `Saved: ${count(n, 'card')}.` : 'Saved under "To finish".' };
  };
  const saveAndClose = async () => { const r = await save(); if (!r) return; go('/deck/' + r.deck); toast(r.said); }, saveAndNext = async () => { const r = await save(); if (!r) return; go('/add/' + r.deck); toast(r.said); };
  const more = h('details', { open: !!(item?.tags?.length || item?.source || item?.example || item?.notes) }, h('summary', {}, 'Tags, source, example, notes'), field('Tags', tags), source.box, field('Example sentence', example), field('Notes', notes));
  const next = button('Save and add another', saveAndNext, !id), close = button('Save', saveAndClose, !!id);
  showMain();
  const form = h('div', { className: 'form', onkeydown: e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); (id ? close : next).click(); } } },
    h('a', { className: 'back', href: '#/deck/' + place.value }, '‹ ' + (decks.find(d => d.id === place.value)?.name || 'Deck')), h('h1', {}, finishing ? 'Finish this card' : id ? 'Edit card' : 'Add a card'),
    custom ? h('p', { className: 'dim' }, custom.name) : pills('Kind of card', TYPES, type, pick), main, field('Deck', place), more,
    h('div', { className: 'row' }, id ? [close, button('Delete', async () => {
      await S.remove('item', id); leave.dirty = null; go('/deck/' + item.deck);
      toast('Moved to the Trash.', async () => { await S.restore('item', id); go('/item/' + id); });
    })] : [next, close]));
  return [form, preview];
}
