// Encrypted sync through Supabase. Setup: setup/supabase.sql. Files are only ever added.
//   vault.json                    salt and a passphrase check (no secrets)
//   batches/<device>/<name>.bin   one encrypted file per device per sync
//   media/<id>.bin                a picture or sound; its encrypted content is in the private bucket
// Signing in only gives access to the scrambled files. The passphrase, which never leaves the device, opens them.
import * as S from './store.js';
import * as C from './crypt.js';
// Both are public by design. The sign-in and the database's own rules protect the files.
export const SERVER = 'https://rjoxlfptovpxauhnolva.supabase.co';
const PUBLIC_KEY = 'sb_publishable_kC5aGzBrkskhoLh-MG9JQw_aQXhUS1x';
const TABLE = '/rest/v1/cramberry_files', BUCKET = 'cramberry';
const BATCH = 2e6, PAGE = 500; // characters per batch file; rows per request
// Rows can become visible slightly out of order when two devices save at once, so each check looks back a little.
const LOOK_BACK = 200;
const enc = new TextEncoder(), dec = new TextDecoder();
const wait = ms => new Promise(r => setTimeout(r, ms));
const locked = (name, fn) => navigator.locks ? navigator.locks.request(name, fn) : fn();

async function http(path, { method, json, bytes, raw, token } = {}) {
  try {
    const r = await fetch(SERVER + path, {
      method: method || (json || bytes ? 'POST' : 'GET'), body: bytes || (json && JSON.stringify(json)), cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(60000),
      headers: { apikey: PUBLIC_KEY, ...(token && { Authorization: `Bearer ${token}` }), ...((json || bytes) && { 'Content-Type': json ? 'application/json' : 'application/octet-stream' }) }
    });
    return { ok: r.ok, status: r.status, data: raw && r.ok ? await r.arrayBuffer() : await r.json().catch(() => null) };
  } catch { throw new Error('Could not reach the sync server. Your changes are saved on this device and will sync later.'); }
}
const ended = () => Object.assign(new Error('This device was signed out of sync. Sign in again under Settings.'), { signIn: true });
function fail({ status, data }) {
  const m = data?.msg || data?.message || data?.error_description || '';
  if (status === 401) return ended();
  if (status === 404 && data?.code === 'PGRST205') return new Error('The Supabase project is not set up for Cramberry yet. Run the setup script first.');
  if (status === 429) return new Error('The sync server asked us to slow down. Wait a while and try again; it continues where it stopped.');
  if (status === 403) return new Error('The sync server did not allow that. The setup script may need to be run again.');
  if (status === 540) return new Error('The Supabase project is paused. Resume it in the Supabase dashboard.');
  return new Error(`Sync server error ${status}${m && ': ' + m}`);
}

// ---- Signing in ----
const keepSession = d => S.local.set('session', { access: d.access_token, refresh: d.refresh_token, until: Date.now() + (d.expires_in || 3600) * 1000, uid: d.user.id, email: d.user.email });
export async function signIn(email, password) {
  if (!email.trim() || !password) throw new Error('Enter your email and password');
  const r = await http('/auth/v1/token?grant_type=password', { json: { email: email.trim(), password } });
  if (r.status === 400) throw new Error('That email and password did not work');
  if (!r.ok) throw fail(r);
  const cloud = await S.local.get('cloud');
  if (cloud && cloud.uid !== r.data.user.id) throw new Error('This device syncs with another account. Sign out of that one first.');
  await keepSession(r.data); await S.local.del('syncProblem');
}
// A sign-in is renewed about every hour. Only one tab does so at a time, because each renewal works once.
const access = stale => locked('cramberry-app-session', async () => {
  const s = await S.local.get('session');
  if (!s || s.ended) throw ended();
  if (s.access !== stale && Date.now() < s.until - 60000) return s;
  const r = await http('/auth/v1/token?grant_type=refresh_token', { json: { refresh_token: s.refresh } });
  if (r.ok) { await keepSession(r.data); return S.local.get('session'); }
  if (![400, 401, 403].includes(r.status)) throw fail(r);
  await S.local.set('session', { email: s.email, uid: s.uid, ended: true }); throw ended(); // the passphrase key stays
});
async function call(path, opt = {}) {
  let s = await access(), r = await http(path, { ...opt, token: s.access });
  if (r.status === 401 || !r.ok && /jwt/i.test(r.data?.message || '')) { s = await access(s.access); r = await http(path, { ...opt, token: s.access }); }
  return r;
}
// Forgets the sign-in and passphrase on this device. Cards stay here and on the server.
export async function signOut() {
  const s = await S.local.get('session');
  if (s?.access) await http('/auth/v1/logout?scope=local', { method: 'POST', token: s.access }).catch(() => {});
  for (const k of ['session', 'cloud', 'lastSync', 'syncProblem']) await S.local.del(k);
}

