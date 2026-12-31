// Tests scheduling, the daily plan and flashcards, in Chromium and WebKit at the same time.
// Usage: node tests/study.js [chromium|webkit] [folder for pictures of the screen]
const { suite, wait } = require('./browsers.js'), assert = require('assert');
const reference = require('./fsrs-reference.json').cases;
suite(__filename, async ({ browser, url, step }) => {
  const shots = process.argv[3], shot = (p, name) => shots && p.shot(`${shots}/${process.argv[2]}-${name}.png`);
  // A clock that tests can move: it starts at 9 in the morning of 1 March 2027.
  const clock = `{ const D = Date, real = D.now(); window.at = s => { localStorage.at = new D(s).getTime() - (D.now() - real); }; if (!localStorage.at) at('2027-03-01T09:00');
    const now = () => Number(localStorage.at) + D.now() - real; Date = class extends D { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } }; }
    window.bad = []; addEventListener('error', e => bad.push(e.message)); addEventListener('unhandledrejection', e => bad.push(String(e.reason))); addEventListener('securitypolicyviolation', e => bad.push('blocked ' + e.blockedURI));`;
  const device = async opts => {
    const d = await browser.device({ ...opts, init: clock }), p = await d.tab(); await p.goto(url);
    await p.evaluate(async () => { for (const [k, f] of [['S', 'store'], ['X', 'schedule'], ['P', 'plan'], ['F', 'format'], ['T', 'study']]) window[k] = await import(`/app/${f}.js`); });
    const until = async (fn, arg) => { for (let i = 0; i < 100; i++) { if (await p.evaluate(fn, arg)) return; await wait(40); } throw new Error('Waited too long for ' + fn + ' ' + JSON.stringify(arg) + '. Screen: ' + await p.evaluate(() => location.hash + ' ' + document.body.innerText)); };
    return Object.assign(p, { d, until, see: t => until(t => document.body.innerText.includes(t), t), open: async s => { await p.evaluate(s => { location.hash = '#/' + s; }, s); await until(s => document.querySelector('main').dataset.screen === s, s); },
      tap: t => p.evaluate(t => { const b = [...document.querySelectorAll('button, a')].find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t || b.querySelector('strong')?.textContent === t); if (!b) throw new Error('No button ' + t); b.click(); }, t),
      text: () => p.evaluate(() => document.querySelector('.flash')?.innerText || ''),
      grade: async g => { await wait(230); await p.tap('Show answer'); await p.see('How well did you know it?'); await wait(230); const n = await p.evaluate(() => S.allChanges().then(l => l.length)); await p.tap(g); await p.until(n => S.allChanges().then(l => l.length > n), n); await p.until(() => !document.querySelector('.grades')); } });
  };
  const A = await device({ width: 390, height: 844 });

  // ---- FSRS against the official library ----
  await A.evaluate(cases => {
    const near = (a, b) => Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(b)); let n = 0;
    for (const c of cases) { let m = null; for (const [days, g, s, d, waits] of c) {
      const w = X.intervals(m, days); m = X.remember(m, days, g); n++;
      if (!near(m.s, s) || !near(m.d, d)) throw new Error(`step ${n}: got ${m.s} ${m.d}, wanted ${s} ${d}`);
      if (waits && [2, 3, 4].some((x, i) => w[x] !== waits[i])) throw new Error(`step ${n}: waits ${JSON.stringify(w)}, wanted ${waits}`);
    } }
  }, reference);
  step(`FSRS matches the official library on ${reference.length} histories, ${reference.flat().length.toLocaleString('en')} reviews`);

  // ---- Reading a history ----
  await A.evaluate(() => {
    const ok = (a, b, why) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${why}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
    let t = 0; const r = (day, g, mode = 'flashcards') => [++t, 'd', 'i' + t, day, g, mode, 1000], due = (...l) => X.stateOf(l)?.due;
    ok([1, 2, 3, 4].map(g => due(r('2027-03-01', g))), ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-09'], 'first answers');
    ok(due(r('2027-03-01', 1), r('2027-03-01', 3)), '2027-03-02', 'missed, then remembered the same day');
    ok(due(r('2027-03-01', 3, 'match')), undefined, 'a game does not move the schedule');
    ok([X.addDays('2027-03-13', 1), X.addDays('2027-12-31', 1), X.daysBetween('2027-03-01', '2027-11-30')], ['2027-03-14', '2028-01-01', 274], 'days');
    ok(X.stateOf([r('2027-03-05', 3), r('2027-03-01', 3)]).day, '2027-03-05', 'a device with a slow clock does not turn time back');
  });

  // ---- The daily plan over 120 days, checking the rules every day ----
  const sim = await A.evaluate(() => {
    let seed = 99; const random = () => (seed = seed * 48271 % 2147483647) / 2147483647, t = text => ({ text });
    const items = [];
    for (let i = 0; i < 30; i++) items.push({ id: 'law' + i, deck: 'law', layout: 'cloze', fields: { passage: { parts: Array.from({ length: 2 + i % 6 }, (_, b) => [{ text: 'w' + b, blank: 'b' + b }, { text: ', ' }]).flat() } } });
    for (let i = 0; i < 25; i++) items.push({ id: 'es' + i, deck: 'es', layout: 'both', fields: { front: t('f' + i), back: t('b' + i) } });
    items.push({ id: 'todo', deck: 'es', layout: 'basic', fields: { front: t('unfinished') } }); items.reverse();
    const progress = new Map(), paused = new Map([['es0/forward', 'always'], ['es1/forward', '2027-04-01']]); let time = 0, day = '2027-03-01', reviews = 0, hidden = 0; const started = new Set(), decksOn = [], rules = new Map([['law', { limit: 5, apart: true }], ['es', { limit: 2, apart: true }]]), of = (p, d) => p.queue.filter(c => !c.state && c.item.deck === d).length;
    for (let n = 0; n < 120; n++, day = X.addDays(day, 1)) {
      const p = P.plan({ items, layouts: new Map(), progress, paused, today: day, rules, random }), perItem = new Set();
      if (of(p, 'law') > 5 || of(p, 'es') > 2) throw new Error('over the daily limit'); if (p.queue.length !== p.due + p.fresh) throw new Error('lost a card');
      if (n === 0) decksOn.push(...p.queue.map(c => c.item.deck));
      for (const c of p.queue) {
        if (perItem.has(c.item.id)) throw new Error('two related cards on ' + day); perItem.add(c.item.id);
        if (c.id === 'es0/forward' || (c.id === 'es1/forward' && day < '2027-04-01')) throw new Error('showed a paused card');
        if (c.state && c.state.due > day) throw new Error('shown early');
        if (!c.state) started.add(c.id);
        for (let g = 0; g !== 3 && g !== 2 && g !== 4;) { g = random() < 0.12 ? 1 : random() < 0.15 ? 2 : random() < 0.9 ? 3 : 4; const l = progress.get(c.id) || []; l.push([++time, 'd', 'r' + time, day, g, 'flashcards', 9000]); progress.set(c.id, l); reviews++; }
      }
      const again = P.plan({ items, layouts: new Map(), progress, paused, today: day, rules, random });
      if (again.queue.length) { if (again.due) throw new Error('something still due after finishing ' + day); if ((of(again, 'law') && of(p, 'law') === 5) || (of(again, 'es') && of(p, 'es') === 2)) throw new Error('new cards twice in a day'); hidden++; }
    }
    const total = 30 * 4.5 + 50 - 1;
    // Stopping halfway through a missed card, then coming back the same day
    const half = new Map([['es5/forward', [[1, 'd', 'a', '2027-03-01', 1, 'flashcards', 1]]]]), back = P.plan({ items, layouts: new Map(), progress: half, today: '2027-03-01', rules: new Map([['law', { limit: 1, apart: true }], ['es', { limit: 2, apart: true }]]), random });
    return { started: started.size, total, reviews, decksOn, back: [back.due, back.fresh, back.queue.some(c => c.id === 'es5/forward'), back.queue.some(c => c.id === 'es5/backward')], one: P.plan({ items, layouts: new Map(), progress: new Map(), today: '2027-03-01', only: new Set(['es']), random }).queue.map(c => c.item.deck), none: P.plan({ items, layouts: new Map(), progress: new Map(), today: '2027-03-01', rules: new Map([['law', { limit: 0 }], ['es', { limit: 0 }]]), random }).queue.length };
  });
  assert.equal(sim.started, sim.total); assert.equal(new Set(sim.decksOn).size, 2); assert.deepEqual(sim.back, [1, 2, true, false]); assert.deepEqual([sim.one, sim.none], [Array(5).fill('es'), 0]);
  step(`120 simulated days, ${sim.reviews} reviews: never two related cards on a day, never over the limit, never early, every card gets its turn`);

  // ---- Each deck's own rules ----
  await A.evaluate(() => {
    const ok = (a, b, why) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${why}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
    const r = (d, s) => { const x = P.rulesFor(d, s); return [x.limit, x.apart]; };
    ok([r({ subject: 'Law' }), r({ subject: 'law school' }), r({ subject: 'Lawn care' }), r({}), r({ subject: 'Law', newPerDay: 0 }), r({ newPerDay: null, oneBlankADay: false }), r({ subject: 'Law' }, { newPerDayLaw: 20 }), r({}, { newPerDayOther: 3 })],
      [[10, true], [10, true], [5, true], [5, true], [0, true], [5, false], [20, true], [3, true]], 'limits');
    const blanks = (id, n) => ({ id, deck: 'law', layout: 'cloze', fields: { passage: { parts: Array.from({ length: n }, (_, i) => ({ text: 'w' + i, blank: 'b' + i })) } } });
    const items = [blanks('b', 4), blanks('a', 7), { id: 'two', deck: 'law', layout: 'both', fields: { front: { text: 'f' }, back: { text: 'b' } } }];
    const go = (progress, limit, apart, today = '2027-03-01') => P.plan({ items, layouts: new Map(), progress, today, rules: new Map([['law', { limit, apart }]]) });
    const open = go(new Map(), 50, false), ids = open.queue.map(c => c.id);
    ok([ids.length, new Set(ids).size, open.related, ids.filter(i => i.startsWith('two')).length], [12, 12, 1, 1], 'all 11 blanks on one day, but one direction');
    ok(go(new Map(), 50, true).queue.length, 3, 'one each'); ok([go(new Map(), 6, false).fresh, go(new Map(), 6, false).capped], [6, 6], 'the limit still holds');
    const some = new Map(['a/b0', 'a/b1', 'b/b0'].map((id, i) => [id, [[i + 1, 'd', 'r' + i, '2027-03-01', 3, 'flashcards', 1]]]));
    ok(go(some, 6, false).fresh, 3, 'counts what was started today'); ok(go(some, 50, false, '2027-03-03').due, 3, 'due blanks of one passage together'); ok(go(some, 50, true, '2027-03-03').due, 2, 'or one each');
    const near = go(new Map(), 50, false).queue.slice(0, 6).map(c => c.item.id); if (near.every(x => x === near[0])) throw new Error('blanks of one passage all in a row');
  });
  step('each deck has its own limit; a deck can allow all blanks of a passage on one day, still within its limit');

  // ---- On screen ----
  await A.evaluate(async () => {
    const t = text => ({ text });
    await S.save([{ type: 'deck', ref: 'es', set: { name: 'Spanish' } }, { type: 'deck', ref: 'law', set: { name: 'Torts', subject: 'Law' } },
      { type: 'item', ref: 'i1', set: { deck: 'es', layout: 'both', fields: { front: t('el libro'), back: t('the book') }, example: 'Leo el libro.', source: { kind: 'book', title: 'Sample book', place: '12' } } },
      { type: 'item', ref: 'i2', set: { deck: 'law', layout: 'cloze', fields: { passage: { parts: [t('Negligence needs '), { text: 'duty', blank: 'b1' }, t(' and '), { text: 'breach', blank: 'b2' }] } } } },
      { type: 'item', ref: 'i3', set: { deck: 'es', layout: 'basic', fields: { front: t('unfinished') } } }]);
  });
  await A.open('library'); await A.open(''); await A.see('Start review'); await A.see('2 cards kept for another day'); await shot(A, 'today');
  assert.deepEqual(await A.evaluate(() => [...document.querySelectorAll('.figures strong')].map(e => e.textContent)), ['0', '2', '~1']);
  await A.tap('Start review'); await A.see('1 of 2'); assert(await A.evaluate(() => getComputedStyle(document.querySelector('nav')).display === 'none'));
  const first = await A.text(); assert(!/the book|Leo|Sample/.test(first) && !/needs duty and/.test(first), first);
  const isLaw = /Negligence/.test(first); await shot(A, 'question');
  await wait(230); await A.tap('Show answer'); await A.see('How well'); const shown = await A.text();
  assert(isLaw ? /needs duty and breach/.test(shown) : /the book[\s\S]*Leo el libro\.[\s\S]*Sample book · p\. 12/.test(shown), shown);
  assert.deepEqual(await A.evaluate(() => [...document.querySelectorAll('.grades span')].map(e => e.textContent)), ['today', '1 day', '2 days', '8 days']); await shot(A, 'answer'); if (!isLaw) assert.equal(await A.evaluate(() => getComputedStyle(document.querySelector('.reply')).textAlign), 'center');
  step('asks before showing the answer, and only then the example and source; shows how long each grade waits');

  // Miss the first card: it returns before the end, then both are done.
  await wait(230); await A.tap('Again'); await A.until(() => !document.querySelector('.grades')); await A.see('1 of 2'); assert.notEqual(await A.text(), first);
  await A.grade('Easy'); await A.see('2 of 2'); assert.equal(await A.text(), first); await A.grade('Good'); await A.see('Done for today'); await A.see('You reviewed 2 cards');
  const revs = () => A.evaluate(async () => (await S.allChanges()).filter(e => e.type === 'review').map(e => [e.card, e.grade, e.day, e.mode, e.ms > 0 && e.ms < 60000])); let r = await revs();
  assert.deepEqual(r.map(x => x[1]), [1, 4, 3]); assert.equal(r[0][0], r[2][0]); assert(r.every(x => x[2] === '2027-03-01' && x[3] === 'flashcards' && x[4])); await A.tap('Back to Today'); await A.see('Nothing left to review today');
  step('a missed card comes back the same day until remembered; every answer is saved');

  // Late at night is still the same day; 4 a.m. starts the next.
  await A.evaluate(() => at('2027-03-02T03:50')); await A.open('library'); await A.open(''); await A.see('Nothing left to review today'); await A.see('Monday, March 1');
  await A.evaluate(() => at('2027-03-02T04:01')); await A.open('library'); await A.open(''); await A.see('Tuesday, March 2'); await A.see('Start review');
  step('at 3:50 a.m. it is still yesterday, at 4:01 a.m. a new day');

  // Keyboard, with real keys in both engines
  await A.open('study'); await A.see('1 of'); await A.evaluate(() => document.body.focus()); const before = (await revs()).length;
  await A.click(200, 60); await wait(260); await A.key('1'); await wait(150); assert.equal((await revs()).length, before); // grades do nothing before the answer
  await A.key(' '); await A.see('How well'); await wait(260); await A.key('3'); await A.until(() => !document.querySelector('.grades')); r = await revs(); assert.deepEqual([r.length, r.at(-1)[1], r.at(-1)[2]], [before + 1, 3, '2027-03-02']);
  step('space shows the answer and 1 to 4 grade, but never before the answer is shown');

  // Two very quick taps count once
  await A.evaluate(async () => { const l = []; for (let i = 0; i < 6; i++) l.push({ type: 'item', ref: 'q' + i, set: { deck: 'es', layout: 'basic', fields: { front: { text: 'q' + i }, back: { text: 'a' } } } }); await S.save(l); });
  await A.open(''); await A.open('study'); await A.see('Show answer'); await wait(230); await A.tap('Show answer'); await A.see('How well'); await wait(230); const m = (await revs()).length;
  await A.evaluate(() => { const b = document.querySelector('.g3'); b.click(); b.click(); document.querySelector('.g4')?.click(); }); await wait(300); assert.equal((await revs()).length, m + 1); step('a double tap records one answer');
  // The day turns over during a session
  await A.evaluate(() => at('2027-03-03T03:59')); await A.open(''); await A.open('study'); await A.see('Show answer'); await A.evaluate(() => at('2027-03-03T04:05')); await A.grade('Good'); await A.see('1 of'); assert.equal((await revs()).at(-1)[2], '2027-03-03'); step('a session that runs past 4 a.m. moves on to the new day');

  // The limit, and one or several decks
  await A.evaluate(() => at('2027-03-10T12:00')); await A.open('settings'); await A.see('New cards a day');
  const box = (l, v) => A.evaluate(([l, v]) => { [...document.querySelectorAll('label')].find(x => x.firstChild.textContent === l).querySelector('input').value = v; }, [l, v]), limits = () => A.evaluate(async () => { const p = await import('/app/plan.js'), s = await S.find('settings', 'main'); return (await S.all('deck')).map(d => [d.name, p.rulesFor(d, s).limit]).sort(); });
  assert.deepEqual(await limits(), [['Spanish', 5], ['Torts', 10]]); await A.see('Together: up to 15 new cards');
  await box('Other decks', '2.5'); await A.tap('Save limits'); await A.see('whole number'); await box('Other decks', '3'); await box('Torts', '13'); await A.tap('Save limits'); await A.see('Together: up to 16 new cards'); assert.deepEqual(await limits(), [['Spanish', 3], ['Torts', 13]]);
  await box('Torts', ''); await box('Spanish', '1'); await A.tap('Save limits'); await A.see('Together: up to 11 new cards'); assert.deepEqual(await limits(), [['Spanish', 1], ['Torts', 10]]); await shot(A, 'settings');
  await A.open('deck-edit/law'); await A.evaluate(() => { const t = document.querySelector('.tick input'); if (!t.checked) throw new Error('should be on'); t.click(); }); await A.tap('Save deck'); await A.until(async () => (await S.find('deck', 'law')).oneBlankADay === false);
  await A.open('deck-edit/law'); await A.evaluate(() => { const t = document.querySelector('.tick input'); if (t.checked) throw new Error('should be off'); t.click(); }); await A.tap('Save deck'); await A.until(async () => (await S.find('deck', 'law')).oneBlankADay === true);
  await A.open('deck/es'); await A.see('because of the daily limit'); await A.evaluate(() => { [...document.querySelectorAll('button')].find(b => /^Review \d/.test(b.textContent)).click(); }); await A.until(() => location.hash === '#/study/es'); await A.see('· Spanish');
  const mix = await A.evaluate(async () => { const f = async o => { const t = await T.today(o); return [t.fresh, [...new Set(t.queue.map(c => c.item.deck))].sort()]; }; return [await f(['es']), await f(['law']), await f(['es', 'law'])]; });
  assert(mix[0][0] <= 1); assert.deepEqual([mix[0][1], mix[1][1], mix[2][1]], [['es'], ['law'], ['es', 'law']]);
  await A.open(''); await A.evaluate(() => { document.querySelector('details').open = true; }); await A.tap('Torts'); await A.tap('Review these'); await A.until(() => location.hash === '#/study/law'); await A.see('· Torts');
  step('limits can be changed for law, other or single decks, and one blank a day switched off; study one deck, or mix the ones you choose');

  // Two devices
  const B = await device({ width: 1200, height: 850 }), give = async (x, y) => y.evaluate(l => S.merge(l, true), await x.evaluate(() => S.allChanges()));
  await give(A, B); await B.evaluate(() => at('2027-03-10T12:00')); await A.evaluate(() => S.review('i1/forward', 3, 'flashcards', 5000)); await B.evaluate(() => S.review('i1/forward', 1, 'flashcards', 5000)); await give(A, B); await give(B, A);
  const both = p => p.evaluate(async () => { const t = await T.today(), o = {}; for (const [k, v] of [...await S.progress()].sort()) o[k] = X.stateOf(v); return [o, t.due, t.fresh]; }); assert.deepEqual(await both(A), await both(B));
  await B.open('library'); await B.open('study'); await B.see('Show answer'); await wait(230); await B.tap('Show answer'); await shot(B, 'answer-desktop'); step('two devices work out the same schedule after syncing');

  const ms = await B.evaluate(async () => {
    const base = { v: 1, device: 'd', at: 1e12 }, l = []; let k = 1e12;
    for (let i = 0; i < 5000; i++) l.push({ ...base, id: 'i' + i, type: 'item', ref: 'x' + i, time: k++, set: { deck: 'es', layout: 'basic', fields: { front: { text: 'f' + i }, back: { text: 'b' } } } });
    for (let i = 0; i < 50000; i++) l.push({ ...base, id: 'r' + i, type: 'review', ref: `x${i % 5000}/forward`, card: `x${i % 5000}/forward`, time: k++, grade: 3, mode: 'flashcards', day: X.addDays('2026-01-01', Math.floor(i / 5000) * 40), ms: 1000 });
    await S.merge(l); const s = performance.now(); await T.today(); return Math.round(performance.now() - s);
  }); assert(ms < 1500, ms + ' ms'); step(`5,000 entries and 50,000 reviews: today's cards are ready in ${ms} ms`);
  for (const p of [A, B]) assert.deepEqual(await p.evaluate(() => window.bad), []);
  assert(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('button, main a')].every(e => !e.offsetParent || e.getBoundingClientRect().height >= 43.5))); step('no page errors; fits a phone');
  await A.d.close(); await B.d.close();
});
