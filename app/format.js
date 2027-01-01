// What a stored change looks like, and the check every change passes before it is saved.
// See STORAGE.md. This format is meant to last: add to it, do not change what is here.

export const VERSION = 1;
export const RECORDS = ['deck', 'layout', 'item', 'card', 'settings'];

const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (max, min = 0) => v => typeof v === 'string' && v.length >= min && v.length <= max;
const id = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) && v !== '__proto__';
const cardId = v => typeof v === 'string' && v.split('/').length === 2 && v.split('/').every(id);
const time = v => Number.isSafeInteger(v) && v > 0 && v < 4102444800000; // before the year 2100
const whole = (min, max) => v => Number.isSafeInteger(v) && v >= min && v <= max;
const oneOf = (...list) => v => list.includes(v);
const list = (check, max) => v => Array.isArray(v) && v.length <= max && v.every(check);
const unique = (items, key) => new Set(items.map(key)).size === items.length;
const maybe = check => v => v === null || check(v); // null means "cleared"
const flag = v => typeof v === 'boolean';
export const isDay = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
// Checks the keys it knows. Unknown keys are allowed, so a newer app can add some.
const shape = (known, needed = []) => v => obj(v) && needed.every(k => k in v) &&
  Object.keys(v).every(k => k !== '__proto__' && (!Object.hasOwn(known, k) || known[k](v[k])));

const TEXT = 50000;
const part = shape({ text: str(TEXT), blank: id }, ['text']);
const field = shape({ text: str(TEXT), image: maybe(id), sound: maybe(id), parts: list(part, 2000) });
const fields = v => obj(v) && Object.entries(v).every(([k, f]) => id(k) && field(f));
const layoutField = shape({ id, name: str(200) }, ['id', 'name']);
const layoutCard = shape({ id, name: str(200), front: list(id, 100), back: list(id, 100) }, ['id', 'front', 'back']);

const KEYS = {
  deck: { name: str(200), parent: maybe(id), kind: str(30), // kind: see places.js
    subject: str(200), examDate: maybe(isDay), newPerDay: maybe(whole(0, 9999)), oneBlankADay: flag, mixOut: flag, deleted: flag },
  layout: { name: str(200), deck: id, deleted: flag,
    fields: v => list(layoutField, 100)(v) && unique(v, f => f.id),
    cards: v => list(layoutCard, 100)(v) && unique(v, c => c.id) },
  item: { deck: id, layout: id, reverseOff: flag, fields, tags: list(str(100, 1), 200), notes: str(TEXT), example: str(TEXT), hint: str(TEXT), // hint: '' means asked for, but skipped or cleared
    source: maybe(shape({ kind: str(50), title: str(1000), place: str(1000) })), deleted: flag },
  card: { paused: maybe(v => v === 'always' || isDay(v)), mixOut: flag }, // a day means: back on that day
  settings: { goalMinutes: whole(0, 600) }
};
const REVIEW = shape({ card: cardId, grade: whole(1, 4), mode: str(30, 1), day: isDay, ms: maybe(whole(0, 86400000)), said: str(200) }, ['card', 'grade', 'mode', 'day']);

const UNDO = shape({ review: id }, ['review']); // the id of the review that should not count

// Can this version of the app use the change? If not, it is still kept and passed on.
export const understood = e => e.v === VERSION && (e.type === 'review' || e.type === 'undo' || RECORDS.includes(e.type));

// Returns what is wrong with a change, or '' if it is fine.
export function problem(e) {
  if (!obj(e) || !whole(1, 1000)(e.v) || !id(e.id) || !id(e.type) || !id(e.device) || !time(e.time) || !time(e.at)) return 'not a change';
  if (!(id(e.ref) || cardId(e.ref))) return 'bad reference';
  if (!understood(e)) return '';
  if (e.type === 'review') return REVIEW(e) && e.card === e.ref ? '' : 'bad review';
  if (e.type === 'undo') return UNDO(e) && cardId(e.ref) ? '' : 'bad undo';
  if (e.type === 'card' ? !cardId(e.ref) : !id(e.ref)) return 'bad reference';
  if (!obj(e.set) || !Object.keys(e.set).length || !Object.keys(e.set).every(id)) return `bad ${e.type}`;
  const known = KEYS[e.type];
  for (const [k, v] of Object.entries(e.set)) if (Object.hasOwn(known, k) && !known[k](v)) return `bad ${e.type}: ${k}`;
  return '';
}

// The order of changes, the same on every device.
export const later = (a, b) => a.time - b.time || (a.device < b.device ? -1 : a.device > b.device ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
// The owner's own calendar day, not the UTC one.
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// A study day runs from 4 a.m. to 4 a.m., so reviewing late at night still counts for the same day.
export const DAY_STARTS = 4;
export const studyDay = (d = new Date()) => dayOf(d.getHours() < DAY_STARTS ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1) : d);
