// Tests answering flashcards with a finger, and Undo.
// Chromium gets real touches. WebKitGTK has no touch screen here, so there the page is handed the same pointer events
// that a finger makes: that checks our own code, but not how Safari itself tells a swipe from a scroll.
// Usage: node tests/swipe.js [chromium|webkit]
const { suite, wait } = require('./browsers.js'), assert = require('assert');
suite(__filename, async ({ browser, url, step }) => {
  const init = coarse => `window.bad = []; window.confirm = () => true; addEventListener('error', e => bad.push(e.message)); addEventListener('unhandledrejection', e => bad.push(String(e.reason))); addEventListener('securitypolicyviolation', e => bad.push('blocked ' + e.blockedURI));
    addEventListener('beforeunload', e => e.stopImmediatePropagation(), true);
    { const real = matchMedia.bind(window); window.matchMedia = q => q.includes('coarse') ? { matches: ${coarse} } : q.includes('reduced-motion') && window.calm ? { matches: true } : real(q); }`;
  const device = async ({ touch = true, ...o } = {}) => {
    const d = await browser.device({ init: init(touch), width: touch ? 390 : 1100, height: touch ? 800 : 800, touch, ...o }); let p;
    const start = async () => { const t = await d.tab(); if (p) for (const k of ['goto', 'evaluate', 'shot', 'fingers', 'key']) p[k] = t[k]; else p = t; await p.goto(url); await load(); };
    const load = () => p.evaluate(async () => { for (const [k, f] of [['S', 'store'], ['X', 'schedule'], ['F', 'format'], ['B', 'backup']]) window[k] = await import(`/app/${f}.js`); });
    await start();
    const until = async (fn, arg) => { for (let i = 0; i < 125; i++) { if (await p.evaluate(fn, arg)) return; await wait(40); } throw new Error('Waited too long for ' + fn + ' ' + JSON.stringify(arg) + '. Screen: ' + await p.evaluate(() => location.hash + ' ' + document.body.innerText)); };
    // Fingers: [[x, y, id], …] are all that are on the screen now.
    let down = new Map();
    const put = async (type, points) => {
      if (p.fingers) return p.fingers(type, points);
      const now = new Map(points.map(([x, y, id = 0]) => [id, [x, y]])), send = (name, id, [x, y]) => p.evaluate(([name, id, x, y]) => { const t = window.held ||= {}; if (name === 'pointerdown') t[id] = document.elementFromPoint(x, y) || document.body; const e = t[id]; if (e) e.dispatchEvent(new PointerEvent(name, { pointerId: id + 5, pointerType: 'touch', isPrimary: id === 0, clientX: x, clientY: y, bubbles: true, cancelable: true })); }, [name, id, x, y]);
      for (const [id, at] of down) if (!now.has(id)) await send(type === 'touchCancel' ? 'pointercancel' : 'pointerup', id, at);
      for (const [id, at] of now) await send(down.has(id) ? 'pointermove' : 'pointerdown', id, at);
      down = now;
    };
    // pause: how long between steps, so a slow drag is no flick.
    const swipe = async (from, to, { steps = 8, pause = 30, lift = true } = {}) => {
      await put('touchStart', [from]); for (let i = 1; i <= steps; i++) { await put('touchMove', [[from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps]]); await wait(pause); }
      if (lift) { if (pause > 20) await wait(120); await put('touchEnd', []); }
    };
    return Object.assign(p, { d, load, until, put, swipe, see: t => until(t => document.body.innerText.includes(t), t), has: t => p.evaluate(t => document.body.innerText.includes(t), t),
      open: async s => { await p.evaluate(s => { location.hash = '#/' + s; }, s); await until(s => document.querySelector('main').dataset.screen === s, s); },
      tap: t => p.evaluate(t => { const b = [...document.querySelectorAll('button, a')].find(b => b.offsetParent && (b.textContent.trim() === t || b.getAttribute('aria-label') === t)); if (!b) throw new Error('No button ' + t); b.click(); }, t),
      again: async () => { assert.deepEqual(await p.evaluate(() => bad), []); await d.restart(); await start(); }, // the app closed and opened again
      show: async () => { await until(() => document.querySelector('.foot .main')); await wait(230); await p.evaluate(() => document.querySelector('.foot .main').click()); await until(() => document.querySelector('.sides')); await wait(230); },
      shift: () => p.evaluate(() => { const t = document.querySelector('.flash').style.transform; return t ? parseFloat(t.slice(11)) : 0; }),
      reviews: () => p.evaluate(async () => (await S.allChanges()).filter(e => e.type === 'review').map(e => [e.card.split('/')[0], e.grade, e.mode])),
      due: c => p.evaluate(async c => { const s = await S.stateOf(c + '/forward'); return s && X.daysBetween(F.studyDay(), s.due); }, c),
      card: () => p.evaluate(() => document.querySelector('.front')?.innerText.trim().split(' ')[0]) });
  };
  const A = await device(), L = [330, 400], M = [195, 400], R = [60, 400], W = browser.name.startsWith('WebKit');
  await A.evaluate(() => { const item = (ref, deck, back) => ({ type: 'item', ref, set: { deck, layout: 'basic', fields: { front: { text: ref }, back: { text: back || 'answer ' + ref } } } });
    return S.save([...['es', 'two', 'long', 'mix'].map(d => ({ type: 'deck', ref: d, set: { name: d } })), ...['a1', 'a2', 'a3', 'a4'].map(r => item(r, 'es')), item('b1', 'two'), item('l1', 'long', 'word '.repeat(900))]); });

  // ---- What is on the screen ----
  await A.open('study/es'); await A.see('1 of 4'); const first = await A.card(); assert(!await A.evaluate(() => document.querySelector('.sides, .grades')));
  // Before the answer, the card only gives a little and comes back.
  await A.swipe(R, L, { lift: false }); assert(await A.shift() > 20 && await A.shift() < 90); assert.equal(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await A.put('touchEnd', []); await wait(450); assert.deepEqual([await A.shift(), await A.evaluate(() => !document.querySelector('.sides')), await A.reviews()], [0, true, []]);
  // A tap shows the answer.
  if (A.fingers) { await A.put('touchStart', [M]); await A.put('touchEnd', []); } else await A.evaluate(() => document.querySelector('.flash').click());
  await A.until(() => document.querySelector('.sides')); await wait(230);
  const sides = await A.evaluate(() => [...document.querySelectorAll('.sides button')].map(b => ({ text: b.textContent, said: b.getAttribute('aria-label'), h: b.getBoundingClientRect().height, w: b.getBoundingClientRect().width })));
  assert.deepEqual(sides.map(s => s.text), ['← Didn’t knowtoday', '↑ Guessed it1 day', 'Knew it →2 days']); assert.deepEqual(sides.map(s => s.said), ['Didn’t know, today', 'Guessed it, 1 day', 'Knew it, 2 days']); assert(sides.every(s => s.h >= 44 && s.w >= 44));
  assert(!await A.has('Hard') && !await A.has('Easy') && !await A.evaluate(() => document.querySelector('.grades'))); step('a tap shows the answer, a drag before it springs back, and one line with the real waits replaces the four buttons');

  // ---- What does not count ----
  const nothing = async what => { await wait(450); assert.deepEqual([await A.shift(), await A.reviews()], [0, []], what); assert(await A.evaluate(() => document.querySelector('.sides') && [...document.querySelectorAll('.tag')].every(t => t.style.opacity === '0' || !t.style.opacity)), what); };
  await A.swipe(M, [245, 400]); await nothing('a short drag');
  await A.swipe([200, 300], [210, 560], { pause: 12 }); await nothing('up and down');
  await A.swipe([8, 400], [300, 400], { pause: 8 }); await nothing('from the left edge'); await A.swipe([384, 400], [90, 400], { pause: 8 }); await nothing('from the right edge');
  await A.swipe(R, L, { lift: false }); assert(await A.shift() > 200); await A.put('touchStart', [[...L, 0], [200, 600, 1]]); await A.put('touchMove', [[380, 400, 0], [210, 600, 1]]); await A.put('touchEnd', []); await nothing('a second finger');
  await A.swipe(R, L, { lift: false }); await A.put('touchCancel', []); await nothing('a cancelled touch');
  await A.swipe(R, L, { lift: false }); for (const x of [250, 180, 110]) { await A.put('touchMove', [[x, 400]]); await wait(15); } await A.put('touchEnd', []); await nothing('pushed out and quickly back');
  step('a short drag, a scroll, an edge start, a second finger, a cancelled touch and a change of mind save nothing');

  // ---- What does ----
  await A.swipe(R, L, { lift: false }); assert.deepEqual(await A.evaluate(() => [...document.querySelectorAll('.tag')].map(t => [t.textContent, Number(t.style.opacity || 0), t.getAttribute('aria-hidden')])), [['Didn’t know', 0, 'true'], ['Knew it', 1, 'true'], ['Guessed it', 0, 'true']]); assert.equal(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await wait(120); await A.put('touchEnd', []);
  await A.see('2 of 4'); assert.deepEqual([await A.reviews(), await A.due(first)], [[[first, 3, 'flashcards']], 2]); await A.see('Last card: knew it'); await A.see('Undo');
  await A.show(); const second = await A.card(); await A.swipe(L, R); await A.see('3 of 5'); assert.deepEqual([(await A.reviews())[1], await A.due(second)], [[second, 1, 'flashcards'], 0]); step('right is Good and left is Again, each with the wait it showed, and a missed card comes back');
  // A quick, short flick counts as well. Two quick ones never answer two cards.
  await A.show(); const third = await A.card(); await A.swipe(M, [285, 400], { steps: 3, pause: 1 }); await A.swipe(R, L, { steps: 3, pause: 1 }); await wait(600); assert.equal((await A.reviews()).length, 3); assert.deepEqual((await A.reviews())[2], [third, 3, 'flashcards']); await A.see('4 of 5');
  await A.show(); const fourth = await A.card(); await A.tap('Didn’t know, today'); await A.see('5 of 6'); assert.deepEqual((await A.reviews())[3], [fourth, 1, 'flashcards']); step('a quick flick counts, a fast double swipe answers one card, and the line can be tapped');

  // A lucky guess is a tap between the two, and can be undone.
  await A.tap('Undo'); await A.see('4 of 5'); await A.until(() => document.querySelector('.sides')); await wait(230); await A.tap('Guessed it, 1 day'); await A.see('Last card: guessed it'); assert.deepEqual([(await A.reviews()).at(-1), await A.due(fourth)], [[fourth, 2, 'flashcards'], 1]); await A.tap('Undo'); await A.until(() => document.querySelector('.sides')); assert.equal(await A.due(fourth), null); await wait(230); await A.tap('Didn’t know, today'); await A.see('5 of 6'); step('Guessed it is saved with the wait it shows, and can be undone');

  // ---- Undo ----
  const counter = () => A.evaluate(() => S.local.get('reviewing')); assert.deepEqual([(await counter()).done, (await counter()).turns], [2, 4]);
  const row = () => A.evaluate(() => [...document.querySelectorAll('.sorted > span')].map(x => x.textContent)); assert.deepEqual(await row(), ['2 Didn’t know', '0 Guessed it', '2 Knew it']);
  await A.tap('Undo'); await A.see('4 of 5'); await A.until(() => document.querySelector('.sides')); assert.deepEqual(await row(), ['1 Didn’t know', '0 Guessed it', '2 Knew it']); assert.deepEqual([await A.card(), await A.due(fourth), (await counter()).done, (await counter()).turns], [fourth, null, 2, 3]); assert.equal((await A.reviews()).length, 6, 'the reviews stay stored'); assert(!await A.has('Undo'));
  await A.again(); await A.open('study/es'); await A.see('4 of 5'); assert.deepEqual(await row(), ['1 Didn’t know', '0 Guessed it', '2 Knew it'], 'after the app is closed'); assert.equal(await A.due(fourth), null); assert.equal(await A.evaluate(async () => (await S.progress()).size), 3); step('Undo brings back the card, its schedule and the counter, keeps the review, and holds after the app is closed');
  // The last card of a review, and closing the app at once.
  await A.open('study/two'); await A.show(); await A.swipe(R, L); await A.see('Done for today'); await A.tap('Undo'); await A.see('1 of 1'); await A.until(() => document.querySelector('.sides')); await wait(230); assert.equal(await A.due('b1'), null);
  await A.swipe(R, L, { lift: false }); await wait(120); await A.put('touchEnd', []); await A.until(async () => (await S.stateOf('b1/forward')) != null); await A.again(); assert.equal(await A.due('b1'), 2); await A.open('study/two'); await A.see('You reviewed 1 card.'); step('Undo after the last card, and an answer is kept when the app is closed right after it');
  // An answer given after Undo counts; undoing an older one leaves the others.
  const more = await A.evaluate(async () => { const id = (await S.review('z/forward', 3, 'flashcards', 5))[0].id, one = (await S.stateOf('z/forward')).due; const two = (await S.review('z/forward', 1, 'flashcards', 5))[0].id; await S.undoReview('z/forward', two); const back = (await S.stateOf('z/forward')).due === one; await S.undoReview('z/forward', two); await S.undoReview('z/forward', id); const all = await S.allChanges(), list = all.filter(e => e.ref === 'z/forward');
    // The same changes, in any order, come to the same thing. An undo can come first.
    const move = async l => { for (const e of l) await S.merge([{ ...e, id: 'm' + e.id.slice(1), ref: 'y/forward', ...(e.card && { card: 'y/forward' }), ...(e.review && { review: 'm' + e.review.slice(1) }) }]); }; await move([...list].reverse()); const early = [await S.stateOf('y/forward'), (await S.progress()).has('y/forward')];
    return { back, none: await S.stateOf('z/forward'), early, kept: list.filter(e => e.type === 'review').length, bad: [{ review: 5 }, {}].map(x => F.problem({ v: 1, id: 'q', type: 'undo', ref: 'z/forward', device: 'd', time: 5, at: 5, ...x })) }; });
  assert.deepEqual(more, { back: true, none: null, early: [null, false], kept: 2, bad: ['bad undo', 'bad undo'] });
  // A second device, by way of everything that sync and backups carry.
  const all = await A.evaluate(() => S.allChanges()), sum = p => p.evaluate(async () => JSON.stringify([...await S.progress()].sort())), B = W ? null : await device({ touch: false });
  if (B) { await B.evaluate(l => S.merge(l.reverse(), true), all); assert.equal(await sum(B), await sum(A)); }
  step('undo and review can arrive in any order, and another device comes to the same schedule');

  // ---- Sorted at the end ----
  const piles = () => A.evaluate(() => [...document.querySelectorAll('.pile')].map(p => [p.querySelector('h2 span').textContent, ...[...p.querySelectorAll('li')].map(l => [...l.children].map(x => x.textContent).join(' | '))]));
  await A.evaluate(() => S.save([{ type: 'deck', ref: 'so', set: { name: 'so' } }, ...['s1', 's2', 's3'].map(ref => ({ type: 'item', ref, set: { deck: 'so', layout: 'basic', fields: { front: { text: ref }, back: { text: 'answer ' + ref } } } }))]));
  await A.open('study/so'); assert.deepEqual(await row(), ['0 Didn’t know', '0 Guessed it', '0 Knew it']); const order = []; for (const [to, seen] of [[R, '2 of 4'], [L, '3 of 4']]) { await A.show(); order.push(await A.card()); await A.swipe(to === R ? L : R, to); await A.see(seen); }
  await A.show(); order.push(await A.card()); await A.tap('Guessed it, 1 day'); await A.see('4 of 4'); assert.deepEqual(await row(), ['1 Didn’t know', '1 Guessed it', '1 Knew it']); await A.show(); assert.equal(await A.card(), order[0]); await A.swipe(R, L); await A.see('Done for today');
  const want = [['Guessed it', `${order[2]} | answer ${order[2]}`], ['Knew it', `${order[1]} | answer ${order[1]}`, `${order[0]} | answer ${order[0]} | Missed earlier in this review`]]; assert.deepEqual(await piles(), want);
  await A.tap('Undo'); await A.see('4 of 4'); assert.deepEqual(await row(), ['1 Didn’t know', '1 Guessed it', '1 Knew it']); await A.until(() => document.querySelector('.sides')); await wait(230); await A.swipe(R, L); await A.see('Done for today'); await A.again(); await A.open('study/so'); await A.see('You reviewed 3 cards.'); assert.deepEqual(await piles(), want);
  // A card added later the same day starts a new count.
  await A.evaluate(() => S.save([{ type: 'item', ref: 's4', set: { deck: 'so', layout: 'basic', fields: { front: { text: 's4' }, back: { text: 'x' } } } }])); await A.open('library'); await A.open('study/so'); await A.see('1 of 1'); assert.deepEqual(await row(), ['0 Didn’t know', '0 Guessed it', '0 Knew it']);
  step('answers are counted as they come and listed at the end, where each card is under its latest answer; Undo and closing the app keep that right');

  // ---- Saving fails ----
  await A.open('study/es'); await A.show(); const held = await A.card(), count = (await A.reviews()).length; await A.evaluate(() => { window.real = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = () => { throw new Error('The storage is full'); }; });
  await A.swipe(R, L); await A.see('The storage is full'); await wait(450); assert.deepEqual([await A.shift(), await A.card(), (await A.reviews()).length, await A.evaluate(() => !!document.querySelector('.sides'))], [0, held, count, true]); await A.evaluate(() => { IDBObjectStore.prototype.add = real; });
  await A.evaluate(() => { window.calm = true; }); await A.swipe(L, R); await A.see('2 of 3'); assert.equal((await A.reviews()).length, count + 1); await A.evaluate(() => { window.calm = false; }); step('if saving fails the card comes back and can be swiped again; less motion works too');

  // ---- Slanted and curved, as a thumb moves ----
  await A.evaluate(() => { window.cancelled = 0; addEventListener('pointercancel', () => { cancelled++; }, true); const item = (ref, deck, back) => ({ type: 'item', ref, set: { deck, layout: 'basic', fields: { front: { text: ref }, back: { text: back } } } }); return S.save([{ type: 'deck', ref: 'sl', set: { name: 'sl', newPerDay: 99 } }, { type: 'deck', ref: 'tl', set: { name: 'tl', newPerDay: 99 } }, ...[1, 2, 3, 4, 5].map(i => item('sl' + i, 'sl', 'x')), ...[1, 2, 3, 4].map(i => item('tl' + i, 'tl', 'word '.repeat(600)))]); });
  const draw = async (path, from = [110, 420]) => { await A.put('touchStart', [from]); for (let i = 1; i <= 14; i++) { const [x, y] = path(i / 14); await A.put('touchMove', [[from[0] + x, from[1] + y]]); await wait(14); } await A.put('touchEnd', []); await wait(450); return (await A.reviews()).length; };
  const slants = [i => [170 * i, 98 * i], i => [150 * i, 150 * i], i => [150 * i, -150 * i], i => [130 * i, 185 * i]]; let sum1 = (await A.reviews()).length;
  for (const [deck, list] of [['sl', [...slants, i => [170 * i * i, 70 * Math.sin(Math.PI * i / 2)]]], ['tl', slants]]) { await A.open('study/' + deck); for (const path of list) { await A.show(); await A.evaluate(() => scrollTo(0, 0)); await wait(50); await A.until(tall => document.querySelector('.flash').classList.contains('still') !== tall, deck === 'tl'); assert.equal(await draw(path), ++sum1, deck + ' ' + path); assert.equal(await A.evaluate(() => scrollY), 0); } }
  assert.equal(await A.evaluate(() => cancelled), 0, 'the browser never took a swipe for a scroll');
  // Up or down is no answer, and on a tall card it is left to the browser.
  const calledOff = path => A.evaluate(path => { const c = document.querySelector('.flash'), out = []; for (const [n, x, y] of [['pointerdown', 0, 0], ...path.map(p => ['pointermove', ...p])]) { c.dispatchEvent(new PointerEvent(n, { pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: 150 + x, clientY: 400 + y, bubbles: true })); if (n === 'pointermove') { const e = new Event('touchmove', { bubbles: true, cancelable: true }); e.touches = [{}]; c.dispatchEvent(e); out.push(e.defaultPrevented); } } c.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 9, pointerType: 'touch', isPrimary: true, bubbles: true })); return out; }, path);
  await A.evaluate(() => S.save([{ type: 'item', ref: 'sl6', set: { deck: 'sl', layout: 'basic', fields: { front: { text: 'sl6' }, back: { text: 'x' } } } }, { type: 'item', ref: 'tl6', set: { deck: 'tl', layout: 'basic', fields: { front: { text: 'tl6' }, back: { text: 'word '.repeat(600) } } } }]));
  await A.open('study/sl'); await A.show(); await A.until(() => document.querySelector('.flash.still')); assert.deepEqual(await calledOff([[2, 20], [4, 90]]), [true, true]); assert.equal(await draw(i => [20 * i, 200 * i]), sum1);
  await A.open('study/tl'); await A.show(); await A.until(() => !document.querySelector('.flash.still')); assert.deepEqual([await calledOff([[2, 20], [4, 90]]), await calledOff([[10, 10], [60, 50]])], [[false, false], [true, true]]); assert.equal(await draw(i => [20 * i, -200 * i]), sum1); if (A.fingers) assert(await A.evaluate(() => scrollY > 50)); await wait(300); step('slanted and curved swipes count and never turn into a scroll; straight up still scrolls a tall card');

  // ---- Up: a lucky guess ----
  await A.evaluate(() => { const item = (ref, deck, back) => ({ type: 'item', ref, set: { deck, layout: 'basic', fields: { front: { text: ref }, back: { text: back } } } }); return S.save([{ type: 'deck', ref: 'up', set: { name: 'up', newPerDay: 99 } }, { type: 'deck', ref: 'ut', set: { name: 'ut', newPerDay: 99 } }, ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => item('up' + i, 'up', 'x')), item('ut1', 'ut', 'word '.repeat(600)), item('ut2', 'ut', 'word '.repeat(600))]); });
  const last = async () => (await A.reviews()).at(-1)[1], tally = async () => (await A.reviews()).length; let had = await tally();
  // Before the answer, and for what is no flick up, nothing happens.
  await A.open('study/up'); await A.see('1 of 8'); await wait(260); assert.equal(await draw(i => [5 * i, -220 * i]), had); assert(await A.evaluate(() => !document.querySelector('.sides')));
  await A.show(); for (const [path, what] of [[i => [3 * i, -35 * i], 'a little way up'], [i => [0, 200 * i], 'down'], [i => [0, i < .6 ? -250 * i : -250 * .6 + 400 * (i - .6)], 'up and back']]) { assert.equal(await draw(path), had, what); assert.equal(await A.shift(), 0, what); }
  await A.put('touchStart', [[195, 775]]); for (let i = 1; i <= 10; i++) { await A.put('touchMove', [[195, 775 - 30 * i]]); await wait(14); } await A.put('touchEnd', []); await wait(300); assert.equal(await tally(), had, 'from the bottom edge');
  // Straight up, and a little to either side.
  const ready = async () => { if (await A.evaluate(() => !document.querySelector('.sides'))) await A.show(); };
  for (const path of [i => [0, -220 * i], i => [50 * i, -200 * i], i => [-50 * i, -200 * i]]) { await ready(); assert.equal(await draw(path), ++had); assert.equal(await last(), 2); await A.see('Last card: guessed it'); }
  await A.tap('Undo'); await A.until(() => document.querySelector('.sides')); await wait(230); await A.swipe([195, 420], [195, 250], { lift: false }); assert.deepEqual(await A.evaluate(() => [...document.querySelectorAll('.tag')].map(t => [t.textContent, Number(t.style.opacity || 0)])), [['Didn’t know', 0], ['Knew it', 0], ['Guessed it', 1]]); const r = await A.evaluate(() => { const b = document.querySelector('.tag.up').getBoundingClientRect(); return b.top > 0 && b.left > 0 && b.right < innerWidth; }); assert(r, 'its words are in sight'); await wait(120); await A.put('touchEnd', []); await wait(400); assert.equal(await tally(), ++had); assert.equal(await last(), 2);
  // Slanted or arched, left and right stay what they are.
  for (const [path, g, from] of [[i => [150 * i, -150 * i], 3], [i => [130 * i, -185 * i], 3], [i => [180 * i * i, -60 * Math.sin(Math.PI * i)], 3], [i => [-140 * i, -170 * i], 1, [300, 420]]]) { await A.show(); assert.equal(await draw(path, from), ++had); assert.equal(await last(), g, String(path)); }
  step('a flick up is a lucky guess, with its own words and Undo; slanted and arched swipes stay left or right');
  // A tall card: up scrolls, until there is nothing more to scroll and it has settled.
  await A.open('study/ut'); await A.show(); await A.evaluate(() => scrollTo(0, 0)); await wait(700); assert.equal(await draw(i => [0, -220 * i]), had); if (A.fingers) assert(await A.evaluate(() => scrollY > 50));
  // Each time it starts from a card that is fully drawn.
  await A.evaluate(() => scrollTo(0, 99999)); await wait(150); assert.equal(await draw(i => [0, -220 * i]), had, 'still moving'); await A.evaluate(() => scrollTo(0, 99999)); await wait(800); assert.equal(await draw(i => [0, -220 * i]), ++had); assert.equal(await last(), 2); step('on a tall card a flick up scrolls, and answers only at the very end');
  await A.open('practice/' + encodeURIComponent('up1/forward@library')); await A.show(); assert(await A.evaluate(() => !document.querySelector('.tag.up'))); assert.equal(await draw(i => [0, -220 * i]), had); assert.equal(await A.shift(), 0); step('extra practice has no guess, so up springs back');

  // ---- Long cards, pictures, practice ----
  await A.open('study/long'); await A.show(); await A.evaluate(() => scrollTo(0, 0));
  if (A.fingers) { await A.swipe([200, 600], [205, 200], { pause: 12 }); await A.until(() => scrollY > 150); assert.equal(await A.due('l1'), null); } else await A.evaluate(() => scrollTo(0, 1200));
  await A.evaluate(() => scrollTo(0, 1200)); await wait(200); await A.swipe(R, L, { lift: false }); assert(await A.evaluate(() => { const b = document.querySelector('.tag.right').getBoundingClientRect(); return b.top > 0 && b.bottom < innerHeight; }), 'the words are in sight'); await wait(120); await A.put('touchEnd', []); await A.see('Done for today'); assert.equal(await A.due('l1'), 2); step('a long card scrolls, and can be swiped from the middle');
  await A.evaluate(async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; c.getContext('2d').fillRect(0, 0, 400, 300); const data = await (await new Promise(r => c.toBlob(r))).arrayBuffer(), id = await S.addMedia('image/png', data); await S.save([{ type: 'item', ref: 'p1', set: { deck: 'mix', layout: 'basic', fields: { front: { text: 'p1' }, back: { text: '', image: id } } } }]); });
  await A.open('study/mix'); await A.show(); await A.until(() => document.querySelector('.reply .pic')?.complete); const pic = await A.evaluate(() => { const r = document.querySelector('.reply .pic').getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; }); await A.swipe(pic, [pic[0] + 250, pic[1]]); await A.see('Done for today'); assert.equal(await A.due('p1'), 2); step('a swipe that starts on a picture');
  const before = await A.due('p1'); await A.open('practice/' + encodeURIComponent('p1/forward+b1/forward@library')); await A.show(); assert.deepEqual(await A.evaluate(() => [...document.querySelectorAll('.sides button')].map(b => b.textContent)), ['← Missed it', 'Got it →']); await A.see('Extra practice.');
  assert.deepEqual(await row(), ['0 Missed it', '0 Got it']); await A.swipe(L, R); await A.see('2 of 3'); assert.deepEqual(await row(), ['1 Missed it', '0 Got it']); await A.see('Undo'); await A.tap('Undo'); await A.see('1 of 2'); await A.until(() => document.querySelector('.sides')); await wait(230); await A.swipe(R, L); await A.see('2 of 2'); assert.deepEqual((await A.reviews()).slice(-2), [['p1', 1, 'practice'], ['p1', 3, 'practice']]); assert.equal(await A.due('p1'), before); step('extra practice: Missed it and Got it, with Undo, and no schedule changes');
  assert.deepEqual(await A.evaluate(() => bad), []); await A.d.close();

  // ---- On a computer ----
  const C = B || await device({ touch: false }); await C.evaluate(() => S.save([{ type: 'deck', ref: 'pc', set: { name: 'pc' } }, ...['c1', 'c2'].map(ref => ({ type: 'item', ref, set: { deck: 'pc', layout: 'basic', fields: { front: { text: ref }, back: { text: 'x' } } } }))]));
  await C.open('study/pc'); await wait(260); await C.tap('Show answer'); await C.see('How well did you know it?'); assert.deepEqual(await C.evaluate(() => [[...document.querySelectorAll('.grades strong')].map(x => x.textContent), !!document.querySelector('.sides, .tag, .loose')]), [['Again', 'Guessed it', 'Good', 'Easy'], false]);
  await wait(230); await C.drag([300, 300], [800, 300]); await wait(300); assert(await C.evaluate(() => !!document.querySelector('.grades'))); const n = (await C.reviews()).length; await C.key('2'); await C.see('2 of 2'); assert(!await C.has('Undo')); assert.equal((await C.reviews()).at(-1)[1], 2); assert.equal((await C.reviews()).length, n + 1); step('a computer keeps the four buttons and keys 1 to 4, and a mouse drag does nothing');
  assert.deepEqual(await C.evaluate(() => bad), []); await C.d.close();
});
