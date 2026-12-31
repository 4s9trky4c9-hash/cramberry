// On-device storage (IndexedDB) and the merge rules.
// Every change is an event with an id, a time and a device. Events are only ever added.
// Cards and checklist answers: the latest event wins, older ones are kept. Reviews: all are kept.
const DB = 'cramberry-test';
let dbp;
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = t => new Promise((ok, no) => {
  t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('Saving was interrupted'));
});

function open() {
  return dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('kv');
      r.result.createObjectStore('events', { keyPath: 'id' }); // {id, synced, event}
      r.result.createObjectStore('media', { keyPath: 'id' });  // {id, synced, type, sha256, data}
      r.result.createObjectStore('seen');                      // batch files already merged
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; no(r.error); };
  });
}
export async function tx(stores, mode, fn) {
  const t = (await open()).transaction(stores, mode);
  const end = done(t);
  const out = await fn(...[].concat(stores).map(s => t.objectStore(s)));
  await end;
  return out;
}
export const get = k => tx('kv', 'readonly', s => req(s.get(k)));
export const set = (k, v) => tx('kv', 'readwrite', s => req(s.put(v, k)));
export const del = k => tx('kv', 'readwrite', s => req(s.delete(k)));
export const allRows = s => tx(s, 'readonly', o => req(o.getAll()));
export const seenKeys = () => tx('seen', 'readonly', o => req(o.getAllKeys()));
export const markSeen = k => tx('seen', 'readwrite', o => req(o.put(1, k)));
export const events = async () => (await allRows('events')).map(r => r.event).sort(byTime);
export const byTime = (a, b) => a.time - b.time || (a.device < b.device ? -1 : a.device > b.device ? 1 : a.id < b.id ? -1 : 1);

const str = (s, max = 5000) => typeof s === 'string' && s.length <= max;
export function validEvent(e) {
  if (!e || !str(e.id, 100) || !e.id || !Number.isFinite(e.time) || !str(e.device, 100) || !str(e.kind, 20)) return false;
  if (e.type === 'card') return str(e.cardId, 100) && str(e.front) && str(e.back) && str(e.image, 100) && str(e.audio, 100);
  if (e.type === 'review') return str(e.cardId, 100) && [1, 2, 3, 4].includes(e.grade);
  if (e.type === 'check') return str(e.test, 50) && ['pass', 'fail', 'none'].includes(e.result) && str(e.note);
  return false;
}

// Adds events that are not here yet. Never changes or removes one. Returns how many were new.
export async function mergeEvents(list, synced) {
  if (!Array.isArray(list) || !list.every(validEvent)) throw new Error('The data is not in the expected format');
  return tx('events', 'readwrite', async s => {
    let added = 0;
    for (const event of list) {
      const old = await req(s.get(event.id));
      if (!old) { s.put({ id: event.id, synced: !!synced, event }); added++; }
      else if (synced && !old.synced) { old.synced = true; s.put(old); }
    }
    return added;
  });
}

// Uses this device's clock, but never goes behind a change already seen,
// so an edit made after seeing another edit always counts as later.
export async function addEvent(type, fields) {
  const [device, kind, past] = await Promise.all([get('device'), get('kind'), events()]);
  const last = past.length ? past[past.length - 1].time : 0;
  const event = { ...fields, id: crypto.randomUUID(), type, device, kind, time: Math.max(Date.now(), last + 1) };
  await mergeEvents([event], false);
  return event;
}
export async function markSynced(store, ids) {
  await tx(store, 'readwrite', async s => {
    for (const id of ids) { const r = await req(s.get(id)); if (r) { r.synced = true; s.put(r); } }
  });
}
export async function resetSyncMarks() {
  await tx(['events', 'media', 'seen'], 'readwrite', async (e, m, s) => {
    for (const st of [e, m]) for (const r of await req(st.getAll())) { r.synced = false; st.put(r); }
    s.clear();
  });
}
export const eraseCards = () => tx(['events', 'media', 'seen', 'kv'], 'readwrite', (e, m, s, k) => {
  e.clear(); m.clear(); s.clear(); k.delete('firstSaved');
});

export const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async b => hex(await crypto.subtle.digest('SHA-256', b));
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'audio/wav', 'audio/mpeg', 'audio/mp4'];
export async function putMedia({ id, type, data, sha256: want }, synced) {
  if (!str(id, 100) || !TYPES.includes(type)) throw new Error('Unexpected picture or sound type');
  const got = await sha256(data);
  if (want && want !== got) throw new Error('A picture or sound arrived damaged');
  return tx('media', 'readwrite', async s => {
    const old = await req(s.get(id));
    s.put({ id, type, data, sha256: got, synced: !!synced || !!old?.synced });
    return !old;
  });
}

export function b64(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
}
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// Export never includes the access key or passphrase.
export async function exportText() {
  const media = (await allRows('media')).map(m => ({ id: m.id, type: m.type, sha256: m.sha256, data: b64(m.data) }));
  return JSON.stringify({ format: 'cramberry-backup', version: 1, exportedAt: new Date().toISOString(), events: await events(), media });
}
export async function importText(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('This is not a Cramberry file'); }
  if (d?.format !== 'cramberry-backup' || d.version !== 1 || !Array.isArray(d.events) || !Array.isArray(d.media)) throw new Error('This is not a Cramberry file');
  if (!d.events.every(validEvent)) throw new Error('The file is damaged; nothing was imported');
  const media = d.media.map(m => ({ ...m, data: unb64(m.data).buffer }));
  for (const m of media) if (await sha256(m.data) !== m.sha256) throw new Error('The file is damaged; nothing was imported');
  let files = 0;
  for (const m of media) if (await putMedia(m, false)) files++;
  return { events: await mergeEvents(d.events, false), files };
}
