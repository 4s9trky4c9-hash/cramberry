// Tests the real app's storage as separate devices, in Chromium and WebKit at the same time.
// Usage: node tests/storage.js [chromium|webkit]
const { suite, wait } = require('./browsers.js'), assert = require('assert');
suite(__filename, async ({ browser, url, step }) => {
  const load = async p => { await p.goto(url + 'blank'); await p.evaluate(async () => { window.S = await import('./store.js'); window.C = await import('./cards.js'); window.F = await import('./format.js'); }); return p; };
  const device = async ({ skew, init, ...opts } = {}) => { const d = await browser.device({ ...opts, init: skew ? `{ const n = Date.now; Date.now = () => n() + ${skew}; }` : init || '' }); return Object.assign(await load(await d.tab()), { d }); };
  const send = async (from, to) => to.evaluate(l => S.merge(l, true), await from.evaluate(() => S.allChanges()));
  const swap = async (a, b) => { await send(a, b); await send(b, a); };
  const state = p => p.evaluate(async () => { const o = {}; for (const t of F.RECORDS) o[t] = await S.all(t); return o; });
  const fails = (p, fn, arg, re) => assert.rejects(p.evaluate(fn, arg), re);
  const [A, B] = await Promise.all([device(), device()]);

  // Card types
  const got = await A.evaluate(async () => {
    const t = text => ({ text }), ids = l => l.map(c => c.part);
    const blank = { text: 'duty', blank: 'b1' };
    await S.save([
      { type: 'deck', ref: 'torts', set: { name: 'Torts', subject: 'Law', examDate: '2027-05-03' } },
      { type: 'deck', ref: 'es', set: { name: 'Spanish', subject: 'Spanish' } },
      { type: 'layout', ref: 'brief', set: { deck: 'torts', name: 'Case brief', fields: ['case', 'facts', 'holding', 'rule'].map(id => ({ id, name: id })), cards: [{ id: 'c1', front: ['case'], back: ['holding', 'rule'] }] } },
      { type: 'layout', ref: 'verb', set: { deck: 'es', name: 'Verb', fields: ['inf', 'person', 'tense', 'form'].map(id => ({ id, name: id })), cards: [{ id: 'c1', front: ['inf', 'person', 'tense'], back: ['form'] }] } },
      { type: 'item', ref: 'i1', set: { deck: 'es', layout: 'both', fields: { front: t('el libro'), back: t('the book') }, tags: ['nouns'], source: { kind: 'book', title: 'Sample book', place: 'p. 12' }, example: 'Leo el libro.' } },
      { type: 'item', ref: 'i2', set: { deck: 'torts', layout: 'cloze', fields: { passage: { parts: [t('Negligence: '), blank, t(', '), { text: 'breach', blank: 'b2' }, t(', }}weird{{ '), blank] } } } },
      { type: 'item', ref: 'i3', set: { deck: 'torts', layout: 'brief', fields: { case: t('Sample v. Example'), holding: t('H'), rule: t('R') } } },
      { type: 'item', ref: 'i4', set: { deck: 'es', layout: 'verb', fields: { inf: t('hablar'), person: t('nosotros'), tense: t('past'), form: t('hablamos') } } },
      { type: 'item', ref: 'i5', set: { deck: 'es', layout: 'basic', fields: { front: t('quick add') } } }
    ]);
    const card = async id => { const i = await S.find('item', id), l = await S.find('layout', i.layout); return C.cardsOf(i, l); };
    const q = await S.find('item', 'i5');
    return { both: ids(await card('i1')), cloze: ids(await card('i2')), brief: await card('i3'), verb: await card('i4'), quick: C.isUnfinished(q), done: C.isUnfinished({ ...q, fields: { ...q.fields, back: t('x') } }), es: (await S.itemsIn('es')).length };
  });
  assert.deepEqual([got.both, got.cloze, got.quick, got.done, got.es], [['forward', 'backward'], ['b1', 'b2'], true, false, 3]);
  assert.deepEqual(got.brief, [{ id: 'i3/c1', item: 'i3', part: 'c1', front: ['case'], back: ['holding', 'rule'] }]);
  assert.deepEqual(got.verb[0].front, ['inf', 'person', 'tense']);
  step('basic, both directions, several blanks, case brief, verb and quick-add');

  const before = await state(A); await A.d.restart(); Object.assign(A, await load(await A.d.tab())); assert.deepEqual(await state(A), before);
  await send(A, B); assert.deepEqual(await state(B), before); assert.equal(await send(A, B), 0);
  step('survives closing and reopening the browser; a second device gets the same data; merging twice adds nothing');

  // Conflicts
  const edit = (p, set, type = 'item', ref = 'i1') => p.evaluate(c => S.save([c]), { type, ref, set });
  await edit(A, { fields: { front: { text: 'A' }, back: { text: 'A' } } }); await wait(5);
  await edit(B, { fields: { front: { text: 'B' }, back: { text: 'B' } } });
  await edit(A, { deck: 'torts' }); await edit(B, { paused: 'always' }, 'card', 'i1/forward');
  for (const [p, g] of [[A, 1], [A, 3], [B, 4]]) await p.evaluate(g => S.review('i1/forward', g, 'flashcards', 900), g);
  await swap(A, B); assert.deepEqual(await state(A), await state(B));
  const s = await A.evaluate(async () => ({ i: await S.find('item', 'i1'), c: await S.find('card', 'i1/forward'), v: (await S.history('item', 'i1')).filter(e => e.set.fields).map(e => e.set.fields.front.text), r: (await S.history('review', 'i1/forward')).map(e => e.grade).sort() }));
  assert.equal(s.i.fields.front.text, 'B'); assert.equal(s.i.fields.back.text, 'B'); assert.equal(s.i.deck, 'torts'); assert.equal(s.c.paused, 'always');
  assert.deepEqual(s.v, ['el libro', 'A', 'B']); assert.deepEqual(s.r, [1, 3, 4]);
  step('conflict: latest text wins whole, older kept; move, pause and all 3 reviews kept');

  // Any order gives the same answer
  const log = await A.evaluate(() => S.allChanges()), want = await state(A);
  for (let i = 0; i < 6; i++) {
    const mix = [...log].map(e => [Math.random(), e]).sort((a, b) => a[0] - b[0]).map(x => x[1]), D = await device(), cut = Math.floor(mix.length * Math.random());
    await D.evaluate(([a, b]) => S.merge(a).then(() => S.merge(b)), [mix.slice(0, cut), mix]);
    assert.deepEqual(await state(D), want); await D.d.close();
  }
  step('changes arriving shuffled, split and repeated give the same result');

  // Wrong clocks
  const slow = await device({ skew: -3 * 86400000 }); await send(A, slow);
  await edit(slow, { notes: 'after' }); await edit(A, { notes: 'before' }); await send(A, slow); await edit(slow, { notes: 'last' });
  await send(slow, A); assert.equal((await A.evaluate(() => S.find('item', 'i1'))).notes, 'last');
  step('an edit made after seeing another wins even on a device whose clock is 3 days slow');

  // A saved form records only what changed
  const n = await A.evaluate(async () => { const { id, ...i } = await S.find('item', 'i1'); const a = await S.save([{ type: 'item', ref: id, set: i }]); const b = await S.save([{ type: 'item', ref: id, set: { ...i, tags: ['x'] } }]); return [a.length, Object.keys(b[0].set)]; });
  assert.deepEqual(n, [0, ['tags']]); step('saving a whole form records only what changed');

  // Bad data
  const count = p => p.evaluate(async () => (await S.allChanges()).length), c0 = await count(A), good = log[0];
  const fresh = x => ({ ...good, id: 'new' + Math.random().toString(36).slice(2), ...x }), rev = log.find(e => e.type === 'review');
  const bads = [null, {}, fresh({ time: NaN }), fresh({ time: 9e15 }), fresh({ id: '' }), fresh({ set: {} }), fresh({ set: { name: 5 } }), fresh({ set: { examDate: '2027-02-30' } }),
    fresh({ type: 'item', set: { fields: { front: 'text' } } }), fresh({ type: 'card', ref: 'noslash', set: { paused: null } }), { ...rev, id: 'r1', grade: 5 }, { ...rev, id: 'r2', card: 'x/y' }];
  for (const b of bads) await fails(A, l => S.merge(l), [fresh(), b], /expected format/);
  await fails(A, () => S.merge([JSON.parse('{"v":1,"id":"p","type":"deck","ref":"d","device":"d","time":5,"at":5,"set":{"__proto__":{"x":1}}}')]), 0, /expected format/);
  await fails(A, () => S.save([{ type: 'deck', ref: 'half', set: { name: 'half' } }, { type: 'deck', ref: 'bad', set: { name: 1 } }]), 0, /Not saved/);
  assert.equal(await count(A), c0); assert.equal(await A.evaluate(() => S.find('deck', 'half')), undefined);
  step('damaged data is refused, and nothing from that batch is half-saved');

  // Newer versions of the app
  await A.evaluate(g => S.merge([{ ...g, id: 'n1', type: 'sketch', set: undefined, blob: 'x' }, { ...g, id: 'n2', v: 2, set: { name: { rich: 1 } } }, { ...g, id: 'n3', time: g.time + 1, set: { colour: 'red' } }]), good);
  assert.equal((await A.evaluate(() => S.find('deck', 'torts'))).name, 'Torts'); assert.equal((await A.evaluate(() => S.find('deck', 'torts'))).colour, 'red');
  await send(A, B); assert((await B.evaluate(() => S.allChanges())).some(e => e.id === 'n1' && e.blob === 'x'));
  step('changes from a newer version are kept and passed on, not lost or misread');

  // Rebuild
  const log2 = p => p.evaluate(async () => [...await S.progress()].sort()), full = await state(A), done = await log2(A); assert(done.length); await send(A, B); assert.deepEqual(await log2(B), done);
  await A.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('cramberry-app'); r.onsuccess = () => { const d = r.result, t = d.transaction(['kv', 'records'], 'readwrite'); t.objectStore('records').clear(); t.objectStore('kv').put(0, 'state'); t.oncomplete = () => { d.close(); ok(); }; t.onerror = no; }; }));
  await load(A); assert.deepEqual(await state(A), full); assert.deepEqual(await log2(A), done); step('decks and cards can be rebuilt from the changes alone');

  // Trash
  const has = async (p, id) => (await state(p)).item.some(i => i.id === id), trash = p => p.evaluate(() => S.trash());
  await swap(A, B); const lastReviews = await A.evaluate(async () => (await S.history('review', 'i1/forward')).length);
  await edit(A, { notes: 'edited elsewhere, before' }); await wait(5);
  await B.evaluate(() => S.remove('item', 'i1')); await wait(5); // B has not seen A's edits
  await edit(A, { fields: { front: { text: 'edited elsewhere, after' }, back: { text: 'x' } } });
  await swap(A, B);
  for (const p of [A, B]) {
    assert.equal(await has(p, 'i1'), false); const [t] = await trash(p);
    assert.deepEqual([t.type, t.record.id, t.record.notes, t.record.fields.front.text], ['item', 'i1', 'edited elsewhere, before', 'edited elsewhere, after']);
    assert(Math.abs(t.deletedAt - Date.now()) < 60000);
  }
  await A.evaluate(() => S.restore('item', 'i1')); await swap(A, B);
  for (const p of [A, B]) { const i = await p.evaluate(() => S.find('item', 'i1')); assert(await has(p, 'i1')); assert.equal(i.fields.front.text, 'edited elsewhere, after'); assert.deepEqual(await trash(p), []); }
  assert.equal(await A.evaluate(async () => (await S.history('review', 'i1/forward')).length), lastReviews);
  step('deleted here, edited there: stays deleted, keeps both edits, and restores with them and its reviews');
  await A.evaluate(() => S.remove('item', 'i4')); await B.evaluate(() => S.remove('deck', 'es'));
  await A.evaluate(() => S.save([{ type: 'item', ref: 'i6', set: { deck: 'es', layout: 'basic', fields: { front: { text: 'added elsewhere' } } } }])); await swap(A, B);
  assert.deepEqual([await has(A, 'i5'), await has(A, 'i6')], [false, false]); assert.equal((await trash(A)).find(t => t.type === 'deck').items, 2);
  await fails(A, () => S.restore('item', 'i4'), 0, /deck was deleted too/); await fails(A, () => S.restore('item', 'i5'), 0, /not in the Trash/);
  await A.evaluate(() => S.restore('item', 'i4', 'torts')); assert.equal((await A.evaluate(() => S.find('item', 'i4'))).deck, 'torts');
  await A.evaluate(() => S.restore('deck', 'es')); await swap(A, B); assert.deepEqual(await state(A), await state(B)); assert(await has(B, 'i5') && await has(B, 'i6'));
  step('a deleted deck takes its items along and brings them back, even one added elsewhere meanwhile');

  // Decks inside decks
  await A.evaluate(async () => {
    const T = await import('/app/tree.js'); let seed = 7; const pick = n => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 3000; round++) { // tangled on purpose: loops, missing parents, deleted ones
      const decks = Array.from({ length: 1 + pick(9) }, (_, i) => ({ id: 'd' + i, name: 'n' + pick(4), parent: [null, 'missing', 'd' + pick(9), 'd' + pick(9), 'd' + pick(9)][pick(5)], deleted: !pick(5) })), up = T.ups(decks), other = T.ups([...decks].reverse());
      for (const d of decks) {
        let at = d.id, n = 0, off = false; while (at) { off ||= decks.find(x => x.id === at).deleted; at = up.get(at); if (++n > 9) throw new Error('goes round in circles'); }
        if (up.get(d.id) !== other.get(d.id)) throw new Error('depends on the order'); if (up.get(d.id) && up.get(d.id) !== d.parent) throw new Error('moved somewhere new');
        if (off !== T.gone(decks).has(d.id)) throw new Error('wrongly hidden or shown');
      }
      const live = decks.filter(d => !T.gone(decks).has(d.id)), order = T.inOrder(live); if (order.length !== live.length || new Set(order.map(d => d.id)).size !== live.length) throw new Error('a deck is missing from the library');
      for (const d of order) if (d.up !== up.get(d.id)) throw new Error('the library and the storage disagree');
    }
    const nest = (ref, name, parent) => ({ type: 'deck', ref, set: { name, ...(parent && { parent }) } }), card = (ref, deck) => ({ type: 'item', ref, set: { deck, layout: 'basic', fields: { front: { text: ref }, back: { text: 'x' } } } });
    await S.save([nest('top', 'Spanish'), nest('mid', 'Words', 'top'), nest('low', 'Food', 'mid'), card('c-top', 'top'), card('c-mid', 'mid'), card('c-low', 'low')]); await S.review('c-low/forward', 3, 'flashcards');
  }); await swap(A, B);
  const shown = p => p.evaluate(async () => [(await S.all('deck')).map(d => d.id).filter(i => ['top', 'mid', 'low'].includes(i)).sort().join(), (await S.all('item')).map(i => i.id).filter(i => /^c-/.test(i)).sort().join()]);
  await A.evaluate(() => S.remove('deck', 'top')); await B.evaluate(() => S.save([{ type: 'deck', ref: 'low', set: { name: 'Food and drink' } }])); await swap(A, B);
  for (const p of [A, B]) { assert.deepEqual(await shown(p), ['', '']); const t = (await trash(p)).filter(t => t.type === 'deck'); assert.deepEqual(t.map(t => [t.record.id, t.items, t.decks]), [['top', 3, 2]]); }
  await fails(A, () => S.restore('item', 'c-low'), 0, /not in the Trash/); await A.evaluate(() => S.restore('deck', 'top')); await swap(A, B);
  for (const p of [A, B]) { assert.deepEqual(await shown(p), ['low,mid,top', 'c-low,c-mid,c-top']); assert.equal((await p.evaluate(() => S.find('deck', 'low'))).name, 'Food and drink'); assert.equal((await p.evaluate(() => S.history('review', 'c-low/forward'))).length, 1); }
  await A.evaluate(async () => { await S.remove('deck', 'low'); await S.remove('item', 'c-mid'); await S.remove('deck', 'top'); }); assert.deepEqual((await trash(A)).filter(t => t.type === 'deck').map(t => [t.record.id, t.items, t.decks]), [['top', 1, 1], ['low', 1, 0]]);
  await fails(A, () => S.restore('item', 'c-mid'), 0, /deck was deleted too/); await A.evaluate(() => S.restore('deck', 'low')); assert.deepEqual(await shown(A), ['low', 'c-low']); await A.evaluate(async () => { await S.restore('deck', 'top'); await S.restore('item', 'c-mid'); await S.save([{ type: 'deck', ref: 'low', set: { parent: 'mid' } }]); }); await swap(A, B);
  step('decks inside decks: 3,000 tangled sets of moves lose nothing; deleting one takes along all inside, and restoring brings back exactly that');
  await A.evaluate(() => S.save([{ type: 'deck', ref: 'top', set: { parent: 'low' } }])); await B.evaluate(() => S.save([{ type: 'deck', ref: 'mid', set: { parent: null } }, { type: 'deck', ref: 'top', set: { parent: 'mid' } }, { type: 'deck', ref: 'low', set: { parent: 'top' } }])); await swap(A, B);
  for (const p of [A, B]) assert.deepEqual(await shown(p), ['low,mid,top', 'c-low,c-mid,c-top']); assert.deepEqual(await state(A), await state(B)); step('two devices moving decks into each other: both show the same, with every card');

  const m = await A.evaluate(async () => { const d = new Uint8Array([1, 2, 3]).buffer, a = await S.addMedia('image/png', d), b = await S.addMedia('image/png', d), r = await S.getMedia(a); return { once: a === b, id: a, sha: r.sha256, bytes: [...new Uint8Array(r.data)], waiting: (await S.waiting('media')).length }; });
  assert(m.once); assert.deepEqual(m.bytes, [1, 2, 3]); assert.equal(m.waiting, 1);
  const put = (p, bytes) => p.evaluate(([m, b]) => S.mergeMedia({ id: m.id, type: 'image/png', sha256: m.sha, data: new Uint8Array(b).buffer }, true), [m, bytes]);
  await assert.rejects(put(B, [1, 2, 4]), /damaged/); assert.equal(await put(B, [1, 2, 3]), true); assert.equal(await put(B, [1, 2, 3]), false);
  await fails(A, () => S.addMedia('image/svg+xml', new ArrayBuffer(5)), 0, /not supported/);
  step('pictures and sounds: stored once, damaged ones refused');

  await edit(A, { notes: 'not synced yet' });
  const w = await A.evaluate(async () => { const x = await S.waiting('events'); await S.markSynced('events', x.map(r => r.id)); return [x.length > 0, (await S.waiting('events')).length]; });
  assert.deepEqual(w, [true, 0]); step('knows which changes still need syncing');

  // Two tabs saving at once
  const A2 = await load(await A.d.tab()), c1 = await count(A);
  const many = p => p.evaluate(() => Promise.all(Array.from({ length: 50 }, () => S.review('i2/b1', 3, 'flashcards'))));
  await Promise.all([many(A), many(A2)]); assert.equal(await count(A), c1 + 100);
  assert.equal(new Set((await A.evaluate(() => S.history('review', 'i2/b1'))).map(e => e.time)).size, 100); step('two open windows saving at once lose nothing');

  // The day is the owner's own
  const day = await (await device({ timezone: 'Pacific/Kiritimati' })).evaluate(() => [F.dayOf(new Date('2026-12-31T12:00:00Z')), F.dayOf(new Date('2026-12-31T09:00:00Z'))]);
  assert.deepEqual(day, ['2027-01-01', '2026-12-31']);
  const nights = await (await device({ timezone: 'America/New_York' })).evaluate(() => ['2026-12-31T23:30', '2027-01-01T00:30', '2027-01-01T03:59', '2027-01-01T04:00', '2027-03-14T03:30', '2027-03-14T04:00', '2027-11-07T01:30', '2027-11-07T04:00'].map(t => F.studyDay(new Date(t))));
  assert.deepEqual(nights, ['2026-12-31', '2026-12-31', '2026-12-31', '2027-01-01', '2027-03-13', '2027-03-14', '2027-11-06', '2027-11-07']);
  const late = await device({ timezone: 'America/New_York', init: `{ const D = Date, t = new D('2027-01-01T02:00').getTime(); Date = class extends D { constructor(...a) { a.length ? super(...a) : super(t); } static now() { return t; } }; }` });
  assert.equal(await late.evaluate(async () => (await S.review('a/b', 3, 'flashcards'))[0].day), '2026-12-31'); step('days follow the local calendar; a study day ends at 4 a.m., also when the clocks change');

  // Size: about several years of use
  const big = await device();
  const t = await big.evaluate(async () => {
    const base = { v: 1, device: 'd', at: 1e12 }, l = []; let k = 1e12;
    for (let i = 0; i < 5000; i++) l.push({ ...base, id: 'i' + i, type: 'item', ref: 'x' + i, time: k++, set: { deck: 'd' + i % 10, layout: 'basic', fields: { front: { text: 'front ' + i }, back: { text: 'back ' + i } } } });
    for (let i = 0; i < 50000; i++) l.push({ ...base, id: 'r' + i, type: 'review', ref: `x${i % 5000}/forward`, card: `x${i % 5000}/forward`, time: k++, grade: 3, mode: 'flashcards', day: '2026-01-01', ms: 1000 });
    const time = async f => { const s = performance.now(); await f(); return Math.round(performance.now() - s); };
    return { merge: await time(() => S.merge(l)), deck: await time(() => S.itemsIn('d1')), review: await time(() => S.review('x1/forward', 3, 'flashcards')) };
  });
  assert(t.review < 200 && t.deck < 1000, JSON.stringify(t)); step(`5,000 items and 50,000 reviews: first load ${t.merge} ms, open a deck ${t.deck} ms, save a review ${t.review} ms`);
  for (const x of [A, B, slow, big]) await x.d.close();
});
