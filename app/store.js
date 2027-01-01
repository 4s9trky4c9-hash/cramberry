// On-device storage (IndexedDB). The list of changes is the truth and is only ever added to.
// "records" is the current state worked out from it, and can be rebuilt at any time.
// Each studied card also has a "progress" record there, listing its reviews, without the undone ones.
import { stateOf as scheduleOf } from './schedule.js';
import { ups, within, gone } from './tree.js';
import { VERSION, problem, understood, later, studyDay } from './format.js';

const DB = 'cramberry-app'; // the Stage 1 test page uses 'cramberry-test'
const STATE = 4; // raise when the app learns to use new kinds of change, so older ones get applied
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

let dbp;
const open = () => dbp ||= openDb().catch(e => { dbp = null; throw e; });
async function openDb() {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => {
    const db = r.result;
    db.createObjectStore('kv');
    const e = db.createObjectStore('events', { keyPath: 'id' }); // { id, synced: 0 or 1, event }
    e.createIndex('synced', 'synced');
    e.createIndex('target', ['event.type', 'event.ref']);
    const c = db.createObjectStore('records', { keyPath: ['type', 'id'] }); // { type, id, values, stamps }
    c.createIndex('type', 'type');
    c.createIndex('deck', ['type', 'values.deck']);
    const m = db.createObjectStore('media', { keyPath: 'id' }); // { id, synced, type, sha256, data }
    m.createIndex('synced', 'synced');
    m.createIndex('sha256', 'sha256');
    db.createObjectStore('seen'); // sync files already merged
  };
  const db = await req(r);
  db.onversionchange = () => { db.close(); dbp = null; }; // let a newer version of the app upgrade
  db.onclose = () => { dbp = null; };
  // Let go when the page is left. Otherwise WebKit can keep the storage locked, and the app stays blank when it is opened again in the same window.
  addEventListener('pagehide', () => { db.close(); dbp = null; }, { once: true });
  await run(db, ['kv', 'events', 'records'], 'readwrite', async (kv, events, records) => {
    if (!await req(kv.get('device'))) kv.put(crypto.randomUUID(), 'device');
    if (await req(kv.get('state')) === STATE) return;
    records.clear();
    await apply(records, (await req(events.getAll())).map(r => r.event));
    kv.put(STATE, 'state');
  });
  return db;
}
// All or nothing: if anything goes wrong, none of it is saved.
async function run(db, stores, mode, fn) {
  const t = db.transaction(stores, mode);
  const end = new Promise((ok, no) => { t.oncomplete = ok; t.onabort = () => no(t.error || new Error('Saving was interrupted')); });
  let out;
  try { out = await fn(...stores.map(s => t.objectStore(s))); }
  catch (e) { end.catch(() => {}); try { t.abort(); } catch {} throw e; }
  await end;
  return out;
}
const tx = async (stores, mode, fn) => run(await open(), stores, mode, fn);

// ---- Applying changes ----

// Each key keeps its latest value. Gives the same result whatever order changes arrive in.
// Reads all the records involved, updates them in memory, then writes each once.
async function apply(records, list) {
  list = list.filter(understood);
  const kind = e => e.type === 'review' || e.type === 'undo' ? 'progress' : e.type;
  const now = new Map(list.map(e => [`${kind(e)}:${e.ref}`, { type: kind(e), id: e.ref, values: {}, stamps: {} }]));
  await Promise.all([...now].map(async ([k, r]) => { const old = await req(records.get([r.type, r.id])); if (old) now.set(k, old); }));
  const changed = new Set();
  for (const e of list) {
    const r = now.get(`${kind(e)}:${e.ref}`);
    if (e.type === 'review') { (r.log ||= []).push([e.time, e.device, e.id, e.day, e.grade, e.mode, e.ms ?? null, ...(e.said ? [e.said] : [])]); changed.add(r); continue; }
    if (e.type === 'undo') { (r.undone ||= []).push(e.review); changed.add(r); continue; }
    const stamp = { time: e.time, device: e.device, id: e.id, at: e.at };
    for (const [k, v] of Object.entries(e.set)) {
      if (Object.hasOwn(r.stamps, k) && later(r.stamps[k], stamp) >= 0) continue;
      r.values[k] = v; r.stamps[k] = stamp; changed.add(r);
    }
  }
  // An undo may arrive before the review it is about, so its name is kept.
  for (const r of changed) { if (r.undone && r.log) r.log = r.log.filter(x => !r.undone.includes(x[2])); r.log?.sort((a, b) => later({ time: a[0], device: a[1], id: a[2] }, { time: b[0], device: b[1], id: b[2] })); records.put(r); } // no need to wait: a failed write cancels the whole save
}
const same = (a, b) => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every(x => Object.hasOwn(b, x) && same(a[x], b[x]));
};

