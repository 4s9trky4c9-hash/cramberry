// Chooses what to study today. No screen and no storage here.
import { BUILT_IN, cardsOf } from './cards.js';
import { stateOf, recall, daysBetween, dueWith } from './schedule.js';

// ---- Each deck's rules ----
// Suggestions for a new deck's daily limit. Only the number is stored, never which one was picked.
export const PRESETS = [['Usual', 5], ['More', 10]];
export const USUAL_LIMIT = 5;
// limit: new cards a day. apart: only one blank per passage a day. exam: a day, or null.
export const rulesFor = deck => ({ limit: deck.newPerDay ?? USUAL_LIMIT, apart: deck.oneBlankADay !== false, exam: deck.examDate || null });
const USUAL = rulesFor({});

// ---- Exam dates ----
// The goal is to have started every card a week before the exam, and to use that week for review.
export const REVIEW_DAYS = 7;
// Study days left, today included. goal: to start every card a week before. last: until the day before the exam.
// Null when there is no exam ahead, or when new cards are switched off with a limit of 0.
function timeLeft({ exam, limit }, today) {
  const last = exam && limit > 0 ? daysBetween(today, exam) : 0;
  return last > 0 ? { last, goal: last - REVIEW_DAYS + 1 } : null;
}
// New cards today, for a deck that began the day with n not started. Never below the deck's own limit.
// Up to twice the limit to keep the last week free, and more only if some would miss the exam altogether.
const pace = (limit, time, n) => !time ? limit : Math.max(limit, Math.min(time.goal > 0 ? Math.ceil(n / time.goal) : n, Math.max(2 * limit, Math.ceil(n / time.last))));

function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
// Takes one from each list in turn, so a big deck does not hold up the others.
function inTurn(lists) {
  const out = [];
  for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}
// Puts the few evenly among the many.
function spread(many, few) {
  const out = [...many], gap = (many.length + few.length) / (few.length || 1);
  few.forEach((x, i) => out.splice(Math.round(i * gap + gap / 2), 0, x));
  return out;
}

// Moves cards so that two from the same entry are not close together, where there are others to put between.
function apartInQueue(list, gap = 5) {
  const left = [...list], out = [];
  while (left.length) {
    const near = new Set(out.slice(-gap).map(c => c.item.id)), i = left.findIndex(c => !near.has(c.item.id));
    out.push(...left.splice(Math.max(0, i), 1));
  }
  return out;
}

