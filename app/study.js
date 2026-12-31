// The Today screen and flashcards.
import * as S from './store.js';
import { studyDay } from './format.js';
import { BUILT_IN } from './cards.js';
import { plan, minutes, rulesFor } from './plan.js';
import { GRADES, waits } from './schedule.js';
import { $, h, act, button, section, count, go } from './ui.js';
import { allDecks, deckTile, finishTile, unfinishedCount } from './decks.js';

export async function today(only = null) {
  const [items, layouts, progress, cards, decks] = await Promise.all([S.all('item'), S.layouts(), S.progress(), S.all('card'), S.all('deck')]);
  const day = studyDay(), rules = new Map(decks.map(d => [d.id, rulesFor(d)])), paused = new Map(cards.filter(c => c.paused).map(c => [c.id, c.paused]));
  return { ...plan({ items, layouts, progress, paused, today: day, rules, only: only && new Set(only) }), day, items, layouts, progress };
}
// Says why cards are being held back, so nothing seems to be missing.
export function held({ capped, related }) {
  const why = [capped && `${count(capped, 'new card')} for later days, because of the daily limit`, related && `${count(related, 'card')} kept for another day, because a related card comes first`].filter(Boolean);
  return why.length ? h('p', { className: 'dim' }, why.join('. ') + '.') : null;
}

const longDay = day => new Date(day + 'T12:00').toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
// What an exam date does to this deck today.
export function examNote(deck, exam) {
  if (!deck.examDate) return null;
  const on = longDay(deck.examDate);
  if (!exam) return h('p', { className: 'dim' }, deck.examDate < studyDay() ? `The exam was on ${on}. New cards follow the deck's own limit again.` : deck.examDate === studyDay() ? 'The exam is today.' : `Exam on ${on}. New cards are switched off, because this deck's limit is 0.`);
  const { days, left, perDay, limit, late } = exam;
  return h('div', { className: 'exam' }, h('p', {}, `Exam on ${on}, ${days === 1 ? 'tomorrow' : `in ${count(days, 'day')}`}.`),
    h('p', { className: 'dim' }, !left ? 'Every card has been started.' : `${count(left, 'card')} not started yet. Up to ${count(perDay, 'new card')} a day` + (perDay > limit ? `, raised from your limit of ${limit} so all can be started in time.` : ', your usual limit.')),
    late > 0 && h('p', { className: 'warn' }, `${count(late, 'card')} cannot be started in time, because related cards are kept on different days.`));
}

export async function todayScreen() {
  const [decks, t] = await Promise.all([allDecks(), today()]), n = t.queue.length;
  const here = new Map(); for (const c of t.queue) here.set(c.item.deck, (here.get(c.item.deck) || 0) + 1);
  const figure = (n, label) => h('div', {}, h('strong', {}, n), h('span', { className: 'dim' }, label));
  const chosen = new Set(), some = button('Review these', () => go('/study/' + [...chosen].join('+')), true); some.disabled = true;
  return [h('div', { className: 'one' },
    h('div', { className: 'head' }, h('div', {}, h('p', { className: 'dim' }, new Date(t.day + 'T12:00').toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })), h('h1', {}, 'Today')), button('Settings', () => go('/settings'))),
    !decks.length ? section('', h('p', {}, 'Make a deck to begin.'), button('New deck', () => go('/deck-new'), true))
      : section('', n ? [h('div', { className: 'figures' }, figure(t.due.toLocaleString(), 'due'), figure(t.fresh.toLocaleString(), 'new'), figure('~' + minutes(t.progress, n), 'minutes')),
        button('Start review', () => go('/study'), true), h('p', { className: 'dim' }, 'Mixes all decks. Each deck has its own limit for new cards.'),
        decks.filter(d => t.exams.get(d.id)?.left && t.exams.get(d.id).perDay > t.exams.get(d.id).limit).map(d => h('p', { className: 'dim' }, `${d.name}: up to ${count(t.exams.get(d.id).perDay, 'new card')} a day, for the exam on ${longDay(d.examDate)}.`))]
        : h('p', {}, t.progress.size ? 'Nothing left to review today.' : 'No cards to study yet.'), held(t)),
    decks.length > 1 && n > 0 && h('details', {}, h('summary', {}, 'Mix only some decks'), h('div', { className: 'pills', role: 'group', 'aria-label': 'Decks to mix' }, decks.map(d => h('button', { type: 'button', 'aria-pressed': 'false', onclick: e => {
      if (!chosen.delete(d.id)) chosen.add(d.id); e.currentTarget.setAttribute('aria-pressed', String(chosen.has(d.id))); some.disabled = !chosen.size;
    } }, d.name))), some),
    finishTile(unfinishedCount(t.items, t.layouts)),
    decks.length > 0 && h('h2', { className: 'dim' }, 'Decks'), decks.map(d => deckTile(d, here.get(d.id) ? `${here.get(d.id)} today` : '')))];
}