// ---- Files ----
const q = encodeURIComponent;
// Adds a new file. Returns false if it is already there; nothing is ever overwritten.
async function create(path, data, bytes) {
  for (let i = 0; ; i++) {
    const r = await call(TABLE, { json: { path, data, bytes } });
    if (r.ok) return true;
    if (r.status === 409 && r.data?.code === '23505') return false;
    if (r.status < 500 || r.status === 540 || i >= 4) throw fail(r);
    await wait(300 * 2 ** i + Math.random() * 300);
  }
}
async function rows(query) { const r = await call(`${TABLE}?${query}`); if (!r.ok) throw fail(r); return r.data; }
const vault = async () => (await rows('select=seq,data&path=eq.vault.json'))[0] || null;
async function list(after) {
  const out = [];
  for (;;) {
    const page = await rows(`select=path,seq,bytes&path=neq.vault.json&seq=gt.${after}&order=seq&limit=${PAGE}`);
    out.push(...page); if (page.length < PAGE) return out;
    after = page.at(-1).seq;
  }
}
// The vault's number is part of the address, so files from before a reset can never be mistaken for new ones.
const place = (cloud, id) => `${BUCKET}/${cloud.uid}/${cloud.vaultSeq}/${id}.bin`;
async function putMedia(cloud, id, bytes) {
  const r = await call(`/storage/v1/object/${place(cloud, id)}`, { bytes });
  if (!r.ok && !(r.status === 409 || String(r.data?.statusCode) === '409')) throw fail(r);
}
async function getMedia(cloud, id) {
  const r = await call(`/storage/v1/object/authenticated/${place(cloud, id)}`, { raw: true });
  if (r.ok) return r.data;
  if (r.status === 404 || String(r.data?.statusCode) === '404') return null;
  throw fail(r);
}
// A few at a time. Stops at the first failure, and what already arrived is kept.
async function each(list, fn) {
  const queue = [...list]; let stop = false;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length && !stop) try { await fn(queue.shift()); } catch (e) { stop = true; throw e; }
  }));
}

// ---- The passphrase ----
export const MIN_PASSPHRASE = 14;
export const check = async () => ({ vault: await vault() });
// The first device creates the passphrase, later ones enter it.
// "understood" means the owner was warned that a forgotten passphrase cannot be recovered.
export async function connect(found, passphrase, understood = false) {
  let v = found.vault, key;
  if (v) key = await C.openVault(passphrase, v.data);
  else {
    if (passphrase.length < MIN_PASSPHRASE) throw new Error(`Use at least ${MIN_PASSPHRASE} characters`);
    if (!understood) throw new Error('Tick the box to confirm you have written it down');
    const made = await C.newVault(passphrase);
    const first = await create('vault.json', made.text, made.text.length); v = await vault();
    if (!first && v?.data !== made.text) throw new Error('Another device just set the passphrase. Start again and enter that one.');
    key = made.key;
  }
  await S.forgetSync(); await S.local.del('lastSync');
  await S.local.set('cloud', { uid: (await S.local.get('session')).uid, key, vaultSeq: v.seq, cursor: 0, total: 0, since: Date.now() });
}

