// The library, one deck, the deck form, and the list of cards to finish.
import * as S from './store.js';
import { BUILT_IN, cardsOf, isUnfinished, newId } from './cards.js';
import { today, held, examNote, wayPicker } from './study.js';
import { PRESETS, USUAL_LIMIT, REVIEW_DAYS } from './plan.js';
import { studyDay } from './format.js';
import { h, toast, button, section, count, field, go, leave } from './ui.js';

const byName = (a, b) => (a.name || '').localeCompare(b.name || '');
export const allDecks = async () => (await S.all('deck')).sort(byName);
export const summary = item => {
  const f = item.fields || {}, first = f.front || f.passage || Object.values(f)[0] || {};
  return (first.parts ? first.parts.map(p => p.text).join('') : first.text || '').trim() || '(no text)';
};
export const layoutOf = (item, layouts) => BUILT_IN[item.layout] || layouts.get(item.layout);
export const back = (to, label) => h('a', { className: 'back', href: '#' + to }, '‹ ' + label);

export const deckTile = (d, note) => h('a', { className: 'tile', href: '#/deck/' + d.id }, h('span', {}, d.name), h('span', { className: 'dim' }, note)); // one deck in a list
export const unfinishedCount = (items, layouts) => items.filter(i => isUnfinished(i, layoutOf(i, layouts))).length;
export const finishTile = n => n > 0 && h('a', { className: 'tile dashed', href: '#/finish' }, `To finish: ${count(n, 'card')}`, h('span', { 'aria-hidden': 'true' }, '›'));

