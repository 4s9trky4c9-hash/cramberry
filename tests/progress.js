// Tests the progress page: the sums, the bush, an area and a card up close, and extra practice.
// Usage: node tests/progress.js [chromium|webkit]
const { suite, wait } = require('./browsers.js'), assert = require('assert');
suite(__filename, async ({ browser, url, step }) => {
  // The clock is set to noon on Friday 30 April 2027.
  const init = `{ const D = Date, off = new D('2027-04-30T12:00').getTime() - D.now(); Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + off); } static now() { return D.now() + off; } }; }
    window.bad = []; addEventListener('error', e => bad.push(e.message)); addEventListener('unhandledrejection', e => bad.push(String(e.reason))); addEventListener('securitypolicyviolation', e => bad.push('blocked ' + e.blockedURI));`;
  const d = await browser.device({ init, width: 390, height: 844 }), p = await d.tab(); await p.goto(url);
  await p.evaluate(async () => { for (const [k, f] of [['S', 'store'], ['X', 'schedule'], ['N', 'stats']]) window[k] = await import(`/app/${f}.js`); });
  const until = async (fn, arg) => { for (let i = 0; i < 100; i++) { if (await p.evaluate(fn, arg)) return; await wait(40); } throw new Error('Waited too long for ' + fn + ' ' + JSON.stringify(arg) + '. Screen: ' + await p.evaluate(() => location.hash + ' ' + document.body.innerText)); };
  const see = t => until(t => document.body.innerText.includes(t), t), text = () => p.evaluate(() => document.querySelector('main').innerText), open = async s => { await p.evaluate(s => { location.hash = '#/' + s; }, s); await until(s => document.querySelector('main').dataset.screen === s, s); };
  const tap = t => p.evaluate(t => { const b = [...document.querySelectorAll('button, a')].find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t); if (!b) throw new Error('No button ' + t); b.click(); }, t), at = s => until(s => location.hash.startsWith('#/' + s) && document.querySelector('main').dataset.screen === location.hash.slice(2), s);
  const press = key => p.evaluate(key => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); }, key);
  const card = id => encodeURIComponent(id);

  // ---- The sums ----
  await p.evaluate(() => {
    const ok = (a, b, why) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${why}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
    let t = 0; const r = (day, g, mode = 'flashcards', ms = 30000, said) => [++t, 'd', 'i' + t, day, g, mode, ms, ...(said ? [said] : [])];
    const log = [r('2027-04-01', 1), r('2027-04-01', 3), r('2027-04-02', 3), r('2027-04-05', 1, 'type', 30000, 'Uno'), r('2027-04-05', 3, 'type'), r('2027-04-09', 1, 'practice-type', 30000, 'uno'), r('2027-04-10', 2)];
    ok(N.results(log), [true, false, true, true, false], 'the first answer of each day counts'); ok(N.results(log, '2027-04-05'), [true, true, false], 'from a day on');
    ok(N.missedMost([['a', [log]], ['b', [[r('2027-04-01', 3)]]], ['c', [[r('2027-04-01', 1)]]]], '', 2).map(m => [m.key, m.missed, m.of]), [['a', 3, 5]], 'never missed, and too few answers, are left out');
    ok(N.byWay([log], ''), [{ way: 'Flashcards', of: 3, right: 67 }, { way: 'Typing', of: 2, right: 0 }], 'each way'); ok(N.byWay([[r('2027-04-01', 3, 'something-new')]], '')[0].way, 'Other', 'a way this version does not know');
    ok(N.mixUps(log), [['Uno', 2]], 'mix-ups ignore capitals'); ok(N.rightShare([log], ''), 40, 'share right'); ok(N.rightShare([], ''), null, 'nothing to share');
    const sight = [1, 2, 3].map(n => r('2027-03-0' + n, 3)).concat([1, 1, 3].map((g, i) => r('2027-03-1' + i, g, 'type'))); ok([N.onlyBySight(sight), N.onlyBySight(log)], [true, false], 'known by sight only');
    // Memory follows the schedule exactly, and extra practice does not touch it.
    const m = N.memoryOf(log), last = X.stateOf(log); ok(m.length, 6, 'practice leaves memory alone'); ok(m.at(-1)[1], last.s, 'same memory as the schedule');
    ok(N.lasting([[['2027-04-01', 2], ['2027-04-05', 6]], [['2027-04-03', 10]], [['2027-04-09', 50]]], '2027-04-05'), 8, 'the middle of two'); ok(N.lasting([[['2027-04-02', 3]]], '2027-04-01'), null, 'before the first review');
    ok([0.4, 1, 2.9, 3, 6.9, 7, 29, 30, 900].map(s => N.stageOf(s)[0]), ['Bud', 'Bud', 'Bud', 'Green', 'Green', 'Blushing', 'Blushing', 'Ripe', 'Ripe'], 'ripeness');
    ok([0.4, 1, 6, 14, 42, 90, 800].map(N.time), ['under a day', '1 day', '6 days', '2 weeks', '6 weeks', '3 months', '2 years'], 'lengths of time');
    for (const n of [0, 1, 5, 29, 89, 400]) { const l = N.spots(X.addDays('2027-04-30', -n), '2027-04-30'); if (l.at(-1) !== '2027-04-30' || l[0] !== X.addDays('2027-04-30', -n) || new Set(l).size !== l.length || l.length > 13) throw new Error('bad spots ' + n + ' ' + l); }
    for (const n of [0, 1, 3, 10, 50, 400, 36500]) if (N.scaleFor(n)[0] * 1.05 < n) throw new Error('scale too small for ' + n);
    // Habits. 1 to 3 April, then 20 to 29 April. Each answer 30 seconds; a 9-minute break counts as one minute.
    const days = ['01', '02', '03', ...Array.from({ length: 10 }, (_, i) => String(20 + i))].map(x => '2027-04-' + x), logs = [days.flatMap(x => [r(x, 3), r(x, 3)]), [r('2027-04-29', 3, 'flashcards', 540000)]], h = N.habits(logs, '2027-04-30', '2027-04-01');
    ok([h.row, h.usual, h.on, h.known], [10, 1, 10, 30], 'row goes on until today is over'); ok(h.days.at(-2), ['2027-04-29', 2, true], 'a long break counts as a minute'); ok(h.week.map(x => +x.toFixed(2)), [.25, .5, .5, .8, .5, .5, .25], 'averages by weekday, Monday first, days without study included'); ok(N.habits([], '2027-04-30', ''), null, 'no history'); ok(N.habits([[r('2027-04-27', 3)]], '2027-04-30', '').row, 0, 'a missed day ends the row');
  });
  step('the sums: one answer a day per card, memory as the schedule has it, ways, mix-ups and habits');

  // ---- On screen ----
  await open('progress'); await see('your first berry will grow here'); assert(!await p.evaluate(() => document.querySelector('.bush a')));
  await p.evaluate(async () => {
    const t = text => ({ text }), l = [], deck = (ref, name, parent) => l.push({ type: 'deck', ref, set: { name, ...(parent && { parent }) } }), item = (ref, deck, f, b) => l.push({ type: 'item', ref, set: { deck, layout: 'basic', fields: { front: t(f), back: t(b) } } });
    deck('es', 'Spanish'); deck('vb', 'Verbs', 'es'); deck('wd', 'Words', 'es'); deck('law', 'Law'); deck('mu', 'Music');
    item('ten', 'vb', 'we have', 'tenemos'); item('ir', 'vb', 'they went', 'fueron'); item('map', 'wd', 'the map', 'el mapa'); item('new', 'mu', 'C major', 'C E G'); item('gone', 'wd', 'deleted one', 'x');
    l.push({ type: 'item', ref: 'duty', set: { deck: 'law', layout: 'cloze', fields: { passage: { parts: [{ text: 'The plaintiff must always prove ' }, { text: 'a duty', blank: 'b1' }, { text: ' and ' }, { text: 'a breach', blank: 'b2' }, { text: ' of that same duty.' }] } } } });
    await S.save(l); let n = 0; const e = (card, day, grade, mode = 'flashcards', said) => ({ v: 1, id: 'r' + n, type: 'review', ref: card, card, device: 'other', time: new Date(day + 'T10:00').getTime() + n, at: new Date(day + 'T10:00').getTime() + n++, grade, mode, day, ms: 60000, ...(said && { said }) });
    await S.merge([e('ten/forward', '2027-02-01', 1), e('ten/forward', '2027-04-20', 1, 'type', 'tenimos'), e('ten/forward', '2027-04-20', 3, 'type'), e('ten/forward', '2027-04-24', 1, 'type', 'tenimos'), e('ten/forward', '2027-04-28', 3), e('ir/forward', '2027-04-21', 1), e('ir/forward', '2027-04-22', 3),
      e('map/forward', '2027-04-22', 3), e('map/forward', '2027-04-25', 3), e('duty/b2', '2027-04-22', 4), e('duty/b2', '2027-04-29', 3), e('gone/forward', '2027-04-22', 1)]);
    await S.remove('item', 'gone');
  });
  await open(''); await open('progress'); await see('What trips you up'); let s = await text();
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.bush a')].map(a => a.getAttribute('aria-label').replace(/,.*/, ''))), ['Law: ripe', 'Spanish: bud']); assert(s.includes('Not started yet: Music.'));
  assert(/Verbs, Spanish\s*60%\s*missed 3 of 5/.test(s), s); assert(/we have[\s\S]*missed 2 of 3[\s\S]*they went[\s\S]*missed 1 of 2/.test(s), s); assert(!s.includes('deleted one')); assert(/Practice these 2/.test(s));
  await tap('All time'); await until(() => document.querySelector('main').innerText.includes('missed 3 of 4')); await p.goto(url + '?x#/progress'); await see('missed 3 of 4'); await p.evaluate(async () => { for (const [k, f] of [['S', 'store'], ['X', 'schedule'], ['N', 'stats']]) window[k] = await import(`/app/${f}.js`); });
  await tap('30 days'); await see('missed 2 of 3'); assert.equal(await p.evaluate(() => document.querySelector('nav [aria-current]').textContent), 'Bush');
  step('the bush and the page show the history, for the time chosen, without deleted cards');

  await p.evaluate(() => [...document.querySelectorAll('.bush a')].find(a => a.textContent === 'Spanish').click()); await at('area/es'); s = await text(); assert(/Verbs\s*2 cards studied/.test(s) && /\b3\s*cards/.test(s) && /57%\s*right, 30 days/.test(s), s);
  await p.evaluate(() => [...document.querySelectorAll('.missed')].find(a => a.textContent.includes('we have')).click()); await at('card/'); s = await text();
  assert(s.includes('tenemos') && /3 of 4\s*missed/.test(s) && /tenimos, twice/.test(s) && s.includes('You wrote \u201ctenimos\u201d'), s); await open('card/' + card('duty/b2')); s = await text(); assert(s.includes('\u2026 always prove a duty and ____ of that same duty.') && s.includes('a breach'), s);
  await open('card/' + card('nope/forward')); await see('That card is not here'); await open('area/nope'); await see('That area is not here');
  step('an area and a card up close: its sets, every answer, and what was typed instead');

  // ---- Extra practice, and keeping what was typed ----
  const due = id => p.evaluate(id => S.stateOf(id).then(JSON.stringify), id), log = id => p.evaluate(id => S.progress().then(m => m.get(id)), id), before = [await due('ten/forward'), await due('ir/forward')];
  await open('progress'); await tap('Practice these 2'); await at('practice/'); await wait(230); assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('nav')).display), 'none'); await tap('Show answer'); await see('does not change when this card comes back'); await wait(230); await tap('Missed it'); await see('A line to remember it by'); await tap('Skip'); await see('they went'); await wait(230);
  await press(' '); await see('Got it'); await wait(230); await press('3'); await see('we have'); await wait(230); await tap('Show answer'); await wait(230); await tap('Got it'); await see('You practiced 2 cards.'); await tap('Back'); await at('progress');
  assert.deepEqual([await due('ten/forward'), await due('ir/forward')], before); assert.deepEqual((await log('ten/forward')).slice(-2).map(r => [r[4], r[5]]), [[1, 'practice'], [3, 'practice']]); await see('missed 3 of 4');
  await p.evaluate(() => S.local.set('way', 'type')); await open('card/' + card('ten/forward')); await tap('Practice it'); await at('practice/'); await wait(230);
  const type = async v => { await p.evaluate(v => { document.querySelector('.typing input').value = v; }, v); await tap('Check'); }; await type('tengamos'); await see('Not quite'); await wait(230); await tap('Continue'); await wait(300); await type('tenemos'); await see('Right'); await wait(230); await tap('Continue'); await see('Practice done'); await tap('Back'); await at('card/'); await see('tengamos, once');
  assert.deepEqual(await due('ten/forward'), before[0]); assert.deepEqual((await log('ten/forward')).slice(-2).map(r => r.slice(4).filter((_, i) => i !== 2)), [[1, 'practice-type', 'tengamos'], [3, 'practice-type']]);
  // In a normal review too, but not when the owner says it was right after all.
  await open('study/vb'); await wait(230); const first = await p.evaluate(() => document.querySelector('.flash').innerText); await type('fuimos'); await see('Not quite'); await wait(230); await tap('Count it as right'); await wait(300); const id = first.includes('went') ? 'ir/forward' : 'ten/forward', kept = (await log(id)).at(-1); assert.deepEqual([kept[4], kept[5], kept[7]], [3, 'type', undefined]);
  const change = await p.evaluate(() => S.allChanges().then(l => l.filter(e => e.said === 'tengamos').length)); assert.equal(change, 1); // in the change itself, so it syncs and is backed up
  step('extra practice never changes when a card comes back; wrong answers that were typed are kept');

  // ---- Small screens ----
  const e = await browser.device({ init, width: 320, height: 640 }), q = await e.tab(); await q.goto(url); const all = await p.evaluate(() => S.allChanges());
  await q.evaluate(async l => { const S = await import('/app/store.js'); await S.merge(l); }, all);
  for (const s of ['progress', 'area/es', 'card/' + card('ten/forward')]) { await q.evaluate(s => { location.hash = '#/' + s; }, s); await wait(500); assert.deepEqual(await q.evaluate(() => [document.documentElement.scrollWidth > innerWidth, [...document.querySelectorAll('main button, .missed, .curves a, nav a, .back, main summary')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5).map(e => e.textContent)]), [false, []], s); }
  assert.deepEqual([await p.evaluate(() => bad), await q.evaluate(() => bad)], [[], []]); await d.close(); await e.close(); step('fits a small phone, and everything to tap is big enough');
});
