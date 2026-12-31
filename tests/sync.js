// Tests encrypted sync, backup and their screen against a pretend GitHub, in Chromium and WebKit at the same time.
// Usage: node tests/sync.js [chromium|webkit] [folder for pictures of the screen]
const { suite, wait } = require('./browsers.js'), assert = require('assert'), crypto = require('crypto');
suite(__filename, async ({ browser, url, extra, step }) => {
  // The pretend GitHub. Each device reaches it at /gh/<device>/, so one can be cut off alone.
  const gh = { files: new Map(), isPrivate: true, keys: new Set(['github_pat_one', 'github_pat_two']), offline: new Set(), clash: 0, limitAfter: Infinity, loseReply: 0, writes: 0, bad: [] };
  extra['/gh/'] = async (q, r) => {
    const [, , dev, ...rest] = q.url.split('?')[0].split('/'), p = '/' + rest.join('/');
    let body = ''; for await (const d of q) body += d;
    if (gh.offline.has(dev)) return q.socket.destroy();
    const reply = (s, b) => r.writeHead(s, { 'content-type': 'application/json' }).end(Buffer.isBuffer(b) ? b : JSON.stringify(b));
    if (!gh.keys.has((q.headers.authorization || '').replace('Bearer ', ''))) return reply(401, { message: 'Bad credentials' });
    if (--gh.limitAfter < 0) return reply(403, { message: 'API rate limit exceeded' });
    const path = p.replace('/repos/me/sync', '');
    if (path === '') return reply(200, { private: gh.isPrivate });
    if (path === '/git/trees/HEAD') return gh.files.size ? reply(200, { truncated: false, tree: [...gh.files].map(([path, f]) => ({ path, type: 'blob', sha: f.sha, size: f.data.length })) }) : reply(409, { message: 'Git Repository is empty.' });
    if (path.startsWith('/git/blobs/')) return reply(200, [...gh.files.values()].find(f => f.sha === path.slice(11)).data);
    if (path.startsWith('/contents/') && q.method === 'PUT') {
      const name = path.slice(10), b = JSON.parse(body);
      if (gh.clash-- > 0) return reply(409, { message: 'conflict' });
      if (b.sha) gh.bad.push('tried to overwrite ' + name);
      if (gh.files.has(name)) return reply(422, { message: '"sha" wasn\'t supplied.' });
      const data = Buffer.from(b.content, 'base64'); gh.files.set(name, { data, sha: crypto.createHash('sha1').update(data).digest('hex') }); gh.writes++;
      if (gh.loseReply) { gh.loseReply = 0; gh.offline.add(dev); return q.socket.destroy(); } // saved, but the device never hears so
      return reply(201, {});
    }
    gh.bad.push(q.method + ' ' + path); reply(404, { message: 'Not Found' });
  };
  let n = 0;
  const device = async (opts = {}) => {
    const name = 'dev' + ++n, d = await browser.device({ ...opts, init: `{
      const f = window.fetch; window.bad = [];
      window.fetch = (u, o) => { if (!String(u).startsWith('https://api.github.com/')) { window.bad.push('contacted ' + u); } return f(String(u).replace('https://api.github.com', '/gh/${name}'), o); };
      addEventListener('securitypolicyviolation', e => window.bad.push('blocked ' + e.blockedURI));
      addEventListener('error', e => window.bad.push(e.message)); addEventListener('unhandledrejection', e => window.bad.push(String(e.reason)));
      window.confirm = () => true;
    }` });
    const dev = { d, name, open: async () => {
      const t = await d.tab(); await t.goto(url + '#/settings'); Object.assign(dev, t);
      await t.evaluate(async () => { for (const [k, f] of [['S', 'store'], ['Y', 'sync'], ['B', 'backup'], ['F', 'format']]) window[k] = await import(`/app/${f}.js`); });
      await dev.until(() => document.querySelector('section'));
    }, until: async (fn, arg) => { for (let i = 0; i < 100; i++) { if (await dev.evaluate(fn, arg)) return; await wait(50); } throw new Error('Waited too long for ' + fn + ' ' + arg + '. Screen: ' + await dev.evaluate(() => document.body.innerText)); },
      see: text => dev.until(t => document.body.innerText.includes(t), text),
      tap: label => dev.evaluate(l => { const b = [...document.querySelectorAll('button')].find(b => b.textContent === l); if (!b) throw new Error('No button ' + l); b.click(); }, label),
      fill: (label, value) => dev.evaluate(([l, v]) => { [...document.querySelectorAll('label')].find(x => x.firstChild.textContent === l).querySelector('input').value = v; }, [label, value]),
      sync: () => dev.evaluate(() => Y.sync()) };
    await dev.open(); return dev;
  };
  const state = p => p.evaluate(async () => { const o = {}; for (const t of F.RECORDS) o[t] = await S.all(t); o.log = await S.allChanges(); o.media = (await S.allMedia()).map(m => [m.id, m.sha256]); return o; });
  const edit = (p, ref, set, type = 'item') => p.evaluate(c => S.save([c]), { type, ref, set });
  const shots = process.argv[3], shot = (p, name) => shots && p.shot(`${shots}/${process.argv[2]}-${name}.png`);
  const pass = 'correct horse battery ñandú';

  // Connecting, on screen
  const [A, B] = await Promise.all([device({ width: 390, height: 844 }), device()]);
  const connect = async (p, key, repo = 'me/sync') => { await p.fill('Private repository', repo); await p.fill('Access key for this device', key); await p.tap('Check connection'); };
  await shot(A, 'connect');
  await connect(A, 'ghp_classic'); await A.see('not a fine-grained key');
  await connect(A, 'github_pat_bad'); await A.see('did not accept the access key');
  gh.isPrivate = false; await connect(A, 'github_pat_one'); await A.see('repository is public'); gh.isPrivate = true;
  gh.files.set('notes.txt', { data: Buffer.from('x'), sha: '1' }); await connect(A, 'github_pat_one'); await A.see('already has other files'); gh.files.clear();
  step('refuses a classic key, a bad key, a public repository and one already used for something else');
  await connect(A, 'github_pat_one'); await A.see('the synced copy cannot be recovered'); await shot(A, 'passphrase');
  await A.fill('Passphrase', 'short'); await A.fill('Passphrase again', 'short'); await A.tap('Create and connect'); await A.see('at least 14 characters.'); await A.see('Use at least 14 characters');
  await A.fill('Passphrase', pass); await A.fill('Passphrase again', pass + 'x'); await A.tap('Create and connect'); await A.see('passphrases are different');
  await A.fill('Passphrase again', pass); await A.tap('Create and connect'); await A.see('Tick the box'); assert.equal(gh.files.size, 0);
  await A.evaluate(() => { document.querySelector('.banner input').checked = true; }); await A.tap('Create and connect'); await A.see('Waiting to send');
  step('warns that a forgotten passphrase cannot be recovered, and needs the tick');

  await A.evaluate(async () => {
    const image = await S.addMedia('image/png', new TextEncoder().encode('LEAK-IMAGE-7f3e91c0d5a84b26').buffer);
    await S.save([{ type: 'deck', ref: 'd1', set: { name: 'SECRETDECK-c41d8e07b9a2' } }, { type: 'item', ref: 'i1', set: { deck: 'd1', layout: 'both', fields: { front: { text: 'SECRETFRONT-5be2097af164', image }, back: { text: 'ñ SECRETBACK-e80c36d2f715' } } } }]);
  });
  await A.tap('Sync now'); await A.see('sent 2 changes, moved 1 picture or sound.'); await shot(A, 'connected');
  await connect(B, 'github_pat_two'); await B.see('Enter your passphrase');
  await B.fill('Passphrase', 'wrong'); await B.tap('Connect'); await B.see('does not match');
  await B.fill('Passphrase', pass.normalize('NFD')); await B.tap('Connect'); await B.see('Waiting to send');
  await B.tap('Sync now'); await B.see('Received 2 changes'); assert.deepEqual(await state(A), await state(B)); await shot(B, 'desk');
  step('a second device with its own key: wrong passphrase refused, right one brings everything');
  for (const [k, f] of gh.files) for (const w of ['LEAK-IMAGE-7f3e91c0d5a84b26', 'SECRETDECK-c41d8e07b9a2', 'SECRETFRONT-5be2097af164', 'SECRETBACK-e80c36d2f715', 'github_pat', 'image/png', 'correct horse']) assert(!f.data.includes(w) && !k.includes(w), `${w} readable in ${k}`);
  step('nothing readable in the synced files');

  // Offline on both, batches, lost replies
  gh.offline = new Set([A.name, B.name]);
  for (const g of [1, 2, 3]) await A.evaluate(g => S.review('i1/forward', g, 'flashcards'), g);
  await B.evaluate(() => S.review('i1/forward', 4, 'flashcards')); await B.evaluate(() => S.remove('item', 'i1')); await edit(A, 'i1', { notes: 'edited while deleted elsewhere' });
  await A.tap('Sync now'); await A.see('Could not reach GitHub'); gh.offline.clear();
  const before = gh.files.size; gh.clash = 2; await Promise.all([A.sync(), B.sync()]); assert.equal(gh.files.size, before + 2);
  await A.sync(); await B.sync(); assert.equal(gh.files.size, before + 2); assert.deepEqual(await state(A), await state(B));
  assert.equal((await A.evaluate(() => S.history('review', 'i1/forward'))).length, 4);
  step('both offline: all 4 reviews kept, one file per device even when they save at once, nothing sent twice');
  assert.equal((await B.evaluate(() => S.trash()))[0].record.notes, 'edited while deleted elsewhere'); await B.evaluate(() => S.restore('item', 'i1')); await B.sync(); await A.sync();
  assert.equal((await A.evaluate(() => S.find('item', 'i1'))).deleted, false); step('deleted on one device, edited on the other: the edit is in the Trash copy, and restoring syncs');
  await edit(A, 'i1', { notes: 'lost reply' }); gh.loseReply = 1; await assert.rejects(A.sync(), /Could not reach/); gh.offline.clear();
  assert.equal((await A.sync()).sent, 0); await B.sync(); assert.equal((await B.evaluate(() => S.find('item', 'i1'))).notes, 'lost reply');
  step('connection lost right after sending: noticed next time, not sent again');

  // Keys
  gh.keys.delete('github_pat_one'); await assert.rejects(A.sync(), /did not accept the access key/); await B.sync();
  gh.keys.add('github_pat_new'); await A.tap('Replace access key'); await A.see('New access key'); await A.fill('New access key for this device', 'github_pat_new'); await A.tap('Use this key'); await A.see('Key replaced'); await A.sync();
  step("one device's key cancelled: the other keeps working, and a new key needs no passphrase");

  // Reopening, damage, reset
  await A.d.restart(); await A.open(); await A.sync(); step('still connected after closing and reopening the browser');
  await edit(A, 'i1', { notes: 'good one' }); await A.sync(); await edit(A, 'i1', { example: 'bad one' }); await A.sync();
  const last = [...gh.files.keys()].pop(), f = gh.files.get(last), keep = { ...f }; f.data = Buffer.from(f.data); f.data[40] ^= 1; f.sha = 'tampered';
  let r = await B.sync(); assert.equal(r.problems, 1); assert.equal((await B.evaluate(() => S.find('item', 'i1'))).notes, 'good one');
  gh.files.set(last, keep); r = await B.sync(); assert.equal(r.problems, 0); assert.equal((await B.evaluate(() => S.find('item', 'i1'))).example, 'bad one');
  step('a tampered file is reported, the rest still arrives, and it recovers once the file is right');

  // A new device with a long history, interrupted halfway
  for (let i = 0; i < 40; i++) { await edit(A, 'n' + i, { deck: 'd1', layout: 'basic', fields: { front: { text: 'q' + i }, back: { text: 'a' + i } } }); await A.sync(); }
  const C = await device(); await C.evaluate(async p => Y.connect(await Y.check('me/sync', 'github_pat_two'), p), pass);
  gh.limitAfter = 20; await assert.rejects(C.sync(), /slow down/); const part = (await state(C)).log.length; gh.limitAfter = Infinity;
  assert(part > 0); const got = await C.sync(); assert(got.received < (await state(C)).log.length); assert.deepEqual(await state(C), await state(A));
  step('a new device stopped halfway by GitHub continues where it stopped');

  // Very large first sync
  const files = gh.files.size; await C.evaluate(async () => { const l = []; for (let i = 0; i < 120; i++) l.push({ type: 'item', ref: 'big' + i, set: { notes: 'x'.repeat(49000) } }); await S.save(l); }); r = await C.sync();
  assert.equal(gh.files.size - files, 2); await A.sync(); assert.equal((await A.evaluate(() => S.find('item', 'big119'))).notes.length, 49000); step('a very large first sync is split into files of a safe size');

  // Backup
  const text = await A.evaluate(async () => (await B.exportBackup()).text());
  assert(!text.includes('github_pat') && !text.includes('horse')); const E = await device(), load = t => E.evaluate(t => B.importBackup(t), t);
  for (const [t, why] of [['hello', /not a Cramberry/], ['{"format":"cramberry-backup","version":1,"events":[],"media":[]}', /not a Cramberry/], [text.replace('SECRETDECK-c41d8e07b9a2', 'SECRETDUCK-c'), /damaged/], [text.replace('"data":"TEVB', '"data":"TEVC'), /damaged/], [text.slice(0, -5), /damaged/], [text.replace('"version":1', '"version":2'), /newer version/]]) await assert.rejects(load(t), why);
  assert.equal((await state(E)).log.length + (await state(E)).media.length, 0);
  await load(text); assert.deepEqual(await state(E), await state(A)); assert.deepEqual(await load(text), { changes: 0, files: 0 });
  step('backup restores everything exactly, including the Trash and history; damaged files change nothing');
  const w = gh.writes; await E.evaluate(async p => Y.connect(await Y.check('me/sync', 'github_pat_two'), p), pass); r = await E.sync(); assert.deepEqual([r.sent, r.received, gh.writes], [0, 0, w]);
  step('connecting a restored device sends no duplicates');

  gh.files.delete('vault.json'); const was = (await state(A)).log.length; await assert.rejects(A.sync(), /reset or replaced/); assert.equal((await state(A)).log.length, was); step('a wiped sync storage is noticed and nothing here changes');
  for (const p of [A, B, C, E]) assert.deepEqual(await p.evaluate(() => window.bad), []);
  assert(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'too wide for a phone'); assert.deepEqual(gh.bad, []);
  step('contacts only the sync address, never overwrites a file, no page errors, fits a phone');
  for (const p of [A, B, C, E]) await p.d.close();
});
