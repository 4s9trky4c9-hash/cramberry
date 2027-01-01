// Tests encrypted sync, backup and their screen against a pretend Supabase, in Chromium and WebKit at the same time.
// Usage: node tests/sync.js [chromium|webkit] [folder for pictures of the screen]
const { suite, wait } = require('./browsers.js'), assert = require('assert'), crypto = require('crypto');
suite(__filename, async ({ browser, url, extra, step }) => {
  // The pretend Supabase. Each device reaches it at /sb/<device>/, so one can be cut off alone.
  // The setup script itself is checked separately, on a real Postgres.
  const ME = 'user-1', sb = { rows: new Map(), objects: new Map(), access: new Map(), refresh: new Map(), password: 'pw-LEAK-55aa', seq: 0, ready: true, offline: new Set(), limitAfter: Infinity, loseReply: 0, writes: 0, asked: [], bad: [] };
  let tokens = 0;
  extra['/sb/'] = async (q, r) => {
    const u = new URL(q.url, 'http://x'), [, , dev, ...rest] = u.pathname.split('/'), p = '/' + rest.join('/'), chunks = [];
    for await (const d of q) chunks.push(d);
    const body = Buffer.concat(chunks), json = () => JSON.parse(body);
    if (sb.offline.has(dev)) return q.socket.destroy();
    const reply = (s, b) => r.writeHead(s, { 'content-type': 'application/json' }).end(Buffer.isBuffer(b) ? b : b === undefined ? '' : JSON.stringify(b));
    if (!q.headers.apikey) return reply(401, { message: 'No API key found in request' });
    const session = uid => { const n = ++tokens; sb.access.set('a' + n, { uid, dev }); sb.refresh.set('r' + n, { uid, dev }); return { access_token: 'a' + n, refresh_token: 'r' + n, expires_in: 3600, user: { id: uid, email: 'me@example.com' } }; };
    if (p === '/auth/v1/token') {
      if (u.searchParams.get('grant_type') === 'password') return json().email === 'me@example.com' && json().password === sb.password ? reply(200, session(ME)) : reply(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      const was = sb.refresh.get(json().refresh_token); sb.refresh.delete(json().refresh_token); // each renewal works once
      return was ? reply(200, session(was.uid)) : reply(400, { msg: 'Invalid Refresh Token' });
    }
    const token = (q.headers.authorization || '').replace('Bearer ', ''), who = sb.access.get(token);
    if (!who) return p.startsWith('/storage/') ? reply(400, { statusCode: '403', error: 'Unauthorized', message: 'jwt expired' }) : reply(401, { code: 'PGRST301', message: 'JWT expired' });
    if (p === '/auth/v1/logout') { if (u.search !== '?scope=local') sb.bad.push('signed out everywhere'); sb.access.delete(token); return reply(204); }
    if (--sb.limitAfter < 0) return reply(429, { message: 'Too many requests' });
    const lose = () => { if (!sb.loseReply) return false; sb.loseReply = 0; sb.offline.add(dev); q.socket.destroy(); return true; }; // saved, but the device never hears so
    if (p === '/rest/v1/cramberry_files') {
      if (!sb.ready) return reply(404, { code: 'PGRST205', message: 'Could not find the table' });
      if (q.method === 'POST') {
        const b = json(); if (sb.rows.has(b.path)) return reply(409, { code: '23505', message: 'duplicate key' });
        sb.rows.set(b.path, { ...b, seq: ++sb.seq }); sb.writes++;
        return lose() || reply(201);
      }
      if (q.method === 'GET') {
        let list = [...sb.rows.values()].sort((a, b) => a.seq - b.seq);
        for (const [k, op] of u.searchParams) if (k === 'path') { const [, how, v] = op.match(/^(eq|neq)\.(.*)$/); list = list.filter(x => (x.path === v) === (how === 'eq')); } else if (k === 'seq') list = list.filter(x => x.seq > +op.match(/^gt\.(\d+)$/)[1]);
        list = list.slice(0, Math.min(1000, +(u.searchParams.get('limit') || 1000)));
        const cols = u.searchParams.get('select').split(','); if (cols.includes('path')) sb.asked.push([dev, list.length]);
        return reply(200, list.map(x => Object.fromEntries(cols.map(c => [c, x[c]]))));
      }
    }
    const o = p.match(/^\/storage\/v1\/object\/(authenticated\/)?cramberry\/(.+)$/);
    if (o && o[2].startsWith(who.uid + '/')) {
      if (q.method === 'POST' && !o[1]) { if (sb.objects.has(o[2])) return reply(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }); sb.objects.set(o[2], body); sb.writes++; return reply(200, { Key: o[2] }); }
      if (q.method === 'GET' && o[1]) return sb.objects.has(o[2]) ? reply(200, sb.objects.get(o[2])) : reply(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    }
    sb.bad.push(q.method + ' ' + p); reply(404, { message: 'Not Found' });
  };
  let n = 0;
  const device = async (opts = {}) => {
    const name = 'dev' + ++n, d = await browser.device({ ...opts, init: `{
      const f = window.fetch; window.bad = [];
      window.fetch = (u, o) => { if (!String(u).startsWith('https://rjoxlfptovpxauhnolva.supabase.co/')) { window.bad.push('contacted ' + u); } return f(String(u).replace('https://rjoxlfptovpxauhnolva.supabase.co', '/sb/${name}'), o); };
      addEventListener('securitypolicyviolation', e => window.bad.push('blocked ' + e.blockedURI));
      addEventListener('error', e => window.bad.push(e.message)); addEventListener('unhandledrejection', e => window.bad.push(String(e.reason)));
      window.confirm = () => true;
      const later = window.setTimeout; window.setTimeout = (fn, ms, ...a) => ms > 20000 ? (window.due = fn, window.dueIn = ms, -1) : later(fn, ms, ...a); // the tests decide when a background sync is due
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

  let r;
  // Signing in, on screen
  const [A, B] = await Promise.all([device({ width: 390, height: 844 }), device()]);
  const signIn = async (p, password = sb.password) => { await p.fill('Email', 'me@example.com'); await p.fill('Password', password); await p.tap('Sign in'); };
  await A.see('same email and password as GYST'); await shot(A, 'signin');
  await signIn(A, 'nope'); await A.see('did not work');
  sb.ready = false; await signIn(A); await A.see('not set up for Cramberry yet'); sb.ready = true; assert.equal((await A.evaluate(() => Y.status())).signedIn, false);
  step('refuses a wrong password, and says so if the setup script was not run');
  await signIn(A); await A.see('the synced copy cannot be recovered'); await shot(A, 'passphrase');
  await A.fill('Passphrase', 'short'); await A.fill('Passphrase again', 'short'); await A.tap('Create and connect'); await A.see('at least 14 characters.'); await A.see('Use at least 14 characters');
  await A.fill('Passphrase', pass); await A.fill('Passphrase again', pass + 'x'); await A.tap('Create and connect'); await A.see('passphrases are different');
  await A.fill('Passphrase again', pass); await A.tap('Create and connect'); await A.see('Tick the box'); assert.equal(sb.rows.size, 0);
  await A.evaluate(() => { document.querySelector('.banner input').checked = true; }); await A.tap('Create and connect'); await A.see('Waiting to send');
  await A.until(async () => (await Y.status()).last);
  step('warns that a forgotten passphrase cannot be recovered, and needs the tick');

  await A.evaluate(async () => {
    const image = await S.addMedia('image/png', new TextEncoder().encode('LEAK-IMAGE-7f3e91c0d5a84b26').buffer);
    await S.save([{ type: 'deck', ref: 'd1', set: { name: 'SECRETDECK-c41d8e07b9a2' } }, { type: 'item', ref: 'i1', set: { deck: 'd1', layout: 'both', fields: { front: { text: 'SECRETFRONT-5be2097af164', image }, back: { text: 'ñ SECRETBACK-e80c36d2f715' } } } }]);
  });
  await A.tap('Sync now'); await A.see('sent 2 changes, moved 1 picture or sound.'); await shot(A, 'connected');
  await signIn(B); await B.see('Enter your Cramberry passphrase');
  await B.fill('Passphrase', 'wrong'); await B.tap('Connect'); await B.see('does not match');
  await B.fill('Passphrase', pass.normalize('NFD')); await B.tap('Connect'); await B.see('Waiting to send');
  await B.until(async () => (await Y.status()).last?.received === 2); assert.deepEqual(await state(A), await state(B)); await shot(B, 'desk');
  step('a second device: wrong passphrase refused, right one brings everything by itself');
  const kept = [...[...sb.rows.values()].flatMap(x => [[x.path, Buffer.from(x.data)], [x.path, Buffer.from(x.data, 'base64')]]), ...sb.objects]; assert.equal(sb.objects.size, 1);
  for (const [k, f] of kept) for (const w of ['LEAK-IMAGE-7f3e91c0d5a84b26', 'SECRETDECK-c41d8e07b9a2', 'SECRETFRONT-5be2097af164', 'SECRETBACK-e80c36d2f715', sb.password, 'image/png', 'correct horse']) assert(!f.includes(w) && !k.includes(w), `${w} readable in ${k}`);
  step('nothing readable in the synced files');

  // Offline on both, batches, lost replies
  sb.offline = new Set([A.name, B.name]);
  for (const g of [1, 2, 3]) await A.evaluate(g => S.review('i1/forward', g, 'flashcards'), g);
  await B.evaluate(() => S.review('i1/forward', 4, 'flashcards')); await B.evaluate(() => S.remove('item', 'i1')); await edit(A, 'i1', { notes: 'edited while deleted elsewhere' });
  await A.tap('Sync now'); await A.see('Could not reach the sync server'); sb.offline.clear();
  const before = sb.rows.size; await Promise.all([A.sync(), B.sync()]); assert.equal(sb.rows.size, before + 2);
  await A.sync(); await B.sync(); assert.equal(sb.rows.size, before + 2); assert.deepEqual(await state(A), await state(B));
  assert.equal((await A.evaluate(() => S.history('review', 'i1/forward'))).length, 4);
  step('both offline: all 4 reviews kept, one file per device even when they save at once, nothing sent twice');
  // Undo travels too, and the review it is about stays on both.
  const due = p => p.evaluate(async () => (await S.stateOf('undo1/forward'))?.due || null); await A.evaluate(async () => { await S.save([{ type: 'item', ref: 'undo1', set: { deck: 'd1', layout: 'basic', fields: { front: { text: 'u' }, back: { text: 'v' } } } }]); window.first = (await S.review('undo1/forward', 1, 'flashcards'))[0].id; });
  await A.sync(); await B.sync(); assert(await due(B)); await A.evaluate(() => S.undoReview('undo1/forward', first)); await A.sync(); await B.sync(); assert.deepEqual([await due(A), await due(B), (await B.evaluate(() => S.history('review', 'undo1/forward'))).length], [null, null, 1]); assert.deepEqual(await state(A), await state(B)); step('an undone answer stops counting on the other device too');
  await A.evaluate(() => S.save([{ type: 'item', ref: 'undo1', set: { hint: 'MYSECRETHINT' } }])); await A.sync(); await B.sync(); assert.equal((await B.evaluate(() => S.find('item', 'undo1'))).hint, 'MYSECRETHINT'); assert(!JSON.stringify([...sb.rows.values()]).includes('MYSECRETHINT')); step('a hint reaches the other device, and cannot be read on the way');
  assert.equal((await B.evaluate(() => S.trash()))[0].record.notes, 'edited while deleted elsewhere'); await B.evaluate(() => S.restore('item', 'i1')); await B.sync(); await A.sync();
  assert.equal((await A.evaluate(() => S.find('item', 'i1'))).deleted, false); step('deleted on one device, edited on the other: the edit is in the Trash copy, and restoring syncs');
  await edit(A, 'i1', { notes: 'lost reply' }); sb.loseReply = 1; await assert.rejects(A.sync(), /Could not reach/); sb.offline.clear();
  assert.equal((await A.sync()).sent, 0); await B.sync(); assert.equal((await B.evaluate(() => S.find('item', 'i1'))).notes, 'lost reply');
  step('connection lost right after sending: noticed next time, not sent again');

  // The sign-in: renewed by itself, and ended by the server
  sb.access.clear(); await Promise.all([A.sync(), B.sync()]); await A.evaluate(async () => { const id = await S.addMedia('image/png', new Uint8Array([1, 2, 3]).buffer); await S.save([{ type: 'item', ref: 'i1', set: { fields: { front: { text: 'q', image: id }, back: { text: 'a' } } } }]); });
  await A.sync(); sb.access.clear(); await B.sync(); assert.deepEqual(await state(A), await state(B)); step('an expired sign-in is renewed by itself');
  for (const m of [sb.access, sb.refresh]) for (const [k, v] of m) if (v.dev === A.name) m.delete(k);
  await edit(A, 'i1', { notes: 'while signed out' }); await assert.rejects(A.sync(), /signed out of sync/); await B.sync();
  await A.evaluate(() => { location.hash = '#/'; }); await A.see('This device was signed out of sync'); await A.evaluate(() => { location.hash = '#/settings'; });
  await A.see('the passphrase is not needed'); await shot(A, 'ended'); await signIn(A); await A.see('Waiting to send'); await A.until(async () => (await Y.status()).waiting === 0);
  await B.sync(); assert.equal((await B.evaluate(() => S.find('item', 'i1'))).notes, 'while signed out');
  step('one device signed out by the server: Today says so, the other keeps working, and signing in again needs no passphrase');

  // By itself
  await A.evaluate(() => { window.due = null; }); await edit(A, 'i1', { notes: 'sent by itself' }); assert.equal(await A.evaluate(() => window.dueIn > 20000 && window.dueIn <= 30000), true);
  await A.evaluate(() => window.due()); assert.equal((await A.evaluate(() => Y.status())).waiting, 0);
  const all = sb.rows.size; r = await B.evaluate(() => Y.sync(false)); assert.equal(r.received, 1); const incremental = await B.evaluate(() => Y.status()), whole = await B.sync(); assert.equal(incremental.last.total, whole.total); assert.equal(sb.rows.size, all);
  sb.offline.add(A.name); await edit(A, 'i1', { notes: 'no connection' }); await A.evaluate(() => window.due()); await A.see('Could not reach the sync server'); assert.equal((await A.evaluate(() => Y.status())).waiting, 1);
  await A.evaluate(() => S.local.set('lastSync', { at: Date.now() - 9e7, total: 0 })); await A.evaluate(() => { location.hash = '#/'; }); await A.see('Not synced for more than a day. 1 change is only on this device'); await shot(A, 'today');
  sb.offline.clear(); await A.evaluate(() => dispatchEvent(new Event('online'))); await A.evaluate(() => Y.auto()); assert.equal((await A.evaluate(() => Y.status())).waiting, 0); await A.evaluate(() => { location.hash = '#/settings'; }); await A.see('Waiting to send'); await B.sync();
  step('changes are sent by themselves, a failed try is shown calmly and repeated, and Today warns after a day');

  // Reopening, damage, reset
  await A.d.restart(); await A.open(); await A.sync(); step('still connected after closing and reopening the browser');
  await edit(A, 'i1', { notes: 'good one' }); await A.sync(); await edit(A, 'i1', { example: 'bad one' }); await A.sync();
  const last = [...sb.rows.keys()].pop(), f = sb.rows.get(last), keep = { ...f }, spoilt = Buffer.from(f.data, 'base64'); spoilt[40] ^= 1; f.data = spoilt.toString('base64');
  r = await B.sync(); assert.equal(r.problems, 1); assert.equal((await B.evaluate(() => S.find('item', 'i1'))).notes, 'good one');
  sb.rows.set(last, keep); r = await B.evaluate(() => Y.sync(false)); assert.equal(r.problems, 0); assert.equal((await B.evaluate(() => S.find('item', 'i1'))).example, 'bad one');
  step('a tampered file is reported, the rest still arrives, and it recovers once the file is right');

  // A new device with a long history, interrupted halfway
  for (let i = 0; i < 40; i++) { await edit(A, 'n' + i, { deck: 'd1', layout: 'basic', fields: { front: { text: 'q' + i }, back: { text: 'a' + i } } }); await A.sync(); }
  const join = p => p.evaluate(async ([pw, p]) => { await Y.signIn('me@example.com', pw); await Y.connect(await Y.check(), p); }, [sb.password, pass]);
  const C = await device(); await join(C);
  sb.limitAfter = 20; await assert.rejects(C.sync(), /slow down/); await wait(500); const part = (await state(C)).log.length; sb.limitAfter = Infinity; // files already on their way still finish
  assert(part > 0); const got = await C.sync(); assert.equal(got.received, (await state(C)).log.length - part); assert.deepEqual(await state(C), await state(A));
  step('a new device stopped halfway by the server continues where it stopped');

  // Very large first sync
  const files = sb.rows.size; await C.evaluate(async () => { const l = []; for (let i = 0; i < 120; i++) l.push({ type: 'item', ref: 'big' + i, set: { notes: 'x'.repeat(49000) } }); await S.save(l); }); r = await C.sync();
  assert.equal(sb.rows.size - files, 3); await A.sync(); assert.equal((await A.evaluate(() => S.find('item', 'big119'))).notes.length, 49000); step('a very large first sync is split into files of a safe size');

  // Backup
  const text = await A.evaluate(async () => (await B.exportBackup()).text());
  assert(!text.includes(sb.password) && !text.includes('access_token') && !text.includes('me@example.com') && !text.includes('horse')); const E = await device(), load = t => E.evaluate(t => B.importBackup(t), t);
  for (const [t, why] of [['hello', /not a Cramberry/], ['{"format":"cramberry-backup","version":1,"events":[],"media":[]}', /not a Cramberry/], [text.replace('SECRETDECK-c41d8e07b9a2', 'SECRETDUCK-c'), /damaged/], [text.replace('"data":"TEVB', '"data":"TEVC'), /damaged/], [text.slice(0, -5), /damaged/], [text.replace('"version":1', '"version":2'), /newer version/]]) await assert.rejects(load(t), why);
  assert.equal((await state(E)).log.length + (await state(E)).media.length, 0);
  await load(text); assert.deepEqual(await state(E), await state(A)); assert.deepEqual(await load(text), { changes: 0, files: 0 });
  step('backup restores everything exactly, including the Trash and history; damaged files change nothing');
  const w = sb.writes; await join(E); r = await E.sync(); assert.deepEqual([r.sent, r.received, sb.writes], [0, 0, w]);
  step('connecting a restored device sends no duplicates');

  sb.rows.delete('vault.json'); const was = (await state(A)).log.length; await assert.rejects(A.sync(), /reset or replaced/); assert.equal((await state(A)).log.length, was); step('a wiped sync storage is noticed and nothing here changes');
  await A.tap('Sign out'); await A.see('same email and password'); assert.equal((await state(A)).log.length, was); await assert.rejects(A.sync(), /Sign in first/); step('signing out on one device keeps its cards');
  for (const p of [A, B, C, E]) assert.deepEqual(await p.evaluate(() => window.bad), []);
  assert(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'too wide for a phone'); assert.deepEqual(sb.bad, []);
  step('contacts only the sync address, never overwrites a file, no page errors, fits a phone');
  for (const p of [A, B, C, E]) await p.d.close();
});
