// Runs the page in Chromium against a pretend GitHub. Usage: node tests/e2e.js [screenshot folder]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), assert = require('assert');
const root = path.join(__dirname, '..'), shots = process.argv[2];
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', wav: 'audio/wav', webmanifest: 'application/manifest+json' };
const server = http.createServer((q, r) => {
  let p = q.url.split('?')[0]; if (!p.startsWith('/cramberry/')) return r.writeHead(404).end();
  p = path.join(root, p.slice(10) === '/' ? 'index.html' : p.slice(11));
  fs.readFile(p, (e, d) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'text/plain' }).end(d));
});
const gh = { files: new Map(), isPrivate: true, puts: 0, clash: 0, requests: [] };
async function github(route) {
  const q = route.request(), u = new URL(q.url()), p = u.pathname.replace('/repos/me/sync', '');
  const reply = (status, body) => route.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, ...(Buffer.isBuffer(body) ? { body } : { json: body }) });
  gh.requests.push(q.url());
  if (q.headers().authorization !== 'Bearer github_pat_good') return reply(401, { message: 'Bad credentials' });
  if (p === '') return reply(200, { private: gh.isPrivate });
  if (p === '/git/trees/HEAD') return gh.files.size ? reply(200, { truncated: false, tree: [...gh.files].map(([path, f]) => ({ path, type: 'blob', sha: f.sha, size: f.data.length })) }) : reply(409, { message: 'Git Repository is empty.' });
  if (p.startsWith('/git/blobs/')) return reply(200, [...gh.files.values()].find(f => f.sha === p.slice(11)).data);
  if (p.startsWith('/contents/') && q.method() === 'PUT') {
    const name = p.slice(10), b = q.postDataJSON();
    if (gh.clash-- > 0) return reply(409, { message: 'conflict' });
    if (gh.files.has(name) && !b.sha) return reply(422, { message: '"sha" wasn\'t supplied.' });
    const data = Buffer.from(b.content, 'base64'); gh.files.set(name, { data, sha: crypto.createHash('sha1').update(data).digest('hex') }); gh.puts++;
    return reply(201, {});
  }
  reply(404, { message: 'Not Found' });
}
// Long, unique markers: scrambled data cannot contain them by chance, as it once did the letters "Mac".
const LEAK = { answer: 'LEAK-ANSWER-3d9f61b7c2e84a05', kind: 'LEAK-KIND-8a41f7c3' }; // a device name has at most 20 characters
(async () => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/cramberry/`, browser = await chromium.launch(), errors = [], strays = [];
  const device = async (kind, viewport) => {
    const c = await browser.newContext({ viewport, acceptDownloads: true });
    await c.addInitScript(() => { delete window.showSaveFilePicker;
      Object.defineProperty(navigator, 'onLine', { get: () => true }); // some devices wrongly always say this
      Object.defineProperty(speechSynthesis, 'getVoices', { value: () => [{ name: 'Mónica', lang: 'es-ES', localService: true }, { name: 'Cloud', lang: 'es-MX', localService: false }, { name: 'Samantha', lang: 'en-US', localService: true }] }); });
    await c.route('https://api.github.com/**', r => c.noNet ? r.abort('internetdisconnected') : github(r));
    const p = await c.newPage(); p.setDefaultTimeout(6000);
    p.on('request', q => { if (!/^(http:\/\/localhost|https:\/\/api\.github\.com|blob:)/.test(q.url())) strays.push(q.url()); });
    p.on('requestfailed', q => {}); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => /Content Security/.test(m.text()) && errors.push(m.text())); p.on('dialog', d => d.accept());
    await p.goto(url); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.getByText('Ready to open offline').waitFor();
    await p.locator('select').selectOption(kind);
    return p;
  };
  const go = async (p, t) => {
    const was = await p.locator('#main').getAttribute('data-drawn');
    await p.locator('#tabs').getByRole('button', { name: t, exact: true }).click();
    await p.waitForFunction(([w, t]) => { const d = document.querySelector('#main').dataset.drawn; return d !== w && d.startsWith(t); }, [was, t]);
  };
  const tap = (p, n) => p.locator('#main').getByRole('button', { name: n, exact: true }).click();
  const toast = (p, t) => p.locator('#toast').filter({ hasText: t }).waitFor().catch(async () => { throw new Error('Expected "' + t + '", page says "' + await p.locator('#toast').textContent() + '"'); });
  const sync = async p => { await go(p, 'Sync'); await p.evaluate(() => { document.querySelector('#report').textContent = ''; }); await tap(p, 'Sync now'); await p.locator('#report').filter({ hasText: 'Received' }).waitFor(); return p.locator('#report').textContent(); };
  const revs = async p => { await go(p, 'Card'); await p.getByText(/^Reviews \(/).waitFor(); return p.locator('#reviews li').allTextContents(); };
  const net = async (p, off) => { p.context().noNet = off; await p.context().setOffline(off); await p.locator('#net').click(); await p.locator('#net').filter({ hasText: off ? 'Offline' : 'Online' }).waitFor(); };
  const step = m => console.log('ok  ' + m);

  const A = await device('iPhone', { width: 390, height: 844 });
  await go(A, 'Card'); await tap(A, 'Save the sample card'); await A.getByText('Which chord is this?').waitFor();
  await tap(A, 'Play sound'); await tap(A, 'Play, second method'); await A.waitForTimeout(300); assert.equal(await A.locator('#toast').textContent(), 'Saved on this device');
  await A.getByText('1 on this device, 1 online only').waitFor(); assert.equal(await A.getByRole('button', { name: 'Play Mónica' }).count(), 1); assert.equal(await A.getByRole('button', { name: 'Play Cloud' }).count(), 0); assert.equal(await A.getByText('Samantha').count(), 0);
  step('saves the card, plays the sound, lists Spanish voices and blocks online ones');
  await net(A, true); await A.reload(); await A.getByText('here and undamaged').nth(1).waitFor();
  await go(A, 'Card'); assert(await A.locator('.flash img').evaluate(i => i.decode().then(() => i.naturalWidth > 0)));
  await net(A, false); step('opens offline with picture and sound intact');

  const connect = async (p, key = 'github_pat_good') => { await go(p, 'Sync'); await p.getByLabel('Private repository').fill('me/sync'); await p.getByLabel('Access key for this device').fill(key); await tap(p, 'Check connection'); };
  await connect(A, 'ghp_classic'); await toast(A, 'not a fine-grained key');
  await connect(A, 'github_pat_bad'); await toast(A, 'did not accept the access key');
  gh.isPrivate = false; await connect(A); await toast(A, 'repository is public'); gh.isPrivate = true;
  step('refuses a classic key, a bad key and a public repository');
  const pass = 'correct horse battery ñandú';
  await connect(A); await A.getByText('cannot be recovered').waitFor(); if (shots) await A.screenshot({ path: shots + '/pass.png', fullPage: true });
  await A.getByLabel('Passphrase', { exact: true }).fill(pass); await A.getByLabel('Passphrase again').fill(pass);
  await tap(A, 'Create and connect'); await toast(A, 'Tick the box'); assert.equal(gh.files.size, 0);
  await A.getByLabel('I understand').check(); await tap(A, 'Create and connect'); await A.getByRole('button', { name: 'Sync now' }).waitFor();
  step('warns before creating a passphrase and requires the tick'); console.log('    ' + await sync(A));

  const B = await device('Mac', { width: 1200, height: 850 });
  await connect(B); await B.getByText('Enter your passphrase').first().waitFor();
  await B.getByLabel('Passphrase', { exact: true }).fill('wrong'); await tap(B, 'Connect'); await toast(B, 'does not match');
  await B.getByLabel('Passphrase', { exact: true }).fill(pass.normalize('NFD')); await tap(B, 'Connect'); await B.getByRole('button', { name: 'Sync now' }).waitFor(); await sync(B);
  assert.equal((await revs(B)).length, 0); assert(await B.locator('.flash img').evaluate(i => i.decode().then(() => i.naturalWidth > 0)));
  step('second device: wrong passphrase refused, right one brings card, picture and sound');
  const setKind = k => B.evaluate(async k => (await import('./store.js')).set('kind', k), k); await setKind(LEAK.kind); // one change carries a marked device name
  await B.getByLabel('Answer text').fill(LEAK.answer); await tap(B, 'Save change'); await B.getByText('Older versions, kept').waitFor(); await setKind('Mac'); await sync(B); await sync(A);
  await go(A, 'Card'); await tap(A, 'Show answer'); await A.locator('.flash').getByText(LEAK.answer).waitFor(); await A.getByText('Older versions, kept').waitFor();
  step('an edit reaches the other device and the old version is kept');

  await net(A, true); await net(B, true);
  await go(A, 'Card'); for (const g of ['Again', 'Hard', 'Good']) { await tap(A, g); await A.waitForTimeout(150); }
  await go(B, 'Card'); await tap(B, 'Easy'); await B.getByText('Reviews (1)').waitFor();
  await go(B, 'Sync'); await tap(B, 'Sync now'); await toast(B, 'Could not reach GitHub');
  await net(A, false); await net(B, false);
  const before = gh.files.size; gh.clash = 2;
  await Promise.all([sync(A), sync(B)]); assert.equal(gh.files.size, before + 2, 'one batch file per device');
  await sync(A); await sync(B); const [ra, rb] = [await revs(A), await revs(B)];
  assert.equal(ra.length, 4); assert.deepEqual(ra, rb); assert(ra.every(r => /made offline/.test(r) && /✓ synced/.test(r)));
  step('conflict: all 4 offline reviews kept on both devices, one batch file each'); if (shots) { await go(A, 'Card'); await A.screenshot({ path: shots + '/card.png', fullPage: true }); await B.screenshot({ path: shots + '/desk.png', fullPage: true }); }
  const n = gh.files.size; await sync(A); assert.equal(gh.files.size, n); step('a sync with nothing new uploads nothing');
  const plain = await A.evaluate(async () => (await import('./store.js')).exportText()); for (const w of Object.values(LEAK)) assert(plain.includes(w), w + ' was never sent, so this would prove nothing');
  for (const [k, f] of gh.files) for (const w of [...Object.values(LEAK), 'Which chord is this?', 'github_pat', 'image/png', 'correct horse']) assert(!f.data.includes(w) && !k.includes(w), `${w} readable in ${k}`);
  step('nothing readable in the synced files');

  await go(A, 'Checklist'); await A.getByRole('group', { name: 'Opens with the internet off' }).getByRole('button', { name: 'Pass' }).click(); await A.getByLabel('Note: Opens with the internet off').fill('fine'); await A.getByLabel('Note: Opens with the internet off').blur(); await A.waitForTimeout(200);
  await sync(A); await sync(B); await go(B, 'Checklist'); await B.locator('td', { hasText: '✓ Pass' }).waitFor(); if (shots) await A.evaluate(() => 0), await go(A, 'Checklist'), await A.screenshot({ path: shots + '/check.png' });
  step('checklist answers reach the other device');

  await go(A, 'Files'); const [dl] = await Promise.all([A.waitForEvent('download'), tap(A, 'Export to a file')]); const f = await dl.path(), text = fs.readFileSync(f, 'utf8');
  assert(!text.includes('github_pat') && !text.includes(pass)); const keep = await A.evaluate(async () => (await import('./store.js')).exportText());
  await tap(A, 'Erase cards on this device'); await toast(A, 'Erased'); await go(A, 'Card'); await A.getByText('No card is saved').waitFor(); await go(A, 'Files');
  const file = b => ({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(b) });
  await A.locator('input[type=file]').first().setInputFiles(file(text.replace('"data":"iVBOR', '"data":"iVBOS'))); await toast(A, 'damaged');
  await go(A, 'Card'); await A.getByText('No card is saved').waitFor(); await go(A, 'Files');
  await A.locator('input[type=file]').first().setInputFiles(file(text)); await toast(A, 'Added');
  const strip = s => { const d = JSON.parse(s); delete d.exportedAt; return d; }; assert.deepEqual(strip(await A.evaluate(async () => (await import('./store.js')).exportText())), strip(keep));
  step('export, erase, import gives back exactly the same data; a damaged file changes nothing');
  await sync(A); assert.equal((await revs(A)).length, 4); step('syncing after an import makes no duplicates');
  // Damage one file in the sync storage: others still work and the problem is reported.
  const [k] = [...gh.files.keys()].filter(x => x.startsWith('batches/')); const g = gh.files.get(k); g.data = Buffer.from(g.data); g.data[40] ^= 1;
  await go(A, 'Files'); await tap(A, 'Erase cards on this device'); await toast(A, 'Erased'); assert(/1 files could not be read/.test(await sync(A))); step('a tampered sync file is detected');
  gh.files.delete('vault.json'); await tap(A, 'Sync now'); await toast(A, 'reset or replaced'); step('a wiped sync storage is detected');
  for (const p of [A]) for (const t of ['Device', 'Card', 'Sync', 'Files', 'Checklist']) { await go(p, t); await p.waitForTimeout(150); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), t + ' too wide'); }
  if (shots) { await go(A, 'Device'); await A.screenshot({ path: shots + '/device.png', fullPage: true }); }
  assert.deepEqual(errors, []); assert.deepEqual(strays, []); step('no page errors, and no requests except the page and GitHub');
  await browser.close(); server.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