// ---- Saving ----

// Saves one or more changes together: [{ type, ref, set }] or [{ type: 'review', card, grade, mode, ms, said }]
// or [{ type: 'undo', ref: card, review: id }].
// Only keys that really changed are recorded, so saving a whole form cannot undo
// an edit to another key made on another device. Returns the changes recorded.
let saved = () => {};
export const onSaved = fn => { saved = fn; }; // called after a change that still has to be synced
// files: pictures that come with the changes, from prepareMedia. All of it is saved, or nothing.
export async function save(changes, files = []) {
  const done = await tx(['kv', 'events', 'records', ...(files.length ? ['media'] : [])], 'readwrite', async (kv, events, records, media) => {
    for (const f of files) if (!await req(media.get(f.id))) await req(media.add({ ...f, synced: 0 }));
    const device = await req(kv.get('device')), at = Date.now(), out = [];
    // Never behind a change already seen, so an edit made after seeing another counts as later,
    // even when one device's clock is wrong. "at" is the plain clock time.
    let clock = await req(kv.get('clock')) || 0;
    for (const { type, ref, set, ...rest } of changes) {
      const e = { v: VERSION, id: crypto.randomUUID(), type, ref, device, time: Math.max(at, clock + 1), at };
      if (type === 'review') Object.assign(e, { ref: rest.card, card: rest.card, grade: rest.grade, mode: rest.mode, day: studyDay(new Date(at)), ms: rest.ms ?? null, ...(rest.said && { said: rest.said }) });
      else if (type === 'undo') e.review = rest.review;
      else {
        const now = (await req(records.get([type, ref])))?.values || {};
        e.set = Object.fromEntries(Object.entries(set).filter(([k, v]) => !(Object.hasOwn(now, k) && same(now[k], v))));
        if (!Object.keys(e.set).length) continue;
      }
      const bad = problem(e);
      if (bad) throw new Error(`Not saved: ${bad}`);
      await req(events.add({ id: e.id, synced: 0, event: e }));
      await apply(records, [e]);
      clock = e.time; out.push(e);
    }
    if (out.length) await req(kv.put(clock, 'clock'));
    return out;
  });
  if (done.length) saved();
  return done;
}
// Says that a review should not count. The review itself stays stored.
export const undoReview = (card, id) => save([{ type: 'undo', ref: card, review: id }]);
export const review = (card, grade, mode, ms, said) => save([{ type: 'review', card, grade, mode, ms, said }]);

// Adds changes from another device or a backup. Never alters or removes one that is here.
// One bad change means none are added. Returns how many were new.
export function check(list) {
  if (!Array.isArray(list)) throw new Error('The data is not in the expected format');
  for (const e of list) { const bad = problem(e); if (bad) throw new Error(`The data is not in the expected format (${bad})`); }
}
export async function merge(list, synced = false) {
  check(list);
  const added = await tx(['kv', 'events', 'records'], 'readwrite', async (kv, events, records) => {
    const byId = new Map(list.map(e => [e.id, e])), fresh = [];
    let clock = await req(kv.get('clock')) || 0;
    await Promise.all([...byId.values()].map(async e => {
      const old = await req(events.get(e.id));
      if (!old) fresh.push(e); else if (synced && !old.synced) events.put({ ...old, synced: 1 });
    }));
    for (const e of fresh) { events.add({ id: e.id, synced: synced ? 1 : 0, event: e }); clock = Math.max(clock, e.time); }
    await apply(records, fresh);
    const added = fresh.length;
    if (added) await req(kv.put(clock, 'clock'));
    return added;
  });
  if (added && !synced) saved();
  return added;
}

// ---- Reading ----

