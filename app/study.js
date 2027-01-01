// The Today screen and flashcards.
import * as S from './store.js';
import { studyDay } from './format.js';
import { BUILT_IN } from './cards.js';
import { ups, within } from './tree.js';
import { plan, minutes, rulesFor, together, REVIEW_DAYS } from './plan.js';
import { check, answerTo } from './typing.js';
import { auto, warning } from './sync.js';
import { GRADES, waitsWith, addDays } from './schedule.js';
import { $, h, act, button, section, count, pills, go } from './ui.js';
import { allDecks, deckTile, totals, finishTile, unfinishedCount } from './decks.js';

// only: ids of decks to study, with everything inside them.
export async function today(only = null) {
  const [items, layouts, progress, cards, decks] = await Promise.all([S.all('item'), S.layouts(), S.progress(), S.all('card'), S.all('deck')]);
  const day = studyDay(), rules = new Map(decks.map(d => [d.id, rulesFor(d)])), paused = new Map(cards.filter(c => c.paused).map(c => [c.id, c.paused]));
  return { ...plan({ items, layouts, progress, paused, today: day, rules, only: only && within(ups(decks), only) }), rules, day, items, layouts, progress };
}
// Says why cards are being held back, so nothing seems to be missing.
export function held({ capped, related }) {
  const why = [capped && `${count(capped, 'new card')} for later days, because of the daily limit`, related && `${count(related, 'card')} kept for another day, because a related card comes first`].filter(Boolean);
  return why.length ? h('p', { className: 'dim' }, why.join('. ') + '.') : null;
}

const longDay = day => new Date(day + 'T12:00').toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
// Exams close together: what their decks come to, with a warning when that is far above the owner's own limits.
function examsTogether(exams, names) {
  return together(exams).map(g => h('div', { className: 'exam' + (g.high ? ' high' : '') },
    h('p', {}, `${count(g.decks.length, 'exam')} ${g.from === g.to ? `on ${longDay(g.from)}` : `from ${longDay(g.from)} to ${longDay(g.to)}`}. Together: up to ${count(g.perDay, 'new card')} a day.`),
    h('p', { className: 'dim' }, g.decks.map(id => `${names.get(id)} ${exams.get(id).share}`).join(' · ')),
    g.high && h('p', { className: 'warn' }, `That is unusually high. These decks' own limits add up to ${g.usual}. Expect more reviews than usual on the days after, too.`)));
}
// How to answer: flip the card, or type. Remembered on this device.
export async function wayPicker() {
  const way = await S.local.get('way') || 'flip', hint = h('p', { className: 'dim', hidden: way !== 'type' }, 'Long answers still come as flashcards.');
  return h('div', { className: 'way' }, pills('How to answer', [['flip', 'Flashcards'], ['type', 'Type the answer']], way, v => { hint.hidden = v !== 'type'; return S.local.set('way', v); }), hint);
}
// What an exam date does to this deck today. cards: how many it holds.
export function examNote(deck, exam, cards) {
  if (!deck.examDate) return null;
  const on = longDay(deck.examDate);
  if (!exam) return h('p', { className: 'dim' }, deck.examDate < studyDay() ? `The exam was on ${on}. New cards follow the deck's own limit again.` : deck.examDate === studyDay() ? 'The exam is today.' : `Exam on ${on}. New cards are switched off, because this deck's limit is 0.`);
  const { days, left, perDay, limit, late, room } = exam;
  return h('div', { className: 'exam' }, h('p', {}, `Exam on ${on}, ${days === 1 ? 'tomorrow' : `in ${count(days, 'day')}`}.`),
    h('p', { className: 'dim' }, !cards ? 'No cards in it to study yet.' : !left ? 'Every card has been started.' : left <= room ? `${count(left, 'card')} not started yet. Today has room for ${left === 1 ? 'it' : 'all of them'}.` : `${count(left, 'card')} not started yet. Up to ${count(perDay, 'new card')} a day` + (perDay > limit ? `, raised from your limit of ${limit} so all can be started in time.` : ', your usual limit.')),
    left > 0 && days < REVIEW_DAYS && h('p', { className: 'dim' }, 'The exam is less than a week away, so there is no free week for review before it.'),
    late > 0 && h('p', { className: 'warn' }, `${count(late, 'card')} cannot be started in time, because related cards are kept on different days.`));
}

