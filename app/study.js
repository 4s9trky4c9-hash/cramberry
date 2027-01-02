// What to study today, and flashcards. The Today screen itself is in mix.js.
import * as S from './store.js';
import { studyDay } from './format.js';
import { BUILT_IN, cardsOf } from './cards.js';
import { ups, within, topOf } from './tree.js';
import { plan, minutes, rulesFor, together, REVIEW_DAYS } from './plan.js';
import { check, answerTo } from './typing.js';
import { auto } from './sync.js';
import { GRADES, waitsWith, dueWith, addDays, stateOf } from './schedule.js';
import { picture } from './pictures.js';
import { swipeable } from './swipe.js';
import { missedDays } from './stats.js';
import { sort, sortedRow, sortedList } from './sorted.js';
import { $, h, act, toast, button, count, pills, go, leave } from './ui.js';
import { allDecks, layoutOf } from './decks.js';

// The owner's own balance counts for one study day, on this device: { day, want: { area: cards over the whole day } }.
export const ownBalance = async () => { const b = await S.local.get('balance'); return b?.day === studyDay() ? b.want : {}; };
// only: ids of decks to study, with everything inside them. Without it, this is the daily mix: every deck except the decks
// and cards the owner left out of it, in the owner's own balance if there is one.
export async function today(only = null) {
  const [items, layouts, progress, cards, decks, own] = await Promise.all([S.all('item'), S.layouts(), S.progress(), S.all('card'), S.all('deck'), ownBalance()]);
  const day = studyDay(), rules = new Map(decks.map(d => [d.id, rulesFor(d)])), paused = new Map(cards.filter(c => c.paused).map(c => [c.id, c.paused]));
  const up = ups(decks), areaOf = id => topOf(up, id), out = new Set(only ? [] : decks.filter(d => d.mixOut).map(d => d.id)), cardsOut = cards.filter(c => c.mixOut).map(c => c.id);
  if (!only) for (const id of cardsOut) paused.set(id, 'always');
  // Areas with reviews due in a set or card the owner left out.
  const waiting = new Set(), single = new Set(cardsOut), owners = new Set(cardsOut.map(id => id.split('/')[0])), pauses = new Map(cards.map(c => [c.id, c.paused]));
  if (out.size || single.size) for (const i of items) if (out.has(i.deck) || owners.has(i.id)) for (const c of cardsOf(i, layoutOf(i, layouts))) {
    const p = pauses.get(c.id), state = stateOf(progress.get(c.id)); if (p === 'always' || p > day || !state || !(out.has(i.deck) || single.has(c.id))) continue;
    if (dueWith(rules.get(i.deck)?.exam, c.id, state, day) <= day) waiting.add(areaOf(i.deck));
  }
  return { ...plan({ items, layouts, progress, paused, today: day, rules, only: only && within(up, only), out, areaOf, want: new Map(only ? [] : Object.entries(own)) }), waiting, rules, day, items, layouts, progress, out, cardsOut, areaOf, own: !only && Object.keys(own).length > 0 };
}
// Says why cards are being held back, so nothing seems to be missing.
export function held({ capped, related, own }) {
  const why = [capped && `${count(capped, 'new card')} for later days` + (own ? '' : ', because of the daily limit'), related && `${count(related, 'card')} kept for another day, because a related card comes first`].filter(Boolean);
  return why.length ? h('p', { className: 'dim' }, why.join('. ') + '.') : null;
}

// The same in a few words, for the screen of an area, folder or set.
export function heldShort({ capped, related }) {
  const why = [capped && `Daily limit: ${count(capped, 'card')} ${capped === 1 ? 'waits' : 'wait'}.`, related && `${count(related, 'related card')} ${related === 1 ? 'waits' : 'wait'} too.`].filter(Boolean);
  return why.length ? h('p', { className: 'dim' }, why.join(' ')) : null;
}

