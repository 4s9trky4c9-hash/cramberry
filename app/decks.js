// The library, one area, folder or set (all stored as decks), their form, "Move to", and the list of cards to finish.
import * as S from './store.js';
import { BUILT_IN, cardsOf, isUnfinished, newId } from './cards.js';
import { today, heldShort, examNote, wayChoice } from './study.js';
import { PRESETS, USUAL_LIMIT, REVIEW_DAYS } from './plan.js';
import { studyDay } from './format.js';
import { inOrder, ups, within } from './tree.js';
import { svg, looks, sticker } from './look.js';
import { FOLDER, NAMES, kindsOf, placesFor, mark } from './places.js';
import { importLink } from './import.js';
import { memoryOf, lasting, stageOf } from './stats.js';
import { h, act, toast, button, section, count, field, go, leave } from './ui.js';

// A deck's own name comes first in a list to choose from, because a phone cuts off the end.
export const choice = d => h('option', { value: d.id }, d.up ? `${d.name || ''} (in ${d.path.slice(0, -(d.name || '').length - 3)})` : d.name);
export const allDecks = async () => inOrder(await S.all('deck'));
// With what each one is: deck id -> 'area', 'folder' or 'set'.
export async function allPlaces() { const [decks, items] = await Promise.all([allDecks(), S.all('item')]); return { decks, items, kinds: kindsOf(decks, items) }; }
// The ones a card can go in.
export const allSets = async () => { const { decks, kinds } = await allPlaces(); return decks.filter(d => kinds.get(d.id) === 'set'); };
// What is in several decks: "1 folder and 2 sets".
const join = all => all.length > 1 ? all.slice(0, -1).join(', ') + ' and ' + all.at(-1) : all.join('');
const kindCount = (ids, kinds) => { const n = k => ids.filter(id => (kinds.get(id) === 'set') === (k === 'set')).length; return [n('folder') && count(n('folder'), 'folder'), n('set') && count(n('set'), 'set')].filter(Boolean); };
// pairs: [deck id, number]. Adds them up for each deck, with everything inside it.
export function totals(decks, pairs) {
  const own = new Map(), sum = new Map(); for (const [id, n] of pairs) own.set(id, (own.get(id) || 0) + n);
  for (const d of [...decks].reverse()) { sum.set(d.id, (sum.get(d.id) || 0) + (own.get(d.id) || 0)); if (d.up) sum.set(d.up, (sum.get(d.up) || 0) + sum.get(d.id)); } // inner decks come later in the list
  return sum;
}
export const summary = item => {
  const f = item.fields || {}, first = f.front || f.passage || Object.values(f)[0] || {};
  return (first.parts ? first.parts.map(p => p.text).join('') : first.text || '').trim() || (first.image ? '(picture)' : '(no text)');
};
export const layoutOf = (item, layouts) => BUILT_IN[item.layout] || layouts.get(item.layout);
// What a deleted deck took with it: "1 set, 6 cards and 1 to finish", or '' for nothing. ids: the decks inside it.
export function holds(ids, kinds, items, layouts) {
  const cards = items.reduce((n, i) => n + cardsOf(i, layoutOf(i, layouts)).length, 0), open = unfinishedCount(items, layouts);
  return join([...kindCount(ids, kinds), cards && count(cards, 'card'), open && `${open} to finish`].filter(Boolean));
}
export const back = (to, label) => h('a', { className: 'back', href: '#' + to }, '‹ ' + label);

export const unfinishedCount = (items, layouts) => items.filter(i => isUnfinished(i, layoutOf(i, layouts))).length;
export const finishTile = n => n > 0 && h('a', { className: 'tile dashed', href: '#/finish' }, `To finish: ${count(n, 'card')}`, h('span', { 'aria-hidden': 'true' }, '›'));

