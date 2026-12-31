// Encrypted sync through a private GitHub repository.
//   vault.json                    salt and a passphrase check (no secrets)
//   batches/<device>/<name>.bin   one encrypted file per device per sync, only ever added
//   media/<id>.bin                one encrypted file per picture or sound
import * as S from './store.js';
import * as C from './crypt.js';
const API = 'https://api.github.com';
const enc = new TextEncoder(), dec = new TextDecoder();
const wait = ms => new Promise(r => setTimeout(r, ms));

async function api(cfg, path, opt = {}) {
  const offline = 'This device is offline. Your changes are saved here and will sync later.';
  if (!navigator.onLine) throw new Error(offline);
  try {
    return await fetch(`${API}/repos/${cfg.repo}${path}`, {
      ...opt, cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(60000),
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }
    });
  } catch { throw new Error(navigator.onLine ? 'Could not reach GitHub. Try again.' : offline); }
}
async function fail(r) {
  const m = await r.json().then(j => j.message, () => '');
  if (r.status === 401) return new Error('GitHub did not accept the access key. It may be mistyped, expired or cancelled.');
  if (r.status === 404) return new Error('Repository not found. Check the name, and that the key was given access to it.');
  if (r.status === 403 && /rate limit/i.test(m)) return new Error('GitHub asked us to slow down. Wait a few minutes and try again.');
  if (r.status === 403) return new Error('The key is missing permission. It needs Contents: Read and write.');
  return new Error(`GitHub error ${r.status}: ${m}`);
}
// Adds a new file. Never sends a "sha", so GitHub refuses to overwrite an existing one.
async function create(cfg, path, bytes) {
  for (let i = 0; ; i++) {
    const r = await api(cfg, `/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message: 'sync', content: S.b64(bytes) }) });
    if (r.ok) return true;
    if (r.status === 422) return false; // already there
    // 409 means another device was saving at the same moment
    if ((r.status !== 409 && r.status < 500) || i >= 5) throw await fail(r);
    await wait(300 * 2 ** i + Math.random() * 300);
  }
}
async function tree(cfg) {
  const r = await api(cfg, '/git/trees/HEAD?recursive=1');
  if (r.status === 409) return []; // brand new, empty repository
  if (!r.ok) throw await fail(r);
  const t = await r.json();
  if (t.truncated) throw new Error('Too many files in the sync storage to list at once');
  return t.tree.filter(f => f.type === 'blob');
}
async function read(cfg, file) {
  const r = await api(cfg, `/git/blobs/${file.sha}`, { raw: true });
  if (!r.ok) throw await fail(r);
  return r.arrayBuffer();
}

// Step 1 of connecting. Says whether a passphrase already exists.
export async function check(repo, token) {
  repo = repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, ''); token = token.trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Write the repository as your-name/repository-name');
  if (!token.startsWith('github_pat_')) throw new Error('That is not a fine-grained key. Those start with github_pat_');
  const cfg = { repo, token };
  const r = await api(cfg, '');
  if (!r.ok) throw await fail(r);
  if ((await r.json()).private !== true) throw new Error('That repository is public. Sync only works with a private one.');
  const files = await tree(cfg);
  return { cfg, vault: files.find(f => f.path === 'vault.json') || null };
}
// Step 2: first device creates the passphrase, later devices enter it.
export async function connect({ cfg, vault }, passphrase) {
  let key;
  if (vault) key = await C.openVault(passphrase, dec.decode(await read(cfg, vault)));
  else {
    const v = await C.newVault(passphrase);
    if (!await create(cfg, 'vault.json', enc.encode(v.text))) throw new Error('Another device just set the passphrase. Start again and enter that one.');
    key = v.key;
    for (let i = 0; !vault && i < 6; i++) { if (i) await wait(500 * i); vault = (await tree(cfg)).find(f => f.path === 'vault.json'); }
    if (!vault) throw new Error('The passphrase was saved, but GitHub is slow to show it. Start again and enter it.');
  }
  await S.resetSyncMarks();
  await S.set('sync', { ...cfg, key, vaultSha: vault.sha });
}
export async function disconnect() { await S.del('sync'); await S.del('lastSync'); }

async function run() {
  const cfg = await S.get('sync');
  if (!cfg) throw new Error('Connect first');
  const t0 = performance.now(), device = await S.get('device');
  const out = { received: 0, sent: 0, files: 0, problems: 0 };
  const files = await tree(cfg);
  if (files.find(f => f.path === 'vault.json')?.sha !== cfg.vaultSha) throw new Error('The sync storage was reset or replaced. Nothing was changed here. Disconnect, then connect again.');

  // Receive first, so anything of ours that already arrived is not sent twice.
  const seen = new Set(await S.seenKeys());
  for (const f of files.filter(f => f.path.startsWith('batches/') && !seen.has(f.path))) {
    const bytes = await read(cfg, f);
    try { out.received += await S.mergeEvents(await C.unsealJSON(cfg.key, f.path, bytes), true); }
    catch (e) { console.warn(f.path, e); out.problems++; continue; }
    await S.markSeen(f.path);
  }
  const have = new Map((await S.allRows('media')).map(m => [m.id, m]));
  const there = new Set();
  for (const f of files.filter(f => /^media\/[\w-]+\.bin$/.test(f.path))) {
    const id = f.path.slice(6, -4); there.add(id);
    if (have.has(id)) continue;
    const bytes = await read(cfg, f);
    try {
      const u = new Uint8Array(await C.unseal(cfg.key, f.path, bytes));
      const n = new DataView(u.buffer).getUint32(0);
      const head = JSON.parse(dec.decode(u.subarray(4, 4 + n)));
      await S.putMedia({ id, ...head, data: u.slice(4 + n).buffer }, true);
      out.files++;
    } catch (e) { console.warn(f.path, e); out.problems++; }
  }
  await S.markSynced('media', [...there]);

  // Send. Pictures and sounds go before the batch that mentions them.
  let total = files.reduce((n, f) => n + (f.size || 0), 0), count = files.length;
  const add = async (path, bytes) => { if (await create(cfg, path, bytes)) { total += bytes.length; count++; } };
  for (const m of (await S.allRows('media')).filter(m => !there.has(m.id))) {
    const head = enc.encode(JSON.stringify({ type: m.type, sha256: m.sha256 }));
    const u = new Uint8Array(4 + head.length + m.data.byteLength);
    new DataView(u.buffer).setUint32(0, head.length); u.set(head, 4); u.set(new Uint8Array(m.data), 4 + head.length);
    const path = `media/${m.id}.bin`;
    await add(path, await C.seal(cfg.key, path, u));
    await S.markSynced('media', [m.id]); out.files++;
  }
  const mine = (await S.allRows('events')).filter(r => !r.synced);
  if (mine.length) {
    const path = `batches/${device}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.bin`;
    await add(path, await C.sealJSON(cfg.key, path, mine.map(r => r.event)));
    await S.markSynced('events', mine.map(r => r.id));
    await S.markSeen(path);
    out.sent = mine.length;
  }
  Object.assign(out, { at: Date.now(), seconds: (performance.now() - t0) / 1000, total, count });
  await S.set('lastSync', out);
  return out;
}
let running;
export const sync = () => running ||= (navigator.locks ? navigator.locks.request('cramberry-sync', run) : run()).finally(() => { running = null; });