export const longDay = day => new Date(day + 'T12:00').toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
// Exams close together: what their decks come to, with a warning when that is far above the owner's own limits.
export function examsTogether(exams, names) {
  return together(exams).map(g => h('div', { className: 'exam' + (g.high ? ' high' : '') },
    h('p', {}, `${count(g.decks.length, 'exam')} ${g.from === g.to ? `on ${longDay(g.from)}` : `from ${longDay(g.from)} to ${longDay(g.to)}`}. Together: up to ${count(g.perDay, 'new card')} a day.`),
    h('p', { className: 'dim' }, g.decks.map(id => `${names.get(id)} ${exams.get(id).share}`).join(' · ')),
    g.high && h('p', { className: 'warn' }, `That is unusually high. These sets' own limits add up to ${g.usual}. Expect more reviews than usual on the days after, too.`)));
}
// How to answer: flip the card, or type. Remembered on this device.
export async function wayPicker() {
  const way = await S.local.get('way') || 'flip', hint = h('p', { className: 'dim', hidden: way !== 'type' }, 'Long answers still come as flashcards.');
  return h('div', { className: 'way' }, pills('How to answer', [['flip', 'Flashcards'], ['type', 'Type the answer']], way, v => { hint.hidden = v !== 'type'; return S.local.set('way', v); }), hint);
}
// The same choice as one quiet line, which opens the phone's own list.
export async function wayChoice() {
  const way = h('select', { 'aria-label': 'How to answer', onchange: () => { show(); return S.local.set('way', way.value); } }, h('option', { value: 'flip' }, 'Flashcards'), h('option', { value: 'type' }, 'Type the answer'));
  // The list lies unseen over its own words, because a list is as wide as its longest choice.
  const words = h('span', { 'aria-hidden': 'true' }), show = () => { words.textContent = way.selectedOptions[0].textContent; };
  way.value = await S.local.get('way') || 'flip'; show(); return h('div', { className: 'wayline' }, words, way);
}
// What an exam date does to this deck today. cards: how many it holds. tell: false if the screen says by itself that it is empty.
export function examNote(deck, exam, cards, tell = true) {
  if (!deck.examDate) return null;
  const on = longDay(deck.examDate);
  if (!exam) return h('p', { className: 'dim' }, deck.examDate < studyDay() ? `The exam was on ${on}. New cards follow the set's own limit again.` : deck.examDate === studyDay() ? 'The exam is today.' : `Exam on ${on}. New cards are switched off, because this set's limit is 0.`);
  const { days, left, perDay, limit, late, room } = exam;
  return h('div', { className: 'exam' }, h('p', {}, `Exam on ${on}, ${days === 1 ? 'tomorrow' : `in ${count(days, 'day')}`}.`),
    (cards > 0 || tell) && h('p', { className: 'dim' }, !cards ? 'No cards in it to study yet.' : !left ? 'Every card has been started.' : left <= room ? `${count(left, 'card')} not started yet. Today has room for ${left === 1 ? 'it' : 'all of them'}.` : `${count(left, 'card')} not started yet. Up to ${count(perDay, 'new card')} a day` + (perDay > limit ? `, raised from your limit of ${limit} so all can be started in time.` : ', your usual limit.')),
    left > 0 && days < REVIEW_DAYS && h('p', { className: 'dim' }, 'The exam is less than a week away, so there is no free week for review before it.'),
    late > 0 && h('p', { className: 'warn' }, `${count(late, 'card')} cannot be started in time, because related cards are kept on different days.`));
}

// ---- Flashcards ----
const wait = n => n === 0 ? 'today' : n < 30 ? count(n, 'day') : n < 365 ? count(Math.round(n / 30.4), 'month') : count(+(n / 365).toFixed(1), 'year');
// How long until a card comes back, or that it is done until the exam is over.
const backIn = (s, c, n) => { const exam = s.rules.get(c.item.deck)?.exam; return exam > s.day && addDays(s.day, n) >= exam ? 'after exam' : wait(n); };
const words = f => f?.text || (f?.sound ? '(sound)' : '');

