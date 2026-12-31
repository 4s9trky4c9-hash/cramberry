// Chooses what to study today. No screen and no storage here.
import { BUILT_IN, cardsOf } from './cards.js';
import { stateOf, recall, daysBetween } from './schedule.js';

export const NEW_PER_DAY = 5;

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

// items: newest first, as storage gives them. progress: card id -> its reviews. paused: card id -> day or "always".
// only: ids of the decks to study, or null for all.
// Returns { queue: [{ id, item, card, state }], due, fresh, capped, related }.
//   capped: new cards left for later days by the daily cap
//   related: cards left for later because another card from the same entry is today's
export function plan({ items, layouts, progress, paused = new Map(), today, newPerDay = NEW_PER_DAY, only = null, random = Math.random }) {
  const seen = new Map(); let started = 0;
  for (const [id, log] of progress) {
    const state = stateOf(log); if (!state) continue;
    if (state.first === today) started++;
    if (state.day === today) { const item = id.split('/')[0]; seen.set(item, (seen.get(item) || new Set()).add(id)); }
  }
  const due = [], fresh = new Map(); let related = 0;
  for (const item of [...items].reverse()) {
    if (only && !only.has(item.deck)) continue;
    const was = seen.get(item.id), dueHere = [], freshHere = [];
    for (const card of cardsOf(item, BUILT_IN[item.layout] || layouts.get(item.layout))) {
      const p = paused.get(card.id); if (p === 'always' || p > today) continue;
      const state = stateOf(progress.get(card.id));
      if (!state) freshHere.push({ id: card.id, item, card, state });
      else if (state.due <= today) dueHere.push({ id: card.id, item, card, state, r: recall(state.s, Math.max(0, daysBetween(state.day, today))) });
    }
    // One card per entry a day, so one side or blank does not give away another. Only a card already
    // started today may come back. Otherwise the one most at risk of being forgotten goes first.
    if (was) { const back = dueHere.filter(c => was.has(c.id)); due.push(...back); related += dueHere.length - back.length + freshHere.length; continue; }
    if (dueHere.length) due.push(dueHere.sort((a, b) => a.r - b.r)[0]);
    else if (freshHere.length) fresh.set(item.deck, [...(fresh.get(item.deck) || []), freshHere[0]]);
    related += Math.max(0, dueHere.length + freshHere.length - 1);
  }
  // Most at risk first, in case the session is cut short, but mixed so decks and topics alternate.
  due.sort((a, b) => a.r - b.r); const mixed = [];
  for (let i = 0; i < due.length; i += 20) mixed.push(...shuffle(due.slice(i, i + 20), random));
  const waiting = inTurn([...fresh.values()]), room = Math.max(0, newPerDay - started), now = waiting.slice(0, room);
  return { queue: spread(mixed, now), due: due.length, fresh: now.length, capped: waiting.length - now.length, related };
}

// About how long it takes, from the owner's own recent reviews once there are some.
export function minutes(progress, cards) {
  const times = [...progress.values()].flat().filter(r => r[6] > 0).sort((a, b) => b[0] - a[0]).slice(0, 200).map(r => Math.min(r[6], 60000));
  const each = times.length >= 20 ? times.reduce((a, b) => a + b, 0) / times.length : 12000;
  return Math.max(1, Math.round(cards * each / 60000));
}
