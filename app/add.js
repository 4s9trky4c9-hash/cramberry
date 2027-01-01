// "Add cards": a list of cards to fill in, saved together.
import * as S from './store.js';
import { BUILT_IN, newId } from './cards.js';
import { fromParts, toParts } from './blanks.js';
import { allPlaces } from './decks.js';
import { noDecks } from './editor.js';
import { settle } from './pictures.js';
import { h, toast, button, count, field, go, leave } from './ui.js';
import { sourceFields, sourceText, tagBox, tagList, bar, deckBox, kindBox, sheet, extras, note, makes, cardCount, withIcon, PLUS, BIN } from './form.js';

export async function addCards(deck) {
  const [all, type0, kept, keptPics] = await Promise.all([allPlaces(), S.local.get('type'), S.local.get('adding'), S.local.get('addingPics')]), held = new Map((keptPics || []).map(p => [p.id, p]));
  if (![...all.kinds.values()].includes('set')) return noDecks('Add cards');
  let type = BUILT_IN[kept?.type || type0] ? kept?.type || type0 : 'basic', timer, list = [];
  const { place, box: deckPart } = deckBox(all, kept?.deck || deck), tags = tagBox(kept?.tags), source = sourceFields(kept?.source);
  const holder = h('div', { className: 'list' }), total = h('p', { className: 'dim makes', 'aria-live': 'polite' });

  // Cards being written are kept on this device, so closing the app in the middle of a long list loses nothing.
  // Their pictures are kept apart, and written only when one changes, because they are big.
  const picsNow = () => list.flatMap(c => Object.values(c.state.pics)).filter(Boolean); let wrote = [...held.keys()].join();
  const write = async () => {
    const some = list.filter(c => !c.empty()), pics = some.length ? picsNow() : [], names = pics.map(p => p.id).join();
    if (names !== wrote) { await (names ? S.local.set('addingPics', pics) : S.local.del('addingPics')); wrote = names; }
    return some.length ? S.local.set('adding', { deck: place.value, type, tags: tagList(tags), source: source.read(), cards: some.map(c => ({ text: c.state.text, pics: Object.fromEntries(Object.entries(c.state.pics).filter(([, p]) => p).map(([k, p]) => [k, p.id])), parts: toParts(c.state.draft), example: c.example.read(), notes: c.notes.read() })) }) : S.local.del('adding');
  };
  const forget = () => { clearTimeout(timer); wrote = ''; return Promise.all([S.local.del('adding'), S.local.del('addingPics')]); };
  const changed = () => {
    if (!list.length || !list.at(-1).empty()) add();
    const n = list.reduce((n, c) => n + cardCount(c.now()), 0), some = list.filter(c => !c.empty()).length;
    total.textContent = some > 1 ? `${some} written. Makes ${count(n, 'card')}.` : makes(type, n); number();
    clearTimeout(timer); timer = setTimeout(() => write().catch(e => console.error(e)), 200);
  };
  const number = () => list.forEach((c, i) => { c.n.textContent = i + 1; c.el.setAttribute('aria-label', `Card ${i + 1}`); c.bin.hidden = c.empty() && i === list.length - 1; });
  const focus = c => { const a = c?.el.querySelector('textarea'); a?.focus(); return !!a; };

  function add(from, at = list.length) {
    const c = { state: { text: { front: '', back: '', ...from?.text }, pics: Object.fromEntries(Object.entries(from?.pics || {}).map(([k, id]) => [k, held.get(id) || null])), draft: fromParts(from?.parts) }, example: note(from?.example, 'Example sentence'), notes: note(from?.notes, 'Notes'), n: h('span', { className: 'n' }) };
    c.empty = () => !(type === 'cloze' ? c.state.draft.text.trim() : c.state.text.front.trim() || c.state.text.back.trim() || c.state.pics.front || c.state.pics.back) && !c.example.read() && !c.notes.read();
    c.now = () => ({ layout: type, fields: type === 'cloze' ? { passage: { parts: toParts(c.state.draft) } } : Object.fromEntries(['front', 'back'].filter(k => c.state.text[k].trim() || c.state.pics[k]).map(k => [k, { text: c.state.text[k].trim(), ...(c.state.pics[k] && { image: c.state.pics[k].id }) }])) });
    c.sheet = sheet(c.state, { first: !at && !kept ? 'front' : null, onchange: changed, next: () => focus(list[list.indexOf(c) + 1]) }); c.sheet.show(type);
    c.bin = withIcon(h('button', { type: 'button', className: 'bin', 'aria-label': 'Remove this card', onclick: () => {
      const i = list.indexOf(c), had = !c.empty(); list.splice(i, 1); c.el.remove(); changed(); focus(list[Math.min(i, list.length - 1)]);
      if (had) toast('Card removed.', () => { list.splice(i, 0, c); holder.insertBefore(c.el, holder.children[i] || null); changed(); });
    } }), BIN);
    c.el = h('div', { className: 'entry', role: 'group', oninput: changed }, h('div', { className: 'line' }, c.n, c.bin), c.sheet.box, c.sheet.under, extras([['Example', c.example.box, c.example.read], ['Notes', c.notes.box, c.notes.read]]));
    list.splice(at, 0, c); holder.insertBefore(c.el, holder.children[at] || null); return c;
  }
  (kept?.cards?.length ? kept.cards : [null]).forEach(c => add(c)); add(); changed();

  const kinds = kindBox(type, to => { type = to; for (const c of list) c.sheet.show(to); changed(); });
  const save = button('Save', async () => {
    const some = list.filter(c => !c.empty()); if (!some.length) throw new Error('Write something first');
    const from = source.read(), all = tagList(tags), made = some.map(c => ({ ...c.now(), deck: place.value, ...(all.length && { tags: all }), ...(from && { source: from }), ...(c.example.read() && { example: c.example.read() }), ...(c.notes.read() && { notes: c.notes.read() }) }));
    const bare = made.find(m => !Object.keys(m.fields).length || (m.fields.passage && !m.fields.passage.parts.length));
    if (bare) { focus(some[made.indexOf(bare)]); throw new Error('One card has only an example or a note. Write its front too.'); }
    // Two of the same in one list are most likely a slip. Which blanks are which does not matter here, only where they are.
    const first = new Map(), twice = [], key = m => JSON.stringify(Object.entries(m.fields).map(([k, f]) => [k, f.parts ? f.parts.map(p => [p.text, !!p.blank]) : f.text.replace(/\s+/g, ' ').normalize('NFC'), f.image]));
    for (const [i, m] of made.entries()) {
      const k = key(m); if (first.has(k)) twice.push([first.get(k), i]); else first.set(k, i);
    }
    const nth = i => list.indexOf(some[i]) + 1;
    if (twice.length && !confirm(`${twice.slice(0, 3).map(([a, b]) => `Cards ${nth(a)} and ${nth(b)} are the same.`).join(' ')}${twice.length > 3 ? ` So are ${twice.length - 3} more.` : ''} Save them all anyway?`)) return void focus(some[twice[0][1]]);
    const { sets, files } = await settle(made, type === 'cloze' ? [] : picsNow()); await S.save(sets.map(set => ({ type: 'item', ref: newId(), set })), files); leave.dirty = leave.drop = null; await forget(); await S.local.set('type', type);
    const n = made.reduce((n, m) => n + cardCount(m), 0), later = made.filter(m => !cardCount(m)).length;
    go('/deck/' + place.value); toast([n && `Saved: ${count(n, 'card')}.`, later && (n ? `${later} more under "To finish".` : `Saved under "To finish".`)].filter(Boolean).join(' '));
  }, true);
  leave.dirty = () => list.some(c => !c.empty()); leave.drop = forget;
  if (kept?.cards?.length) setTimeout(() => toast('These cards were not saved yet.'));

  const shared = h('div', { className: 'side', onchange: changed, oninput: changed }, deckPart, kinds, total, extras([['Source', source.box, sourceText(source.read)], ['Tags', field('Tags', tags), () => tags.value.trim()]]));
  return [h('div', { className: 'edit many', onkeydown: e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save.click(); } } },
    bar('Add cards', '/deck/' + place.value, save), shared,
    h('div', { className: 'work' }, holder, withIcon(h('button', { type: 'button', className: 'tab empty more', onclick: () => { const last = list.at(-1); focus(last.empty() ? last : add()); changed(); } }, 'Another card'), PLUS)))];
}