const flat = r => r && { ...r.values, id: r.id };
const live = rows => rows.filter(r => !r.values.deleted).map(flat);
const oldest = { time: 0, device: '', id: '' };
const newestFirst = rows => rows.sort((a, b) => later(b.stamps.layout || oldest, a.stamps.layout || oldest));
// One record, even if it is in the Trash (then "deleted" is true).
export const find = (type, id) => tx(['records'], 'readonly', async s => flat(await req(s.get([type, id]))));
// Everything not in the Trash. Items and decks in a deleted deck count as deleted with it.
export const all = type => tx(['records'], 'readonly', async s => {
  const found = await req(s.index('type').getAll(type));
  if (type === 'deck') { const off = gone(found.map(flat)); return live(found).filter(d => !off.has(d.id)); }
  if (type !== 'item') return live(found);
  const rows = live(newestFirst(found)), off = gone((await req(s.index('type').getAll('deck'))).map(flat));
  return rows.filter(i => !off.has(i.deck));
});
// Every deck there is, deleted ones too.
export const everyDeck = () => tx(['records'], 'readonly', async s => (await req(s.index('type').getAll('deck'))).map(flat));
export const itemsIn = deck => tx(['records'], 'readonly', async s => live(newestFirst(await req(s.index('deck').getAll(['item', deck])))));
// Custom layouts by id, deleted ones too, because items may still use them.
export const layouts = () => tx(['records'], 'readonly', async s => new Map((await req(s.index('type').getAll('layout'))).map(r => [r.id, flat(r)])));

// Every studied card's reviews, oldest first: card id -> [[time, device, id, day, grade, mode, ms, what was typed if it was wrong]].
export const progress = () => tx(['records'], 'readonly', async s => new Map((await req(s.index('type').getAll('progress'))).filter(r => r.log?.length).map(r => [r.id, r.log])));
export const logOf = card => tx(['records'], 'readonly', async s => (await req(s.get(['progress', card])))?.log || []);
export const stateOf = card => tx(['records'], 'readonly', async s => scheduleOf((await req(s.get(['progress', card])))?.log));

// ---- Trash ----

export const remove = (type, ref) => save([{ type, ref, set: { deleted: true } }]);
// An entry changed from both directions to one way: its reverse card is listed in the Trash by itself.
export const REVERSE = 'reverse';
// What was deleted, newest first: [{ type, record, deletedAt, items, decks }]. "record" holds the latest
// content, including edits another device made without knowing about the deletion.
// "items" and "decks" are how many (and "inside" and "around", which ones) went with a deleted deck; they are not listed one by one.
export const trash = () => tx(['records'], 'readonly', async s => {
  const rows = await req(s.getAll()), out = [], decks = rows.filter(r => r.type === 'deck').map(flat), up = ups(decks), own = new Set(decks.filter(d => d.deleted).map(d => d.id));
  const studied = new Set(rows.filter(r => r.type === 'progress').map(r => r.id)), off = gone(decks);
  for (const r of rows) {
    if (r.type === 'item' && !r.values.deleted && !off.has(r.values.deck) && r.values.layout === 'basic' && (r.values.reverseOff || studied.has(r.id + '/backward'))) out.push({ type: REVERSE, record: flat(r), deletedAt: r.stamps.layout.at, items: 0, decks: 0 });
    if (!r.values.deleted) continue;
    const inside = r.type === 'deck' ? within(up, [r.id], own) : new Set();
    const items = inside.size ? rows.filter(i => i.type === 'item' && inside.has(i.values.deck) && !i.values.deleted).map(flat) : [];
    out.push({ type: r.type, record: flat(r), deletedAt: r.stamps.deleted.at, items: items.length, inside: items, decks: Math.max(0, inside.size - 1), around: [...inside].filter(id => id !== r.id) });
  }
  return out.sort((a, b) => b.deletedAt - a.deletedAt);
});
// Brings something back with its latest content, reviews and pauses.
// An item whose deck is also deleted needs a deck to go to. A deck like that goes to the top of the library.
export async function restore(type, ref, deck) {
  if (type === REVERSE) {
    const item = await find('item', ref); if (!item || item.deleted || item.layout !== 'basic') throw new Error('That is not in the Trash');
    return save([{ type: 'item', ref, set: { layout: 'both', reverseOff: false } }]);
  }
  if (!(await find(type, ref))?.deleted) throw new Error('That is not in the Trash');
  const set = { deleted: false }, decks = await everyDeck(), off = gone(decks);
  if (type === 'deck' && off.has(ups(decks).get(ref))) set.parent = null;
  if (type === 'item') {
    if (deck) set.deck = deck;
    const home = deck || (await find('item', ref)).deck;
    if (!decks.some(d => d.id === home) || off.has(home)) throw new Error('Its set was deleted too. Restore the set first, or choose another.');
  }
  return save([{ type, ref, set }]);
}

