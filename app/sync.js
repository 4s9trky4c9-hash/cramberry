// Encrypted sync through a private GitHub repository. Files are only ever added.
//   vault.json                    salt and a passphrase check (no secrets)
//   batches/<device>/<name>.bin   one encrypted file per device per sync
//   media/<id>.bin                one encrypted file per picture or sound
import * as S from './store.js';
import * as C from './crypt.js';
const API = 'https://api.github.com';
const BATCH = 4e6; // characters per batch file; only a very large first sync needs more than one
const enc = new TextEncoder(), dec = new TextDecoder();
const wait = ms => new Promise(r => setTimeout(r, ms));

async function api(cfg, path, opt = {}) {
  try {
    const r = await fetch(`${API}/repos/${cfg.repo}${path}`, {
      method: opt.method, body: opt.body, cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(60000),
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }
    });
    return { ok: r.ok, status: r.status, data: opt.raw && r.ok ? await r.arrayBuffer() : await r.json().catch(() => ({})) };
  } catch { throw new Error('Could not reach GitHub. Your changes are saved on this device and will sync later.'); }
}
function fail({ status, data }) {
  const m = data?.message || '';
  if (status === 401) return new Error('GitHub did not accept the access key. It may be mistyped, expired or cancelled.');
  if (status === 404) return new Error('Repository not found. Check the name, and that the key was given access to it.');
  if (status === 429 || (status === 403 && /rate limit/i.test(m))) return new Error('GitHub asked us to slow down. Wait a while and sync again; it continues where it stopped.');
  if (status === 403) return new Error('The key is missing permission. It needs Contents: Read and write.');
  return new Error(`GitHub error ${status}: ${m}`);
}
// Adds a new file. Never sends a "sha", so GitHub refuses to overwrite an existing one.
async function create(cfg, path, bytes) {
  const body = JSON.stringify({ message: 'sync', content: C.b64(bytes) });
  for (let i = 0; ; i++) {
    const r = await api(cfg, `/contents/${path}`, { method: 'PUT', body });
    if (r.ok) return true;
    if (r.status === 422 && /sha/i.test(r.data.message || '')) return false; // already there
    // 409 means another device was saving at the same moment
    if ((r.status !== 409 && r.status < 500) || i >= 5) throw fail(r);
    await wait(300 * 2 ** i + Math.random() * 300);
  }
}
async function tree(cfg) {
  const r = await api(cfg, '/git/trees/HEAD?recursive=1');
  if (r.status === 409) return []; // brand new, empty repository
  if (!r.ok) throw fail(r);
  if (r.data.truncated) throw new Error('Too many files in the sync storage to list at once');
  return r.data.tree.filter(f => f.type === 'blob');
}
async function read(cfg, file) {
  const r = await api(cfg, `/git/blobs/${file.sha}`, { raw: true });
  if (!r.ok) throw fail(r);
  return r.data;
}
// A few at a time. Stops at the first failure, and what already arrived is kept.
async function each(list, fn) {
  const queue = [...list]; let stop = false;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length && !stop) try { await fn(queue.shift()); } catch (e) { stop = true; throw e; }
  }));
}

async function look(repo, token) {
  repo = repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, ''); token = token.trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Write the repository as your-name/repository-name');
  if (!token.startsWith('github_pat_')) throw new Error('That is not a fine-grained key. Those start with github_pat_');
  const cfg = { repo, token }, r = await api(cfg, '');
  if (!r.ok) throw fail(r);
  if (r.data.private !== true) throw new Error('That repository is public. Sync only works with a private one.');
  return { cfg, files: await tree(cfg) };
}
const vaultOf = files => files.find(f => f.path === 'vault.json') || null;

