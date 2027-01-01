// Decks inside decks. A deck only stores "parent", the deck it is in. No storage or screens here.
//
// decks: everything known, deleted ones too. Returns deck id -> the deck it is in, or null at the top.
// A parent this device has not received yet counts as the top. If two devices moved decks into each other,
// the one with the lowest id goes to the top, so every device shows the same and nothing disappears.
export function ups(decks) {
  const known = new Set(decks.map(d => d.id)), up = new Map(decks.map(d => [d.id, known.has(d.parent) ? d.parent : null])), done = new Set();
  for (const d of decks) {
    const walk = []; let at = d.id;
    while (at && !done.has(at) && !walk.includes(at)) { walk.push(at); at = up.get(at); }
    if (at && walk.includes(at)) up.set(walk.slice(walk.indexOf(at)).sort()[0], null);
    walk.forEach(id => done.add(id));
  }
  return up;
}
// The deck at the top of the library that holds this one, or the deck itself.
export const topOf = (up, id) => { while (up.get(id)) id = up.get(id); return id; };
// The ids given and everything inside them. skip: ids not to enter.
export function within(up, ids, skip = new Set()) {
  const kids = new Map(), out = new Set(ids);
  for (const [id, p] of up) if (p) kids.set(p, [...(kids.get(p) || []), id]);
  for (const id of out) for (const k of kids.get(id) || []) if (!skip.has(k)) out.add(k);
  return out;
}
// Deleted decks, and all decks inside one.
export const gone = decks => within(ups(decks), decks.filter(d => d.deleted).map(d => d.id));

// The decks in the order of the library, each followed by what is in it.
// Adds "up" (the deck it is in) and "path" ("Spanish › Words").
export function inOrder(decks) {
  const up = ups(decks), at = new Map(), out = [];
  for (const d of decks) at.set(up.get(d.id), [...(at.get(up.get(d.id)) || []), d]);
  const add = (id, path) => { for (const d of (at.get(id) || []).sort((a, b) => (a.name || '').localeCompare(b.name || ''))) { const p = path + (d.name || ''); out.push({ ...d, up: id, path: p }); add(d.id, p + ' › '); } };
  add(null, ''); return out;
}