// A deck's berry ripens as on the progress page. Pale: nothing in it has been studied yet. logs: the reviews of its cards.
function berryOf(logs, day) {
  logs = logs.filter(l => l?.length); const lasts = lasting(logs.map(memoryOf), day), stage = lasts == null ? 'bud' : stageOf(lasts)[3];
  return h('img', { src: `icons/berry${stage === 'ripe' ? '' : '-' + stage}.svg`, alt: '', className: 'berry' + (lasts == null ? ' pale' : '') });
}
// For each deck, with everything in it: how many cards, how many for today, and its berry. t: from today().
function sums(decks, items, layouts, t) {
  const logs = new Map(), cards = []; for (const i of items) for (const c of cardsOf(i, layoutOf(i, layouts))) { cards.push([i.deck, 1]); logs.set(i.deck, [...(logs.get(i.deck) || []), t.progress.get(c.id)]); }
  const n = totals(decks, cards), due = totals(decks, t.queue.map(c => [c.item.deck, 1])), up = ups(decks);
  return { n: id => n.get(id) || 0, due: id => due.get(id) || 0, berry: id => berryOf([...within(up, [id])].flatMap(d => logs.get(d) || []), t.day),
    note: id => count(n.get(id) || 0, 'card') + (due.get(id) ? ` · ${due.get(id)} due today` : '') };
}

export async function library() {
  const [{ decks, items, kinds }, layouts, trash] = await Promise.all([allPlaces(), S.layouts(), S.trash()]), tops = decks.filter(d => !d.up), look = looks(tops);
  const sum = sums(decks, items, layouts, await today(tops.map(d => d.id))), areas = tops.filter(d => kinds.get(d.id) === 'area'), loose = tops.filter(d => kinds.get(d.id) === 'set');
  const tile = d => h('a', { className: 'areatile ' + look.get(d.id).colour, href: '#/deck/' + d.id }, sticker(look.get(d.id)), h('span', { className: 'words' }, h('strong', { className: 'clip' }, d.name), h('span', {}, sum.note(d.id))), sum.berry(d.id));
  const subjects = [...new Set(areas.map(d => d.subject || ''))].sort((a, b) => !a - !b || a.localeCompare(b));
  return [h('div', { className: 'shelf' }, h('div', { className: 'head' }, h('h1', {}, 'Library'), button('New study area', () => go('/area-new'), !decks.length)),
    !decks.length && section('', h('p', {}, 'Nothing here yet. Make a study area for each thing you study, for example "Spanish". It holds your sets of cards, and folders to sort them.')),
    subjects.map(s => [subjects.length > 1 || s ? h('h2', { className: 'dim' }, s || 'No subject') : null, h('div', { className: 'areas' }, areas.filter(d => (d.subject || '') === s).map(tile))]),
    loose.length > 0 && h('section', { className: 'group loose' }, h('h2', {}, 'Not in an area yet'), h('ul', { className: 'joined' }, loose.map(d => h('li', { className: 'withmove' }, placeRow(d, sum), button('Move to', () => go('/move/' + d.id)))))),
    finishTile(unfinishedCount(items, layouts)), importLink(),
    trash.length > 0 && h('a', { className: 'tile dashed', href: '#/trash' }, `Trash: ${count(trash.length, 'item')}`, h('span', { 'aria-hidden': 'true' }, '›')))];
}
// One folder or set in a list.
const placeRow = (d, sum) => h('a', { href: '#/deck/' + d.id }, sum.berry(d.id), h('span', { className: 'words' }, h('strong', { className: 'clip' }, d.name), h('span', { className: 'dim' }, sum.note(d.id))), line('M9 5l7 7-7 7'));

const line = d => svg('svg', { viewBox: '0 0 24 24', class: 'line', 'aria-hidden': 'true' }, svg('path', { d }));
// What a card answers, for the second line of a list. A passage has none: its answers are in the first line.
const answer = ({ fields = {} }) => fields.passage ? '' : (fields.back?.text || '').trim() || (fields.back?.image ? '(picture)' : '');