// Step 1 of connecting. "vault" says whether a passphrase already exists.
export async function check(repo, token) {
  const { cfg, files } = await look(repo, token), vault = vaultOf(files);
  if (!vault && files.some(f => !/^(README\.md|LICENSE|\.gitignore)$/i.test(f.path))) throw new Error('That repository already has other files in it. Use a new, empty one.');
  return { cfg, vault };
}
export const MIN_PASSPHRASE = 14;
// Step 2. The first device creates the passphrase, later ones enter it.
// "understood" means the owner was warned that a forgotten passphrase cannot be recovered.
export async function connect({ cfg, vault }, passphrase, understood = false) {
  let key;
  if (vault) key = await C.openVault(passphrase, dec.decode(await read(cfg, vault)));
  else {
    if (passphrase.length < MIN_PASSPHRASE) throw new Error(`Use at least ${MIN_PASSPHRASE} characters`);
    if (!understood) throw new Error('Tick the box to confirm you have written it down');
    const v = await C.newVault(passphrase);
    if (!await create(cfg, 'vault.json', enc.encode(v.text))) throw new Error('Another device just set the passphrase. Start again and enter that one.');
    key = v.key;
    for (let i = 0; !vault && i < 6; i++) { if (i) await wait(500 * i); vault = vaultOf(await tree(cfg)); }
    if (!vault) throw new Error('The passphrase was saved, but GitHub is slow to show it. Start again and enter it.');
  }
  await S.forgetSync();
  await S.local.set('sync', { ...cfg, key, vaultSha: vault.sha });
}
// A new access key for the same storage. The passphrase is not needed again.
export async function replaceKey(token) {
  const old = await S.local.get('sync');
  if (!old) throw new Error('Connect first');
  const { cfg, files } = await look(old.repo, token);
  if (vaultOf(files)?.sha !== old.vaultSha) throw new Error('The sync storage was reset or replaced. Disconnect, then connect again.');
  await S.local.set('sync', { ...old, token: cfg.token });
}
export async function disconnect() { await S.local.del('sync'); await S.local.del('lastSync'); }

async function run() {
  const cfg = await S.local.get('sync');
  if (!cfg) throw new Error('Connect first');
  const device = await S.local.get('device'), out = { received: 0, sent: 0, files: 0, problems: 0 };
  const files = await tree(cfg);
  if (vaultOf(files)?.sha !== cfg.vaultSha) throw new Error('The sync storage was reset or replaced. Nothing was changed here. Disconnect, then connect again.');

  // Receive first, so anything of ours that already arrived is not sent twice.
  // A file that cannot be read is reported and tried again next time; the others still arrive.
  const seen = new Set(await S.seenFiles());
  await each(files.filter(f => /^batches\/[\w-]+\/[\w-]+\.bin$/.test(f.path) && !seen.has(f.path)), async f => {
    const bytes = await read(cfg, f);
    let changes;
    try { changes = await C.unsealJSON(cfg.key, f.path, bytes); S.check(changes); }
    catch (e) { console.warn(f.path, e); out.problems++; return; }
    out.received += await S.merge(changes, true);
    await S.markSeen(f.path);
  });
  const have = new Set(await S.mediaIds()), there = new Set();
  await each(files.filter(f => /^media\/[\w-]+\.bin$/.test(f.path)), async f => {
    const id = f.path.slice(6, -4); there.add(id);
    if (have.has(id)) return;
    const bytes = await read(cfg, f);
    let media;
    try {
      const u = new Uint8Array(await C.unseal(cfg.key, f.path, bytes)), n = new DataView(u.buffer).getUint32(0);
      media = { id, ...JSON.parse(dec.decode(u.subarray(4, 4 + n))), data: u.slice(4 + n).buffer };
      await S.checkMedia(media);
    } catch (e) { console.warn(f.path, e); out.problems++; return; }
    if (await S.mergeMedia(media, true)) out.files++;
  });
  await S.markSynced('media', [...there]);

  // Send. Pictures and sounds go before the changes that mention them.
  let total = files.reduce((n, f) => n + (f.size || 0), 0), count = files.length;
  const add = async (path, bytes) => { if (await create(cfg, path, bytes)) { total += bytes.length; count++; } };
  for (const m of await S.waiting('media')) {
    const head = enc.encode(JSON.stringify({ type: m.type, sha256: m.sha256 })), u = new Uint8Array(4 + head.length + m.data.byteLength);
    new DataView(u.buffer).setUint32(0, head.length); u.set(head, 4); u.set(new Uint8Array(m.data), 4 + head.length);
    const path = `media/${m.id}.bin`;
    await add(path, await C.seal(cfg.key, path, u));
    await S.markSynced('media', [m.id]); out.files++;
  }
  const batches = []; let room = 0;
  for (const { event } of await S.waiting('events')) {
    const n = JSON.stringify(event).length;
    if (n > room) { batches.push([]); room = BATCH; }
    batches.at(-1).push(event); room -= n;
  }
  for (const b of batches) {
    const path = `batches/${device}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.bin`;
    await add(path, await C.sealJSON(cfg.key, path, b));
    await S.markSynced('events', b.map(e => e.id));
    await S.markSeen(path);
    out.sent += b.length;
  }
  Object.assign(out, { at: Date.now(), total, count });
  await S.local.set('lastSync', out);
  return out;
}
let running;
export const sync = () => running ||= (navigator.locks ? navigator.locks.request('cramberry-app-sync', run) : run()).finally(() => { running = null; });
