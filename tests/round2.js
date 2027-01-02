// Tests the faults found by using the app, second round.
// Usage: node tests/round2.js [chromium|webkit]
const { suite, wait } = require('./browsers.js'), assert = require('assert');
suite(__filename, async ({ browser, url, step }) => {
  const init = `window.bad = []; window.asked = []; window.say = true; window.confirm = m => { asked.push(m); return say; }; addEventListener('error', e => bad.push(e.message)); addEventListener('unhandledrejection', e => bad.push(String(e.reason)));`;
  const device = async o => {
    const d = await browser.device({ init, width: 390, height: 844, ...o }), p = await d.tab();
    const load = () => p.evaluate(async () => { for (const [k, f] of [['S', 'store'], ['X', 'schedule'], ['F', 'format'], ['T', 'study'], ['O', 'form']]) window[k] = await import(`/app/${f}.js`); }); await p.goto(url); await load();
    const until = async (fn, arg) => { for (let i = 0; i < 125; i++) { if (await p.evaluate(fn, arg)) return; await wait(40); } throw new Error('Waited too long for ' + fn + ' ' + JSON.stringify(arg) + '. Screen: ' + await p.evaluate(() => location.hash + ' ' + document.body.innerText)); };
    return Object.assign(p, { d, load, until, see: t => until(t => document.body.innerText.includes(t), t), has: t => p.evaluate(t => document.body.innerText.includes(t), t),
      open: async s => { await p.evaluate(s => { location.hash = '#/' + s; }, s); await until(s => document.querySelector('main').dataset.screen === s, s); },
      tap: t => p.evaluate(t => { const b = [...document.querySelectorAll('button, a')].find(b => b.offsetParent && (b.textContent.trim() === t || b.querySelector('strong')?.textContent === t)); if (!b) throw new Error('No button ' + t); b.click(); }, t),
      fill: (l, v, n = 0) => p.evaluate(([l, v, n]) => { const x = [...document.querySelectorAll('label')].filter(x => x.firstChild.textContent === l)[n]; if (!x) throw new Error('No box ' + l); const b = x.querySelector('input, textarea, select'); b.value = v; b.dispatchEvent(new Event('input', { bubbles: true })); }, [l, v, n]),
      grade: async g => { await wait(230); await p.tap('Show answer'); await until(() => document.querySelector('.grades')); await wait(230); await p.tap(g); await until(() => !document.querySelector('.grades')); } });
  };
  const A = await device(), card = (ref, deck, more) => ({ type: 'item', ref, set: { deck, layout: 'basic', fields: { front: { text: 'q-' + ref }, back: { text: 'a-' + ref } }, ...more } }), save = l => A.evaluate(l => S.save(l), l);

  // 1. Before an exam, a better grade never brings a card back sooner, and the buttons tell the truth.
  const odd = await A.evaluate(() => {
    let seed = 7, n = 0; const random = () => (seed = Math.imul(seed ^ seed >>> 15, 2246822507) + 1 >>> 0) / 2 ** 32, out = [];
    for (let k = 0; k < 4000; k++) {
      const log = [], id = 'c' + k + '/forward'; let day = '2027-03-01', t = 0;
      for (let i = Math.floor(random() * 6); i > 0; i--) { log.push([++t, 'd', 'i' + t, day, 1 + Math.floor(random() * 4), 'flashcards', 9]); day = X.addDays(day, Math.floor(random() * 9)); }
      const state = X.stateOf(log), exam = X.addDays(day, 1 + Math.floor(random() * 40)), w = X.waitsWith(exam, id, state, day); n++;
      if (w[2] > w[3] || w[3] > w[4]) out.push(['order', w, log, exam]);
      for (const g of [2, 3, 4]) { const then = X.dueWith(exam, id, X.stateOf([...log, [++t, 'd', 'z', day, g, 'flashcards', 9]])); if (then !== X.addDays(day, w[g])) out.push(['not as shown', g, w, then, day, exam]); }
    }
    for (let i = 0; i < 50; i++) { const w = X.waitsWith('2027-03-04', 'new' + i + '/forward', null, '2027-03-01'); if (w[4] < w[3] || w[4] > 2) out.push(w); }
    return [n, out.length, out.slice(0, 3)];
  }); assert.deepEqual(odd, [4000, 0, []]); step('near an exam, Hard, Good and Easy are always in order, and cards come back when the button said');

  // 3, 4, 5, 11. Adding cards.
  await save([{ type: 'deck', ref: 't', set: { name: 'Test' } }, { type: 'deck', ref: 'l2', set: { name: 'Level2 Certificates', parent: 't' } }, { type: 'deck', ref: 'l3', set: { name: 'Level3 Spanish', parent: 'l2' } }]);
  await A.open('add/l3'); await A.see('Another card'); assert.equal(await A.evaluate(() => document.querySelector('.deckbox select').selectedOptions[0].textContent), 'Level3 Spanish (in Test › Level2 Certificates)');
  await A.fill('Front', 'la mesa'); await A.fill('Back', 'table'); await A.fill('Front', 'la silla', 1); await A.fill('Back', 'chair', 1); await A.fill('Front', ' la  mesa ', 2); await A.fill('Back', 'table', 2); await A.evaluate(() => { say = false; }); await A.tap('Save'); await A.until(() => asked.length === 1);
  assert.equal(await A.evaluate(() => asked[0]), 'Cards 1 and 3 are the same. Save them all anyway?'); await wait(150); assert.equal(await A.evaluate(async () => (await S.all('item')).length), 0); assert.equal(await A.evaluate(() => document.activeElement.value), ' la  mesa ');
  await A.fill('Back', 'plateau', 2); await A.fill('Tags', 'food, FOOD, Drink, food'); await A.tap('Save'); await A.see('Saved: 3 cards.'); assert.equal(await A.evaluate(() => asked.length), 1); assert.deepEqual(await A.evaluate(async () => (await S.all('item'))[0].tags), ['food', 'Drink']);
  await A.evaluate(() => { say = true; }); await A.open('add/l3'); await A.see('Another card'); await A.tap('Blanks'); await A.until(() => document.querySelector('.entry .marks')); await A.fill('Passage', 'one two').catch(() => A.evaluate(() => { const b = document.querySelector('.entry textarea'); b.value = 'one two'; b.dispatchEvent(new Event('input', { bubbles: true })); })); await A.see('Tap'); assert(!await A.has('Click')); step('the picker starts with the deck\u2019s own name; the same card twice asks first; "food, FOOD" is one tag; the help says tap');

  // 6. The counter, and a reload in the middle.
  await A.evaluate(() => { addEventListener('beforeunload', e => e.stopImmediatePropagation(), true); }); await A.open('study/l3'); await A.see('1 of 3'); await A.grade('Again'); await A.see('2 of 4'); await A.grade('Good'); await A.see('3 of 4');
  await A.goto(url + '?again#/study/l3'); await A.load(); await A.see('3 of 4'); await A.grade('Good'); await A.see('4 of 4'); await A.grade('Good'); await A.see('You reviewed 3 cards.'); await A.until(async () => (await S.local.get('reviewing')).over === true); step('"Again" moves the counter, and a reload carries on the same count');

  // 7. Emptying a studied card.
  const one = await A.evaluate(async () => (await S.all('item'))[0].id), seen = () => A.evaluate(() => asked.length); let n = await seen(); await A.open('item/' + one); await A.fill('Back', ''); await A.evaluate(() => { say = false; }); await A.tap('Save'); await A.until(n => asked.length > n, n); assert(/You have studied this card/.test(await A.evaluate(() => asked.at(-1)))); await wait(150); assert(await A.evaluate(async id => (await S.find('item', id)).fields.back.text, one));
  await A.evaluate(() => { say = true; }); await A.tap('Save'); await A.see('Saved under "To finish".'); await save([card('new', 'l3')]); n = await seen(); await A.open('item/new'); await A.fill('Back', ''); await A.tap('Save'); await A.see('Saved under "To finish".'); await A.until(() => location.hash === '#/deck/l3'); assert.equal(await seen(), n, 'a card never studied is not asked about'); step('clearing a side of a studied card asks first');

  // 8. An empty deck with an exam.
  await A.evaluate(() => S.save([{ type: 'deck', ref: 'e', set: { name: 'Empty', examDate: X.addDays(F.studyDay(), 20) } }])); await A.open('deck/e'); await A.see('in 20 days'); await A.see('No cards in this set yet.'); assert(!await A.has('No cards in it to study yet'));
  // 9. Deleted decks.
  await save([{ type: 'deck', ref: 'o', set: { name: 'Outer' } }, { type: 'deck', ref: 'i', set: { name: 'Inner', parent: 'o' } }, card('b1', 'i', { layout: 'both' }), card('b2', 'o'), card('b3', 'i', { fields: { front: { text: 'half' } } })]);
  const drop = async id => { await A.open('deck-edit/' + id); await A.tap('Delete set'); }; await drop('o'); await A.see('Set deleted, with 1 set, 3 cards and 1 to finish.'); await A.open('trash'); await A.see('Set with 1 set, 3 cards and 1 to finish · deleted'); await A.tap('Restore'); await A.see('Restored "Outer"');
  await drop('i'); await A.see('Set deleted, with 2 cards and 1 to finish.'); await drop('o'); await A.see('Set deleted, with 1 card.'); await A.open('trash'); await A.see('Set with 1 card. 1 more from it was deleted separately'); await drop('e'); await A.see('Set deleted.'); await A.open('trash'); await A.see('Set with nothing in it'); step('an empty deck says so once; deleting and the Trash count cards, and agree');

  // 10. A set that was left out.
  const B = await device(); await B.evaluate(async () => { await S.save([{ type: 'deck', ref: 'x', set: { name: 'Xylo' } }, { type: 'deck', ref: 'y', set: { name: 'Yarn' } }, ...['x', 'y'].map(d => ({ type: 'item', ref: 'i' + d, set: { deck: d, layout: 'basic', fields: { front: { text: 'f' }, back: { text: 'b' } } } }))]); await S.review('iy/forward', 3, 'flashcards', 9); await S.review('ix/forward', 1, 'flashcards', 9); });
  await B.evaluate(() => S.save([{ type: 'deck', ref: 'x', set: { mixOut: true } }])); await B.open('library'); await B.open(''); await B.see('Cards you left out of it are due.'); assert(!await B.has('Nothing left to review today'));
  await B.evaluate(() => S.save([{ type: 'deck', ref: 'x', set: { mixOut: false } }, { type: 'card', ref: 'ix/forward', set: { mixOut: true } }])); await B.open('library'); await B.open(''); await B.see('Cards you left out of it are due.'); await B.evaluate(() => S.review('ix/forward', 3, 'flashcards', 9)); await B.open('library'); await B.open(''); await B.see('Nothing left to review today.'); await B.d.close(); step('Today says when cards in something left out are due');

  // 2. Names of 100 letters, on every screen.
  for (const size of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const L = await device(size), long = c => c.repeat(100);
    await L.evaluate(async ([a, b]) => { const soon = X.addDays(F.studyDay(), 9), it = (ref, deck, back = 'b') => ({ type: 'item', ref, set: { deck, layout: 'basic', tags: [a], source: { kind: 'book', title: a, place: '1' }, fields: { front: { text: 'f' + ref + b }, back: { text: back } } } });
      await S.save([{ type: 'deck', ref: 'a', set: { name: a, examDate: soon } }, { type: 'deck', ref: 'b', set: { name: b, parent: 'a', examDate: soon } }, { type: 'deck', ref: 'c', set: { name: 'Short' } }, { type: 'deck', ref: 'd', set: { name: b } }, ...[1, 2, 3].flatMap(i => ['a', 'b', 'c'].map(d => it(d + i, d))), it('open', 'b', ''), it('gone', 'd')]); await S.remove('deck', 'd'); await S.review('a1/forward', 1, 'flashcards', 9); await S.review('b1/forward', 1, 'flashcards', 9); }, [long('W'), long('m')]);
    const fits = async what => { await wait(120); const over = await L.evaluate(() => { const wide = document.documentElement.scrollWidth - innerWidth, main = document.querySelector('main').getBoundingClientRect(), clipped = e => { for (let p = e.parentElement; p && p.tagName !== 'MAIN'; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
      return [...(wide > 0 ? ['page wider by ' + wide] : []), ...[...document.querySelectorAll('main *')].filter(e => e.offsetParent && !e.matches('.sticker, .sticker *, .berry') && !(e.closest('.round') && e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().right <= innerWidth) && !clipped(e) && (e.getBoundingClientRect().right > main.right + 1 || e.getBoundingClientRect().left < main.left - 1)).slice(0, 4).map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right - main.right)), ...[...document.querySelectorAll('.side, .pour')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => 'over its column: ' + e.className)]; }); assert.deepEqual(over, [], `${what} at ${size.width}`); };
    for (const s of ['', 'mix', 'library', 'deck/a', 'deck/b', 'deck-edit/b', 'deck-new/b', 'move/b', 'move/c', 'area-new/c', 'add/b', 'item/b1', 'quick', 'finish', 'trash', 'import/b', 'progress', 'area/a', 'card/' + encodeURIComponent('b1/forward'), 'play', 'match/a', 'settings', 'study/b', 'study']) { await L.open(s); await fits('#/' + s); if (s === 'study') { await L.tap('Show answer').catch(() => {}); await fits('an open card'); const m = await L.evaluate(() => { const r = document.querySelector('.menu').getBoundingClientRect(); return r.right <= innerWidth && r.width >= 44; }); assert(m, 'the menu is in view'); } }
    await L.evaluate(() => S.save([{ type: 'deck', ref: 'a', set: { mixOut: true } }, { type: 'deck', ref: 'b', set: { mixOut: true } }, { type: 'deck', ref: 'c', set: { mixOut: true } }])); await L.open('library'); await L.open(''); await L.see('Every set is left out.'); await fits('an empty jar'); await L.evaluate(async ids => { for (const d of ids) await S.remove('deck', d); }, ['a']); await L.open('trash'); await fits('a full Trash'); assert.deepEqual(await L.evaluate(() => bad), []); await L.d.close();
  }
  assert.deepEqual(await A.evaluate(() => bad), []); await A.d.close(); step('names of 100 letters stay inside every screen, on a small phone, a phone and a desktop');
});
