// When a card is next due, worked out from its reviews with FSRS-6, a published and tested method
// (https://github.com/open-spaced-repetition). Checked against the reference library in tests/study.js.
// Nothing here is stored: the same reviews give the same answer on every device.

// The standard starting values, fitted by the FSRS project to many people's reviews.
const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
const FACTOR = 0.9 ** (-1 / W[20]) - 1, MAX = 36500;
const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;
export const GRADES = [[AGAIN, 'Again'], [HARD, 'Guessed it'], [GOOD, 'Good'], [EASY, 'Easy']];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

const number = day => Date.parse(day) / 864e5; // calendar days, so clock changes do not matter
export const daysBetween = (a, b) => number(b) - number(a);
export const addDays = (day, n) => new Date((number(day) + n) * 864e5).toISOString().slice(0, 10);

// How likely it is to be remembered after some days. "s" (stability) is the days until that drops to 90%.
export const recall = (s, days) => (1 + FACTOR * days / s) ** -W[20];
const firstDifficulty = g => W[4] - Math.exp((g - 1) * W[5]) + 1;

// Memory after a review: s (stability) and d (difficulty, 1 to 10). "m" is null for a new card.
export function remember(m, days, g) {
  if (!m) return { s: W[g - 1], d: clamp(firstDifficulty(g), 1, 10) };
  const { s, d } = m, r = recall(s, days); let next;
  if (days === 0) { const k = s ** -W[19] * Math.exp(W[17] * (g - 3 + W[18])); next = s * (g >= HARD ? Math.max(k, 1) : k); }
  else if (g === AGAIN) next = Math.min(W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp((1 - r) * W[14]), s / Math.exp(W[17] * W[18]));
  else next = s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp((1 - r) * W[10]) - 1) * (g === HARD ? W[15] : 1) * (g === EASY ? W[16] : 1));
  const moved = d - W[6] * (g - 3) * (10 - d) / 9;
  return { s: clamp(next, 0.001, MAX), d: clamp(W[7] * firstDifficulty(EASY) + (1 - W[7]) * moved, 1, 10) };
}
// Days until the next review for each grade: { 1: 0, 2: …, 3: …, 4: … }.
// "Again" is 0: the card comes back the same day, until it is remembered.
export function intervals(m, days) {
  const n = g => clamp(Math.round(remember(m, days, g).s), 1, MAX);
  let hard = n(HARD), good = n(GOOD), easy = n(EASY);
  // A better grade never means a shorter or equal wait. Not for a card missed earlier the same day.
  if (!m || days > 0) { hard = Math.min(hard, good); good = Math.max(good, hard + 1); easy = Math.max(easy, good + 1); }
  return { 1: 0, 2: hard, 3: good, 4: easy };
}

// Which kinds of study move the schedule. The others are stored too, but do not count here.
const COUNTS = new Set(['flashcards', 'type']);
// log: a card's reviews, oldest first: [time, device, id, day, grade, mode, ms].
// Returns null for a card that has not been studied yet.
// each: called after every review that counts, with the study day and how long the memory then lasts.
export function stateOf(log = [], each) {
  let m = null, day = null, due = null, first = null, less = [];
  for (const [, , , on, g, mode] of log) {
    if (!COUNTS.has(mode)) continue;
    const days = day ? Math.max(0, daysBetween(day, on)) : 0, all = intervals(m, days), wait = all[g];
    m = remember(m, days, g); day = !day || on > day ? on : day; first ||= on; due = addDays(day, wait); each?.(day, m.s); less = [HARD, GOOD].filter(x => x < g).map(x => all[x]);
  }
  return m && { ...m, day, due, first, less: less.map(n => addDays(day, n)) };
}
const lower = (on, g) => [HARD, GOOD].filter(x => x < g).map(x => on[x]);
export const waits = (state, today) => intervals(state, state ? Math.max(0, daysBetween(state.day, today)) : 0);

// ---- Before an exam ----
// The same card and day always give the same number, so every device picks the same day.
const pickOf = text => { let n = 2166136261; for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619); n ^= n >>> 15; n = Math.imul(n, 2246822507); return (n ^ n >>> 13) >>> 0; };
// When a card comes back, given its deck's exam. A review that would fall on the exam day or later is brought
// forward into the last week before it, spread evenly so they do not pile up. Nothing is stored: without the
// exam, or once it has passed, the card's own schedule counts again. One such last look is enough: a card already
// reviewed in that week is done until after the exam, unless that was the day it was learned. Asking for another
// review after every review would bring nearly all cards back on the last day.
// less: when lower grades would have brought it back. A better grade never brings a card back sooner than those.
export function dueWith(exam, id, { day, due, first, less = [] }, today = day) {
  if (!exam || exam <= today || due < exam) return due;
  const left = daysBetween(day, exam) - 1; if (left < 1 || (left < 7 && first < day)) return due;
  // At least half the remaining time passes first, so a card does not come back day after day.
  let at = addDays(day, Math.max(Math.ceil(left / 2), left - 6)); if (at < today) at = today;
  while (daysBetween(at, exam) > 1 && pickOf(id + at) % daysBetween(at, exam)) at = addDays(at, 1);
  return less.reduce((a, d) => d < exam && d > a ? d : a, at);
}
// The wait each grade would give, with the exam taken into account.
export function waitsWith(exam, id, state, today) {
  const w = waits(state, today), on = { 2: addDays(today, w[2]), 3: addDays(today, w[3]), 4: addDays(today, w[4]) };
  for (const g of [HARD, GOOD, EASY]) w[g] = daysBetween(today, dueWith(exam, id, { first: state?.first || today, day: today, due: on[g], less: lower(on, g) }));
  return w;
}
