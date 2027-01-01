// Tests Berry match: which cards it deals, the game itself, and that it changes nothing but the time spent.
// Usage: node tests/play.js [chromium|webkit]
const { suite, wait } = require('./browsers.js'), assert = require('assert');
suite(__filename, async ({ browser, url, step }) => {
  const init = `window.bad = []; addEventListener('error', e => bad.push(e.message)); addEventListener('unhandledrejection', e => bad.push(String(e.reason))); addEventListener('securitypolicyviolation', e => bad.push('blocked ' + e.blockedURI));`;
  const d = await browser.device({ init, width: 390, height: 844 }), p = await d.tab(); await p.goto(url);
  await p.evaluate(async () => { for (const [k, f] of [['S', 'store'], ['X', 'schedule'], ['P', 'play'], ['L', 'plan']]) window[k] = await import(`/app/${f}.js`); });
  const until = async (fn, arg) => { for (let i = 0; i < 100; i++) { if (await p.evaluate(fn, arg)) return; await wait(40); } throw new Error('Waited too long for ' + fn + ' ' + JSON.stringify(arg) + '. Screen: ' + await p.evaluate(() => location.hash + ' ' + document.body.innerText)); };
  const see = t => until(t => document.body.innerText.includes(t), t), at = s => until(s => document.querySelector('main').dataset.screen === s, s), open = async s => { await p.evaluate(s => { location.hash = '#/' + s; }, s); await at(s); };
  const tap = t => p.evaluate(t => { const b = [...document.querySelectorAll('button, a')].find(b => b.offsetParent && (b.textContent.trim() === t || b.getAttribute('aria-label') === t)); if (!b) throw new Error('No button ' + t); b.click(); }, t);
  const turn = i => p.evaluate(i => { const b = document.querySelectorAll('.board button')[i]; b.click(); return b.getAttribute('aria-label').replace(', matched', ''); }, i), tiles = () => p.evaluate(() => [...document.querySelectorAll('.board button')].map(b => b.classList.contains('done') ? 'done' : b.classList.contains('up') ? 'up' : 'down').join(' '));
  const matches = () => p.evaluate(async () => [...(await S.progress()).entries()].flatMap(([id, log]) => log.filter(r => r[5] === 'match').map(r => [id, r[4]])));

  // ---- The deal ----
  await p.evaluate(() => {
    const ok = (a, b, why) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${why}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
    const card = (n, a, b, known = true, item = n) => ({ id: n + '/f', item, sides: [a, b], known }), many = (n, known) => Array.from({ length: n }, (_, i) => card((known ? 'k' : 'n') + i, 'q' + known + i, 'a' + known + i, known));
    ok([0, 2, 3, 4, 5, 6, 9].map(n => P.deal(many(n, true)).length), [0, 0, 3, 4, 4, 6, 6], 'how many pairs');
    for (let i = 0; i < 30; i++) {
      ok(P.deal([...many(20, false), ...many(4, true)]).filter(c => c.known).length, 4, 'studied cards come first');
      const got = P.deal([card('a', 'uno', 'one'), card('b', 'Un ', 'ONE'), card('c', 'dos', 'two'), card('d', 'two', 'dos', true, 'c'), card('e', 'x', 'X'), card('f', 'tres', 'three'), card('g', 'cuatro', 'four')]);
      ok(got.length, 4, 'four fit'); const says = got.flatMap(c => c.sides.map(s => s.trim().toLowerCase())); ok(new Set(says).size, 8, 'no two tiles say the same'); ok(new Set(got.map(c => c.item)).size, 4, 'one card of an entry');
    }
  }); step('deals up to six pairs, studied cards first, never with two right partners');

  // ---- Choosing ----
  await p.evaluate(async () => {
    const basic = (ref, deck, a, b) => ({ type: 'item', ref, set: { deck, layout: 'basic', fields: { front: { text: a }, back: { text: b } } } });
    await S.save([{ type: 'deck', ref: 'es', set: { name: 'Spanish' } }, { type: 'deck', ref: 'tr', set: { name: 'Travel', parent: 'es' } }, { type: 'deck', ref: 'law', set: { name: 'Law' } }, { type: 'deck', ref: 'old', set: { name: 'Gone' } },
      ...['maleta suitcase', 'parada stop', 'billete ticket', 'vuelo flight', 'mapa map', 'constitucionalmente constitutionally'].map((t, i) => basic('e' + i, i % 2 ? 'es' : 'tr', ...t.split(' '))), basic('long', 'es', 'x'.repeat(61), 'too long'), basic('bare', 'es', 'no answer', ''), basic('paused', 'es', 'paused', 'card'), basic('g', 'old', 'deleted', 'deck'),
      { type: 'card', ref: 'paused/forward', set: { paused: 'always' } }, basic('l1', 'law', 'harmful touching', 'battery'), { type: 'item', ref: 'cz', set: { deck: 'law', layout: 'cloze', fields: { passage: { parts: [{ text: 'They must prove a duty, a ' }, { text: 'breach', blank: 'b1' }, { text: ' of it and damages.' }] } } } }]);
    await S.save([{ type: 'deck', ref: 'old', set: { deleted: true } }]); await S.review('e0/forward', 3, 'flashcards', 8000);
  });
  await open('library'); await open(''); await tap('Play a game›'); await at('play'); await see('All areas'); assert.equal(await p.evaluate(() => document.querySelector('nav [aria-current]').textContent), 'Today');
  await tap('Law'); await see('It needs at least 3 different cards'); assert(!await p.evaluate(() => document.querySelector('a.game'))); await open('library'); await open('play'); await see('in this area'); await tap('Spanish'); await until(() => document.querySelector('a.game')); await p.evaluate(() => document.querySelector('a.game').click()); await at('match/es');
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('nav')).display), 'none'); step('an area can be chosen, and is remembered; too few cards says so');

  // ---- A game ----
  const before = await p.evaluate(async () => { const m = await S.progress(), day = (await import('/app/format.js')).studyDay(); return JSON.stringify([X.stateOf(m.get('e0/forward')), L.minutes(m, 500), day]); });
  assert.equal(await tiles(), Array(12).fill('down').join(' ')); const says = []; const mate = Object.fromEntries(['maleta suitcase', 'parada stop', 'billete ticket', 'vuelo flight', 'mapa map', 'constitucionalmente constitutionally'].flatMap(t => { const [a, b] = t.split(' '); return [[a, b], [b, a]]; }));
  await turn(0); await see('Now find its partner.'); says[0] = await p.evaluate(() => document.querySelectorAll('.board button')[0].getAttribute('aria-label')); await turn(0); assert.equal((await tiles()).split(' ').filter(x => x === 'up').length, 1); await turn(0);
  // Look at every tile, two at a time. A third tap turns the two back and opens its own.
  let down = true; for (let i = 1; i < 12; i++) { await turn(i); says[i] = await p.evaluate(i => document.querySelectorAll('.board button')[i].getAttribute('aria-label').replace(', matched', ''), i); const t = await tiles(); assert(t.split(' ').filter(x => x === 'up').length <= 2, t); if (/Not a pair/.test(await p.evaluate(() => document.querySelector('.match > p').textContent))) down = false; } assert(!down);
  assert.deepEqual([...says].sort(), Object.keys(mate).sort()); if ((await p.evaluate(() => document.querySelectorAll('.board .up:not(.done)').length)) === 1) { const other = await p.evaluate(() => [...document.querySelectorAll('.board button')].findIndex(b => b.matches('.up:not(.done)'))); const wrong = says.findIndex((s, j) => j !== other && s !== mate[says[other]] && true); await turn(wrong); }
  await p.evaluate(() => document.querySelector('.board .up:not(.done)')?.click()); assert(!(await tiles()).split(' ').includes('up'), 'a tap on an open one turns both back');
  for (let i = 0; i < 12; i++) if ((await tiles()).split(' ')[i] === 'down') { await turn(i); await turn(says.indexOf(mate[says[i]])); } await see('All matched!'); await see('6 of 6'); assert.equal(await tiles(), Array(12).fill('done').join(' '));
  await until(async () => [...(await S.progress()).values()].flat().filter(r => r[5] === 'match').length === 6); assert.deepEqual((await matches()).sort(), [0, 1, 2, 3, 4, 5].map(i => [`e${i}/forward`, 3])); assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Play again');
  assert(await p.evaluate(() => [...document.querySelectorAll('.board button')].every(b => b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1)), 'the words fit'); step('two that belong together stay, two that do not turn back, and the end is reached');

  // ---- What it leaves behind ----
  assert.equal(await p.evaluate(async () => { const m = await S.progress(), day = (await import('/app/format.js')).studyDay(); return JSON.stringify([X.stateOf(m.get('e0/forward')), L.minutes(m, 500), day]); }), before); assert.equal(await p.evaluate(async () => X.stateOf((await S.progress()).get('e1/forward'))), null);
  await tap('Play again'); await see('0 of 6'); assert.equal(await tiles(), Array(12).fill('down').join(' ')); await tap('End game'); await at('play');
  await open('progress'); await see('Flashcards'); const text = await p.evaluate(() => document.querySelector('main').innerText); assert(!/Other|match/i.test(text), text); await see('Nothing missed'); await open('card/' + encodeURIComponent('e0/forward')); assert.equal(await p.evaluate(() => (document.querySelector('main').innerText.match(/Right/g) || []).length), 1); step('a game changes no schedule and no result, only the time spent');

  // ---- Fits ----
  await open('match/'); for (const s of [[320, 568], [390, 844], [1280, 800]]) { const q = await browser.device({ init, width: s[0], height: s[1] }); const t = await q.tab(); await t.goto(url + '#/play'); await wait(300); assert.deepEqual(await t.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll('button, main a, nav a')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5).map(e => e.textContent)]), [true, []]);
    const [first, last, right] = await t.evaluate(() => { const a = [...document.querySelectorAll('nav a')].map(e => e.getBoundingClientRect()); return [a[0].left, a.at(-1).left, innerWidth - a.at(-1).right]; }); assert.equal(await t.evaluate(() => document.querySelector('nav a:last-child').getAttribute('aria-label')), 'Quick add'); assert(last > first && right >= 10 && (s[0] > 800 || right <= 24), `plus is ${right} from the right at ${s[0]}`); await q.close(); }
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.board button')].every(b => b.getBoundingClientRect().height >= 100))); assert.deepEqual(await p.evaluate(() => bad), []); await d.close(); step('fits small and large screens, with the plus in the right corner');
});
