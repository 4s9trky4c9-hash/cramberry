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
    await p.evaluate(async () => { for (const [k, f] of [['S', 'store'], ['X', 'schedule'], ['P', 'plan'], ['F', 'format'], ['T', 'study'], ['Y', 'typing']]) window[k] = await import(`/app/${f}.js`); });
    const until = async (fn, arg) => { for (let i = 0; i < 100; i++) { if (await p.evaluate(fn, arg)) return; await wait(40); } throw new Error('Waited too long for ' + fn + ' ' + JSON.stringify(arg) + '. Screen: ' + await p.evaluate(() => location.hash + ' ' + document.body.innerText)); };
    return Object.assign(p, { d, until, see: t => until(t => document.body.innerText.includes(t), t), open: async s => { await p.evaluate(s => { location.hash = '#/' + s; }, s); await until(s => document.querySelector('main').dataset.screen === s, s); },
      gone: t => until(t => !document.body.innerText.includes(t), t), tap: t => p.evaluate(t => { const b = [...document.querySelectorAll('button, a')].find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t || b.querySelector('strong')?.textContent === t); if (!b) throw new Error('No button ' + t); b.click(); }, t),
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
    const r = d => { const x = P.rulesFor(d); return [x.limit, x.apart, x.exam]; };
    ok([r({}), r({ subject: 'Law' }), r({ newPerDay: 0 }), r({ newPerDay: 10, examDate: '2027-05-03' }), r({ newPerDay: null, examDate: null, oneBlankADay: false })], [[5, true, null], [5, true, null], [0, true, null], [10, true, '2027-05-03'], [5, false, null]], 'the subject plays no part');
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

  // ---- Exam dates: many random decks, studied every day up to the exam ----
  const exam = await A.evaluate(() => {
    let seed = 7; const random = () => (seed = seed * 48271 % 2147483647) / 2147483647, pick = (a, b) => a + Math.floor(random() * (b - a + 1)), t = text => ({ text });
    const bad = (why, x) => { throw new Error(why + ' ' + JSON.stringify(x)); }, out = { decks: 0, cards: 0, raised: 0, several: 0, easy: 0, easyLate: 0, cannot: 0, lastWeek: 0, lastDay: 0, held: 0 };
    for (let k = 0; k < 400; k++) {
      const items = [], days = pick(1, 45), limit = pick(1, 12), n = pick(1, 14), long = pick(1, 9), exam = X.addDays('2027-03-01', days), rules = new Map([['d', P.rulesFor({ newPerDay: limit, examDate: exam })]]);
      for (let i = 0; i < n; i++) { const kind = pick(0, 3); items.push(kind < 2 ? { id: 'c' + i, deck: 'd', layout: 'cloze', fields: { passage: { parts: Array.from({ length: pick(1, long) }, (_, b) => ({ text: 'w' + b, blank: 'b' + b })) } } } : { id: 'i' + i, deck: 'd', layout: kind === 2 ? 'both' : 'basic', fields: { front: t('f'), back: t('b') } }); }
      const progress = new Map(), info = { k, days, limit, n, long }, count = items.reduce((s, i) => s + (i.layout === 'cloze' ? i.fields.passage.parts.length : i.layout === 'both' ? 2 : 1), 0), most = Math.max(...items.map(i => i.layout === 'cloze' ? i.fields.passage.parts.length : 1));
      let time = 0, late = 0, early = 0; const go = today => P.plan({ items, layouts: new Map(), progress, today, rules, random }), answer = (id, day, g) => progress.set(id, [...(progress.get(id) || []), [++time, 'd', 'r' + time, day, g, 'flashcards', 1]]);
      const easy = days >= 21 && Math.ceil(count / (days - 6)) <= limit && most * 2 <= days - 6;
      for (let d = 0; d < days; d++) {
        const day = X.addDays('2027-03-01', d), p = go(day), e = p.exams.get('d'), per = new Map();
        if (d === 0) { late = e.late; if (e.left !== count || e.days !== days) bad('wrong figures', e); if (e.perDay > limit) out.raised++; }
        if (p.fresh > e.perDay || e.perDay < limit) bad('pace', [info, day, p.fresh, e]);
        if (p.queue.length !== p.due + p.fresh || new Set(p.queue.map(c => c.id)).size !== p.queue.length) bad('lost or doubled a card', info);
        for (const c of p.queue) per.set(c.item.id, [...(per.get(c.item.id) || []), c]);
        for (const l of per.values()) if (l.length > 1) { if (l[0].item.layout !== 'cloze') bad('two directions on one day', info); // only when it would otherwise run out of days
          const open = l[0].item.fields.passage.parts.filter(b => !progress.has(l[0].item.id + '/' + b.blank)).length; if (d < days - 9 && open < days - d - 6) bad('two blanks without need', [info, day, open]); out.several++; }
        const half = Math.floor(p.queue.length / 2);
        p.queue.forEach((c, i) => {
          if (!c.state && d >= days - 6) early++;
          if (i === half) { const m = go(day).exams.get('d'); if (m && m.perDay !== e.perDay) bad('the pace moved during the day', [info, day, e, m]); }
          const w = X.waitsWith(exam, c.id, c.state, day), again = random() < 0.15, g = pick(2, 4); for (const x of [2, 3, 4]) if (w[x] < 1 || (d + w[x] >= days && d < days - 1 && (!c.state || d < days - 7 || c.state.first === day))) bad('a button waits past the exam', [info, day, w]);
          if (again) answer(c.id, day, 1); else if (d < days - 1) { const s = X.stateOf([...(progress.get(c.id) || []), [++time, 'd', 'z', day, g, 'flashcards', 1]]); if (X.daysBetween(day, X.dueWith(exam, c.id, s)) !== w[g]) bad('the button and the schedule disagree', [info, day, w, s]); }
          answer(c.id, day, g); if (d >= days - 7) out.lastWeek++; if (d === days - 1) out.lastDay++;
        });
        if (go(day).fresh + p.fresh > e.perDay) bad('more than a day\'s new cards', info);
      }
      const left = count - progress.size; if (left > late) bad('not started before the exam', [info, left, late]);
      for (const [, log] of progress) { const s = X.stateOf(log); if (X.daysBetween(s.day, exam) > 7) out.held++; else if (s.first === s.day && s.day < X.addDays(exam, -1)) out.held++; }
      const on = go(exam); if (on.exams.size) bad('still pacing on the exam day', info);
      out.decks++; out.cards += count; out.cannot += late; if (easy) { out.easy++; out.easyLate += early; }
    }
    return out;
  });
  assert(exam.raised > 50 && exam.several > 50 && exam.easy > 50, JSON.stringify(exam)); console.log('    ' + JSON.stringify(exam));
  step(`exam dates: ${exam.decks} random decks, ${exam.cards.toLocaleString('en')} cards, all that could be started before the exam were; directions always on different days`);
  await A.evaluate(() => {
    const ok = (a, b, why) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${why}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
    const basic = n => Array.from({ length: n }, (_, i) => ({ id: 'x' + i, deck: 'd', layout: 'basic', fields: { front: { text: 'f' }, back: { text: 'b' } } })), passage = n => [{ id: 'p', deck: 'd', layout: 'cloze', fields: { passage: { parts: Array.from({ length: n }, (_, b) => ({ text: 'w' + b, blank: 'b' + b })) } } }];
    const go = (items, days, set) => P.plan({ items, layouts: new Map(), progress: new Map(), today: '2027-03-01', rules: new Map([['d', P.rulesFor({ newPerDay: 10, examDate: days == null ? null : X.addDays('2027-03-01', days), ...set })]]) }), pace = (...a) => go(...a).exams.get('d')?.perDay ?? null;
    ok([pace(basic(100), 106), pace(basic(150), 16), pace(basic(100), 8), pace(basic(100), 3), pace(basic(100), 1)], [10, 15, 20, 34, 100], 'the pace');
    ok([pace(basic(100), null), pace(basic(100), 0), pace(basic(100), -5), pace(basic(100), 5, { newPerDay: 0 })], [null, null, null, null], 'no pacing');
    ok([go(basic(100), 0).fresh, go(basic(100), -5).fresh, go(basic(100), 5, { newPerDay: 0 }).fresh], [10, 10, 0], 'the usual limit otherwise');
    ok([go(passage(7), 60).fresh, go(passage(7), 14).fresh, go(passage(7), 10).fresh, go(passage(7), 4).fresh, go(passage(7), 1).fresh], [1, 1, 2, 3, 7], 'blanks of one passage');
  });
  step('the limit is raised, and several blanks a day allowed, only when the date needs it');

  await A.evaluate(() => {
    const e = (days, share, limit) => ({ date: X.addDays('2027-03-01', days), days, share, limit }), t = l => P.together(new Map(l.map((x, i) => ['d' + i, e(...x)]))).map(g => [g.decks.join(), g.from, g.to, g.perDay, g.usual, g.high]);
    const ok = (a, b, why) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${why}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
    ok(t([[60, 10, 10]]), [], 'one exam'); ok(t([[60, 20, 10], [75, 20, 10]]), [], '15 days apart'); ok(t([[60, 20, 10], [61, 0, 10]]), [], 'nothing left to start');
    ok(t([[74, 20, 10], [60, 20, 10]]), [['d1,d0', '2027-04-30', '2027-05-14', 40, 20, true]], 'high');
    ok(t([[60, 10, 10], [62, 10, 10], [64, 10, 10], [66, 10, 10]]).map(g => g[5]), [false], "the owner's own limits are not unusual"); ok(t([[60, 15, 5], [60, 15, 5]]).map(g => g[5]), [false], '30 is not high');
    ok(t([[5, 9, 5], [10, 9, 5], [60, 9, 5], [70, 9, 5]]).length, 2, 'two seasons');
  });
  step('exams close together are added up, and only far above the usual limits is called high');

  // ---- Checking typed answers ----
  await A.evaluate(() => {
    const cases = [['el café', 'el café', 'right', ''], ['el cafe\u0301', 'el café', 'right', ''], [' el  café ', 'el café', 'right', ''], ['el cafe', 'el café', 'almost', 'accent'], ['él', 'el', 'almost', 'accent'], ['ano', 'año', 'almost', 'accent'], ['El Cafe', 'el café', 'almost', 'accent'],
      ['EL café', 'el café', 'right', 'capitals'], ['que tal', '¿Qué tal?', 'almost', 'accent'], ['Qué tal', '¿Qué tal?', 'right', 'punctuation'], ['qué tal', '¿Qué tal?', 'right', 'capitals and punctuation'], ['el cafee', 'el café', 'wrong', ''], ['habla', 'hablo', 'wrong', ''], ['café', 'el café', 'wrong', ''],
      ['it’s', "it's", 'right', ''], ['its', "it's", 'wrong', ''], ['35', '3.5', 'wrong', ''], ['f#', 'F♯', 'right', 'capitals'], ['Bb', 'B♭', 'right', ''], ['a = 1', 'a += 1', 'wrong', ''], ['!', '?', 'wrong', ''], ['か', 'が', 'wrong', ''], ['duty – breach', 'duty - breach', 'right', '']];
    for (const [a, b, r, off] of cases) { const c = Y.check(a, b); if (c.result !== r || c.off !== off) throw new Error(`"${a}" for "${b}": ${JSON.stringify(c)}`); if (c.right.map(x => x[0]).join('') !== b) throw new Error('changed the answer'); }
    const m = (a, b) => { const c = Y.check(a, b), f = l => l.map(([t, o]) => o ? `[${t}]` : t).join(''); return f(c.you) + ' ' + f(c.right); }, ok = (a, b) => { if (a !== b) throw new Error(`got ${a}, wanted ${b}`); };
    ok(m('cafe', 'café'), 'caf[e] caf[é]'); ok(m('hablamo', 'hablamos'), 'hablamo hablamo[s]'); ok(m('dog', 'elephant'), 'dog elephant'); ok(m('El', 'el'), '[E]l [e]l');
    let seed = 5; const rnd = n => (seed = seed * 48271 % 2147483647) % n, word = () => Array.from({ length: 1 + rnd(12) }, () => 'aáeéñnN ,.?'[rnd(11)]).join('');
    for (let i = 0; i < 3000; i++) { const a = word(), b = word(), c = Y.check(a, b), t = x => x.replace(/\s+/g, ' ').trim(); if (c.you.map(x => x[0]).join('') !== t(a) || c.right.map(x => x[0]).join('') !== t(b)) throw new Error('lost text: ' + a + '|' + b); if ((c.result === 'right' && !c.off) !== (t(a) === t(b))) throw new Error('wrong verdict: ' + a + '|' + b); }
    const to = (item, card) => Y.answerTo({ item, card }, new Map()), basic = back => to({ layout: 'basic', fields: { front: { text: 'f' }, back } }, { front: ['front'], back: ['back'] }), blank = parts => to({ layout: 'cloze', fields: { passage: { parts } } }, { blank: 'b' });
    const got = [basic({ text: ' the  book ' }), basic({ image: 'x' }), basic({ text: 'one two three four five six seven' }), basic({ text: 'one\ntwo' }), blank([{ text: 'A ' }, { text: 'duty', blank: 'b' }, { text: 'x', blank: 'c' }]), blank([{ text: 'a', blank: 'b' }, { text: ' and ' }, { text: 'z', blank: 'b' }])];
    ok(JSON.stringify(got), JSON.stringify(['the book', null, null, null, 'duty', null])); ok(X.stateOf([[1, 'd', 'i', '2027-03-01', 3, 'type', 1]]).due, '2027-03-03');
  });
  step('typed answers: accents are almost right, capitals and punctuation are forgiven and shown, other slips are not');

  // ---- On screen ----
  await A.evaluate(async () => {
    const t = text => ({ text });
    await S.save([{ type: 'deck', ref: 'es', set: { name: 'Spanish' } }, { type: 'deck', ref: 'law', set: { name: 'Torts', newPerDay: 10 } },
      { type: 'item', ref: 'i1', set: { deck: 'es', layout: 'both', fields: { front: t('el libro'), back: t('the book') }, example: 'Leo el libro.', source: { kind: 'book', title: 'Sample book', place: '12' } } },
      { type: 'item', ref: 'i2', set: { deck: 'law', layout: 'cloze', fields: { passage: { parts: [t('Negligence needs '), { text: 'duty', blank: 'b1' }, t(' and '), { text: 'breach', blank: 'b2' }] } } } },
      { type: 'item', ref: 'i3', set: { deck: 'es', layout: 'basic', fields: { front: t('unfinished') } } }]);
  });
  await A.open('library'); await A.open(''); await A.see('Start the mix'); await A.see('2 cards kept for another day'); await shot(A, 'today');
  assert.deepEqual(await A.evaluate(() => [document.querySelector('.sum').textContent, [...document.querySelectorAll('.layer')].map(e => e.textContent)]), ['2 cards, about 1 minute', ['Spanish 1', 'Torts 1']]);
  await A.tap('Start the mix'); await A.see('1 of 2'); assert(await A.evaluate(() => getComputedStyle(document.querySelector('nav')).display === 'none'));
  const first = await A.text(); assert(!/the book|Leo|Sample/.test(first) && !/needs duty and/.test(first), first);
  const isLaw = /Negligence/.test(first); await shot(A, 'question');
  await wait(230); await A.tap('Show answer'); await A.see('How well'); const shown = await A.text();
  assert(isLaw ? /needs duty and breach/.test(shown) : /the book[\s\S]*Leo el libro\.[\s\S]*Sample book · p\. 12/.test(shown), shown);
  assert.deepEqual(await A.evaluate(() => [...document.querySelectorAll('.grades span')].map(e => e.textContent)), ['today', '1 day', '2 days', '8 days']); await shot(A, 'answer'); if (!isLaw) assert.equal(await A.evaluate(() => getComputedStyle(document.querySelector('.reply')).textAlign), 'center');
  step('asks before showing the answer, and only then the example and source; shows how long each grade waits');

  // Miss the first card: it returns before the end, then both are done.
  await wait(230); await A.tap('Again'); await A.until(() => !document.querySelector('.grades')); await A.see('2 of 3'); assert.notEqual(await A.text(), first);
  await A.grade('Easy'); await A.see('3 of 3'); assert.equal(await A.text(), first); await wait(230); await A.tap('Show answer'); await A.see('The last three all come back in 1 day'); await wait(230); await A.tap('Good'); await A.see('Done for today'); await A.see('You reviewed 2 cards');
  const revs = () => A.evaluate(async () => (await S.allChanges()).filter(e => e.type === 'review').map(e => [e.card, e.grade, e.day, e.mode, e.ms > 0 && e.ms < 60000])); let r = await revs();
  assert.deepEqual(r.map(x => x[1]), [1, 4, 3]); assert.equal(r[0][0], r[2][0]); assert(r.every(x => x[2] === '2027-03-01' && x[3] === 'flashcards' && x[4])); await A.tap('Back to Today'); await A.see('Nothing left to review today');
  step('a missed card comes back the same day until remembered; every answer is saved');

  // Late at night is still the same day; 4 a.m. starts the next.
  await A.evaluate(() => at('2027-03-02T03:50')); await A.open('library'); await A.open(''); await A.see('Nothing left to review today'); await A.see('Monday, March 1');
  await A.evaluate(() => at('2027-03-02T04:01')); await A.open('library'); await A.open(''); await A.see('Tuesday, March 2'); await A.see('Start the mix');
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
  const box = (l, v) => A.evaluate(([l, v]) => { [...document.querySelectorAll('label')].find(x => x.firstChild.textContent === l).querySelector('input').value = v; }, [l, v]), limits = () => A.evaluate(async () => { const p = await import('/app/plan.js'); return (await S.all('deck')).map(d => [d.name, p.rulesFor(d).limit]).sort(); });
  assert.deepEqual(await limits(), [['Spanish', 5], ['Torts', 10]]); await A.see('Together: up to 15 new cards');
  await box('Spanish', '2.5'); await A.tap('Save limits'); await A.see('whole number'); await box('Spanish', '3'); await box('Torts', '13'); await A.tap('Save limits'); await A.see('Together: up to 16 new cards'); assert.deepEqual(await limits(), [['Spanish', 3], ['Torts', 13]]);
  await box('Torts', ''); await A.tap('Save limits'); await A.see('whole number'); await box('Torts', '10'); await box('Spanish', '1'); await A.tap('Save limits'); await A.see('Together: up to 11 new cards'); assert.deepEqual(await limits(), [['Spanish', 1], ['Torts', 10]]); await shot(A, 'settings');
  await A.open('deck-edit/law'); await A.evaluate(() => { const t = document.querySelector('.tick input'); if (!t.checked) throw new Error('should be on'); t.click(); }); await A.tap('Save'); await A.until(async () => (await S.find('deck', 'law')).oneBlankADay === false); await A.until(() => document.querySelector('main').dataset.screen === 'deck/law');
  await A.open('deck-edit/law'); await A.evaluate(() => { const t = document.querySelector('.tick input'); if (t.checked) throw new Error('should be off'); t.click(); }); await A.tap('Save'); await A.until(async () => (await S.find('deck', 'law')).oneBlankADay === true); await A.until(() => document.querySelector('main').dataset.screen === 'deck/law');
  await A.open('deck/es'); await A.see('Daily limit:'); await A.evaluate(() => { [...document.querySelectorAll('button')].find(b => b.textContent === 'Review').click(); }); await A.until(() => location.hash === '#/study/es'); await A.see('· Spanish');
  const mix = await A.evaluate(async () => { const f = async o => { const t = await T.today(o); return [t.fresh, [...new Set(t.queue.map(c => c.item.deck))].sort()]; }; return [await f(['es']), await f(['law']), await f(['es', 'law'])]; });
  assert(mix[0][0] <= 1); assert.deepEqual([mix[0][1], mix[1][1], mix[2][1]], [['es'], ['law'], ['es', 'law']]);
  await A.open('study/law'); await A.see('· Torts'); assert(!await A.evaluate(() => document.querySelector('.menu')), 'only the mix has the card menu');
  // A deck inside another: reviewing the outer one includes it, each with its own limit; Today counts it once, under the outer one.
  const nested = await A.evaluate(async () => { const all = await T.today(); await S.save([{ type: 'deck', ref: 'law', set: { parent: 'es' } }]); const ids = o => T.today(o).then(t => t.queue.map(c => c.id).sort().join()), r = [await ids(['es']) === await ids(null), await ids(['law', 'es']) === await ids(null), [...new Set((await T.today(['law'])).queue.map(c => c.item.deck))].join(), (await T.today()).queue.length === all.queue.length, all.queue.length]; return r; });
  assert.deepEqual(nested.slice(0, 4), [true, true, 'law', true]); await A.open(''); await A.see(`Spanish ${nested[4]}`); assert.deepEqual(await A.evaluate(() => [document.querySelectorAll('.area').length, [...document.querySelectorAll('.chips button')].map(b => b.textContent)]), [1, ['Spanish', 'Torts']]);
  await A.evaluate(() => S.save([{ type: 'deck', ref: 'law', set: { parent: null } }]));
  step('the limit of each deck can be changed, and one blank a day switched off; study one deck, or several');

  // An exam date, from the deck form to the deck and Today screens
  const date = v => A.evaluate(v => { document.querySelector('input[type=date]').value = v; }, v);
  await A.evaluate(() => S.save(Array.from({ length: 40 }, (_, i) => ({ type: 'item', ref: 'e' + i, set: { deck: 'law', layout: 'basic', fields: { front: { text: 'e' + i }, back: { text: 'a' } } } }))));
  await A.open('deck-edit/law'); await A.see('Exam date'); await date('2027-03-10'); await A.tap('Save'); await A.see('Choose an exam date after today'); await date('2027-03-13'); await shot(A, 'deck-form'); await A.tap('Save');
  await A.see('Exam on March 13, 2027, in 3 days.'); await A.see('raised from your limit of 10'); await shot(A, 'exam'); const planned = await A.evaluate(async () => (await T.today()).exams.get('law'));
  assert(planned.perDay > 10 && planned.left > 38, JSON.stringify(planned)); await A.open(''); await A.see(`Torts: up to ${planned.perDay} new cards a day, for the exam on March 13, 2027.`); await shot(A, 'today-exam');
  await A.evaluate(() => at('2027-03-13T12:00')); await A.open('deck/law'); await A.see('The exam is today.'); await A.evaluate(() => at('2027-03-14T12:00')); await A.open(''); await A.open('deck/law'); await A.see('The exam was on March 13, 2027.');
  await A.open('deck-edit/law'); await A.tap('Save'); await A.until(() => document.querySelector('main').dataset.screen === 'deck/law'); await A.see('The exam was on'); await A.open('deck-edit/law'); await date(''); await A.tap('Save'); await A.until(async () => (await S.find('deck', 'law')).examDate === null); await A.until(() => !document.body.innerText.includes('The exam was')); await A.evaluate(() => at('2027-03-10T12:00'));
  await A.evaluate(async () => { at('2027-03-10T12:00'); await S.save([{ type: 'deck', ref: 'near', set: { name: 'Near', examDate: '2027-03-15' } }]); });
  await A.open('deck/near'); await A.see('No cards in this set yet.'); await A.gone('No cards in it to study yet.'); await A.gone('Every card has been started'); await A.evaluate(() => S.save([0, 1, 2, 3, 4, 5].map(i => ({ type: 'item', ref: 'n' + i, set: { deck: 'near', layout: 'basic', fields: { front: { text: 'n' + i }, back: { text: 'a' } } } }))));
  await A.evaluate(async () => { for (const i of [0, 1, 2]) await S.review('n' + i + '/forward', 3, 'flashcards'); }); await A.open(''); await A.open('deck/near'); await A.see('3 cards not started yet. Today has room for all of them.'); await A.see('less than a week away'); await A.gone('raised from');
  await A.evaluate(() => { [...document.querySelectorAll('button')].find(b => b.textContent === 'Review').click(); }); await A.until(() => document.querySelector('main').dataset.screen === 'study/near'); await wait(230); await A.tap('Show answer'); { const w = await A.evaluate(() => [...document.querySelectorAll('.grades span')].map(e => parseInt(e.textContent))); assert(w.slice(1).every(n => n >= 1 && n <= 4), 'waits past the exam: ' + w); }
  await A.evaluate(() => { at('2027-03-14T12:00'); location.hash = '#/'; }); await A.until(() => document.querySelector('main').dataset.screen === ''); await A.open('study/near'); await wait(230); await A.tap('Show answer'); assert.deepEqual(await A.evaluate(() => [...document.querySelectorAll('.grades span')].map(e => e.textContent)), ['today', 'after exam', 'after exam', 'after exam']); await shot(A, 'after-exam');
  await A.tap('End review'); await A.until(() => document.querySelector('main').dataset.screen === 'deck/near'); await A.evaluate(() => S.remove('deck', 'near'));
  step('an empty deck, and an exam less than a week away, are described correctly; ending a deck\'s review returns to it');
  step('an exam date can be set, moved past and cleared; the deck and Today say when it raises the limit');

  // ---- The balance between areas ----
  const mixed = await A.evaluate(() => {
    let seed = 7; const pick = n => (seed = seed * 48271 % 2147483647) % n, t = text => ({ text }), out = { raised: 0, lowered: 0, held: 0, same: 0 };
    for (let run = 0; run < 400; run++) {
      const day = '2027-03-20', decks = ['a1', 'a2', 'b1', 'c1'], areaOf = d => d[0], items = [], progress = new Map(), rules = new Map(decks.map(d => [d, { limit: pick(5), apart: !!pick(2), exam: pick(4) ? null : X.addDays(day, 1 + pick(40)) }])); let k = 0;
      for (const d of decks) for (let i = 0, n = pick(14); i < n; i++) {
        const id = d + i, kind = pick(3); items.push({ id, deck: d, layout: ['basic', 'both', 'cloze'][kind], fields: kind === 2 ? { passage: { parts: [{ text: 'x', blank: 'b1' }, t(' and '), { text: 'y', blank: 'b2' }] } } : { front: t('f'), back: t('b') } });
        for (const part of kind === 2 ? ['b1', 'b2'] : kind ? ['forward', 'backward'] : ['forward']) if (!pick(3)) progress.set(id + '/' + part, [[++k, 'd', 'r' + k, pick(4) ? X.addDays(day, -1 - pick(12)) : day, 1 + pick(4), 'flashcards', 1000]]);
      }
      const base = { items, layouts: new Map(), progress, today: day, rules, areaOf }, plain = P.plan({ ...base, random: () => .5 }), want = new Map([...plain.areas].filter(() => pick(3)).map(([a, x]) => [a, x.done + pick(x.most + 6)])), p = P.plan({ ...base, want, random: () => .5 });
      const of = (p, a) => p.queue.filter(c => areaOf(c.item.deck) === a), bad = why => { throw new Error(`run ${run}: ${why} ${JSON.stringify([...p.areas])} ${JSON.stringify([...want])}`); };
      if (p.queue.length !== p.due + p.fresh || new Set(p.queue.map(c => c.id)).size !== p.queue.length) bad('lost or doubled a card');
      for (const [a, x] of p.areas) {
        const mine = of(p, a), was = plain.areas.get(a), aim = want.has(a) ? Math.max(0, want.get(a) - x.done) : x.auto;
        if (mine.length !== x.n || of(plain, a).length !== was.n || was.n !== was.auto || x.auto !== was.auto) bad('wrong count');
        if (x.n > aim || (x.n < aim && x.n !== x.most)) bad('did not follow the slider');
        if (x.n < x.reviews && mine.some(c => !c.state)) bad('held a review back while giving a new card');
        if (x.n < x.reviews && x.n) { const kept = new Set(mine.map(c => c.id)), zero = of(P.plan({ ...base, want: new Map([[a, x.done + x.reviews]]), random: () => .5 }), a).filter(c => c.state); if (zero.length && Math.max(...mine.map(c => c.r)) > Math.min(...zero.filter(c => !kept.has(c.id)).map(c => c.r), 2) + 1e-9) bad('did not keep the ones most at risk'); out.held++; }
        for (const d of decks) if (areaOf(d) === a && !rules.get(d).limit && mine.some(c => c.item.deck === d && !c.state) && !of(plain, a).some(c => c.item.deck === d && !c.state)) bad('gave new cards from a deck that has them switched off');
        if (x.n > was.n) out.raised++; else if (x.n < was.n) out.lowered++; else out.same++;
      }
    }
    return out;
  });
  assert(mixed.raised > 50 && mixed.lowered > 50 && mixed.held > 20, JSON.stringify(mixed)); step(`the balance: 400 random days, areas raised ${mixed.raised} and lowered ${mixed.lowered} times, new cards always give way before reviews`);

  // ---- The daily mix on screen ----
  const M = await device({ width: 390, height: 844 }), slide = (i, v) => M.evaluate(([i, v]) => { const s = document.querySelectorAll('input[type=range]')[i]; s.value = v; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); }, [i, v]), jar = () => M.evaluate(() => [...document.querySelectorAll('.layer')].map(e => e.hidden ? '' : e.textContent)), queue = (only) => M.evaluate(async o => { const t = await T.today(o), n = {}; for (const c of t.queue) n[c.item.deck] = (n[c.item.deck] || 0) + 1; return n; }, only || null), chip = (t, on) => M.evaluate(([t, on]) => { const b = [...document.querySelectorAll('.chips button')].find(b => b.textContent === t); if (b.getAttribute('aria-pressed') !== String(!on)) throw new Error(t + ' is already so'); b.click(); }, [t, on]);
  await M.evaluate(async () => { const l = [], D = (ref, name, parent) => l.push({ type: 'deck', ref, set: { name, parent: parent || null } }); D('es', 'Spanish'); D('w', 'Words', 'es'); D('v', 'Verbs', 'es'); D('law', 'Law'); D('empty', 'Nothing in it');
    for (const d of ['w', 'v', 'law']) for (let i = 0; i < 12; i++) l.push({ type: 'item', ref: d + i, set: { deck: d, layout: 'basic', fields: { front: { text: `${d} q${i}` }, back: { text: 'a' } } } }); await S.save(l); });
  await M.open('library'); await M.open(''); await M.see('15 cards, about 3 minutes'); assert.deepEqual(await jar(), ['Law 5', 'Spanish 10']); await M.see('This is the app’s balance.'); await M.gone('Nothing in it'); await shot(M, 'mix');
  assert.deepEqual(await M.evaluate(() => [...document.querySelectorAll('.sticker')].map(e => e.className.split(' ')[1])), ['purple', 'yellow']);
  await slide(0, 9); await slide(1, 4); await M.see('13 cards'); await M.see('Your own balance, for today.'); assert.deepEqual(await jar(), ['Law 9', 'Spanish 4']); await M.until(async () => Object.keys((await S.local.get('balance')).want).length === 2); const own = await queue(); assert.equal(own.law, 9); assert.equal(own.w + own.v, 4); await shot(M, 'mix-own');
  await M.evaluate(async () => { for (let i = 0; i < 9; i++) { const c = (await T.today()).queue.find(c => c.item.deck === 'law'); if (!c) throw new Error('stopped at ' + i); await S.review(c.id, 4, 'flashcards', 20000); } }); assert.equal((await queue()).law, undefined, 'finished cards are not given again');
  await M.open('library'); await M.open(''); assert.deepEqual(await jar(), ['', 'Spanish 4']); await M.see('3 done'); await M.see('1 of the last 7 days');
  await M.tap('Back to the app’s balance'); await M.until(async () => !await S.local.get('balance')); await M.see('This is the app’s balance.'); assert.deepEqual(await jar(), ['', 'Spanish 10']); await slide(1, 1); await M.until(async () => (await S.local.get('balance'))?.want.es === 1);
  await M.evaluate(() => at('2027-03-02T09:00')); await M.open('library'); await M.open(''); await M.see('This is the app’s balance.'); assert.deepEqual(await jar(), ['Law 3', 'Spanish 10']); step('sliders move the jar at once, count over the whole day, and last until the next study day');
  // Sets
  await M.evaluate(() => { document.querySelectorAll('.sets')[1].click(); }); await M.until(() => document.querySelector('main').dataset.screen === 'mix'); await M.see('3 of 3 sets are in'); await M.see('None. To leave a card out'); await chip('Verbs', false); await M.see('2 of 3 sets are in'); await M.see('1 set left out until you put it back.'); await M.see('1 of 2 in'); await shot(M, 'mix-sets');
  assert.deepEqual(await queue(), { law: 3, w: 5 }); assert.deepEqual(await queue(['es']), { w: 5, v: 5 }, 'its own review still has it'); await M.tap('Done'); await M.until(() => document.querySelector('main').dataset.screen === ''); await M.see('1 of 2 in'); await M.see('Cards due there will wait.');
  await M.evaluate(() => at('2027-03-09T09:00')); await M.open('library'); await M.open(''); await M.see('1 of 2 in'); assert.equal((await queue()).v, undefined);
  await M.evaluate(() => S.save([{ type: 'deck', ref: 'v', set: { examDate: '2027-04-01' } }])); await M.open('library'); await M.open(''); await M.see('Spanish › Verbs is left out, and its exam is on April 1, 2027.');
  await M.evaluate(() => S.save([{ type: 'deck', ref: 'w', set: { mixOut: true } }, { type: 'deck', ref: 'law', set: { mixOut: true } }])); await M.open('library'); await M.open(''); await M.see('Every set is left out.'); assert(await M.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Start the mix').hidden)); await M.open('study'); await M.see('Nothing to review');
  await M.open('mix'); await chip('Verbs', true); await M.see('1 of 3 sets are in'); assert.deepEqual(Object.keys(await queue()), ['v']); await M.evaluate(() => S.save([{ type: 'deck', ref: 'w', set: { mixOut: false } }, { type: 'deck', ref: 'law', set: { mixOut: false } }])); step('a set left out stays out of the mix until it is put back, but not out of its own review; an exam in it is pointed out');
  // Single cards
  await M.open('study'); await M.see('1 of'); const had = Object.values(await queue()).reduce((a, b) => a + b), face = await M.evaluate(() => document.querySelector('.face').textContent); await M.evaluate(() => { document.querySelector('.menu').open = true; }); await M.tap('Leave out of the mix'); await M.see('Left out of the daily mix.'); await M.until(f => document.querySelector('.face').textContent !== f, face);
  await M.tap('Undo'); await M.see('Back in the mix.'); assert.equal(await M.evaluate(() => document.querySelector('.face').textContent), face); await M.evaluate(() => { document.querySelector('.menu').open = true; }); await shot(M, 'card-menu'); await M.tap('Leave out of the mix'); await M.until(f => document.querySelector('.face').textContent !== f, face);
  assert(!await M.evaluate(async f => (await T.today()).queue.some(c => c.item.fields.front.text === f), face)); await M.open('mix'); await M.see(face); await M.tap('Put back'); await M.see('None. To leave a card out'); assert.equal(Object.values(await queue()).reduce((a, b) => a + b), had); step('one card can be left out during a review, undone, and put back');
  // The goal
  await M.open('settings'); await M.tap('No goal'); await M.until(async () => (await S.find('settings', 'main'))?.goalMinutes === 0); await M.open(''); await M.see('of the last 7 days'); await M.gone('Goal:'); await M.open('settings'); await M.tap('20 minutes'); await M.until(async () => (await S.find('settings', 'main')).goalMinutes === 20); await M.open(''); await M.see('Goal: 20 minutes a day');
  // Installed on an iPhone: a solid strip along the top edge, and everything well clear of it. (A test browser is never "installed", so the rule is switched on by hand.)
  assert.equal(await M.evaluate(() => getComputedStyle(document.querySelector('#edge')).display), 'none'); await M.evaluate(() => { const r = [...document.styleSheets[0].cssRules].find(r => /standalone/.test(r.media?.mediaText)); r.media.mediaText = 'all'; });
  for (const to of ['', 'mix', 'library', 'deck/law', 'item/law1', 'settings', 'study']) { await M.open(to); const [edge, first] = await M.evaluate(() => { scrollTo(0, 0); const e = document.querySelector('#edge').getBoundingClientRect(); return [[e.top, e.left, e.width >= document.documentElement.clientWidth, e.height > 10, getComputedStyle(document.querySelector('#edge')).backgroundColor === getComputedStyle(document.body).backgroundColor], Math.min(...[...document.querySelectorAll('main h1, main .berry, main .back, main .round, main button')].map(e => e.getBoundingClientRect()).filter(r => r.height).map(r => r.top))]; }); assert.deepEqual(edge, [0, 0, true, true, true]); assert(first > 35, to + ' starts at ' + first); } await M.open('');
  assert(await M.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('button, main a, input')].every(e => !e.offsetParent || e.getBoundingClientRect().height >= 43.5))); assert.deepEqual(await M.evaluate(() => window.bad), []); await M.d.close(); step('the goal can be changed or switched off');

  // Typing the answer, with real keys
  const T1 = await device({ width: 390, height: 844 });
  await T1.evaluate(async () => { const t = text => ({ text }), card = (ref, f, b, more) => ({ type: 'item', ref, set: { deck: 'es', layout: 'basic', fields: { front: t(f), back: t(b) }, ...more } });
    await S.save([{ type: 'deck', ref: 'es', set: { name: 'Spanish', newPerDay: 20 } }, card('a', 'coffee', 'el café', { example: 'Un café, por favor.' }), card('b', 'book', 'el libro'), card('c', 'a long one', 'one two three four five six seven eight'), { type: 'item', ref: 'p', set: { deck: 'es', layout: 'cloze', fields: { passage: { parts: [t('Yo '), { text: 'hablo', blank: 'b1' }, t(' español.')] } } } }]); });
  await T1.open('library'); await T1.open(''); await T1.tap('Type the answer'); await T1.see('Long answers still come as flashcards'); await shot(T1, 'today-type'); await T1.tap('Start the mix');
  const typed = [], log = () => T1.evaluate(async () => (await S.allChanges()).filter(e => e.type === 'review').map(e => [e.ref, e.grade, e.mode])), put = v => T1.evaluate(v => { document.querySelector('.typing input').value = v; }, v), box1 = () => T1.evaluate(() => { const i = document.querySelector('.typing input'); return i && [i.value, i.readOnly, document.activeElement === i]; });
  for (let i = 0; i < 6; i++) {
    await T1.until(() => /Show answer|What is missing|Your answer|Done for today/.test(document.body.innerText) && !document.querySelector('.check')); await wait(230); const screen = await T1.evaluate(() => document.body.innerText); if (/Done for today/.test(screen)) break;
    if (/a long one/.test(screen)) { typed.push('long'); assert.equal(await box1(), null); await T1.key(' '); await T1.see('How well'); await wait(230); await T1.key('3'); await T1.until(() => !document.querySelector('.grades')); continue; }
    assert(!/café|el libro|hablo/.test(screen), screen); assert.deepEqual(await box1(), ['', false, true]);
    if (/coffee/.test(screen)) {
      await T1.tap('Check'); await T1.see('Type an answer, or choose'); await put('el cafe'); await T1.key('Enter'); await T1.see('Almost: check the accent'); await T1.see('Un café, por favor.'); await T1.see('Comes back in 1 day. If counted as right, in 2 days.'); await shot(T1, 'type-almost');
      assert.deepEqual(await T1.evaluate(() => [...document.querySelectorAll('.typed u')].map(u => u.textContent)), ['e', 'é']); assert.equal((await box1())[1], true); typed.push('a'); await wait(230); await T1.key('Enter');
    } else if (/book/.test(screen)) {
      if (!typed.includes('b')) { typed.push('b'); await T1.tap('I don’t know'); await T1.see('The answer'); await T1.see('Comes back later today.'); assert(!await T1.evaluate(() => document.body.innerText.includes('Count it as right'))); await wait(230); await T1.key('Enter'); }
      else { typed.push('b2'); await put('el libbro'); await T1.tap('Check'); await T1.see('Not quite'); await shot(T1, 'type-wrong'); await wait(230); await T1.tap('Count it as right'); }
    } else { typed.push('p'); await T1.see('What is missing?'); await shot(T1, 'type-blank'); await put('Hablo'); await T1.key('Enter'); await T1.see('Right. Check the capitals'); await T1.see('Yo hablo español.'); await wait(230); await T1.tap('Continue'); }
  }
  assert.deepEqual([...typed].sort(), ['a', 'b', 'b2', 'long', 'p']); await T1.see('Guessed or almost'); assert(await T1.evaluate(() => document.querySelector('.pile.c2 li').textContent.includes('coffee'))); await T1.see('You reviewed 4 cards'); assert.deepEqual((await log()).map(String).sort(), ['a/forward,2,type', 'b/forward,1,type', 'b/forward,3,type', 'c/forward,3,flashcards', 'p/b1,3,type']);
  assert.deepEqual(await T1.evaluate(() => bad), []); step('typing answers: Enter checks and continues, the box is ready for the next card, long answers are flipped, each answer is graded once');
  // A right answer that was only a guess
  await T1.evaluate(() => S.save([{ type: 'deck', ref: 'gs', set: { name: 'Guesses' } }, { type: 'item', ref: 'gs1', set: { deck: 'gs', layout: 'basic', fields: { front: { text: 'sun' }, back: { text: 'sol' } } } }])); await T1.open('study/gs'); await T1.see('sun'); await wait(230); await put('sol'); await T1.key('Enter'); await T1.see('Comes back in 2 days. If you guessed, in 1 day.'); await shot(T1, 'type-guess'); await wait(230); await T1.tap('I guessed'); await T1.see('Done for today');
  assert.deepEqual(await T1.evaluate(async () => { const e = (await S.allChanges()).filter(e => e.ref === 'gs1/forward').at(-1); return [e.grade, e.mode, 'said' in e]; }), [2, 'type', false]);
  await T1.open('practice/' + encodeURIComponent('gs1/forward@library')); await T1.see('sun'); await wait(230); await put('sol'); await T1.key('Enter'); await T1.see('Extra practice.'); assert(!await T1.evaluate(() => document.body.innerText.includes('guessed'))); step('a right typed answer can be marked as a guess, and is not kept as a mix-up');
  await T1.evaluate(() => S.save([{ type: 'deck', ref: 'gs', set: { deleted: true } }]));

  // Exams close together, on the Today screen
  await T1.evaluate(async () => { const l = []; for (const [id, name] of [['t', 'Torts'], ['k', 'Contracts']]) { l.push({ type: 'deck', ref: id, set: { name, newPerDay: 10, examDate: id === 't' ? '2027-03-20' : '2027-03-25' } }); for (let i = 0; i < 300; i++) l.push({ type: 'item', ref: id + i, set: { deck: id, layout: 'basic', fields: { front: { text: 'q' + i }, back: { text: 'a' } } } }); } await S.save(l); });
  await T1.open(''); await T1.see('2 exams from March 20, 2027 to March 25, 2027. Together: up to 37 new cards a day.'); await T1.see('Torts 20 · Contracts 17'); await T1.see('That is unusually high'); await T1.see('add up to 20'); await shot(T1, 'today-exams');
  await T1.evaluate(() => S.save([{ type: 'deck', ref: 'k', set: { examDate: '2027-07-01' } }])); await T1.open('library'); await T1.open(''); await T1.see('Torts: up to 20 new cards a day'); assert(!await T1.evaluate(() => /Together|unusually/.test(document.body.innerText)));
  step('Today adds up exams that are close together and warns when that is unusually high');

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
