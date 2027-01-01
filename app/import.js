// "Import cards": makes a new set from text pasted from another app, or from a set file, which can carry pictures.
// The set file is described in STORAGE.md. Everything is checked before anything is saved, and it is saved in one go.
import * as S from './store.js';
import { newId } from './cards.js';
import { unb64 } from './crypt.js';
import { picture, shrink, settle } from './pictures.js';
import { back, allPlaces, choice } from './decks.js';
import { mark } from './places.js';
import { h, toast, button, count, field, pills, go, leave } from './ui.js';

const FORMAT = 'cramberry-set', LONG = 50000, MANY = 5000, BIG = 200 * 1024 * 1024;
// The way in. Put it on any screen. into: the area or folder the new set goes in, if that is known.
export const importLink = into => h('a', { className: 'tile dashed', href: '#/import' + (into ? '/' + into : '') }, 'Import cards', h('span', { 'aria-hidden': 'true' }, '›'));

// ---- Reading ----
// One card on each line. Returns { cards: [{ front: { text }, back: { text } }], bad: [what is wrong, in words] }.
export function readText(text, between) {
  const cards = [], bad = [], called = { '\t': 'tab', ',': 'comma' }[between] || `"${between}"`;
  text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const at = between ? line.indexOf(between) : -1, front = line.slice(0, at).trim(), rest = line.slice(at + between.length).trim(), say = why => bad.push(`Line ${i + 1} ${why}: ${line.trim().slice(0, 40)}${line.trim().length > 40 ? '…' : ''}`);
    if (at < 0) say(between ? `has no ${called}` : 'cannot be split yet'); else if (!front && !rest) say('has no words'); else if (front.length > LONG || rest.length > LONG) say('is too long');
    else cards.push({ front: { text: front }, back: { text: rest } });
  });
  if (cards.length > MANY) bad.unshift(`That is more than ${MANY.toLocaleString()} cards. Import it in parts.`);
  return { cards, bad };
}
const only = (v, keys) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(k => keys.includes(k));
// Returns { name, cards: [{ front: { text, picture }, back }] }, with each picture opened, checked and made smaller if it is big.
export async function readSet(text) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('This is not a set file, or it is damaged. Nothing was added.'); }
  if (d?.format !== FORMAT) throw new Error('This is not a Cramberry set file. Nothing was added.');
  if (d.version !== 1) throw new Error('This set file is from a newer version of the app. Update first. Nothing was added.');
  const no = why => { throw new Error(`${why}. Nothing was added.`); };
  if (!only(d, ['format', 'version', 'name', 'cards']) || typeof d.name !== 'string' || !d.name.trim() || d.name.length > 200) no('The set file has no proper name, or something in it that does not belong');
  if (!Array.isArray(d.cards) || !d.cards.length) no('The set file has no cards'); if (d.cards.length > MANY) no(`The set file has more than ${MANY.toLocaleString()} cards`);
  const cards = [], seen = new Map();
  for (const [i, c] of d.cards.entries()) {
    const at = `Card ${i + 1}`, card = {}; if (!only(c, ['front', 'back'])) no(`${at} has something in it that does not belong`);
    for (const side of ['front', 'back']) {
      const s = c[side] ?? {}; if (!only(s, ['text', 'picture']) || (s.text !== undefined && typeof s.text !== 'string')) no(`${at} has something in it that does not belong`);
      if ((s.text || '').length > LONG) no(`${at} has too much text`);
      card[side] = { text: (s.text || '').trim() }; if (s.picture == null) continue;
      if (!only(s.picture, ['type', 'data']) || typeof s.picture.data !== 'string' || !S.MEDIA.includes(s.picture.type) || !s.picture.type.startsWith('image/')) no(`The picture on card ${i + 1} is of a kind that is not supported`);
      const key = s.picture.type + s.picture.data;
      if (!seen.has(key)) {
        let data; try { data = unb64(s.picture.data).buffer; } catch { no(`The picture on card ${i + 1} is damaged`); }
        if (!data.byteLength || data.byteLength > S.MEDIA_MAX) no(`The picture on card ${i + 1} is empty or over 10 MB`);
        try { seen.set(key, { id: newId(), ...await shrink(new Blob([data], { type: s.picture.type })) }); } catch { no(`The picture on card ${i + 1} could not be opened`); }
      }
      card[side].picture = seen.get(key);
    }
    if (!['front', 'back'].some(k => card[k].text || card[k].picture)) no(`${at} is empty`);
    cards.push(card);
  }
  return { name: d.name.trim(), cards };
}
const full = s => !!(s.text || s.picture), whole = c => full(c.front) && full(c.back);
// Makes the set. Returns its id. more: changes to save with it.
export async function addSet({ name, cards }, parent, more = []) {
  const deck = newId(), side = s => ({ text: s.text, ...(s.picture && { image: s.picture.id }) });
  const { sets, files } = await settle(cards.map(c => ({ deck, layout: 'basic', fields: Object.fromEntries(['front', 'back'].filter(k => full(c[k])).map(k => [k, side(c[k])])) })), cards.flatMap(c => [c.front.picture, c.back.picture]));
  await S.save([{ type: 'deck', ref: deck, set: { name, ...(parent && { parent }) } }, ...more, ...sets.map(set => ({ type: 'item', ref: newId(), set }))], files);
  return deck;
}