// The question, and the answer that is shown under it. A passage fills in its own blank instead.
function faces({ item, card }, layouts, open) {
  if (card.blank) return [h('p', { className: 'face' }, item.fields.passage.parts.map(p => p.blank !== card.blank ? p.text : open ? h('mark', {}, p.text) : h('span', { className: 'gap', role: 'img', 'aria-label': 'blank' }))), null];
  const layout = BUILT_IN[item.layout] || layouts.get(item.layout), name = id => layout.fields.find(f => f.id === id)?.name;
  const side = (ids, cls) => h('div', { className: cls }, ids.map(id => [ids.length > 1 && h('p', { className: 'dim' }, name(id)), item.fields[id]?.image && picture(item.fields[id].image), words(item.fields[id]) && h('p', { className: 'face' + (words(item.fields[id]).length < 60 ? ' short' : '') }, words(item.fields[id]))]));
  return [side(card.front, 'front'), open ? side(card.back, 'reply') : null];
}
// A typed answer is shown in words below, so here only what those leave out.
const backPictures = ({ item, card }) => (card.back || []).map(id => item.fields[id]?.image).filter(Boolean).map(id => picture(id));
const extras = ({ item }) => {
  const from = [item.source?.title, item.source?.place && (item.source.kind === 'book' && /^\d/.test(item.source.place) ? 'p. ' : '') + item.source.place].filter(Boolean).join(' · ');
  return item.example || item.notes || from ? h('div', { className: 'extra' }, item.example && h('p', {}, item.example), item.notes && h('p', {}, item.notes), from && h('p', { className: 'dim' }, from)) : null;
};

let session = null;
// Extra practice of chosen cards: "<card>+<card>@<where to go back to>". It never changes when a card comes back.
export const practice = (cards, from) => go('/practice/' + encodeURIComponent(`${cards.join('+')}@${from}`));
async function chosen(ids) {
  const [items, layouts, progress] = await Promise.all([S.all('item'), S.layouts(), S.progress()]), byId = new Map(items.map(i => [i.id, i]));
  return { day: studyDay(), rules: new Map(), layouts, items, queue: ids.map(id => { const item = byId.get(id.split('/')[0]), card = item && cardsOf(item, layoutOf(item, layouts)).find(c => c.id === id); return card && { id, item, card, state: stateOf(progress.get(id)) }; }).filter(Boolean) };
}
export async function practiceScreen(text = '') {
  const [cards, from = 'progress'] = text.split('@'), [t, decks, way] = await Promise.all([chosen(cards.split('+')), allDecks(), S.local.get('way')]);
  const s = session = { ...t, way, kit: null, names: new Map(decks.map(d => [d.id, d.path])), done: 0, turns: 0, sorted: new Map(), open: false, busy: false, since: 0, box: h('div', { className: 'study' }), ids: 'practice', extra: true, from: '/' + from };
  draw(s); return [s.box];
}
export async function studyScreen(ids) {
  const only = ids ? ids.split('+') : null, [t, decks, way] = await Promise.all([today(only), allDecks(), S.local.get('way')]);
  const s = session = { ...t, way, kit: null, names: new Map(decks.map(d => [d.id, d.path])), ...await resume(t, ids), open: false, busy: false, since: 0, box: h('div', { className: 'study' }), ids };
  draw(s); return [s.box];
}
// How far this review is and how it went, so that a reload goes on with it. Kept on this device, for one review and one study day.
// over: it was finished. Then it only comes back to be looked at, and cards added since start a new one.
const resume = async (s, key) => { const was = await S.local.get('reviewing'); return was?.day === s.day && was.ids === (key || '') && !(was.over && s.queue.length) ? { done: was.done, turns: was.turns, sorted: new Map(was.sorted || []) } : { done: 0, turns: 0, sorted: new Map() }; };
const active = () => session && $('main').contains(session.box) ? session : null;