export async function library() {
  const [decks, items, layouts, trash] = await Promise.all([allDecks(), S.all('item'), S.layouts(), S.trash()]);
  const n = new Map();
  for (const i of items) n.set(i.deck, (n.get(i.deck) || 0) + cardsOf(i, layoutOf(i, layouts)).length);
  const subjects = [...new Set(decks.map(d => d.subject || ''))].sort((a, b) => !a - !b || a.localeCompare(b));
  return [h('div', { className: 'one' }, h('div', { className: 'head' }, h('h1', {}, 'Library'), button('New deck', () => go('/deck-new'), !decks.length)),
    !decks.length && section('', h('p', {}, 'No decks yet. Make one for each subject or topic, for example "Torts" under Law.')),
    finishTile(unfinishedCount(items, layouts)),
    subjects.map(s => [subjects.length > 1 || s ? h('h2', { className: 'dim' }, s || 'No subject') : null,
      decks.filter(d => (d.subject || '') === s).map(d => deckTile(d, count(n.get(d.id) || 0, 'card')))]),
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
  const [deck, items, layouts] = await Promise.all([S.find('deck', id), S.itemsIn(id), S.layouts()]), t = await today([id]);
  if (!deck || deck.deleted) return [h('div', { className: 'one' }, back('/library', 'Library'), h('p', {}, 'That deck is not here. It may have been deleted.'))];
  return [h('div', { className: 'one' }, back('/library', 'Library'),
    h('div', { className: 'head' }, h('h1', {}, deck.name), button('Edit deck', () => go('/deck-edit/' + id))), examNote(deck, t.exams.get(id)),
    h('div', { className: 'row' }, t.queue.length > 0 && button(`Review ${count(t.queue.length, 'card')}`, () => go('/study/' + id), true), button('Add a card', () => go('/add/' + id), !t.queue.length)), t.queue.length > 0 && await wayPicker(), held(t),
    items.length ? list(items, layouts) : h('p', { className: 'dim' }, 'No cards in this deck yet.'))];
}
export async function toFinish() {
  const [items, layouts, decks] = await Promise.all([S.all('item'), S.layouts(), allDecks()]);
  const open = items.filter(i => isUnfinished(i, layoutOf(i, layouts)));
  return [h('div', { className: 'one' }, back('/library', 'Library'), h('h1', {}, 'To finish'),
    h('p', { className: 'dim' }, open.length ? 'These need an answer, or a blank marked, before you can study them.' : 'Nothing left to finish.'),
    list(open, layouts, new Map(decks.map(d => [d.id, d.name]))))];
}

// The box for a deck's daily limit, here and in Settings.
export const limitBox = value => h('input', { type: 'number', inputMode: 'numeric', min: 0, max: 999, value });
export function readLimit(box) {
  const n = Number(box.value);
  if (box.value.trim() === '' || !Number.isInteger(n) || n < 0 || n > 999) throw new Error('For new cards a day, write a whole number from 0 to 999');
  return n;
}

export async function deckForm(id) {
  const [deck, decks] = await Promise.all([id ? S.find('deck', id) : {}, allDecks()]);
  if (!deck || deck.deleted) return deckScreen(id);
  const name = h('input', { value: deck.name || '', maxLength: 200, 'data-first': id ? null : '' }), subject = h('input', { value: deck.subject || '', maxLength: 200, list: null, placeholder: 'For example Law' });
  subject.setAttribute('list', 'subjects');
  const apart = h('input', { type: 'checkbox', checked: deck.oneBlankADay !== false });
  const limit = limitBox(deck.newPerDay ?? USUAL_LIMIT), exam = h('input', { type: 'date', value: deck.examDate || '', max: '2099-12-31' });
  // The presets only fill in the number. The one that matches it is shown as chosen.
  const presets = h('div', { className: 'pills', role: 'group', 'aria-label': 'Suggested limits' }, PRESETS.map(([label, n]) => h('button', { type: 'button', value: n, onclick: () => { limit.value = n; match(); } }, `${label}: ${n}`)));
  const match = () => { for (const b of presets.children) b.setAttribute('aria-pressed', String(b.value === limit.value)); }; limit.oninput = match; match();
  const now = () => [name.value, subject.value, apart.checked, limit.value, exam.value, limit.validity.badInput, exam.validity.badInput].join('\n'), start = now(), wasApart = apart.checked; leave.dirty = () => now() !== start;
  const save = async () => {
    const set = {}, n = name.value.trim(), s = subject.value.trim();
    if (!n) throw new Error('Give the deck a name');
    if (!id || n !== deck.name) set.name = n;
    if (s !== (deck.subject || '')) set.subject = s;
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
  const form = h('form', { onsubmit: e => { e.preventDefault(); ok.click(); } }, field('Name', name), field('Subject (optional)', subject),
    h('datalist', { id: 'subjects' }, [...new Set(decks.map(d => d.subject).filter(Boolean))].map(s => h('option', { value: s }))),
    field('New cards a day', limit), presets,
    field('Exam date (optional)', exam),
    h('p', { className: 'dim' }, `With a date, new cards speed up if needed, so that all are started ${REVIEW_DAYS} days before the exam. Cards added later still start before it.`),
    h('label', { className: 'tick' }, apart, 'One blank per passage a day'),
    h('p', { className: 'dim' }, 'On: a passage takes a day for each blank, so no blank gives away another. Off: all its blanks can come up on the same day, within the daily limit. Close to an exam, a passage gets more blanks a day if it would run out of days.'));
  const ok = button('Save deck', save, true);
  return [h('div', { className: 'one' }, back(id ? '/deck/' + id : '/library', id ? deck.name : 'Library'), section(id ? 'Edit deck' : 'New deck', form,
    h('div', { className: 'row' }, ok, id && button('Delete deck', async () => {
      const n = (await S.itemsIn(id)).length;
      if (!confirm(`Delete "${deck.name}"` + (n ? ` and the ${count(n, 'entry', 'entries')} in it?` : '?') + ' You can restore it from the Trash.')) return;
      await S.remove('deck', id); leave.dirty = null; go('/library');
      toast('Deck deleted.', async () => { await S.restore('deck', id); go('/deck/' + id); });
    }))))];
}