// items: newest first, as storage gives them. progress: card id -> its reviews. paused: card id -> day or "always".
// rules: deck id -> what rulesFor gives. only: ids of the decks to study, or null for all.
// Returns { queue: [{ id, item, card, state }], due, fresh, capped, related, exams }.
//   capped: new cards left for later days by a deck's daily limit
//   related: cards left for later because another card from the same entry is today's
//   exams: deck id -> { date, days, left, perDay, share, limit, late, room }, for decks with an exam ahead. room: new cards it can still give today. share: perDay, or fewer if fewer are left. late: cards that cannot start in time
export function plan({ items, layouts, progress, paused = new Map(), today, rules = new Map(), only = null, random = Math.random }) {
  const seen = new Map(), started = new Map(), deckOf = new Map(items.map(i => [i.id, i.deck]));
  for (const [id, log] of progress) {
    const state = stateOf(log); if (!state) continue;
    const item = id.split('/')[0], deck = deckOf.get(item);
    if (state.first === today) started.set(deck, (started.get(deck) || 0) + 1);
    if (state.day === today) seen.set(item, (seen.get(item) || new Set()).add(id));
  }
  const due = [], fresh = new Map(), unstarted = new Map(), late = new Map(), more = (map, deck, n) => map.set(deck, (map.get(deck) || 0) + n); let related = 0;
  for (const item of [...items].reverse()) {
    if (only && !only.has(item.deck)) continue;
    const was = seen.get(item.id), rule = rules.get(item.deck) || USUAL, time = timeLeft(rule, today); let dueHere = [], freshHere = [], began = 0;
    for (const card of cardsOf(item, BUILT_IN[item.layout] || layouts.get(item.layout))) {
      const p = paused.get(card.id); if (p === 'always' || p > today) continue;
      const state = stateOf(progress.get(card.id));
      if (state?.first === today) began++;
      if (!state) freshHere.push({ id: card.id, item, card, state });
      else if (dueWith(rule.exam, card.id, state, today) <= today) dueHere.push({ id: card.id, item, card, state, r: recall(state.s, Math.max(0, daysBetween(state.day, today))) });
    }
    more(unstarted, item.deck, freshHere.length);
    // One card per entry a day, so one side or blank does not give away another. Only a card already
    // started today may come back. Otherwise the one most at risk of being forgotten goes first.
    // A deck can allow several blanks a day; the two directions of a card always stay apart.
    const blanks = item.layout === 'cloze', left = freshHere.length + began; let instead = null;
    if (time && !blanks) more(late, item.deck, Math.max(0, left - time.last));
    if (!blanks || rule.apart) {
      const all = dueHere.length + freshHere.length;
      // Before an exam, new cards that would run out of days no longer wait for the others of their entry.
      const short = time && left > 0 && (time.goal < 3 || left >= time.goal);
      const reviews = time && blanks && new Set([...dueHere.map(c => c.id), ...(was || [])]).size >= time.last;
      if (blanks && (short || reviews)) freshHere = freshHere.slice(0, Math.max(0, Math.ceil(left / Math.max(time.goal, Math.min(3, time.last))) - began));
      else if (was) { dueHere = dueHere.filter(c => was.has(c.id)); freshHere = []; }
      else {
        const first = dueHere.sort((a, b) => a.r - b.r)[0];
        if (first && !(short && freshHere.length)) { dueHere = [first]; freshHere = []; }
        else { instead = first; dueHere = []; freshHere = freshHere.slice(0, 1); }
      }
      related += all - dueHere.length - freshHere.length;
    }
    due.push(...dueHere);
    if (freshHere.length) fresh.set(item.deck, [...(fresh.get(item.deck) || []), { cards: freshHere, left, instead }]);
  }
  // Each deck has its own limit. Entries, and then decks, take turns. Before an exam, entries with the most left go first.
  const perDay = deck => { const rule = rules.get(deck) || USUAL; return pace(rule.limit, timeLeft(rule, today), (unstarted.get(deck) || 0) + (started.get(deck) || 0)); };
  let capped = 0;
  const now = inTurn([...fresh].map(([deck, entries]) => {
    if (timeLeft(rules.get(deck) || USUAL, today)) entries.sort((a, b) => b.left - a.left);
    const waiting = inTurn(entries.map(e => e.cards.map(card => ({ card, instead: e.instead })))), room = Math.max(0, perDay(deck) - (started.get(deck) || 0));
    // A new card that must wait gives its place back to the review it had replaced.
    for (const { instead } of waiting.slice(room)) { capped++; if (instead) { due.push(instead); related--; } }
    return waiting.slice(0, room).map(w => w.card);
  }));
  const exams = new Map();
  for (const [deck, rule] of rules) {
    const time = timeLeft(rule, today); if (!time || (only && !only.has(deck))) continue;
    exams.set(deck, { date: rule.exam, days: time.last, left: unstarted.get(deck) || 0, perDay: perDay(deck), share: Math.min(perDay(deck), (unstarted.get(deck) || 0) + (started.get(deck) || 0)), limit: rule.limit, late: late.get(deck) || 0, room: Math.max(0, perDay(deck) - (started.get(deck) || 0)) });
  }
  // Most at risk first, in case the session is cut short, but mixed so decks and topics alternate.
  due.sort((a, b) => a.r - b.r); const mixed = [];
  for (let i = 0; i < due.length; i += 20) mixed.push(...shuffle(due.slice(i, i + 20), random));
  return { queue: apartInQueue(spread(mixed, now)), due: due.length, fresh: now.length, capped, related, exams };
}

// Decks whose exams are at most this many days apart are counted together.
export const CLOSE = 14;
// exams: from plan. Returns [{ decks: [ids], from, to, perDay, usual, high }] for each run of two or more exams close together.
// usual: what these decks' own limits come to. high: more than 30 new cards a day, and at least a quarter above usual.
export function together(exams) {
  const groups = [], sorted = [...exams].filter(([, e]) => e.share > 0).sort(([, a], [, b]) => a.days - b.days);
  sorted.forEach((x, i) => { if (i && x[1].days - sorted[i - 1][1].days <= CLOSE) groups.at(-1).push(x); else groups.push([x]); });
  return groups.filter(g => g.length > 1).map(g => {
    const sum = f => g.reduce((n, [, e]) => n + f(e), 0), perDay = sum(e => e.share), usual = sum(e => e.limit);
    return { decks: g.map(([id]) => id), from: g[0][1].date, to: g.at(-1)[1].date, perDay, usual, high: perDay > 30 && perDay >= usual * 1.25 };
  });
}

// About how long it takes, from the owner's own recent reviews once there are some.
export function minutes(progress, cards) {
  const times = [...progress.values()].flat().filter(r => r[6] > 0).sort((a, b) => b[0] - a[0]).slice(0, 200).map(r => Math.min(r[6], 60000));
  const each = times.length >= 20 ? times.reduce((a, b) => a + b, 0) / times.length : 12000;
  return Math.max(1, Math.round(cards * each / 60000));
}
