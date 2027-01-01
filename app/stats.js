// What the review history says: what trips the owner up, how long things are remembered, and when they study.
// Everything is worked out on the device from the reviews. No screen and no storage here.
// A review is [time, device, id, day, grade, mode, ms, what was typed]. See STORAGE.md.
import { stateOf, addDays, daysBetween } from './schedule.js';
import { count } from './ui.js';

const DAY = 3, GRADE = 4, MODE = 5, MS = 6, SAID = 7;
const WAYS = { flashcards: 'Flashcards', practice: 'Flashcards', type: 'Typing', 'practice-type': 'Typing' };
export const wayOf = mode => WAYS[mode] || 'Other';
const middle = list => { const l = [...list].sort((a, b) => a - b), n = l.length; return n ? (l[(n - 1) >> 1] + l[n >> 1]) / 2 : null; };
export const share = (n, of) => Math.round(n / of * 100);

// A card counts once a day, by its first answer: a missed card comes back until it is right, and that would hide the miss.
// from: the first day that counts. Returns [missed or not], oldest first.
export function results(log, from = '') {
  const days = new Map(); for (const r of log) if (r[DAY] >= from && !days.has(r[DAY])) days.set(r[DAY], r[GRADE] === 1);
  return [...days.values()];
}
// On how many days a card was missed at least once.
export const missedDays = log => new Set(log.filter(r => r[GRADE] === 1).map(r => r[DAY])).size;
const tally = list => ({ missed: list.filter(Boolean).length, of: list.length });
// groups: [[key, [logs]]]. The ones missed most come first. Groups with few answers say little, so they are left out.
export const missedMost = (groups, from, least = 1) => groups.map(([key, logs]) => { const list = logs.map(l => results(l, from)).flat(); return { key, ...tally(list), last: list.slice(-8) }; }).filter(g => g.missed && g.of >= least);
export const byRate = (a, b) => b.missed / b.of - a.missed / a.of || b.missed - a.missed;
export const byMisses = (a, b) => b.missed - a.missed || a.of - b.of;
export const rightShare = (logs, from) => { const t = tally(logs.map(l => results(l, from)).flat()); return t.of ? share(t.of - t.missed, t.of) : null; };

// How often the answer was right in each way of studying, best first: [{ way, right (%), of }].
export function byWay(logs, from) {
  const ways = new Map();
  for (const log of logs) for (const way of new Set(log.map(r => wayOf(r[MODE])))) ways.set(way, [...(ways.get(way) || []), ...results(log.filter(r => wayOf(r[MODE]) === way), from)]);
  return [...ways].map(([way, l]) => ({ way, of: l.length, right: l.length && share(l.filter(x => !x).length, l.length) })).filter(w => w.of).sort((a, b) => b.right - a.right);
}

// ---- Memory ----
// How long one card lasts after each review: [[day, days it lasts]].
export const memoryOf = log => { const out = []; stateOf(log, (day, s) => out.push([day, s])); return out; };
// The typical (middle) card on a day, in days. Null if nothing had been studied yet.
export const lasting = (memories, day) => middle(memories.map(m => m.findLast(([on]) => on <= day)?.[1]).filter(s => s != null));
// Up to 13 days spread evenly from the first to the last.
export function spots(from, to) { const n = daysBetween(from, to), k = Math.min(12, n); return k > 0 ? Array.from({ length: k + 1 }, (_, i) => addDays(from, Math.round(i * n / k))) : [to]; }
export const STAGES = [['Bud', 'a day or two', 3, 'bud'], ['Green', 'under a week', 7, 'green'], ['Blushing', 'under a month', 30, 'blushing'], ['Ripe', 'a month or more', Infinity, 'ripe']];
export const stageOf = s => STAGES.find(x => s < x[2]);
export const time = s => s < 1 ? 'under a day' : s < 13.5 ? count(Math.round(s), 'day') : s < 60 ? count(Math.round(s / 7), 'week') : s < 700 ? count(Math.round(s / 30.4), 'month') : count(Math.round(s / 365), 'year');
// The top of the scale and its half, as round lengths of time: [days, in words, half in words].
export const scaleFor = most => [[2, '2 days', '1 day'], [4, '4 days', '2 days'], [14, '2 weeks', '1 week'], [28, '4 weeks', '2 weeks'], [56, '8 weeks', '4 weeks'], [122, '4 months', '2 months'], [244, '8 months', '4 months'], [730, '2 years', '1 year'], [1460, '4 years', '2 years'], [3650, '10 years', '5 years'], [36500, '100 years', '50 years']].find(s => most <= s[0] * 1.05) || [most, 'longest', 'half'];

// ---- Habits ----
// logs: every card's reviews. from: the first day for what is usual. A break of over a minute counts as one minute.
export function habits(logs, today, from) {
  const ms = new Map(); for (const r of logs.flat()) ms.set(r[DAY], (ms.get(r[DAY]) || 0) + Math.min(r[MS] || 0, 60000));
  const first = [...ms.keys()].sort()[0]; if (!first) return null;
  const mins = day => (ms.get(day) || 0) / 60000, fortnight = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  // Today not studied yet does not end the row: there is still time.
  let row = 0, day = ms.has(today) ? today : addDays(today, -1); while (ms.has(day)) { row++; day = addDays(day, -1); }
  const since = from > first ? from : first, n = daysBetween(since, today) + 1, week = Array.from({ length: 7 }, () => []);
  for (let i = 0; i < n; i++) { const d = addDays(since, i); if (d !== today || ms.has(d)) week[(new Date(d).getUTCDay() + 6) % 7].push(mins(d)); } // Monday first
  const on = [...ms.keys()].filter(d => d >= since && d <= today);
  return { row, usual: middle(on.map(mins)), on: fortnight.filter(d => ms.has(d)).length, days: fortnight.map(d => [d, mins(d), ms.has(d)]), known: daysBetween(first, today) + 1, week: week.map(l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0) };
}

// ---- One card ----
// What was typed when it was wrong, most often first: [[text, times]].
export function mixUps(log) {
  const said = new Map(); for (const r of log) if (r[SAID]) { const k = r[SAID].toLowerCase(), old = said.get(k); said.set(k, [old?.[0] || r[SAID], (old?.[1] || 0) + 1]); }
  return [...said.values()].sort((a, b) => b[1] - a[1]);
}
// True when it is usually right as a flashcard and usually missed when typed.
export function onlyBySight(log) {
  const of = way => results(log.filter(r => wayOf(r[MODE]) === way)), right = l => l.filter(x => !x).length / l.length, see = of('Flashcards'), write = of('Typing');
  return see.length > 2 && write.length > 2 && right(see) >= .8 && right(write) <= .5;
}
export const answers = log => [...log].reverse().map(r => ({ day: r[DAY], missed: r[GRADE] === 1, way: wayOf(r[MODE]), said: r[SAID] }));