function draw(s) {
  const c = s.queue[0]; s.since = performance.now();
  const from = s.from || (s.ids && !s.ids.includes('+') ? '/deck/' + s.ids : '/'); // a deck's own review ends where it began
  const close = h('a', { className: 'close', href: '#' + from, 'aria-label': 'End review' }, '✕');
  if (!c) {
    if (s.done) auto(); if (!s.extra && s.sorted.size) keep(s, true);
    s.kit = null; s.box.classList.remove('typing');
    s.box.replaceChildren(close, h('div', { className: 'one' }, h('h1', {}, s.extra ? 'Practice done' : s.done ? 'Done for today' : 'Nothing to review'),
      h('p', {}, s.extra ? `You practiced ${count(s.done, 'card')}. When they come back has not changed.` : s.done ? `You reviewed ${count(s.done, 'card')}.` : 'Nothing is due here today.'), !s.extra && held(s), h('div', { className: 'row' }, button(s.extra ? 'Back' : from === '/' ? 'Back to Today' : 'Back to ' + (s.names.get(s.ids)?.split(' › ').at(-1) || 'the library'), () => go(from), true)), sortedList(s)));
    return;
  }
  // A missed card comes back, so it counts once more: "1 of 3" becomes "2 of 4".
  const total = s.turns + s.queue.length, answer = s.way === 'type' ? answerTo(c, s.layouts) : null;
  if (s.asking) return drawAsk(s, close, total);
  if (answer) return drawTyped(s, c, answer, close, total);
  s.kit = null; s.box.classList.remove('typing');
  const [front, back] = faces(c, s.layouts, s.open), w = waitsWith(s.rules.get(c.item.deck)?.exam, c.id, c.state, s.day);
  const flash = h('div', { className: 'flash' + (touch() ? ' loose' : ''), 'aria-live': 'polite', onclick: s.open ? null : () => flip(s) }, front, hintPart(s, c), back, s.open && extras(c));
  s.box.replaceChildren(h('div', { className: 'top' }, ...barOf(s, c, close, total)), sortedRow(s),
    touch() ? swipeable(flash, s.open && Object.fromEntries(Object.entries(ways(s)).map(([k, x]) => [k, x[1]])), (to, gone) => s.queue[0] === c && mark(s, ways(s)[to][0], gone)) : flash,
    s.open && touch() ? h('div', { className: 'foot' }, s.extra && h('p', { className: 'dim' }, 'Extra practice. It does not change when this card comes back.'), s.hinted === c.id && !s.extra && h('p', { className: 'dim' }, HINTED), sides(s, c, w))
      : s.open && s.extra ? h('div', { className: 'foot' }, h('p', { className: 'dim' }, 'Extra practice. It does not change when this card comes back.'), h('div', { className: 'grades two' }, [[1, 'Missed it'], [3, 'Got it']].map(([g, label]) => h('button', { type: 'button', className: 'g' + g, onclick: act(() => grade(s, g)) }, h('strong', {}, label)))))
      : s.open ? h('div', { className: 'foot' }, h('p', { className: 'dim' }, s.hinted === c.id ? HINTED : w[2] === w[4] ? `The last three all come back ${backIn(s, c, w[2]) === 'after exam' ? 'after the exam' : 'in ' + wait(w[2])}. Your choice still shapes the waits after that.` : 'How well did you know it?'), h('div', { className: 'grades' + (s.hinted === c.id ? ' two' : '') }, GRADES.filter(([g]) => g < 3 || s.hinted !== c.id).map(([g, label]) => h('button', { type: 'button', className: 'g' + g, onclick: act(() => grade(s, g)) }, h('strong', {}, label), h('span', {}, backIn(s, c, w[g]))))))
      : h('div', { className: 'foot' }, h('p', { className: 'dim' }, 'Think of the answer first.'), touch() ? h('button', { type: 'button', className: 'main', onclick: () => flip(s) }, 'Show answer') : button('Show answer', () => flip(s), true)));
}
// ---- The owner's own hint ----
const HINTED = 'With your hint, right counts as a guess.';
// Under the question: a button, and after a tap the hint itself. s.hinted: the card it was opened for.
const hintPart = (s, c) => !c.item.hint ? null : s.hinted === c.id ? h('p', { className: 'hint' }, c.item.hint) : s.open ? null : h('button', { type: 'button', className: 'hinter', onclick: e => {
  e.stopPropagation(); if (s.open || s.busy || !settled(s)) return;
  s.hinted = c.id; e.currentTarget.replaceWith(hintPart(s, c)); s.kit?.input.focus();
} }, 'Show my hint');
const HINT_AFTER = 3; // days on which a card was missed
// Asks once for each item. Skipping is kept too, as an empty hint, so no device asks again.
async function askFor(c, log) {
  if (missedDays(log) < HINT_AFTER) return null;
  const now = await S.find('item', c.item.id); return now && now.hint === undefined ? c : null;
}
function drawAsk(s, close, total) {
  const c = s.asking, text = h('textarea', { rows: 2, maxLength: 1000, onfocus: () => $('toast').replaceChildren() }); // Undo steps aside for writing
  const put = async hint => {
    if (s.busy) return; s.busy = true;
    try { await S.save([{ type: 'item', ref: c.item.id, set: { hint } }]); } finally { s.busy = false; }
    for (const x of [c, ...s.queue]) if (x.item.id === c.item.id) x.item.hint = hint;
    leave.dirty = s.asking = null; if (active() === s) draw(s);
  };
  s.kit = null; s.box.classList.remove('typing'); leave.dirty = () => active() === s && s.asking === c && !!text.value.trim();
  s.box.replaceChildren(h('div', { className: 'top' }, ...barOf(s, c, close, total).slice(0, 2)), sortedRow(s),
    h('div', { className: 'flash ask' }, h('h1', {}, 'This one is tricky'), ...faces(c, s.layouts, true).filter(Boolean), h('label', {}, 'A line to remember it by', text),
    // Right under the box, so that a phone's keyboard does not hide them.
    h('div', { className: 'asked' }, button('Skip', () => put('')), button('Save hint', () => { if (!text.value.trim()) throw new Error('Write a line first, or choose Skip'); return put(text.value.trim()); }, true)),
    h('p', { className: 'dim' }, 'Next time it waits under the card until you ask for it. You can change it in Edit card.')));
}

