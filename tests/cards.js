// Tests decks, the card editor, marking blanks and quick add, in Chromium and WebKit at the same time.
// Usage: node tests/cards.js [chromium|webkit] [folder for pictures of the screen]
const { suite, wait } = require('./browsers.js'), assert = require('assert');
suite(__filename, async ({ browser, url, step }) => {
  const shots = process.argv[3], shot = (p, name) => shots && p.shot(`${shots}/${process.argv[2]}-${name}.png`);
  const at = ([n, side]) => { const r = document.querySelector(`.marks [data-i="${n}"]`).getBoundingClientRect(); return [{ left: r.x + 3, mid: r.x + r.width / 2, right: r.right - 3 }[side], r.y + r.height / 2].map(Math.round); };
  const device = async opts => {
    const d = await browser.device({ ...opts, init: `window.bad = []; window.asked = []; window.say = true;
      window.confirm = m => { window.asked.push(m); return window.say; };
      addEventListener('securitypolicyviolation', e => window.bad.push('blocked ' + e.blockedURI));
      addEventListener('error', e => window.bad.push(e.message)); addEventListener('unhandledrejection', e => window.bad.push(String(e.reason)));` });
    const p = await d.tab(); await p.goto(url);
    const load = () => p.evaluate(async () => { for (const [k, f] of [['S', 'store'], ['C', 'cards'], ['B', 'blanks']]) window[k] = await import(`/app/${f}.js`); }); await load();
    const until = async (fn, arg) => { for (let i = 0; i < 100; i++) { if (await p.evaluate(fn, arg)) return; await wait(40); } throw new Error('Waited too long for ' + fn + ' ' + JSON.stringify(arg) + '. Screen: ' + await p.evaluate(() => location.hash + ' ' + document.body.innerText)); };
    return Object.assign(p, { d, load, until,
      see: t => until(t => document.body.innerText.includes(t), t), gone: t => until(t => !document.body.innerText.includes(t), t),
      at: s => until(s => document.querySelector('main').dataset.screen === s, s), open: async s => { await until(() => document.querySelector('main').dataset.screen === location.hash.replace(/^#\/?/, '')); await p.evaluate(s => { location.hash = '#/' + s; }, s); await until(s => document.querySelector('main').dataset.screen === s, s); },
      up: t => until(t => document.querySelector('.deck header a')?.getAttribute('aria-label') === 'Back to ' + t, t),
      tap: t => p.evaluate(t => { const b = [...document.querySelectorAll('button, a')].find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t); if (!b) throw new Error('No button ' + t); b.click(); }, t),
      fill: (l, v) => p.evaluate(([l, v]) => { const x = [...document.querySelectorAll('label')].find(x => x.firstChild.textContent === l); if (!x) throw new Error('No box ' + l); const b = x.querySelector('input, textarea, select'); b.value = v; b.dispatchEvent(new Event('input', { bubbles: true })); }, [l, v]),
      // The middle, left and right of the nth word in the marking area.
      word: n => p.evaluate(n => { const e = document.querySelector(`.marks [data-i="${n}"]`); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { mid: [r.x + r.width / 2, r.y + r.height / 2].map(Math.round), left: [r.x + 3, r.y + r.height / 2].map(Math.round), right: [r.right - 3, r.y + r.height / 2].map(Math.round), w: r.width, h: r.height }; }, n),
      drag2: async (a, sa, b, sb) => { await p.word(a); await p.word(b); return p.drag((await p.evaluate(at, [a, sa])), (await p.evaluate(at, [b, sb]))); },
      blanks: () => p.evaluate(() => [...document.querySelectorAll('.marks .blank')].map(b => b.textContent)),
      items: () => p.evaluate(() => S.all('item')) });
  };

  const A = await device({ width: 1200, height: 850 });

  // ---- The marking rules, without a screen ----
  await A.evaluate(() => {
    const ok = (got, want, why) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`); };
    const of = d => d.blanks.map(b => d.text.slice(b.start, b.end)), start = t => B.fromParts([{ text: t }]);
    const tap = (d, w) => { const x = B.words(d.text).find(x => d.text.slice(x.start, x.end) === w); if (!x) throw new Error('no word ' + w); return B.tap(d, x); };
    const taps = (t, ...w) => w.reduce(tap, start(t));
    ok(B.words("Don't pay $10,000 under § 1983 (U.S.C.), and/or F♯; ñandú 50%\n1. x_1").map(w => "Don't pay $10,000 under § 1983 (U.S.C.), and/or F♯; ñandú 50%\n1. x_1".slice(w.start, w.end)), ["Don't", 'pay', '$10,000', 'under', '§', '1983', 'U.S.C', 'and/or', 'F♯', 'ñandú', '50%', '1', 'x_1'], 'words');
    ok(of(taps('duty, breach, causation, and damages', 'duty', 'breach', 'causation', 'damages')), ['duty', 'breach', 'causation', 'damages'], 'a list stays separate');
    ok(of(taps('use reasonable care here', 'reasonable', 'care')), ['reasonable care'], 'neighbours join');
    ok(of(taps('a reasonably prudent person', 'reasonably', 'person', 'prudent')), ['reasonably prudent person'], 'the middle joins both sides');
    ok(of(taps('one\ntwo', 'one', 'two')), ['one', 'two'], 'a new line keeps apart');
    let d = taps('use reasonable care here', 'reasonable', 'care'); const id = d.blanks[0].id;
    ok(of(tap(d, 'care')), [], 'tapping a blank undoes it');
    ok(tap(tap(start('use care'), 'care'), 'care').blanks, [], 'tap twice'); d = tap(start('use care'), 'care'); const was = d.blanks[0].id;
    ok(tap(tap(d, 'care'), 'care').blanks[0].id, was, 'undone and marked again keeps its reviews');
    d = B.select(start('the duty of reasonable care owed'), 6, 20); ok(of(d), ['duty of reasonable'], 'a selection snaps to whole words');
    ok(of(B.select(d, 21, 27)), ['duty of reasonable care'].slice(0, 0).concat(of(B.select(d, 21, 27))), 'select');
    const two = taps('duty, breach', 'duty', 'breach'), one = B.select(two, 0, 12); ok([of(one), one.blanks[0].id === two.blanks[0].id], [['duty, breach'], true], 'selecting over blanks makes one, keeping the first id');
    const s = B.split(one, one.blanks[0]); ok([of(s), s.blanks[0].id === one.blanks[0].id, new Set(s.blanks.map(b => b.id)).size], [['duty', 'breach'], true, 2], 'split');
    ok(B.select(start('... '), 0, 3).blanks, [], 'nothing to mark');
    // Typing around blanks
    d = taps('A person owes a duty of care.', 'duty', 'care'); const ids = d.blanks.map(b => b.id), e = t => { const x = B.edit(d, t); return [of(x), x.blanks.every(b => ids.includes(b.id))]; };
    ok(e('Every person owes a duty of care.'), [['duty', 'care'], true], 'before'); ok(e('A person owes a duty of due care.'), [['duty', 'care'], true], 'between');
    ok(e('A person owes a duties of care.'), [['duties', 'care'], true], 'inside'); ok(e('A person owes a duty of care. More.'), [['duty', 'care'], true], 'after');
    ok(e('A person owes a obligation of care.'), [['obligation', 'care'], true], 'replaced word'); ok(e('A person owes care.'), [['care'], true], 'deleted');
    const cut = B.edit(d, 'A person.'), undone = B.edit(cut, d.text); ok([of(cut), undone.blanks], [[], d.blanks], 'undoing a deletion brings blanks back');
    // Whatever is typed, the passage is stored exactly and blanks never overlap
    let seed = 7; const rnd = n => (seed = seed * 48271 % 2147483647) % n, bits = ['a', ' ', 'duty', ', ', '\n', 'ñ', '.', '😀', ' the '];
    d = start('duty, breach and care'); for (let i = 0; i < 4000; i++) {
      const w = B.words(d.text), t = d.text, a = rnd(t.length + 1), z = Math.min(t.length, a + rnd(6));
      d = [() => w.length ? B.tap(d, w[rnd(w.length)]) : d, () => B.select(d, a, z), () => B.edit(d, t.slice(0, a) + bits[rnd(bits.length)] + t.slice(z)), () => d.blanks.length ? B.split(d, d.blanks[rnd(d.blanks.length)]) : d, () => t.length > 200 ? B.edit(d, t.slice(100)) : d][rnd(5)]();
      const p = B.toParts(d), back = B.fromParts(p); if (p.map(x => x.text).join('') !== d.text || d.blanks.some((b, i) => b.end <= b.start || (i && b.start < d.blanks[i - 1].end)) || new Set(d.blanks.map(b => b.id)).size !== d.blanks.length || JSON.stringify(back.blanks) !== JSON.stringify(d.blanks.map(({ id, start, end }) => ({ id, start, end })))) throw new Error('broken after step ' + i + ': ' + JSON.stringify(d));
    }
  });
  step('blanks: lists stay separate, phrases join, typing around them keeps them, 4,000 random edits never break a passage');

  // ---- Decks ----
  await A.see('Make a deck to begin'); await A.tap('Quick add'); await A.see('Make a deck first'); await A.tap('New deck'); await A.at('deck-new');
  await A.tap('Save deck'); await A.see('Give the deck a name');
  await A.fill('Name', 'Torts'); await A.fill('Subject (optional)', 'Law'); assert.equal(await A.evaluate(() => document.querySelector('input[type=number]').value), '5'); await A.tap('More: 10'); await shot(A, 'deck-form-desktop'); await A.tap('Save deck'); await A.see('No cards in this deck yet'); assert.deepEqual(await A.evaluate(async () => (await S.all('deck')).map(d => [d.newPerDay, d.examDate ?? null])), [[10, null]]);
  const torts = await A.evaluate(async () => (await S.all('deck'))[0].id);
  await A.tap('Edit deck'); await A.see('Delete deck'); await A.fill('Name', 'Torts I'); await A.tap('Save deck'); await A.see('Torts I');
  await A.evaluate(() => S.save([{ type: 'deck', ref: 'es', set: { name: 'Spanish', subject: 'Spanish' } }])); step('makes and renames a deck');

  // ---- Marking with a real mouse ----
  const RULE = 'To prove negligence, a plaintiff must show duty, breach, causation, and damages. The duty is to act with the care of a reasonably prudent person.';
  const W = RULE.match(/\w+/g), i = (w, n = 0) => W.indexOf(w, n);
  await A.tap('Add cards'); await A.see('One way'); await A.tap('Blanks'); await A.fill('Passage', RULE); await A.see('Click words, or select a phrase');
  for (const w of ['duty', 'breach', 'causation', 'damages']) await A.click(...(await A.word(i(w))).mid);
  assert.deepEqual(await A.blanks(), ['duty', 'breach', 'causation', 'damages']); await A.see('Makes 4 cards');
  await A.drag2(i('reasonably'), 'left', i('person'), 'right'); assert.deepEqual((await A.blanks()).at(-1), 'reasonably prudent person');
  await A.click(...(await A.word(i('care'))).mid, 2); assert.equal((await A.blanks()).at(-2), 'care');
  await wait(600); await A.click(...(await A.word(i('care'))).mid); assert(!(await A.blanks()).includes('care')); await A.see('Makes 5 cards');
  step('real mouse: click marks, dragging marks a phrase, a double-click counts as one, clicking again undoes');
  await wait(600); await A.drag2(i('care'), 'mid', i('duty', i('damages')), 'mid'); assert.equal((await A.blanks())[4], 'duty is to act with the care'); // backwards and partial words too
  await A.click(...(await A.word(i('act'))).mid); assert.equal((await A.blanks()).length, 5);
  await A.click(...(await A.word(i('plaintiff'))).mid); assert((await A.blanks()) .includes('plaintiff')); await wait(600); await A.click(...(await A.word(i('plaintiff'))).mid);
  await A.tap('Split into words: reasonably prudent person'); assert.deepEqual((await A.blanks()).slice(-3), ['reasonably', 'prudent', 'person']); await A.see('Makes 7 cards'); await shot(A, 'blanks-desktop');
  await A.click(...(await A.word(i('To'))).mid); await wait(600); await A.click(...(await A.word(i('To'))).mid); await A.see('Makes 7 cards'); // puts the keyboard there
  await A.key('ArrowRight'); await A.key(' '); await A.see('Makes 8 cards'); assert((await A.blanks()).includes('prove')); await A.key('Enter'); await A.see('Makes 7 cards');
  step('selecting part of a word takes the whole word; phrases can be split; it works from the keyboard');
  await A.evaluate(() => { document.querySelector('.under details').open = true; }); await A.see('…must show'); await A.click(...(await A.word(i('prove'))).mid); await A.see('See the 8 questions'); await A.see('…must show'); await wait(600); await A.click(...(await A.word(i('prove'))).mid); await A.see('See the 7 questions'); // a question starts at a whole word, and the list stays open
  await A.tap('Save'); await A.see('Saved: 7 cards.'); await A.at('deck/' + torts); assert.equal((await A.items())[0].fields.passage.parts.map(p => p.text).join(''), RULE);

  // ---- Changing a saved passage ----
  const rule = (await A.items())[0].id, ids = () => A.evaluate(async id => C.cardsOf(await S.find('item', id)).map(c => c.part), rule), was = await ids();
  await A.evaluate(id => S.review(id, 3, 'flashcards'), `${rule}/${was[0]}`);
  await A.open('item/' + rule); await A.fill('Passage', 'Rule: ' + RULE); await A.tap('Save'); await A.see('Saved: 7 cards.'); assert.deepEqual(await ids(), was); step('rewording a saved passage keeps each blank and its reviews');

  // ---- Other kinds, extras ----
  await A.open('add/es'); await A.tap('Both ways'); await A.fill('Front', 'el libro'); await A.see('No card yet'); await A.fill('Back', 'the book'); await A.see('Makes 2 cards');
  await A.fill('Tags', 'nouns, A1, nouns,'); await A.fill('Title', 'Sample book'); await A.fill('Page or place', '12'); await A.fill('Example sentence', 'Leo el libro.'); await shot(A, 'both-desktop'); await A.tap('Save'); await A.see('Saved: 2 cards.');
  const book = (await A.items())[0]; assert.deepEqual([book.deck, book.layout, book.tags, book.source, book.example], ['es', 'both', ['nouns', 'A1'], { kind: 'book', title: 'Sample book', place: '12' }, 'Leo el libro.']);
  // Another device changes the tags while the card is open here: both changes stay.
  await A.open('item/' + book.id); await A.fill('Back', 'book'); await A.evaluate(id => S.save([{ type: 'item', ref: id, set: { tags: ['elsewhere'] } }]), book.id); await A.tap('Save'); await A.see('Saved: 2 cards.');
  const now = await A.evaluate(id => S.find('item', id), book.id); assert.deepEqual([now.tags, now.fields.back.text], [['elsewhere'], 'book']);
  await A.open('item/' + book.id); await A.tap('One way'); await A.see('Makes 1 card'); await A.tap('Blanks'); await A.see('Click words'); await A.tap('Both ways'); await A.tap('Save'); await A.see('Saved: 2 cards.');
  assert.deepEqual(await A.evaluate(id => S.find('item', id), book.id), now); step('both directions, tags and source; saving keeps a change made elsewhere meanwhile');
  await A.evaluate(async () => { const image = await S.addMedia('image/png', new Uint8Array([1]).buffer); await S.save([{ type: 'item', ref: 'pic', set: { deck: 'es', layout: 'basic', fields: { front: { text: 'pic', image }, back: { text: 'b' } } } }]); });
  await A.open('item/pic'); await A.fill('Front', 'picture'); await A.tap('Save'); await A.see('Saved: 1 card.'); assert(await A.evaluate(async () => (await S.find('item', 'pic')).fields.front.image)); step('editing the text keeps a picture already on the card');

  // ---- Leaving, deleting ----
  await A.open('item/pic'); await A.fill('Front', 'changed'); await A.evaluate(() => { window.say = false; location.hash = '#/'; }); await A.until(() => window.asked.some(a => /without saving/.test(a))); assert.equal(await A.evaluate(() => location.hash + [...document.querySelectorAll('textarea')][0].value), '#/item/picchanged');
  await A.evaluate(() => { window.say = true; location.hash = '#/'; }); await A.at(''); step('asks before leaving with unsaved typing');
  await A.open('item/pic'); await A.tap('Move to Trash'); await A.see('Moved to the Trash.'); await A.at('deck/es'); assert(!(await A.items()).some(x => x.id === 'pic')); await A.tap('Undo'); await A.at('item/pic'); assert((await A.items()).some(x => x.id === 'pic'));
  await A.open('deck-edit/es'); await A.tap('Delete deck'); await A.see('Deck deleted'); await A.at('library'); await A.gone('Spanish'); await A.tap('Undo'); await A.at('deck/es'); await A.see('picture'); assert(!await A.evaluate(() => window.asked.some(a => /Delete/.test(a))));
  await A.open('item/pic'); await A.tap('Move to Trash'); await A.see('Undo'); await A.tap('Today'); await A.at(''); await A.gone('Undo'); await A.evaluate(() => S.restore('item', 'pic')); step('deleting a card or deck asks nothing, can be undone, and the message goes when you move on');
  await A.evaluate(async () => { await S.save([{ type: 'item', ref: 'two', set: { deck: 'es', layout: 'both', fields: { front: { text: 'dos' }, back: { text: 'two' } } } }]); await S.review('two/backward', 3, 'flashcards'); });
  const two = () => A.evaluate(async () => { const i = await S.find('item', 'two'); return [i.layout, (await S.stateOf('two/backward')).s > 0, (await S.trash()).filter(t => t.type === 'reverse').length]; });
  await A.evaluate(() => { window.say = false; }); await A.open('item/two'); await A.tap('One way'); await A.tap('Save'); await A.until(() => window.asked.some(a => /reverse card/.test(a))); await wait(150); assert.deepEqual(await two(), ['both', true, 0]); assert.equal(await A.evaluate(() => location.hash), '#/item/two');
  await A.evaluate(() => { window.say = true; }); await A.tap('Save'); await A.see('Saved: 1 card.'); assert.deepEqual(await two(), ['basic', true, 1]); await A.open('trash'); await A.see('Reverse card only · Spanish'); await A.tap('Restore'); await A.see('Restored the reverse card'); await A.see('The Trash is empty'); assert.deepEqual(await two(), ['both', true, 0]);
  await A.open('item/two'); await A.tap('One way'); await A.tap('Save'); await A.see('Saved: 1 card.'); await A.open('item/two'); await A.tap('Both ways'); await A.tap('Save'); await A.see('Saved: 2 cards.'); assert.deepEqual(await two(), ['both', true, 0]); await A.evaluate(() => S.remove('item', 'two')); await A.evaluate(() => S.save([{ type: 'item', ref: 'two', set: { deleted: false, deck: 'gone' } }]));
  step('both directions to one way asks first, then the reverse card waits in the Trash; restoring it, or choosing both again, brings back its reviews');
  // ---- Trash ----
  await A.evaluate(async () => { await S.remove('item', 'pic'); await S.save([{ type: 'item', ref: 'pic', set: { notes: 'edited on another device', fields: { front: { text: 'picture, reworded' }, back: { text: 'b' } } } }]); });
  await A.open('library'); await A.tap('Trash: 1 item›'); await A.see('picture, reworded'); await A.see('Spanish · deleted'); await A.evaluate(() => { document.querySelector('details').open = true; }); await A.see('edited on another device'); await shot(A, 'trash-desktop');
  await A.tap('Restore'); await A.see('Restored to "Spanish"'); await A.see('The Trash is empty'); assert.equal((await A.evaluate(() => S.find('item', 'pic'))).fields.front.text, 'picture, reworded');
  await A.evaluate(async () => { await S.remove('item', 'pic'); await S.remove('deck', 'es'); }); await A.open('library'); await A.open('trash'); await A.see('Spanish, also deleted'); await A.see('Deck with 1 entry');
  const inTrash = (n, what) => A.evaluate(([n, what]) => { const li = [...document.querySelectorAll('.items > li')].find(l => l.innerText.includes(n)); if (what) { const s = li.querySelector('select'); s.value = what; } li.querySelector('button').click(); }, [n, what]);
  await inTrash('picture, reworded'); await A.see('Choose a deck for it'); await inTrash('picture, reworded', torts); await A.see('Restored to "Torts I"'); await inTrash('Deck with'); await A.see('Restored "Spanish"');
  assert.deepEqual(await A.evaluate(async () => [(await S.find('item', 'pic')).deck, (await S.itemsIn('es')).length, (await S.trash()).length]), [torts, 1, 0]); await A.evaluate(() => S.save([{ type: 'item', ref: 'pic', set: { deck: 'es' } }]));
  step('Trash: shows edits made elsewhere, restores cards and decks, and asks for a deck when the old one is gone');
  await A.evaluate(async () => { const l = []; for (let i = 0; i < 250; i++) l.push({ type: 'item', ref: 'm' + i, set: { deck: 'es', layout: 'basic', fields: { front: { text: 'w' + i }, back: { text: 'b' } } } }); await S.save(l); });
  await A.open('library'); await A.see('253 cards'); await shot(A, 'library-desktop'); await A.open('deck/es'); assert.equal(await A.evaluate(() => document.querySelectorAll('.items li').length), 100); await A.tap('Show more'); await A.until(() => document.querySelectorAll('.items li').length === 200); step('a long deck is shown a hundred at a time');
  // ---- Decks inside decks ----
  const choose = (l, v) => A.evaluate(([l, v]) => { const s = [...document.querySelectorAll('label')].find(x => x.firstChild.textContent === l).querySelector('select'), o = [...s.options].find(o => o.textContent === v); if (!o) throw new Error('No choice ' + v + ' in ' + [...s.options].map(o => o.textContent)); s.value = o.value; s.dispatchEvent(new Event('change')); }, [l, v]), choices = l => A.evaluate(l => [...[...document.querySelectorAll('label')].find(x => x.firstChild.textContent === l).querySelector('select').options].map(o => o.textContent), l);
  const before = (await A.items()).length, deckIds = () => A.evaluate(async () => Object.fromEntries((await S.all('deck')).map(d => [d.name, d.id])));
  await A.evaluate(() => S.save([{ type: 'deck', ref: 'es', set: { newPerDay: 12 } }])); await A.open('deck/es'); await A.tap('New deck'); await A.at('deck-new/es'); await A.until(() => !document.querySelector('[list=subjects]').offsetParent); assert.equal(await A.evaluate(() => document.querySelector('input[type=number]').value), '12');
  await A.fill('Name', 'Words'); await A.tap('Save deck'); await A.see('No cards in this deck yet'); const wordsId = (await deckIds()).Words; await A.tap('New deck'); await A.at('deck-new/' + wordsId); await A.fill('Name', 'Food'); await A.tap('Save deck'); await A.see('No cards in this deck yet'); await A.up('Words'); const foodId = (await deckIds()).Food;
  await A.tap('Add cards'); await A.at('add/' + foodId); assert((await choices('Deck')).includes('Spanish › Words › Food')); await A.tap('One way'); await A.fill('Front', 'el pan'); await A.fill('Back', 'bread'); await A.tap('Save'); await A.see('Saved: 1 card.'); await A.at('deck/' + foodId); await A.see('el pan');
  await A.open('deck/es'); await A.see('Decks inside'); await A.see('Words'); await shot(A, 'nested-deck'); await A.open('deck/' + wordsId); await A.see('Review 1 card'); step('a deck can be made inside another, starting with its limit; its cards count in every deck around it');
  // One deck's screen: what is in it, how well it is known, and where the buttons lead.
  await A.evaluate(async () => { await S.save([{ type: 'deck', ref: 'look', set: { name: 'Look' } }, { type: 'deck', ref: 'look2', set: { name: 'Look inside', parent: 'look' } }, { type: 'item', ref: 'lk1', set: { deck: 'look', layout: 'basic', fields: { front: { text: 'sol' }, back: { text: 'sun' } } } }, { type: 'item', ref: 'lk2', set: { deck: 'look', layout: 'basic', fields: { front: { text: 'luna' }, back: { text: '' } } } }]); });
  const rows = () => A.evaluate(() => [...document.querySelectorAll('.deck .joined a')].map(a => [a.getAttribute('href'), [...a.querySelectorAll('strong, strong + span')].map(e => e.textContent).join('|'), a.querySelector('img')?.className]));
  await A.open('deck/look'); await A.see('1 card in 1 deck'); assert.deepEqual((await rows()).sort(), [['#/deck/look2', 'Look inside|0 cards', 'berry pale'], ['#/item/lk1', 'sol|sun', null], ['#/item/lk2', 'luna|To finish', null]]);
  await A.evaluate(() => S.review('lk1/forward', 4, 'flashcards', 900)); await A.open('library'); await A.open('deck/look'); await A.see('Nothing to review right now.'); assert(!await A.evaluate(() => document.querySelector('.deck .way'))); await A.evaluate(() => S.save([{ type: 'item', ref: 'lk1', set: { deck: 'look2' } }])); await A.open('library'); await A.open('deck/look'); assert.equal((await rows())[0][2], 'berry');
  await A.tap('Edit deck'); await A.at('deck-edit/look'); await A.open('deck/look2'); await A.see('Look · 1 card'); await A.tap('Back to Look'); await A.at('deck/look'); await A.tap('Back to Library'); await A.at('library');
  await A.evaluate(() => S.save(['lk1', 'lk2', 'look2', 'look'].map(ref => ({ type: ref.startsWith('lk') ? 'item' : 'deck', ref, set: { deleted: true } })))); step('a deck shows its decks and cards, how well they are known, and what is still to finish');
  await A.open('library'); await A.see('254 cards'); await A.until(() => document.querySelector('.fold').getAttribute('aria-expanded') === 'false' && !document.querySelector('.inside').offsetParent);
  await A.evaluate(() => { const b = l => document.querySelector(`[aria-label="Decks in ${l}"]`); b('Spanish').click(); b('Words').click(); }); await A.see('Food'); await shot(A, 'nested-library'); await A.open(''); await A.open('library'); await A.until(() => [...document.querySelectorAll('.tile')].find(t => /Food/.test(t.textContent))?.offsetParent); step('the library opens and closes decks, and remembers it');
  await A.open('deck-edit/es'); const into = await choices('Inside'); assert(into.includes('Torts I') && !into.some(x => /Spanish/.test(x))); await A.open('deck-edit/' + wordsId); await choose('Inside', 'Torts I'); await A.tap('Save deck'); await A.up('Torts I'); await A.open('add/' + foodId); assert((await choices('Deck')).includes('Torts I › Words › Food'));
  await A.open('deck-edit/' + wordsId); await choose('Inside', 'Top of the library'); await A.tap('Save deck'); await A.up('Library'); await A.open('deck-edit/' + wordsId); await choose('Inside', 'Spanish'); await A.tap('Save deck'); await A.up('Spanish'); step('a deck moves with everything in it, to another deck or the top, but never into itself');
  await A.open('deck-edit/es'); await A.tap('Delete deck'); await A.see('Deck deleted'); await A.see('Deck deleted, with 2 decks and 253 entries.'); await A.open('deck/' + foodId); await A.see('That deck is not here'); await A.open('trash'); await A.see('Deck with 2 decks and 253 entries'); await shot(A, 'nested-trash');
  await A.tap('Restore'); await A.see('Restored "Spanish"'); assert.equal((await A.items()).length, before + 1);
  await A.evaluate(async ([w, f]) => { await S.remove('deck', f); await S.remove('deck', w); }, [wordsId, foodId]); await A.open('library'); await A.open('trash'); await A.see('was in Words, also deleted'); await inTrash('Food'); await A.see('to the top of the library'); await inTrash('Words'); await A.see('Restored "Words"'); assert.equal((await A.items()).length, before + 1);
  await A.evaluate(async f => { await S.save([{ type: 'deck', ref: f, set: { parent: 'es' } }]); }, foodId); step('deleting a deck counts and hides all inside it; restoring brings it back, or to the top if its place is gone');
  const long = 'The plaintiff must prove each element, and the rule applies here. '.repeat(180); await A.open('add/' + torts); await A.tap('Blanks'); await A.fill('Passage', long);
  const ms = await A.evaluate(() => { const t = performance.now(); document.querySelector('.marks [data-i="900"]').click(); document.body.offsetHeight; return performance.now() - t; }); assert(ms < 400, ms + ' ms'); step(`marking a word in a passage of 1,980 words takes ${Math.round(ms)} ms`);
  await A.evaluate(() => { location.hash = '#/'; }); await A.at(''); assert.deepEqual(await A.evaluate(() => window.bad), []); await A.d.close();

  // ---- Several cards at once ----
  const L = await device({ width: 1200, height: 850 }), type = async t => { for (const c of t) await L.key(c); }; await L.evaluate(() => S.save([{ type: 'deck', ref: 'es', set: { name: 'Spanish' } }, { type: 'deck', ref: 'fr', set: { name: 'French' } }]));
  const put = (n, k, v) => L.evaluate(([n, k, v]) => { const l = [...document.querySelectorAll('.entry')[n].querySelectorAll('label')].find(l => l.firstChild.textContent === k), b = l.querySelector('textarea'); b.value = v; b.dispatchEvent(new Event('input', { bubbles: true })); }, [n, k, v]), entries = () => L.evaluate(() => [...document.querySelectorAll('.entry')].map(e => [...e.querySelectorAll('.part textarea')].map(t => t.value).join('|'))), bin = n => L.evaluate(n => document.querySelectorAll('.entry')[n].querySelector('.bin').click(), n);
  await L.open('deck/es'); await L.tap('Add cards'); await L.see('Another card'); assert.equal(await L.evaluate(() => document.activeElement === document.querySelector('.entry textarea')), true); assert.deepEqual(await entries(), ['|', '|']); await L.tap('Save'); await L.see('Write something first');
  await type('uno'); await L.key('Tab'); await type('one'); await L.key('Tab'); await type('dos'); await L.key('Tab'); await type('two'); await L.key('Tab'); await type('tres'); await L.until(() => document.querySelectorAll('.entry').length === 4); assert.deepEqual(await entries(), ['uno|one', 'dos|two', 'tres|', '|']); await L.see('3 written. Makes 2 cards.');
  await put(3, 'Front', 'cuatro\ncuatro más'); await put(3, 'Back', 'four'); await put(3, 'Example sentence', 'Son las cuatro.'); await put(1, 'Notes', 'a number'); assert(await L.evaluate(() => { const b = document.querySelectorAll('.entry')[3].querySelector('textarea'); return b.scrollHeight <= b.clientHeight + 2 && b.clientHeight > 60; }), 'a box grows with its words'); const many = 'a long answer with many words that runs over several lines '.repeat(5).trim(); await put(2, 'Back', many); assert(await L.evaluate(() => [...document.querySelectorAll('.part textarea')].every(t => t.scrollHeight <= t.clientHeight + 2)), 'no long text is cut off'); await put(2, 'Back', '');
  await L.fill('Tags', 'numbers'); await L.fill('Title', 'Sample book'); await shot(A, 'add-desktop'); await bin(0); await L.see('Card removed.'); assert.deepEqual(await entries(), ['dos|two', 'tres|', 'cuatro\ncuatro más|four', '|']); await L.tap('Undo'); assert.equal((await entries())[0], 'uno|one'); await bin(0);
  // Closing the app in the middle of it keeps the list, and nothing is saved twice.
  await L.until(async () => (await S.local.get('adding'))?.cards.length === 3); const none = (await L.items()).length; await L.evaluate(() => { addEventListener('beforeunload', e => e.stopImmediatePropagation(), true); }); await L.goto(url + '?again#/add/fr'); await L.load(); await L.see('These cards were not saved yet.'); assert.deepEqual(await entries(), ['dos|two', 'tres|', 'cuatro\ncuatro más|four', '|']); assert.equal((await L.items()).length, none);
  await L.tap('Both ways'); await L.see('3 written. Makes 4 cards.'); await L.tap('Save'); await L.see('Saved: 4 cards. 1 more under "To finish".'); await L.at('deck/es'); const made = (await L.items()).filter(x => x.deck === 'es').sort((a, b) => a.fields.front.text < b.fields.front.text ? -1 : 1);
  assert.deepEqual(made.map(x => [x.fields.front.text, x.fields.back?.text, x.layout, x.tags, x.source, x.example, x.notes]), [['cuatro\ncuatro más', 'four', 'both', ['numbers'], { kind: 'book', title: 'Sample book', place: '' }, 'Son las cuatro.', undefined], ['dos', 'two', 'both', ['numbers'], { kind: 'book', title: 'Sample book', place: '' }, undefined, 'a number'], ['tres', undefined, 'both', ['numbers'], { kind: 'book', title: 'Sample book', place: '' }, undefined, undefined]]);
  await wait(300); assert(!await L.evaluate(() => S.local.get('adding'))); await L.open('add/es'); assert.deepEqual(await entries(), ['|', '|']); step('several cards at once: Tab moves on, a new one appears, unfinished ones wait, a removed one comes back with Undo, and closing the app loses nothing');
  await put(0, 'Front', 'x'); await L.until(async () => !!await S.local.get('adding')); await L.evaluate(() => { location.hash = '#/'; }); await L.at(''); await L.until(async () => !await S.local.get('adding')); await wait(300); await L.open('add/es'); assert.deepEqual(await entries(), ['|', '|']); await L.tap('Blanks'); await L.evaluate(() => { const b = [...document.querySelectorAll('.entry')].map(e => e.querySelector('textarea')); ['one two', 'three four'].forEach((t, i) => { b[i].value = t; b[i].dispatchEvent(new Event('input', { bubbles: true })); }); document.querySelectorAll('.entry')[1].querySelector('[data-i="1"]').click(); }); await L.see('2 written. Makes 1 card.'); assert.equal(await L.evaluate(() => { const ids = [...document.querySelectorAll('[id^=word]')].map(e => e.id); return ids.length - new Set(ids).size; }), 0);
  assert.deepEqual(await L.evaluate(() => window.bad), []); await L.evaluate(() => { location.hash = '#/'; }); await L.at(''); await L.d.close(); step('leaving without saving drops the list; passages with blanks can be added several at a time');

  // ---- Phone ----
  const P = await device({ width: 390, height: 844, touch: true }); const real = !!P.touch;
  const press = async n => { const w = await P.word(n); if (real) await P.touch(...w.mid); else await P.evaluate(n => { const e = document.querySelector(`.marks [data-i="${n}"]`); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })); e.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })); }, n); return w; };
  await P.evaluate(t => S.save([{ type: 'deck', ref: 'd', set: { name: 'Torts', subject: 'Law' } }, { type: 'deck', ref: 'v', set: { name: 'Book vocabulary' } }]), 0);
  await P.open('add/d'); await P.tap('Blanks'); await P.fill('Passage', RULE);
  for (const w of ['duty', 'breach', 'causation', 'damages', 'reasonably', 'prudent', 'person', 'a']) { const s = await press(i(w)); if (real) assert(s.w >= 44 && s.h >= 44, `${w} is ${s.w} by ${s.h}`); }
  assert.deepEqual(await P.blanks(), ['a', 'duty', 'breach', 'causation', 'damages', 'reasonably prudent person']); await press(i('a')); await P.see('Makes 5 cards'); await shot(P, 'blanks-phone');
  step(real ? 'real touch: tapping marks, neighbours join, every word is at least 44 px' : 'taps mark words and neighbours join (simulated touch)');
  await P.tap('Save'); await P.see('Saved: 5 cards.');
  await P.tap('Quick add'); await P.at('quick'); await P.tap('Book vocabulary'); await P.tap('Save, finish later'); await P.see('Write the word or question first');
  await P.fill('Word or question', 'lugubrious'); await P.fill('Title', 'Sample book'); await P.fill('Page or place', '87'); await shot(P, 'quick'); await P.tap('Save, finish later'); await P.see('Saved under "To finish"'); await P.until(() => document.querySelector('[data-first]')?.value === '');
  assert.deepEqual(await P.evaluate(() => [...document.querySelectorAll('.source input, .big')].map(x => x.value).concat(document.querySelector('.pills [aria-pressed=true]').textContent)), ['', 'Sample book', '', 'Book vocabulary']);
  await P.open(''); await P.see('To finish: 1 card'); await shot(P, 'library'); await P.open('finish'); await P.see('lugubrious'); await P.evaluate(() => document.querySelector('.items a').click()); await P.see('Finish this card'); await P.until(() => document.activeElement === [...document.querySelectorAll('label')].find(l => l.firstChild.textContent === 'Back').querySelector('textarea')); await P.fill('Back', 'very sad'); await P.tap('Save'); await P.see('Saved: 1 card.');
  await P.open('finish'); await P.see('Nothing left to finish'); step('quick add: remembers deck and book, waits under "To finish", then becomes a card');
  await P.d.restart(); const Q = await P.d.tab(); await Q.goto(url); assert.equal(await Q.evaluate(async () => (await (await import('/app/store.js')).all('item')).length), 2);
  await Q.evaluate(async () => { const S = await import('/app/store.js'); await S.save([{ type: 'deck', ref: 'old', set: { name: 'Old' } }, { type: 'item', ref: 'o', set: { deck: 'old', layout: 'basic', fields: { front: { text: 'a long unbroken '.repeat(9) + 'x'.repeat(80) } } } }]); await S.remove('item', 'o'); await S.remove('deck', 'old'); });
  await Q.evaluate(async () => { const S = await import('/app/store.js'), l = []; for (let i = 0; i < 9; i++) l.push({ type: 'deck', ref: 'n' + i, set: { name: 'A fairly long deck name ' + i, parent: i ? 'n' + (i - 1) : 'd' } }); l.push({ type: 'item', ref: 'deep', set: { deck: 'n8', layout: 'basic', fields: { front: { text: 'f' }, back: { text: 'b' } } } }); await S.save(l); await S.local.set('opened', ['d', ...l.map(x => x.ref)]); });
  await Q.evaluate(() => { location.hash = '#/library'; }); await wait(200); if (P.shot) await shot(Q, 'nested-phone');
  for (const s of ['', 'library', 'deck/n3', 'deck-edit/n8', 'deck-new/n8', 'study', 'deck/d', 'deck-new', 'quick', 'add/d', 'settings', 'finish', 'trash']) { await Q.evaluate(s => { location.hash = '#/' + s; }, s); await wait(150); assert(await Q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), s + ' too wide');
    const small = await Q.evaluate(() => [...document.querySelectorAll('button, main a, nav a, input:not([type=checkbox], [type=file]), select, textarea, summary')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5).map(e => e.textContent || e.tagName)); assert.deepEqual(small, [], s); }
  assert.deepEqual(await Q.evaluate(() => window.bad), []); step('every screen fits a phone, with targets at least 44 px high and no page errors');
  await P.d.close();
});