// Long lists are drawn a page at a time.
function list(items, layouts, decks, row) {
  const box = h('ul', { className: 'items' + (row ? ' joined' : '') }), more = button('Show more', () => add()); let at = 0;
  const add = () => {
    box.append(...items.slice(at, at + 100).map(i => {
      const n = cardsOf(i, layoutOf(i, layouts)).length;
      if (row) return h('li', {}, row(i, n));
      return h('li', {}, h('a', { className: 'tile', href: '#/item/' + i.id }, h('span', { className: 'clip' }, summary(i)),
        h('span', { className: n ? 'dim' : 'warn' }, decks ? decks.get(i.deck) || '' : n ? count(n, 'card') : 'to finish')));
    }));
    at += 100; more.hidden = at >= items.length;
  };
  add(); return [box, more];
}
// An area, a folder or a set.
export async function deckScreen(id) {
  const [{ decks, items: every, kinds }, layouts, t] = await Promise.all([allPlaces(), S.layouts(), today([id])]), deck = decks.find(d => d.id === id);
  if (!deck) return [h('div', { className: 'one' }, back('/library', 'Library'), h('p', {}, 'That is not here. It may have been deleted.'))];
  const kind = kinds.get(id), items = every.filter(i => i.deck === id), kids = decks.filter(d => d.up === id), up = decks.find(d => d.id === deck.up), due = t.queue.length, sum = sums(decks, every, layouts, t);
  const total = sum.n(id), name = NAMES[kind][0], group = (title, list) => h('section', { className: 'group' }, h('h2', {}, title), list);
  const part = (title, mine) => mine.length > 0 && group(title, h('ul', { className: 'joined' }, mine.map(d => h('li', {}, placeRow(d, sum)))));
  const cardList = () => list(items, layouts, null, (i, k) => h('a', { href: '#/item/' + i.id }, h('span', { className: 'words' }, h('strong', { className: 'clip' }, summary(i)), h('span', { className: k ? 'dim clip' : 'warn' }, k ? answer(i) || count(k, 'card') : 'To finish')), line('M9 5l7 7-7 7')));
  // The same order for all three: what it is, the review, what is in it. Everything that adds something is one row of the list.
  return [h('div', { className: 'deck' },
    h('header', {}, h('a', { className: 'round', href: up ? '#/deck/' + up.id : '#/library', 'aria-label': 'Back to ' + (up ? up.name : 'Library') }, line('M15 4l-8 8 8 8')),
      h('div', {}, h('h1', {}, deck.name), h('p', { className: 'dim' }, up && up.name + ' · ', sum.note(id))),
      h('button', { type: 'button', className: 'round', 'aria-label': 'Edit ' + name, onclick: () => go('/deck-edit/' + id) }, line('M4 20l1-5L16 4l4 4L9 19z'))),
    total > 0 && h('div', { className: 'do' }, due > 0 ? button('Review', () => go('/study/' + id), true) : h('p', { className: 'dim' }, 'Nothing to review right now.'), h('div', { className: 'quiet' }, due > 0 && await wayChoice(), heldShort(t))),
    (kind === 'set' || items.length > 0) && examNote(deck, t.exams.get(id), items.reduce((k, i) => k + cardsOf(i, layoutOf(i, layouts)).length, 0), items.length > 0 || kids.length > 0),
    part('Folders', kids.filter(d => kinds.get(d.id) !== 'set')), part('Sets', kids.filter(d => kinds.get(d.id) === 'set')),
    !items.length && !kids.length && h('p', { className: 'dim' }, kind === 'set' ? 'No cards in this set yet.' : `Nothing in this ${name} yet. Make a set for your cards, or a folder to sort your sets.`),
    kind === 'set' ? group('Cards', [h('button', { type: 'button', className: 'plus', onclick: () => go('/add/' + id) }, line(PLUS), 'Add cards'), ...(items.length ? cardList() : [])])
      : [plusRow(!kids.length && !items.length, [['New set', '/deck-new/' + id, 'M5 7h14v12H5zM8 4h8'], ['New folder', '/folder-new/' + id, 'M3 6h7l2 3h9v10H3z'], ['Import cards', '/import/' + id, 'M12 4v11M7 10l5 5 5-5M5 20h14']]), items.length > 0 && group('Cards', cardList())])];
}
const PLUS = 'M12 5v14M5 12h14';
// The "New" row under the folders and sets. open: shown open from the start, when there is nothing else here.
function plusRow(open, list) {
  const rows = h('ul', { className: 'joined choices', hidden: !open }, list.map(([label, to, d]) => h('li', {}, h('a', { href: '#' + to }, line(d), h('strong', {}, label)))));
  const row = h('button', { type: 'button', className: 'plus', hidden: open, 'aria-expanded': 'false', onclick: () => {
    rows.hidden = !rows.hidden; row.setAttribute('aria-expanded', String(!rows.hidden)); if (!rows.hidden) { rows.scrollIntoView({ block: 'nearest' }); rows.querySelector('a').focus({ preventScroll: true }); }
  } }, line(PLUS), 'New');
  return h('div', { className: 'adding' }, row, rows);
}