export async function todayScreen() {
  const [decks, t, way, unsynced] = await Promise.all([allDecks(), today(), wayPicker(), warning()]), n = t.queue.length, grouped = new Set(together(t.exams).flatMap(g => g.decks));
  const tops = decks.filter(d => !d.up), here = totals(decks, t.queue.map(c => [c.item.deck, 1]));
  const figure = (n, label) => h('div', {}, h('strong', {}, n), h('span', { className: 'dim' }, label));
  const chosen = new Set(), some = button('Review these', () => go('/study/' + [...chosen].join('+')), true); some.disabled = true;
  return [h('div', { className: 'one' },
    h('div', { className: 'head' }, h('div', {}, h('p', { className: 'dim' }, new Date(t.day + 'T12:00').toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })), h('h1', {}, 'Today')), button('Settings', () => go('/settings'))),
    unsynced && h('p', { className: 'exam high warn' }, unsynced),
    !decks.length ? section('', h('p', {}, 'Make a deck to begin.'), button('New deck', () => go('/deck-new'), true))
      : section('', n ? [h('div', { className: 'figures' }, figure(t.due.toLocaleString(), 'due'), figure(t.fresh.toLocaleString(), 'new'), figure('~' + minutes(t.progress, n), minutes(t.progress, n) === 1 ? 'minute' : 'minutes')),
        button('Start review', () => go('/study'), true), way, h('p', { className: 'dim' }, 'Mixes all decks. Each deck has its own limit for new cards.'),
        decks.filter(d => !grouped.has(d.id) && t.exams.get(d.id)?.left > t.exams.get(d.id)?.room && t.exams.get(d.id).perDay > t.exams.get(d.id).limit).map(d => h('p', { className: 'dim' }, `${d.path}: up to ${count(t.exams.get(d.id).perDay, 'new card')} a day, for the exam on ${longDay(d.examDate)}.`))]
        : h('p', {}, t.progress.size ? 'Nothing left to review today.' : 'No cards to study yet.'), held(t)),
    examsTogether(t.exams, new Map(decks.map(d => [d.id, d.path]))),
    decks.length > 1 && n > 0 && h('details', {}, h('summary', {}, 'Mix only some decks'), h('div', { className: 'pills', role: 'group', 'aria-label': 'Decks to mix' }, decks.map(d => h('button', { type: 'button', 'aria-pressed': 'false', onclick: e => {
      if (!chosen.delete(d.id)) chosen.add(d.id); e.currentTarget.setAttribute('aria-pressed', String(chosen.has(d.id))); some.disabled = !chosen.size;
    } }, d.path))), decks.some(d => d.up) && h('p', { className: 'dim' }, 'A deck brings along the decks inside it.'), some),
    finishTile(unfinishedCount(t.items, t.layouts)),
    decks.length > 0 && h('h2', { className: 'dim' }, 'Decks'), tops.map(d => deckTile(d, here.get(d.id) ? `${here.get(d.id)} today` : '')))];
}

// ---- Flashcards ----
const wait = n => n === 0 ? 'today' : n < 30 ? count(n, 'day') : n < 365 ? count(Math.round(n / 30.4), 'month') : count(+(n / 365).toFixed(1), 'year');
// How long until a card comes back, or that it is done until the exam is over.
const backIn = (s, c, n) => { const exam = s.rules.get(c.item.deck)?.exam; return exam > s.day && addDays(s.day, n) >= exam ? 'after exam' : wait(n); };
const words = f => f?.text || [f?.image && '(picture)', f?.sound && '(sound)'].filter(Boolean).join(' ');