// ---- Syncing ----
async function run(full) {
  const cloud = await S.local.get('cloud');
  if (!cloud) throw new Error('Sign in first');
  const device = await S.local.get('device'), out = { received: 0, sent: 0, files: 0, problems: 0 };
  if ((await vault())?.seq !== cloud.vaultSeq) throw new Error('The sync storage was reset or replaced. Nothing was changed here. Sign out, then sign in again.');

  // Receive first, so anything of ours that already arrived is not sent twice.
  // A file that cannot be read is reported and tried again next time; the others still arrive.
  const found = await list(full ? 0 : Math.max(0, cloud.cursor - LOOK_BACK)), seen = new Set(await S.seenFiles()); let unread = Infinity;
  const problem = (f, e) => { console.warn(f.path, e); out.problems++; unread = Math.min(unread, f.seq); };
  await each(found.filter(f => f.path.startsWith('batches/') && !seen.has(f.path)), async f => {
    const [row] = await rows(`select=data&path=eq.${q(f.path)}`);
    let changes;
    try { changes = await C.unsealJSON(cloud.key, f.path, C.unb64(row.data)); S.check(changes); } catch (e) { return problem(f, e); }
    const n = await S.merge(changes, true); out.received += n; // several arrive at once, so count only after waiting
    await S.markSeen(f.path);
  });
  const have = new Set(await S.mediaIds()), there = [];
  await each(found.filter(f => f.path.startsWith('media/')), async f => {
    const id = f.path.slice(6, -4);
    if (have.has(id)) { there.push(id); return; }
    const bytes = await getMedia(cloud, id);
    let media;
    try {
      if (!bytes) throw new Error('missing');
      const u = new Uint8Array(await C.unseal(cloud.key, f.path, bytes)), n = new DataView(u.buffer).getUint32(0);
      media = { id, ...JSON.parse(dec.decode(u.subarray(4, 4 + n))), data: u.slice(4 + n).buffer };
      await S.checkMedia(media);
    } catch (e) { return problem(f, e); }
    if (await S.mergeMedia(media, true)) out.files++;
  });
  await S.markSynced('media', there);
  const sum = list => list.reduce((n, f) => n + f.bytes, 0), fresh = full ? found : found.filter(f => f.seq > cloud.cursor), before = full ? 0 : cloud.total;
  const cursor = Math.max(full ? 0 : cloud.cursor, Math.min(unread - 1, found.at(-1)?.seq ?? 0)), total = before + sum(fresh);
  await S.local.set('cloud', { ...cloud, cursor, total: before + sum(fresh.filter(f => f.seq <= cursor)) });

  // Send. Pictures and sounds go before the changes that mention them.
  let sentBytes = 0;
  for (const m of await S.waiting('media')) {
    const head = enc.encode(JSON.stringify({ type: m.type, sha256: m.sha256 })), u = new Uint8Array(4 + head.length + m.data.byteLength);
    new DataView(u.buffer).setUint32(0, head.length); u.set(head, 4); u.set(new Uint8Array(m.data), 4 + head.length);
    const path = `media/${m.id}.bin`, sealed = await C.seal(cloud.key, path, u);
    await putMedia(cloud, m.id, sealed); if (await create(path, '', sealed.length)) sentBytes += sealed.length;
    await S.markSynced('media', [m.id]); out.files++;
  }
  const batches = []; let room = 0;
  for (const { event } of await S.waiting('events')) {
    const n = JSON.stringify(event).length;
    if (n > room) { batches.push([]); room = BATCH; }
    batches.at(-1).push(event); room -= n;
  }
  for (const b of batches) {
    const path = `batches/${device}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.bin`, data = C.b64(await C.sealJSON(cloud.key, path, b));
    await create(path, data, data.length); sentBytes += data.length;
    await S.markSynced('events', b.map(e => e.id));
    await S.markSeen(path);
    out.sent += b.length;
  }
  Object.assign(out, { at: Date.now(), total: total + sentBytes });
  await S.local.set('lastSync', out); await S.local.del('syncProblem');
  return out;
}
let running;
// full: look at every file again. Otherwise only at what is new.
export const sync = (full = true) => running ||= locked('cramberry-app-sync', () => run(full)).finally(() => { running = null; });

// ---- By itself ----
const QUIET = 30000, LONGEST = 5 * 60000, GAP = 20000;
let timer, waitingSince = 0, last = 0, told = () => {};
// Syncs in the background if this device is connected. Never interrupts: a failure is noted and shown calmly.
export async function auto() {
  clearTimeout(timer); timer = null; waitingSince = 0;
  const [cloud, session] = await Promise.all([S.local.get('cloud'), S.local.get('session')]);
  if (!cloud || !session || session.ended) return;
  last = Date.now(); let out = null;
  try { out = await sync(false); } catch (e) { await S.local.set('syncProblem', e.message); }
  told(out);
}
// After a change: once things have been quiet for a while, so a review session makes a few files, not one per card.
function later() {
  waitingSince ||= Date.now(); clearTimeout(timer);
  timer = setTimeout(auto, Math.max(0, Math.min(QUIET, waitingSince + LONGEST - Date.now())));
}
// tell: called after each background sync, with its result or null.
export async function start(tell) {
  told = tell; S.onSaved(later); await S.local.del('sync'); // left over from sync through GitHub
  const back = () => { if (!document.hidden && Date.now() - last > GAP) auto(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (timer) auto(); } else back(); });
  addEventListener('online', back); setInterval(back, LONGEST); await auto();
}
export async function status() {
  const [session, cloud, lastSync, problem, events, media] = await Promise.all([S.local.get('session'), S.local.get('cloud'), S.local.get('lastSync'), S.local.get('syncProblem'), S.waitingCount('events'), S.waitingCount('media')]);
  return { email: session?.email, signedIn: !!session && !session.ended, connected: !!cloud, since: cloud?.since, last: lastSync, problem, waiting: events + media };
}
// Worth telling the owner on the Today screen: cards that would be lost with this device.
export async function warning(now = Date.now()) {
  const s = await status(); if (!s.connected) return null;
  if (!s.signedIn) return 'This device was signed out of sync, so new changes stay on it. Sign in again under Settings.';
  return s.waiting && now - (s.last?.at || s.since) > 864e5 ? `Not synced for more than a day. ${s.waiting.toLocaleString()} ${s.waiting === 1 ? 'change is' : 'changes are'} only on this device. See Settings.` : null;
}