// ---- Move to ----
// Only "parent" changes, so cards, reviews, limits and exam dates stay as they are.
export async function moveScreen(id) {
  const { decks, kinds } = await allPlaces(), deck = decks.find(d => d.id === id); if (!deck) return deckScreen(id);
  const kind = kinds.get(id), look = looks(decks.filter(d => !d.up)), up = ups(decks), top = d => { while (up.get(d)) d = up.get(d); return d; }, list = placesFor(id, decks, kinds), name = d => decks.find(x => x.id === d)?.name;
  const move = async to => {
    await S.save([{ type: 'deck', ref: id, set: { parent: to } }, ...mark([to, deck.up, kind !== 'set' && id], decks, kinds)]); go('/deck/' + id);
    toast(to ? `Moved to "${name(to)}".` : kind === 'set' ? 'Taken out of its area.' : 'It is a study area now.', async () => { await S.save([{ type: 'deck', ref: id, set: { parent: deck.up } }]); leave.fresh = true; go('/deck/' + id); toast('Moved back.'); });
  };
  const row = d => h('li', {}, h('button', { type: 'button', disabled: d.id === deck.up, onclick: act(() => move(d.id)) }, sticker(look.get(top(d.id))), h('span', { className: 'words' }, h('strong', { className: 'clip' }, d.name), h('span', { className: 'dim' }, (d.up ? 'In ' + d.path.slice(0, -(d.name || '').length - 3) : 'Study area') + (d.id === deck.up ? ' · it is here now' : '')))));
  return [h('div', { className: 'one move' }, back('/deck/' + id, deck.name), h('h1', {}, `Move "${deck.name}"`), h('p', { className: 'dim' }, 'Its cards, reviews, daily limits and exam dates stay the same.' + (kind === 'area' ? ' Inside another area it becomes a folder.' : '')),
    list.length > 0 ? h('ul', { className: 'joined' }, list.map(row)) : h('p', {}, 'There is no other place for it yet.'),
    kind !== 'area' && h('button', { type: 'button', className: 'tile dashed', onclick: () => go('/area-new/' + id) }, 'Into a new study area', h('span', { 'aria-hidden': 'true' }, '+')),
    deck.up && h('button', { type: 'button', className: 'tile dashed', onclick: act(() => move(null)) }, kind === 'set' ? 'Take it out of its area' : 'Make it a study area', h('span', { 'aria-hidden': 'true' }, '↑')))];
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

// id: the one to change, or null for a new one of this kind. parent: where a new one goes. bring: a deck that goes into a new area.
export async function deckForm(id, { kind = 'set', parent, bring } = {}) {
  const { decks, kinds } = await allPlaces(), outer = kind !== 'area' && decks.find(d => d.id === parent && kinds.get(d.id) !== 'set'), deck = id ? decks.find(d => d.id === id) : { up: outer?.id }, first = decks.find(d => d.id === bring);
  if (!deck || (!id && kind === 'folder' && !outer)) return id ? deckScreen(id) : library();
  if (id) kind = kinds.get(id);
  const [label, Label] = NAMES[kind], cards = id ? (await S.all('item')).some(i => i.deck === id) : false, rules = kind === 'set' || cards; // a limit and an exam date belong to cards
  const name = h('input', { value: deck.name || '', maxLength: 200, 'data-first': id ? null : '' }), subject = h('input', { value: deck.subject || '', maxLength: 200 }), subjects = [...new Set(decks.map(d => d.subject).filter(Boolean))], grouped = !deck.up && subjects.length > 0 && kind === 'area';
  subject.setAttribute('list', 'subjects');
  const apart = h('input', { type: 'checkbox', checked: deck.oneBlankADay !== false });
  const limit = limitBox(deck.newPerDay ?? USUAL_LIMIT), exam = h('input', { type: 'date', value: deck.examDate || '', max: '2099-12-31' });
  // The presets only fill in the number. The one that matches it is shown as chosen.
  const presets = h('div', { className: 'pills', role: 'group', 'aria-label': 'Suggested limits' }, PRESETS.map(([label, n]) => h('button', { type: 'button', value: n, onclick: () => { limit.value = n; match(); } }, `${label}: ${n}`)));
  const match = () => { for (const b of presets.children) b.setAttribute('aria-pressed', String(b.value === limit.value)); }; limit.oninput = match; match();
  const now = () => [name.value, subject.value, apart.checked, limit.value, exam.value, limit.validity.badInput, exam.validity.badInput].join('\n'), start = now(), wasApart = apart.checked; leave.dirty = () => now() !== start;
  const save = async () => {
    const set = {}, n = name.value.trim(), s = subject.value.trim();
    if (!n) throw new Error(`Give the ${label} a name`);
    if (!id || n !== deck.name) set.name = n;
    if (!id) { if (kind !== 'set') set.kind = FOLDER; if (outer) set.parent = outer.id; }
    if (grouped && s !== (deck.subject || '')) set.subject = s;
    if (rules) {
      if (apart.checked !== wasApart) set.oneBlankADay = apart.checked;
      const most = readLimit(limit); if (!id || most !== (deck.newPerDay ?? USUAL_LIMIT)) set.newPerDay = most;
      if (exam.validity.badInput) throw new Error('Finish the exam date, or clear it');
      if (exam.value !== (deck.examDate || '')) {
        if (exam.value && (exam.value <= studyDay() || exam.value > exam.max)) throw new Error('Choose an exam date after today');
        set.examDate = exam.value || null;
      }
    }
    const ref = id || newId(), list = Object.keys(set).length ? [{ type: 'deck', ref, set }] : [];
    if (!id) list.push(...mark([outer?.id, first?.up], decks, kinds)); if (first) list.push({ type: 'deck', ref: first.id, set: { parent: ref } });
    if (list.length) await S.save(list);
    leave.dirty = null; go('/deck/' + ref);
  };
  const form = h('form', { onsubmit: e => { e.preventDefault(); ok.click(); } }, field('Name', name), grouped && [field('Subject (optional)', subject), h('datalist', { id: 'subjects' }, subjects.map(s => h('option', { value: s })))],
    rules && [field('New cards a day', limit), presets, kind !== 'set' && h('p', { className: 'dim' }, `This number and the exam date are for cards directly in this ${label}. Sets inside it have their own.`),
      field('Exam date (optional)', exam),
      h('p', { className: 'dim' }, `With a date, new cards speed up if needed, so that all are started ${REVIEW_DAYS} days before the exam. Cards added later still start before it. Every card also gets a last look in the week before the exam, so expect more reviews then.`),
      h('label', { className: 'tick' }, apart, 'One blank per passage a day'),
      h('p', { className: 'dim' }, 'On: a passage takes a day for each blank, so no blank gives away another. Off: all its blanks can come up on the same day, within the daily limit. Close to an exam, a passage gets more blanks a day if it would run out of days.')]);
  const ok = button('Save', save, true), home = decks.find(d => d.id === deck.up), from = id || outer?.id || first?.id;
  return [h('div', { className: 'one' }, back(from ? '/deck/' + from : '/library', id ? deck.name : outer?.name || first?.name || 'Library'), h('h1', {}, (id ? 'Edit ' : 'New ') + label), first && h('p', {}, `"${first.name}" moves into it, with everything in it.`),
    id && h('div', { className: 'where' }, h('p', {}, h('span', { className: 'dim' }, home ? 'In ' : ''), home ? home.path : kind === 'set' ? 'Not in an area yet' : 'At the top of the library'), button('Move to', () => go('/move/' + id))), section('', form,
    h('div', { className: 'row' }, ok, id && button('Delete ' + label, async () => {
      const [every, layouts] = await Promise.all([S.all('item'), S.layouts()]), mine = within(ups(decks), [id]), has = holds([...mine].filter(d => d !== id), kinds, every.filter(i => mine.has(i.deck)), layouts);
      await S.remove('deck', id); leave.dirty = null; go(deck.up ? '/deck/' + deck.up : '/library');
      toast(has ? `${Label} deleted, with ${has}.` : `${Label} deleted.`, async () => { await S.restore('deck', id); go('/deck/' + id); });
    }))))];
}