// The question, and the answer that is shown under it. A passage fills in its own blank instead.
function faces({ item, card }, layouts, open) {
  if (card.blank) return [h('p', { className: 'face' }, item.fields.passage.parts.map(p => p.blank !== card.blank ? p.text : open ? h('mark', {}, p.text) : h('span', { className: 'gap', role: 'img', 'aria-label': 'blank' }))), null];
  const layout = BUILT_IN[item.layout] || layouts.get(item.layout), name = id => layout.fields.find(f => f.id === id)?.name;
  const side = (ids, cls) => h('div', { className: cls }, ids.map(id => [ids.length > 1 && h('p', { className: 'dim' }, name(id)), h('p', { className: 'face' + (words(item.fields[id]).length < 60 ? ' short' : '') }, words(item.fields[id]))]));
  return [side(card.front, 'front'), open ? side(card.back, 'reply') : null];
}
const extras = ({ item }) => {
  const from = [item.source?.title, item.source?.place && (item.source.kind === 'book' && /^\d/.test(item.source.place) ? 'p. ' : '') + item.source.place].filter(Boolean).join(' · ');
  return item.example || item.notes || from ? h('div', { className: 'extra' }, item.example && h('p', {}, item.example), item.notes && h('p', {}, item.notes), from && h('p', { className: 'dim' }, from)) : null;
};

let session = null;
export async function studyScreen(ids) {
  const only = ids ? ids.split('+') : null, [t, decks, way] = await Promise.all([today(only), allDecks(), S.local.get('way')]);
  const s = session = { ...t, way, kit: null, names: new Map(decks.map(d => [d.id, d.path])), done: 0, open: false, busy: false, since: 0, box: h('div', { className: 'study' }), ids };
  draw(s); return [s.box];
}
const active = () => session && $('main').contains(session.box) ? session : null;

function draw(s) {
  const c = s.queue[0]; s.since = performance.now();
  const from = s.ids && !s.ids.includes('+') ? '/deck/' + s.ids : '/'; // a deck's own review ends where it began
  const close = h('a', { className: 'close', href: '#' + from, 'aria-label': 'End review' }, '✕');
  if (!c) {
    if (s.done) auto();
    s.kit = null; s.box.classList.remove('typing');
    s.box.replaceChildren(close, h('div', { className: 'one' }, h('h1', {}, s.done ? 'Done for today' : 'Nothing to review'),
      h('p', {}, s.done ? `You reviewed ${count(s.done, 'card')}.` : 'Nothing is due here today.'), held(s), h('div', { className: 'row' }, button(from === '/' ? 'Back to Today' : 'Back to the deck', () => go(from), true))));
    return;
  }
  const total = s.done + s.queue.length, answer = s.way === 'type' ? answerTo(c, s.layouts) : null;
  if (answer) return drawTyped(s, c, answer, close, total);
  s.kit = null; s.box.classList.remove('typing');
  const [front, back] = faces(c, s.layouts, s.open), w = waitsWith(s.rules.get(c.item.deck)?.exam, c.id, c.state, s.day);
  s.box.replaceChildren(h('div', { className: 'top' }, ...topOf(s, c, close, total)),
    h('div', { className: 'flash', 'aria-live': 'polite', onclick: s.open ? null : () => flip(s) }, front, back, s.open && extras(c)),
    s.open ? h('div', { className: 'foot' }, h('p', { className: 'dim' }, w[2] === w[4] ? `The last three all come back ${backIn(s, c, w[2]) === 'after exam' ? 'after the exam' : 'in ' + wait(w[2])}. Your choice still shapes the waits after that.` : 'How well did you know it?'), h('div', { className: 'grades' }, GRADES.map(([g, label]) => h('button', { type: 'button', className: 'g' + g, onclick: act(() => grade(s, g)) }, h('strong', {}, label), h('span', {}, backIn(s, c, w[g]))))))
      : h('div', { className: 'foot' }, h('p', { className: 'dim' }, 'Think of the answer first.'), button('Show answer', () => flip(s), true)));
}
const topOf = (s, c, close, total) => [close, h('div', {}, h('progress', { max: total, value: s.done, 'aria-label': 'Progress' }), h('p', { className: 'dim' }, `${s.done + 1} of ${total} · ${s.names.get(c.item.deck) || ''}`))];

