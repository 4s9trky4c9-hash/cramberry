// Tests installing, offline use, updates, and living beside the Stage 1 test page, as on GitHub Pages.
// Runs in Chromium and WebKit at the same time. Usage: node tests/install.js [chromium|webkit]
const { suite, wait } = require('./browsers.js'), { stamp } = require('./stamp.js'), assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const repo = path.join(__dirname, '..');
suite(__filename, async ({ browser, url, extra, types, step }) => {
  const { old, text, files } = stamp(path.join(repo, 'app')); assert.equal(old, text, 'app/sw.js is out of date. Run: node tests/stamp.js');
  const manifest = JSON.parse(fs.readFileSync(path.join(repo, 'app/manifest.webmanifest'))); for (const i of manifest.icons) assert(files[i.src], i.src);
  for (const m of fs.readFileSync(path.join(repo, 'app/index.html'), 'utf8').matchAll(/(?:href|src)="([^"]+)"/g)) assert(files[m[1]], m[1] + ' is not kept offline');
  step('the offline list matches the files');

  // The whole site as published, from a copy that this test can change or cut off.
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'site-')); let down = false;
  for (const f of ['index.html', 'app.js', 'app.css', 'store.js', 'crypt.js', 'sync.js', 'sw.js', 'manifest.webmanifest', 'assets', 'app']) fs.cpSync(path.join(repo, f), path.join(site, f), { recursive: true });
  extra['/cramberry/'] = (q, r) => {
    if (down) return q.socket.destroy();
    let p = path.normalize(q.url.split('?')[0].slice(10)); if (p.endsWith('/')) p += 'index.html';
    fs.readFile(path.join(site, p), (e, d) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'text/plain', 'cache-control': 'max-age=600' }).end(d));
  };
  const test = url.replace('/app/', '/cramberry/'), app = test + 'app/';
  const until = async (p, fn, arg, why = fn) => { for (let i = 0; i < 150; i++) { try { if (await p.evaluate(fn, arg)) return; } catch {} await wait(50); } throw new Error('Waited too long for ' + why + '. Screen: ' + await p.evaluate(() => location.href + ' ' + document.title + ' ' + document.body.innerText.slice(0, 400))); };
  const see = (p, t) => until(p, t => document.body.innerText.includes(t), t, t), ready = p => until(p, () => document.title === 'Cramberry' && navigator.serviceWorker.controller?.scriptURL.endsWith('/app/sw.js') && document.querySelector('main').dataset.screen !== undefined);
  const cached = p => p.evaluate(async () => { const o = {}; for (const k of (await caches.keys()).sort()) o[k.replace(/[^-]+$/, '')] = (await (await caches.open(k)).keys()).length; return o; });
  const tap = (p, t) => p.evaluate(t => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === t).click(), t);

  // A device that never saw the test page
  const d = await browser.device({ width: 390, height: 844 }); let p = await d.tab(); await p.goto(app); await ready(p); await see(p, 'Install Cramberry first if you can'); if (process.argv[3]) await p.shot(`${process.argv[3]}/${process.argv[2]}-install.png`);
  await p.evaluate(async () => { const S = await import('./store.js'); await S.save([{ type: 'deck', ref: 'd', set: { name: 'Torts' } }, { type: 'item', ref: 'i', set: { deck: 'd', layout: 'basic', fields: { front: { text: 'q' }, back: { text: 'a' } } } }]); });
  assert.deepEqual(await cached(p), { 'app-cramberry-': Object.keys(files).length });
  down = true; await d.restart(); p = await d.tab(); await p.goto(app); await ready(p); await see(p, 'Start the mix');
  for (const s of ['library', 'deck/d', 'item/i', 'quick', 'trash', 'settings', 'study']) { await p.evaluate(s => { location.hash = '#/' + s; }, s); await until(p, s => document.querySelector('main').dataset.screen === s, s, s); }
  await see(p, 'Show answer'); step('opens offline after closing the browser, with every screen and the cards');

  // Updating
  const release = (change, only) => { const dir = path.join(site, 'app'); fs.appendFileSync(path.join(dir, 'app.css'), change); const t = stamp(dir).text; fs.writeFileSync(path.join(dir, 'sw.js'), t); if (only) fs.copyFileSync(path.join(repo, 'app/app.css'), path.join(dir, 'app.css')); return t.match(/VERSION = '(\w+)'/)[1]; };
  const now = p => p.evaluate(async () => (await import('./install.js')).version()), v1 = await now(p); down = false;
  release('/* half */', true); await p.goto(app); await ready(p); await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); }); await wait(800);
  assert.equal(await now(p), v1); assert(!await p.evaluate(() => document.body.innerText.includes('A new version'))); await p.goto(app); await see(p, 'Start the mix'); step('a half-published update is refused, and the old version keeps working');
  const v2 = release('/* new */ :root { --test-new: 1; }'); assert.notEqual(v1, v2); await d.restart(); p = await d.tab(); await p.goto(app); await see(p, 'A new version is ready');
  assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--test-new').trim()), ''); await tap(p, 'Update now'); await until(p, () => getComputedStyle(document.documentElement).getPropertyValue('--test-new').trim() === '1');
  await until(p, async v => (await (await import('./install.js')).version()) === v, v2); await see(p, 'Start the mix'); assert.deepEqual(Object.keys(await cached(p)), ['app-cramberry-']); step('an update waits for a tap, then replaces the old version and keeps the cards');
  for (let i = 0; i < 5; i++) {
    const v = release(`/* ${i} */ :root { --test-new: ${i + 2}; }`); await d.restart(); p = await d.tab(); await p.goto(app); await see(p, 'A new version is ready'); await tap(p, 'Update now');
    await until(p, async ([n, v]) => getComputedStyle(document.documentElement).getPropertyValue('--test-new').trim() === n && (await navigator.serviceWorker.getRegistration()).active.state === 'activated' && (await caches.keys()).join() === 'app-cramberry-' + v, [String(i + 2), v], 'update ' + i); await see(p, 'Start the mix');
  }
  step('five more updates in a row all finish');
  await tap(p, 'Hide this'); await p.goto(app); await ready(p); await wait(200); assert(!await p.evaluate(() => document.body.innerText.includes('Install Cramberry'))); await d.close();

  // A device where the test page is already installed and holds its sample card
  const e = await browser.device({ width: 390, height: 844 }); p = await e.tab(); await p.goto(test); await until(p, () => navigator.serviceWorker.controller);
  await p.evaluate(async () => { const S = await import('./store.js'); await S.addEvent('review', { cardId: 'sample-card', grade: 3 }); }); const before = await p.evaluate(async () => (await import('./store.js')).events()), kept = await cached(p);
  await p.goto(app); await ready(p); await see(p, 'Make a study area to begin'); assert.equal(await p.evaluate(() => sessionStorage.length), 0);
  await p.goto(app); await ready(p); step('opening the app where the test page is installed: the app takes over by itself');
  await p.evaluate(async () => { const S = await import('./store.js'); await S.save([{ type: 'deck', ref: 'd', set: { name: 'Real deck' } }]); });
  down = true; await e.restart(); p = await e.tab(); await p.goto(app); await ready(p); await p.evaluate(() => { location.hash = '#/library'; }); await see(p, 'Real deck');
  await p.goto(test); await see(p, 'device and sync test'); assert.deepEqual(await p.evaluate(async () => (await import('./store.js')).events()), before); assert.equal((await cached(p))['cramberry-'], kept['cramberry-']);
  assert.deepEqual((await p.evaluate(async () => (await indexedDB.databases()).map(d => d.name).sort())), ['cramberry-app', 'cramberry-test']); step('both open offline afterwards, each with its own data; the test page and its card are untouched');
  // Should the test page ever update, it clears its own old copies only
  down = false; fs.writeFileSync(path.join(site, 'sw.js'), fs.readFileSync(path.join(site, 'sw.js'), 'utf8').replace("VERSION = '2'", "VERSION = '3'"));
  await p.goto(app); await ready(p); await p.evaluate(async t => { await (await navigator.serviceWorker.getRegistration(t)).update(); }, test); await until(p, async t => { const r = await navigator.serviceWorker.getRegistration(t), k = await caches.keys(); return r.active.state === 'activated' && !r.waiting && k.includes('cramberry-3') && !k.includes('cramberry-2'); }, test);
  assert.equal((await cached(p))['app-cramberry-'], Object.keys(files).length); down = true; await p.goto(app); await ready(p); await p.evaluate(() => { location.hash = '#/library'; }); await see(p, 'Real deck'); step('an update of the test page does not remove the app\'s offline copy');
  await e.close();
  // First visit cut off halfway
  const f = await browser.device(); down = false; p = await f.tab(); await p.goto(test); await until(p, () => navigator.serviceWorker.controller);
  fs.renameSync(path.join(site, 'app/icons/icon-512.png'), path.join(site, 'gone.png')); await p.goto(app); await see(p, 'could not open'); fs.renameSync(path.join(site, 'gone.png'), path.join(site, 'app/icons/icon-512.png'));
  await p.goto(app); await ready(p); await see(p, 'Make a study area to begin'); step('if taking over fails, it says so, and works on the next try'); await f.close();
  fs.rmSync(site, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});
