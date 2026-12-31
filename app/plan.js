// Chooses what to study today. No screen and no storage here.
import { BUILT_IN, cardsOf } from './cards.js';
import { stateOf, recall, daysBetween } from './schedule.js';

// ---- Each deck's rules ----
export const LIMITS = { law: 10, other: 5 };
export const isLaw = deck => /\blaw\b/i.test(deck.subject || '');
export const usualLimit = (deck, settings) => isLaw(deck) ? settings?.newPerDayLaw ?? LIMITS.law : settings?.newPerDayOther ?? LIMITS.other;
// limit: new cards a day. apart: only one blank per passage a day.
// The one place that decides both, so exam date mode can later relax them here as deck.examDate comes close.
export const rulesFor = (deck, settings) => ({ limit: deck.newPerDay ?? usualLimit(deck, settings), apart: deck.oneBlankADay !== false });
const USUAL = { limit: LIMITS.other, apart: true };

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
// rules: deck id -> { limit, apart }. only: ids of the decks to study, or null for all.
// Returns { queue: [{ id, item, card, state }], due, fresh, capped, related }.
//   capped: new cards left for later days by a deck's daily limit
//   related: cards left for later because another card from the same entry is today's
export function plan({ items, layouts, progress, paused = new Map(), today, rules = new Map(), only = null, random = Math.random }) {
  const seen = new Map(), started = new Map(), deckOf = new Map(items.map(i => [i.id, i.deck]));
  for (const [id, log] of progress) {
    const state = stateOf(log); if (!state) continue;
    const item = id.split('/')[0], deck = deckOf.get(item);
    if (state.first === today) started.set(deck, (started.get(deck) || 0) + 1);
    if (state.day === today) seen.set(item, (seen.get(item) || new Set()).add(id));
  }
  const due = [], fresh = new Map(); let related = 0;
  for (const item of [...items].reverse()) {
    if (only && !only.has(item.deck)) continue;
    const was = seen.get(item.id); let dueHere = [], freshHere = [];
    for (const card of cardsOf(item, BUILT_IN[item.layout] || layouts.get(item.layout))) {
      const p = paused.get(card.id); if (p === 'always' || p > today) continue;
      const state = stateOf(progress.get(card.id));
      if (!state) freshHere.push({ id: card.id, item, card, state });
      else if (state.due <= today) dueHere.push({ id: card.id, item, card, state, r: recall(state.s, Math.max(0, daysBetween(state.day, today))) });
    }
    // One card per entry a day, so one side or blank does not give away another. Only a card already
    // started today may come back. Otherwise the one most at risk of being forgotten goes first.
    // A deck can allow several blanks a day; the two directions of a card always stay apart.
    if (item.layout !== 'cloze' || (rules.get(item.deck) || USUAL).apart) {
      const all = dueHere.length + freshHere.length;
      if (was) { dueHere = dueHere.filter(c => was.has(c.id)); freshHere = []; }
      else if (dueHere.length) { dueHere = [dueHere.sort((a, b) => a.r - b.r)[0]]; freshHere = []; }
      else freshHere = freshHere.slice(0, 1);
      related += all - dueHere.length - freshHere.length;
    }
    due.push(...dueHere);
    if (freshHere.length) fresh.set(item.deck, [...(fresh.get(item.deck) || []), freshHere]);
  }
  // Most at risk first, in case the session is cut short, but mixed so decks and topics alternate.
  due.sort((a, b) => a.r - b.r); const mixed = [];
  for (let i = 0; i < due.length; i += 20) mixed.push(...shuffle(due.slice(i, i + 20), random));
  // Each deck has its own limit. Entries, and then decks, take turns.
  let capped = 0;
  const now = inTurn([...fresh].map(([deck, entries]) => {
    const waiting = inTurn(entries), room = Math.max(0, (rules.get(deck) || USUAL).limit - (started.get(deck) || 0));
    capped += Math.max(0, waiting.length - room); return waiting.slice(0, room);
  }));
  return { queue: apartInQueue(spread(mixed, now)), due: due.length, fresh: now.length, capped, related };
}

// About how long it takes, from the owner's own recent reviews once there are some.
export function minutes(progress, cards) {
  const times = [...progress.values()].flat().filter(r => r[6] > 0).sort((a, b) => b[0] - a[0]).slice(0, 200).map(r => Math.min(r[6], 60000));
  const each = times.length >= 20 ? times.reduce((a, b) => a + b, 0) / times.length : 12000;
  return Math.max(1, Math.round(cards * each / 60000));
}