// ---- Typing the answer ----
const marked = list => list.map(([t, off]) => off ? h('u', {}, t) : t);
const HEAD = { right: 'Right', almost: 'Almost: check the accent', wrong: 'Not quite', shown: 'The answer' };
// The same box stays on the page from card to card, so that a phone can keep its keyboard ready.
function kitFor(s) {
  const input = h('input', { type: 'text', maxLength: 200, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: false, enterKeyHint: 'done', 'data-first': '' }), label = h('span', {});
  const kit = s.kit = { input, label, top: h('div', { className: 'top' }), flash: h('div', { className: 'flash' }), result: h('div', { 'aria-live': 'polite' }), foot: h('div', { className: 'foot' }) };
  s.box.classList.add('typing');
  s.box.replaceChildren(kit.top, kit.flash, h('form', { onsubmit: e => { e.preventDefault(); act(() => submit(s))({ currentTarget: null }); } }, h('label', {}, label, input)), kit.result, kit.foot);
  return kit;
}
function drawTyped(s, c, answer, close, total) {
  const k = s.kit || kitFor(s), r = s.check;
  k.top.replaceChildren(...topOf(s, c, close, total));
  k.flash.replaceChildren(...[faces(c, s.layouts, s.open)[0], s.open && extras(c)].filter(Boolean));
  k.label.textContent = c.card.blank ? 'What is missing?' : 'Your answer'; k.input.readOnly = s.open;
  if (!s.open) {
    s.answer = answer; k.input.value = ''; k.result.replaceChildren();
    k.foot.replaceChildren(button('Check', () => submit(s), true), button('I don\u2019t know', () => showTyped(s, { result: 'shown', right: [[answer, false]] })));
    k.input.focus(); return;
  }
  const w = waitsWith(s.rules.get(c.item.deck)?.exam, c.id, c.state, s.day), g = { right: 3, almost: 2, wrong: 1, shown: 1 }[r.result], row = (label, list) => h('div', {}, h('span', { className: 'dim' }, label), h('span', { className: 'typed' }, marked(list)));
  const next = button('Continue', () => gradeTyped(s, g), true);
  k.result.replaceChildren(h('div', { className: 'check ' + r.result }, h('strong', {}, HEAD[r.result] + (r.result === 'right' && r.off ? `. Check the ${r.off}` : '')),
    r.you && (r.result !== 'right' || r.off) && row('You', r.you), row('Answer', r.right)));
  const back = g => w[g] === 0 ? 'later today' : backIn(s, c, w[g]) === 'after exam' ? 'after the exam' : `in ${wait(w[g])}`;
  k.foot.replaceChildren(h('p', { className: 'dim' }, `Comes back ${back(g)}.` + (g < 3 && r.you ? ` If counted as right, ${back(3)}.` : '')), next, ...(g < 3 && r.you ? [button('Count it as right', () => gradeTyped(s, 3))] : []));
  next.focus();
}
function submit(s) {
  if (s.open || s.busy || !settled(s)) return;
  if (!s.kit.input.value.trim()) throw new Error('Type an answer, or choose "I don\u2019t know"');
  showTyped(s, check(s.kit.input.value, s.answer));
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
function flip(s) { if (s.open || s.busy || !s.queue.length || !settled(s)) return; const began = s.since; s.open = true; draw(s); s.began = began; }
async function grade(s, g) {
  if (!s.open || s.busy || !settled(s)) return;
  s.busy = true;
  try {
    const c = s.queue[0];
    await S.review(c.id, g, s.kit ? 'type' : 'flashcards', Math.min(Math.round(performance.now() - s.began), 864e5));
    s.queue.shift();
    // A missed card comes back about ten cards later, or at the end. The new state is read back from storage.
    if (g === 1) s.queue.splice(10, 0, { ...c, state: await S.stateOf(c.id) }); else s.done++;
    s.open = false;
    if (studyDay() !== s.day) await fresh(s); else draw(s);
  } finally { s.busy = false; }
}
// It is past 4 a.m.: a new study day, with its own cards.
async function fresh(s) { Object.assign(s, await today(s.ids ? s.ids.split('+') : null), { open: false, done: 0 }); draw(s); }
document.addEventListener('visibilitychange', () => { const s = active(); if (s && !document.hidden && !s.open && !s.busy && studyDay() !== s.day) fresh(s); });

addEventListener('keydown', e => {
  const s = active();
  // While typing, keys belong to the box and its buttons. Holding Enter must not skip past the result.
  if (s?.kit) { if (e.repeat && e.key === 'Enter') e.preventDefault(); return; }
  if (!s || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ') { e.preventDefault(); flip(s); }
  else if (s.open && /^[1-4]$/.test(e.key)) act(() => grade(s, Number(e.key)))({ currentTarget: null });
});