// ---- The screen ----
export async function importScreen(into) {
  const { decks, kinds } = await allPlaces(), places = decks.filter(d => kinds.get(d.id) !== 'set'), parent = places.find(d => d.id === into);
  const where = h('select', {}, h('option', { value: '' }, 'Not in an area yet'), places.map(choice)); where.value = parent?.id || '';
  let way = 'text', split = '\t', set = null, turn = 0;
  const text = h('textarea', { rows: 8, className: 'paste', spellcheck: false, oninput: () => show() }), other = h('input', { maxLength: 20, autocapitalize: 'none', autocomplete: 'off', oninput: () => show() }), name = h('input', { maxLength: 200, autocomplete: 'off' });
  const look = h('div', { className: 'preview', 'aria-live': 'polite' }), otherBox = h('div', { hidden: true }, field('What is between the two', other));
  const now = () => way === 'file' ? { cards: set?.cards || [], bad: [] } : text.value.trim() ? readText(text.value, split ?? other.value) : { cards: [], bad: [] };
  const show = () => {
    const { cards, bad } = now(), pics = new Set(cards.flatMap(c => [c.front.picture, c.back.picture]).filter(Boolean)).size, half = cards.filter(c => !whole(c)).length;
    const part = s => h('span', {}, s.picture && picture(s.picture), s.text || (!s.picture && h('span', { className: 'dim' }, '(empty)')));
    look.replaceChildren(...[
      bad.length > 0 && h('div', { className: 'exam high' }, h('p', { className: 'warn' }, `${count(bad.length, 'line')} cannot be used. Fix ${bad.length === 1 ? 'it' : 'them'}, or choose what is between the two sides.`), bad.slice(0, 5).map(b => h('p', { className: 'dim' }, b)), bad.length > 5 && h('p', { className: 'dim' }, `And ${bad.length - 5} more.`)),
      cards.length > 0 && [h('p', {}, h('strong', {}, count(cards.length, 'card')), pics > 0 && ` with ${count(pics, 'picture')}`, half > 0 && `. ${half === 1 ? 'One has' : `${half} have`} only one side, and will wait under "To finish"`, '.'),
        h('ul', { className: 'joined pairs' }, cards.slice(0, 5).map(c => h('li', {}, part(c.front), part(c.back)))), cards.length > 5 && h('p', { className: 'dim' }, `And ${count(cards.length - 5, 'more card', 'more cards')}.`)]
    ].flat(Infinity).filter(Boolean));
    add.disabled = !cards.length || bad.length > 0; add.textContent = cards.length ? `Import ${count(cards.length, 'card')}` : 'Import';
  };
  const add = button('Import', async () => {
    const { cards, bad } = now(); if (bad.length || !cards.length) return;
    if (!name.value.trim()) { name.focus(); throw new Error('Give the new set a name'); }
    const deck = await addSet({ name: name.value.trim(), cards }, where.value, mark([where.value], decks, kinds)); leave.dirty = null; go('/deck/' + deck);
    const ok = cards.filter(whole).length; toast(`Imported ${count(ok, 'card')}.` + (ok < cards.length ? ` ${cards.length - ok} more under "To finish".` : ''));
  }, true);
  const open = h('input', { type: 'file', onchange: async e => {
    const f = e.target.files[0], mine = ++turn; if (!f) return; set = null; show(); toast('Checking the file…');
    try { if (f.size > BIG) throw new Error('That file is over 200 MB. Nothing was added.'); const got = await readSet(await f.text()); if (mine !== turn) return; set = got; name.value = got.name; toast(''); } catch (x) { if (mine === turn) toast(x.message); }
    open.value = ''; if (mine === turn) show();
  } });
  const byText = h('div', { className: 'by' }, h('p', { className: 'dim' }, 'In Quizlet, open your set and choose Export from its menu. Copy the text and paste it here. Pictures do not come along this way.'), field('One card on each line', text),
      h('p', { className: 'dim' }, 'Between the two sides'), pills('Between the two sides', [['\t', 'Tab'], [',', 'Comma'], [null, 'Something else']], split, v => { split = v; otherBox.hidden = v !== null; show(); }), otherBox),
    byFile = h('div', { className: 'by', hidden: true }, h('p', { className: 'dim' }, 'A Cramberry set file holds one set, with its pictures.'), h('label', { className: 'file' }, 'Choose a set file', open));
  leave.dirty = () => !!(text.value.trim() || set); show();
  return [h('div', { className: 'one import' }, back(parent ? '/deck/' + parent.id : '/library', parent ? parent.name : 'Library'), h('h1', {}, 'Import cards'), h('p', {}, 'This makes a new set. Nothing you have now is changed.'),
    pills('Where from', [['text', 'Paste text'], ['file', 'Set file']], way, v => { way = v; byText.hidden = v !== 'text'; byFile.hidden = v !== 'file'; show(); }), byText, byFile, field('Name of the new set', name), places.length > 0 && field('Put it in', where), look, add)];
}
