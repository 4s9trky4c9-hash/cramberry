// The library, one deck, the deck form, and the list of cards to finish.
import * as S from './store.js';
import { BUILT_IN, cardsOf, isUnfinished, newId } from './cards.js';
import { today, held, examNote, wayPicker } from './study.js';
import { PRESETS, USUAL_LIMIT, REVIEW_DAYS } from './plan.js';
import { studyDay } from './format.js';
import { inOrder, ups, within } from './tree.js';
import { h, toast, button, section, count, field, go, leave } from './ui.js';

export const allDecks = async () => inOrder(await S.all('deck'));
// pairs: [deck id, number]. Adds them up for each deck, with everything inside it.
export function totals(decks, pairs) {
  const own = new Map(), sum = new Map(); for (const [id, n] of pairs) own.set(id, (own.get(id) || 0) + n);
  for (const d of [...decks].reverse()) { sum.set(d.id, (sum.get(d.id) || 0) + (own.get(d.id) || 0)); if (d.up) sum.set(d.up, (sum.get(d.up) || 0) + sum.get(d.id)); } // inner decks come later in the list
  return sum;
}
export const summary = item => {
  const f = item.fields || {}, first = f.front || f.passage || Object.values(f)[0] || {};
  return (first.parts ? first.parts.map(p => p.text).join('') : first.text || '').trim() || '(no text)';
};
export const layoutOf = (item, layouts) => BUILT_IN[item.layout] || layouts.get(item.layout);
export const back = (to, label) => h('a', { className: 'back', href: '#' + to }, '‹ ' + label);

export const deckTile = (d, note) => h('a', { className: 'tile', href: '#/deck/' + d.id }, h('span', {}, d.name), h('span', { className: 'dim' }, note)); // one deck in a list
export const unfinishedCount = (items, layouts) => items.filter(i => isUnfinished(i, layoutOf(i, layouts))).length;
export const finishTile = n => n > 0 && h('a', { className: 'tile dashed', href: '#/finish' }, `To finish: ${count(n, 'card')}`, h('span', { 'aria-hidden': 'true' }, '›'));

// Which decks are open in the library is remembered on this device.
export async function library() {
  const [decks, items, layouts, trash, opened] = await Promise.all([allDecks(), S.all('item'), S.layouts(), S.trash(), S.local.get('opened')]), open = new Set(opened);
  const n = totals(decks, items.map(i => [i.deck, cardsOf(i, layoutOf(i, layouts)).length])), tops = decks.filter(d => !d.up);
  const branch = d => {
    const tile = deckTile(d, count(n.get(d.id) || 0, 'card')), kids = decks.filter(k => k.up === d.id);
    if (!kids.length) return tile;
    const inside = h('div', { className: 'inside', hidden: !open.has(d.id) }, kids.map(branch));
    const toggle = h('button', { type: 'button', className: 'fold', 'aria-expanded': String(open.has(d.id)), 'aria-label': `Decks in ${d.name}`, onclick: () => {
      if (!open.delete(d.id)) open.add(d.id);
      inside.hidden = !open.has(d.id); toggle.setAttribute('aria-expanded', String(open.has(d.id))); S.local.set('opened', [...open]);
    } }, h('span', { 'aria-hidden': 'true' }, '›'));
    return [h('div', { className: 'branch' }, tile, toggle), inside];
  };
  const subjects = [...new Set(tops.map(d => d.subject || ''))].sort((a, b) => !a - !b || a.localeCompare(b));
  return [h('div', { className: 'one' }, h('div', { className: 'head' }, h('h1', {}, 'Library'), button('New deck', () => go('/deck-new'), !decks.length)),
    !decks.length && section('', h('p', {}, 'No decks yet. Make one for each thing you study, for example "Spanish". A deck can hold cards and more decks.')),
    finishTile(unfinishedCount(items, layouts)),
    subjects.map(s => [subjects.length > 1 || s ? h('h2', { className: 'dim' }, s || 'No subject') : null, tops.filter(d => (d.subject || '') === s).map(branch)]),
    trash.length > 0 && h('a', { className: 'tile dashed', href: '#/trash' }, `Trash: ${count(trash.length, 'item')}`, h('span', { 'aria-hidden': 'true' }, '›')))];
}