// On a touch screen a card is pushed aside: left for not known, right for known, up for a lucky guess. The line under it says so, and can be tapped instead.
const touch = () => matchMedia('(pointer: coarse)').matches;
const SIDES = s => s.hinted && s.hinted === s.queue[0]?.id && !s.extra ? [[1, 'Didn\u2019t know'], [2, 'Guessed it']] : s.extra ? [[1, 'Missed it'], [3, 'Got it']] : [[1, 'Didn\u2019t know'], [2, 'Guessed it'], [3, 'Knew it']];
// What each way means: [grade, words]. Up is a lucky guess. Extra practice has none.
const ways = s => ({ left: SIDES(s)[0], right: SIDES(s).at(-1), ...(!s.extra && { up: SIDES(s)[1] }) });
const sides = (s, c, w) => h('div', { className: 'sides' }, SIDES(s).map(([g, label], i, all) => { const back = !s.extra && backIn(s, c, w[g]);
  return h('button', { type: 'button', 'aria-label': label + (back ? ', ' + back : ''), onclick: act(() => mark(s, g)) }, h('strong', {}, g === 1 ? '\u2190 ' : i && i < all.length - 1 ? '\u2191 ' : '', label, i === all.length - 1 && ' \u2192'), back && h('span', {}, back)); }));
// An answer given on a touch screen, with a way back. It is saved at once. Undo adds a change that says it should not count.
async function mark(s, g, gone) {
  if (!s.open || s.busy) return false;
  if (!SIDES(s).some(x => x[0] === g)) g = SIDES(s).at(-1)[0]; // a key, after the hint was opened
  const c = s.queue[0], was = { queue: [...s.queue], done: s.done, turns: s.turns, sorted: new Map(s.sorted), hinted: s.hinted, asking: null }, said = SIDES(s).find(x => x[0] === g)[1].toLowerCase(), day = s.day, ms = performance.now() - s.began, e = await grade(s, g, gone);
  if (!e) return false;
  const undo = async () => {
    if (s.busy) return offer();
    s.busy = true;
    try { await S.undoReview(c.id, e.id); } catch (err) { console.error(err); toast(`Not undone. ${err.message}`, undo); return; } finally { s.busy = false; }
    if (active() !== s) return;
    if (!s.extra && studyDay() !== day) return fresh(s);
    if (s.asking) leave.dirty = null;
    Object.assign(s, was, { open: true, check: null }); if (!s.extra) keep(s);
    draw(s); s.began = performance.now() - ms;
  }, offer = () => toast('Last card: ' + said, undo, 8000);
  offer(); return true;
}
const keep = (s, over = false) => S.local.set('reviewing', { day: s.day, ids: s.ids || '', done: s.done, turns: s.turns, sorted: [...s.sorted], over }).catch(e => console.error(e));
const barOf = (s, c, close, total) => [close, h('div', {}, h('progress', { max: total, value: s.turns, 'aria-label': 'Progress' }), h('p', { className: 'dim' }, `${s.turns + 1} of ${total} · ${s.names.get(c.item.deck) || ''}`)), !s.ids && menu(s, c)];
// In the daily mix, a card can be left out of it until the owner puts it back. Its own deck's review still has it.
const menu = (s, c) => h('details', { className: 'menu' }, h('summary', { 'aria-label': 'More for this card' }, '⋯'), button('Leave out of the mix', async () => {
  if (s.busy) return; s.busy = true;
  try { await S.save([{ type: 'card', ref: c.id, set: { mixOut: true } }]); s.queue = s.queue.filter(x => x.id !== c.id); s.open = false; draw(s); } finally { s.busy = false; }
  toast('Left out of the daily mix.', async () => { await S.save([{ type: 'card', ref: c.id, set: { mixOut: false } }]); if (active() === s && !s.open) { s.queue.unshift(c); draw(s); } toast('Back in the mix.'); });
}));