// ---- Flashcards ----
const wait = n => n === 0 ? 'today' : n < 30 ? count(n, 'day') : n < 365 ? count(Math.round(n / 30.4), 'month') : count(+(n / 365).toFixed(1), 'year');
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
  const only = ids ? ids.split('+') : null, [t, decks] = await Promise.all([today(only), allDecks()]);
  const s = session = { ...t, names: new Map(decks.map(d => [d.id, d.name])), done: 0, open: false, busy: false, since: 0, box: h('div', { className: 'study' }), ids };
  draw(s); return [s.box];
}
const active = () => session && $('main').contains(session.box) ? session : null;

function draw(s) {
  const c = s.queue[0]; s.since = performance.now();
  const close = h('a', { className: 'close', href: '#/', 'aria-label': 'End review' }, '✕');
  if (!c) {
    s.box.replaceChildren(close, h('div', { className: 'one' }, h('h1', {}, s.done ? 'Done for today' : 'Nothing to review'),
      h('p', {}, s.done ? `You reviewed ${count(s.done, 'card')}.` : 'Nothing is due here today.'), held(s), h('div', { className: 'row' }, button('Back to Today', () => go('/'), true))));
    return;
  }
  const total = s.done + s.queue.length, [front, back] = faces(c, s.layouts, s.open), w = waits(c.state, s.day);
  const bar = h('progress', { max: total, value: s.done, 'aria-label': 'Progress' });
  s.box.replaceChildren(h('div', { className: 'top' }, close, h('div', {}, bar, h('p', { className: 'dim' }, `${s.done + 1} of ${total} · ${s.names.get(c.item.deck) || ''}`))),
    h('div', { className: 'flash', 'aria-live': 'polite', onclick: s.open ? null : () => flip(s) }, front, back, s.open && extras(c)),
    s.open ? h('div', { className: 'foot' }, h('p', { className: 'dim' }, 'How well did you know it?'), h('div', { className: 'grades' }, GRADES.map(([g, label]) => h('button', { type: 'button', className: 'g' + g, onclick: act(() => grade(s, g)) }, h('strong', {}, label), h('span', {}, wait(w[g]))))))
      : h('div', { className: 'foot' }, h('p', { className: 'dim' }, 'Think of the answer first.'), button('Show answer', () => flip(s), true)));
}
// A tap meant for the last card must not land on the next one.
const settled = s => performance.now() - s.since > 200;
function flip(s) { if (s.open || s.busy || !s.queue.length || !settled(s)) return; const began = s.since; s.open = true; draw(s); s.began = began; }
async function grade(s, g) {
  if (!s.open || s.busy || !settled(s)) return;
  s.busy = true;
  try {
    const c = s.queue[0];
    await S.review(c.id, g, 'flashcards', Math.min(Math.round(performance.now() - s.began), 864e5));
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
  const s = active(); if (!s || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ') { e.preventDefault(); flip(s); }
  else if (s.open && /^[1-4]$/.test(e.key)) act(() => grade(s, Number(e.key)))({ currentTarget: null });
});