// ---- History ----

// Every version of a record, or every review of a card, oldest first.
export const history = (type, ref) => tx(['events'], 'readonly', async s =>
  (await req(s.index('target').getAll([type, ref]))).map(r => r.event).sort(later));
export const allChanges = () => tx(['events'], 'readonly', async s => (await req(s.getAll())).map(r => r.event).sort(later));

// ---- Pictures and sounds ----

export const MEDIA = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/ogg'];
export const MEDIA_MAX = 10 * 1024 * 1024;
export const sha256 = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
function allowed(type, data) {
  if (!MEDIA.includes(type)) throw new Error('That kind of picture or sound is not supported');
  if (!data.byteLength || data.byteLength > MEDIA_MAX) throw new Error('That picture or sound is empty or over 10 MB');
}
// Save a picture or sound first, then the item that uses it. The same file is stored once.
export async function addMedia(type, data) {
  allowed(type, data);
  const sha = await sha256(data);
  return tx(['media'], 'readwrite', async s => {
    const old = (await req(s.index('sha256').getAll(sha))).find(m => m.type === type);
    if (old) return old.id;
    const id = crypto.randomUUID();
    await req(s.add({ id, synced: 0, type, sha256: sha, data }));
    return id;
  });
}
// Gives pictures a name without saving them yet: { ids, one for each, and files, for save() }. A file that is here already keeps its name.
export async function prepareMedia(list) {
  const files = new Map(), ids = [];
  for (const { type, data } of list) {
    allowed(type, data); const sha = await sha256(data), key = type + sha;
    const old = files.get(key)?.id || (await tx(['media'], 'readonly', s => req(s.index('sha256').getAll(sha)))).find(m => m.type === type)?.id;
    if (!old) files.set(key, { id: crypto.randomUUID(), type, sha256: sha, data });
    ids.push(old || files.get(key).id);
  }
  return { ids, files: [...files.values()] };
}
export async function checkMedia({ id, type, sha256: want, data }) {
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) throw new Error('Bad picture or sound name');
  allowed(type, data);
  if (await sha256(data) !== want) throw new Error('A picture or sound arrived damaged');
}
// From another device or a backup. Refuses a damaged file. Returns true if it was new.
export async function mergeMedia(m, synced = false) {
  await checkMedia(m);
  const { id, type, sha256: want, data } = m;
  return tx(['media'], 'readwrite', async s => {
    const old = await req(s.get(id));
    if (old) { if (synced && !old.synced) await req(s.put({ ...old, synced: 1 })); return false; }
    await req(s.add({ id, synced: synced ? 1 : 0, type, sha256: want, data }));
    return true;
  });
}
export const getMedia = id => tx(['media'], 'readonly', s => req(s.get(id)));

export const allMedia = () => tx(['media'], 'readonly', s => req(s.getAll()));
export const mediaIds = () => tx(['media'], 'readonly', s => req(s.getAllKeys()));

// ---- For sync and backup ----

// Kept on this device only: never synced and never in a backup.
export const local = {
  get: k => tx(['kv'], 'readonly', s => req(s.get(k))),
  set: (k, v) => tx(['kv'], 'readwrite', s => req(s.put(v, k))),
  del: k => tx(['kv'], 'readwrite', s => req(s.delete(k)))
};
export const waiting = store => tx([store], 'readonly', s => req(s.index('synced').getAll(0)));
export const waitingCount = store => tx([store], 'readonly', s => req(s.index('synced').count(0)));
export const markSynced = (store, ids) => tx([store], 'readwrite', async s => {
  await Promise.all(ids.map(async id => { const r = await req(s.get(id)); if (r && !r.synced) s.put({ ...r, synced: 1 }); }));
});
export const seenFiles = () => tx(['seen'], 'readonly', s => req(s.getAllKeys()));
export const markSeen = path => tx(['seen'], 'readwrite', s => req(s.put(1, path)));
// For a new or different sync storage: everything here counts as not sent yet.
export const forgetSync = () => tx(['events', 'media', 'seen'], 'readwrite', async (events, media, seen) => {
  for (const s of [events, media]) for (const r of await req(s.index('synced').getAll(1))) s.put({ ...r, synced: 0 });
  seen.clear();
});