// ---- Typing the answer ----
const marked = list => list.map(([t, off]) => off ? h('u', {}, t) : t);
const HEAD = { right: 'Right', almost: 'Almost: check the accent', wrong: 'Not quite', shown: 'The answer' };
// The same box stays on the page from card to card, so that a phone can keep its keyboard ready.
function kitFor(s) {
  const input = h('input', { type: 'text', maxLength: 200, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: false, enterKeyHint: 'done', 'data-first': '' }), label = h('span', {});
  const kit = s.kit = { input, label, top: h('div', { className: 'top' }), sorted: h('div', {}), flash: h('div', { className: 'flash' }), result: h('div', { 'aria-live': 'polite' }), foot: h('div', { className: 'foot' }) };
  s.box.classList.add('typing');
  s.box.replaceChildren(kit.top, kit.sorted, kit.flash, h('form', { onsubmit: e => { e.preventDefault(); act(() => submit(s))({ currentTarget: null }); } }, h('label', {}, label, input)), kit.result, kit.foot);
  return kit;
}
function drawTyped(s, c, answer, close, total) {
  const k = s.kit || kitFor(s), r = s.check;
  k.top.replaceChildren(...barOf(s, c, close, total).filter(Boolean)); k.sorted.replaceChildren(sortedRow(s));
  k.flash.replaceChildren(...[faces(c, s.layouts, s.open)[0], hintPart(s, c), ...(s.open ? backPictures(c) : []), s.open && extras(c)].filter(Boolean));
  k.label.textContent = c.card.blank ? 'What is missing?' : 'Your answer'; k.input.readOnly = s.open;
  if (!s.open) {
    s.answer = answer; k.input.value = ''; k.result.replaceChildren();
    k.foot.replaceChildren(button('Check', () => submit(s), true), button('I don\u2019t know', () => showTyped(s, { result: 'shown', right: [[answer, false]] })));
    k.input.focus(); return;
  }
  const w = waitsWith(s.rules.get(c.item.deck)?.exam, c.id, c.state, s.day), hinted = s.hinted === c.id && !s.extra, best = hinted ? 2 : 3, g = { right: best, almost: 2, wrong: 1, shown: 1 }[r.result], row = (label, list) => h('div', {}, h('span', { className: 'dim' }, label), h('span', { className: 'typed' }, marked(list)));
  const guess = g === 3 && !s.extra, next = button('Continue', () => gradeTyped(s, g), true);
  k.result.replaceChildren(h('div', { className: 'check ' + r.result }, h('strong', {}, HEAD[r.result] + (r.result === 'right' && r.off ? `. Check the ${r.off}` : '')),
    r.you && (r.result !== 'right' || r.off) && row('You', r.you), row('Answer', r.right)));
  const back = g => w[g] === 0 ? 'later today' : backIn(s, c, w[g]) === 'after exam' ? 'after the exam' : `in ${wait(w[g])}`;
  k.foot.replaceChildren(h('p', { className: 'dim' }, s.extra ? 'Extra practice. It does not change when this card comes back.' : `Comes back ${back(g)}.` + (r.result === 'right' && hinted ? ' ' + HINTED : g < best && r.you ? ` If counted as right, ${back(best)}.` : guess ? ` If you guessed, ${back(2)}.` : '')), next, ...(guess ? [button('I guessed', () => gradeTyped(s, 2))] : []), ...(g < best && r.you ? [button('Count it as right', () => gradeTyped(s, 3))] : []));
  next.focus();
}
function submit(s) {
  if (s.open || s.busy || !settled(s)) return;
  if (!s.kit.input.value.trim()) throw new Error('Type an answer, or choose "I don\u2019t know"');
  showTyped(s, { ...check(s.kit.input.value, s.answer), said: s.kit.input.value.trim().slice(0, 200) });
}
function showTyped(s, result) { if (s.open || s.busy || !settled(s)) return; const began = s.since; s.open = true; s.check = result; draw(s); s.began = began; }
async function gradeTyped(s, g) {
  if (!s.open || s.busy || !settled(s)) return;
  // A phone opens its keyboard only during the tap itself, so the box is made ready before saving.
  const { input } = s.kit, was = input.value, next = s.queue[1] || (g === 1 ? s.queue[0] : null);
  if (next && answerTo(next, s.layouts)) { input.readOnly = false; input.value = ''; input.focus(); }
  try { await grade(s, g); } catch (e) { if (s.open) { input.value = was; input.readOnly = true; } throw e; }
}
// A tap meant for the last card must not land on the next one.
const settled = s => performance.now() - s.since > 200;
function flip(s) { if (s.open || s.busy || s.asking || !s.queue.length || !settled(s)) return; const began = s.since; s.open = true; draw(s); s.began = began; }
// gone: on a touch screen, settles when the card has left the screen. Returns the saved review.
async function grade(s, g, gone) {
  if (!s.open || s.busy || !settled(s)) return;
  s.busy = true; $('toast').replaceChildren();
  try {
    const c = s.queue[0];
    // What was typed is kept when it was not right, so the card's own page can show what it gets mixed up with.
    const said = s.kit && g < 3 && s.check.result !== 'right' ? s.check.said : undefined;
    const almost = !!s.kit && g === 2 && s.check.result === 'almost';
    // A right answer after opening the hint is a guess.
    if (s.hinted === c.id && !s.extra && g > 2) g = 2;
    const [saved] = await S.review(c.id, g, s.extra ? (s.kit ? 'practice-type' : 'practice') : s.kit ? 'type' : 'flashcards', Math.min(Math.round(performance.now() - s.began), 864e5), said);
    s.queue.shift(); sort(s, c.id, g, almost);
    // A missed card comes back about ten cards later, or at the end. The new state is read back from storage.
    if (g === 1) s.queue.splice(10, 0, { ...c, state: await S.stateOf(c.id) }); else s.done++;
    if (g === 1) s.asking = await askFor(c, await S.logOf(c.id));
    s.turns++; if (!s.extra) await keep(s);
    await gone; s.open = false; s.hinted = null;
    if (studyDay() !== s.day) await fresh(s); else draw(s);
    return saved;
  } finally { s.busy = false; }
}
// It is past 4 a.m.: a new study day, with its own cards.
async function fresh(s) { if (s.extra) { s.day = studyDay(); return draw(s); } Object.assign(s, await today(s.ids ? s.ids.split('+') : null), { open: false, done: 0, turns: 0, sorted: new Map() }); draw(s); }
document.addEventListener('visibilitychange', () => { const s = active(); if (s && !document.hidden && !s.open && !s.busy && !s.asking && studyDay() !== s.day) fresh(s); });

addEventListener('keydown', e => {
  const s = active();
  // While typing, keys belong to the box and its buttons. Holding Enter must not skip past the result.
  if (s?.kit) { if (e.repeat && e.key === 'Enter') e.preventDefault(); return; }
  if (s?.asking || e.target.closest?.('.menu, .hinter')) return;
  if (!s || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ') { e.preventDefault(); flip(s); }
  else if (s.open && (touch() ? /^[1-3]$/ : /^[1-4]$/).test(e.key)) act(() => (touch() ? mark : grade)(s, s.extra && e.key !== '1' ? 3 : Number(e.key)))({ currentTarget: null });
});