// Long lists are drawn a page at a time.
function list(items, layouts, decks) {
  const box = h('ul', { className: 'items' }), more = button('Show more', () => add()); let at = 0;
  const add = () => {
    box.append(...items.slice(at, at + 100).map(i => {
      const n = cardsOf(i, layoutOf(i, layouts)).length;
      return h('li', {}, h('a', { className: 'tile', href: '#/item/' + i.id }, h('span', { className: 'clip' }, summary(i)),
        h('span', { className: n ? 'dim' : 'warn' }, decks ? decks.get(i.deck) || '' : n ? count(n, 'card') : 'to finish')));
    }));
    at += 100; more.hidden = at >= items.length;
  };
  add(); return [box, more];
}
export async function deckScreen(id) {
  const [decks, every, layouts, t] = await Promise.all([allDecks(), S.all('item'), S.layouts(), today([id])]), deck = decks.find(d => d.id === id);
  if (!deck) return [h('div', { className: 'one' }, back('/library', 'Library'), h('p', {}, 'That deck is not here. It may have been deleted.'))];
  const items = every.filter(i => i.deck === id), kids = decks.filter(d => d.up === id), n = totals(decks, every.map(i => [i.deck, cardsOf(i, layoutOf(i, layouts)).length])), up = decks.find(d => d.id === deck.up);
  return [h('div', { className: 'one' }, up ? back('/deck/' + up.id, up.name) : back('/library', 'Library'),
    h('div', { className: 'head' }, h('h1', {}, deck.name), button('Edit deck', () => go('/deck-edit/' + id))), examNote(deck, t.exams.get(id), items.reduce((k, i) => k + cardsOf(i, layoutOf(i, layouts)).length, 0)),
    h('div', { className: 'row' }, t.queue.length > 0 && button(`Review ${count(t.queue.length, 'card')}`, () => go('/study/' + id), true), button('Add a card', () => go('/add/' + id), !t.queue.length), button('New deck inside', () => go('/deck-new/' + id))), t.queue.length > 0 && await wayPicker(), held(t),
    kids.length > 0 && [h('h2', { className: 'dim' }, 'Decks inside'), kids.map(d => deckTile(d, count(n.get(d.id) || 0, 'card'))), items.length > 0 && h('h2', { className: 'dim' }, 'Cards')],
    items.length ? list(items, layouts) : !kids.length && h('p', { className: 'dim' }, 'No cards in this deck yet.'))];
}
export async function toFinish() {
  const [items, layouts, decks] = await Promise.all([S.all('item'), S.layouts(), allDecks()]);
  const open = items.filter(i => isUnfinished(i, layoutOf(i, layouts)));
  return [h('div', { className: 'one' }, back('/library', 'Library'), h('h1', {}, 'To finish'),
    h('p', { className: 'dim' }, open.length ? 'These need an answer, or a blank marked, before you can study them.' : 'Nothing left to finish.'),
    list(open, layouts, new Map(decks.map(d => [d.id, d.path]))))];
}

// The box for a deck's daily limit, here and in Settings.
export const limitBox = value => h('input', { type: 'number', inputMode: 'numeric', min: 0, max: 999, value });
export function readLimit(box) {
  const n = Number(box.value);
  if (box.value.trim() === '' || !Number.isInteger(n) || n < 0 || n > 999) throw new Error('For new cards a day, write a whole number from 0 to 999');
  return n;
}

// parent: for a new deck, the one it starts in.
export async function deckForm(id, parent) {
  const decks = await allDecks(), outer = decks.find(d => d.id === parent), deck = id ? decks.find(d => d.id === id) : { up: outer?.id, newPerDay: outer?.newPerDay };
  if (!deck) return deckScreen(id);
  // A deck cannot go inside itself or a deck it holds.
  const mine = id ? within(ups(decks), [id]) : new Set(), place = h('select', {}, h('option', { value: '' }, 'Top of the library'), decks.filter(d => !mine.has(d.id)).map(d => h('option', { value: d.id }, d.path))); place.value = deck.up || '';
  const name = h('input', { value: deck.name || '', maxLength: 200, 'data-first': id ? null : '' }), subject = h('input', { value: deck.subject || '', maxLength: 200, list: null, placeholder: 'For example Languages' });
  subject.setAttribute('list', 'subjects');
  const apart = h('input', { type: 'checkbox', checked: deck.oneBlankADay !== false });
  const limit = limitBox(deck.newPerDay ?? USUAL_LIMIT), exam = h('input', { type: 'date', value: deck.examDate || '', max: '2099-12-31' });
  // The presets only fill in the number. The one that matches it is shown as chosen.
  const presets = h('div', { className: 'pills', role: 'group', 'aria-label': 'Suggested limits' }, PRESETS.map(([label, n]) => h('button', { type: 'button', value: n, onclick: () => { limit.value = n; match(); } }, `${label}: ${n}`)));
  const match = () => { for (const b of presets.children) b.setAttribute('aria-pressed', String(b.value === limit.value)); }; limit.oninput = match; match();
  const now = () => [name.value, place.value, subject.value, apart.checked, limit.value, exam.value, limit.validity.badInput, exam.validity.badInput].join('\n'), start = now(), wasApart = apart.checked; leave.dirty = () => now() !== start;
  const save = async () => {
    const set = {}, n = name.value.trim(), s = subject.value.trim();
    if (!n) throw new Error('Give the deck a name');
    if (!id || n !== deck.name) set.name = n;
    if (!place.value && s !== (deck.subject || '')) set.subject = s;
    if (place.value !== (id && deck.up || '')) set.parent = place.value || null;
    if (apart.checked !== wasApart) set.oneBlankADay = apart.checked;
    const most = readLimit(limit); if (!id || most !== (deck.newPerDay ?? USUAL_LIMIT)) set.newPerDay = most;
    if (exam.validity.badInput) throw new Error('Finish the exam date, or clear it');
    if (exam.value !== (deck.examDate || '')) {
      if (exam.value && (exam.value <= studyDay() || exam.value > exam.max)) throw new Error('Choose an exam date after today');
      set.examDate = exam.value || null;
    }
    const ref = id || newId();
    if (Object.keys(set).length) await S.save([{ type: 'deck', ref, set }]);
    leave.dirty = null; go('/deck/' + ref);
  };
  // Only decks at the top are grouped by subject.
  const about = field('Subject (optional)', subject), showSubject = () => { about.hidden = !!place.value; }; place.onchange = showSubject; showSubject();
  const form = h('form', { onsubmit: e => { e.preventDefault(); ok.click(); } }, field('Name', name), decks.length > mine.size && field('Inside', place), about,
    h('datalist', { id: 'subjects' }, [...new Set(decks.map(d => d.subject).filter(Boolean))].map(s => h('option', { value: s }))),
    field('New cards a day', limit), presets, decks.length > 0 && h('p', { className: 'dim' }, 'This number and the exam date are for cards directly in this deck. Decks inside it have their own.'),
    field('Exam date (optional)', exam),
    h('p', { className: 'dim' }, `With a date, new cards speed up if needed, so that all are started ${REVIEW_DAYS} days before the exam. Cards added later still start before it. Every card also gets a last look in the week before the exam, so expect more reviews then.`),
    h('label', { className: 'tick' }, apart, 'One blank per passage a day'),
    h('p', { className: 'dim' }, 'On: a passage takes a day for each blank, so no blank gives away another. Off: all its blanks can come up on the same day, within the daily limit. Close to an exam, a passage gets more blanks a day if it would run out of days.'));
  const ok = button('Save deck', save, true);
  return [h('div', { className: 'one' }, back(id || outer ? '/deck/' + (id || outer.id) : '/library', id ? deck.name : outer?.name || 'Library'), h('h1', {}, id ? 'Edit deck' : 'New deck'), section('', form,
    h('div', { className: 'row' }, ok, id && button('Delete deck', async () => {
      const n = (await S.all('item')).filter(i => mine.has(i.deck)).length, has = [mine.size > 1 && count(mine.size - 1, 'deck'), n && count(n, 'entry', 'entries')].filter(Boolean).join(' and ');
      await S.remove('deck', id); leave.dirty = null; go(deck.up ? '/deck/' + deck.up : '/library');
      toast(has ? `Deck deleted, with ${has}.` : 'Deck deleted.', async () => { await S.restore('deck', id); go('/deck/' + id); });
    }))))];
}
