// The pieces that "Edit card" and "Add cards" are made of.
import * as B from './blanks.js';
import { BUILT_IN, cardsOf } from './cards.js';
import { passageEditor, question } from './passage.js';
import { pictureBox } from './pictures.js';
import { looks, sticker, drawing } from './look.js';
import { topOf } from './tree.js';
import { choice } from './decks.js';
import { h, button, count, field, grow } from './ui.js';

export const KINDS = [['book', 'Book'], ['lesson', 'Lesson'], ['song', 'Song'], ['case', 'Case'], ['other', 'Other']];
const TYPES = [['basic', 'One way'], ['both', 'Both ways'], ['cloze', 'Blanks']];
const icon = d => drawing('0 0 24 24', [[d]]);
export const PLUS = 'M12 5v14M5 12h14', BIN = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13';
export const withIcon = (b, d) => { b.prepend(icon(d)); return b; };

// Where it came from: kind, title, page. Returns the boxes and a function that reads them.
export function sourceFields(source) {
  const kind = h('select', { 'aria-label': 'Kind of source' }, KINDS.map(([v, t]) => h('option', { value: v }, t))); kind.value = source?.kind || 'book';
  if (!kind.value) { kind.append(h('option', { value: source.kind }, source.kind)); kind.value = source.kind; }
  const title = h('input', { value: source?.title || '', maxLength: 1000 }), place = h('input', { value: source?.place || '', maxLength: 1000 });
  return { box: h('div', { className: 'source' }, field('Source', kind), field('Title', title), field('Page or place', place)),
    read: () => title.value.trim() || place.value.trim() ? { ...source, kind: kind.value, title: title.value.trim(), place: place.value.trim() } : null };
}
// "food, FOOD" is one tag, as it was written first.
export const tagList = box => [...box.value.split(',').map(t => t.trim()).filter(Boolean).reduce((all, t) => { const k = t.normalize('NFC').toLowerCase(); return all.has(k) ? all : all.set(k, t); }, new Map()).values()];
export const tagBox = tags => h('input', { value: (tags || []).join(', '), placeholder: 'Separate with commas' });

// The top of the screen stays in view: close, the title, and Save.
export const bar = (title, to, save, ...more) => h('div', { className: 'bar' }, h('a', { className: 'close', href: '#' + to, 'aria-label': 'Close' }, '✕'), h('h1', {}, title), more, save);

// decks: all of them. Only sets can be chosen, and the one the card is in now.
export function deckBox({ decks: all, kinds }, id) {
  const look = looks(all.filter(d => !d.up)), up = new Map(all.map(d => [d.id, d.up])), decks = all.filter(d => d.id === id || kinds.get(d.id) === 'set'), dot = h('span', { className: 'dot' });
  const draw = () => dot.replaceChildren(sticker(look.get(topOf(up, place.value)))), place = h('select', { onchange: draw }, decks.map(choice));
  place.value = id; if (!place.value) place.value = decks[0].id;
  draw(); return { place, box: h('div', { className: 'deckbox' }, dot, field('Set', place)) };
}

export function kindBox(type, onpick) {
  const box = h('div', { className: 'kinds', role: 'group', 'aria-label': 'Kind of card' }, TYPES.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === type), onclick: e => {
    for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); onpick(v);
  } }, t)));
  return box;
}

// The card you write on. "state" is { text: { field: words }, pics: { field: picture }, draft }, and is kept up to date.
// first: the field to put the cursor in, or null. Call show(type) to draw it.
export function sheet(state, { custom, fields, first, onchange, next }) {
  const box = h('div', { className: 'sheet' }), under = h('div', { className: 'under' });
  let type, open = false;
  const passage = () => passageEditor(state.draft, d => { state.draft = d; extra(); onchange(); }, first);
  const extra = () => {
    if (type !== 'cloze') return under.replaceChildren();
    const ids = [...new Set(state.draft.blanks.map(b => b.id))], long = state.draft.blanks.filter(b => B.wordsIn(state.draft, b).length > 1);
    const list = h('div'), fill = () => list.replaceChildren(...(open ? ids.map(id => question(state.draft, id)) : []));
    fill(); under.replaceChildren(...long.map(b => h('button', { type: 'button', className: 'tab', onclick: () => { state.draft = B.split(state.draft, b); box.replaceChildren(passage()); extra(); onchange(); } }, h('span', { className: 'cut' }, `Split into words: ${state.draft.text.slice(b.start, b.end)}`))),
      ids.length ? h('details', { open, ontoggle: e => { if (open !== e.target.open) { open = e.target.open; fill(); } } }, h('summary', {}, `See the ${count(ids.length, 'question')}`), list) : '');
  };
  const show = to => {
    // Carry the text over when switching, so nothing has to be typed twice.
    if (type && to === 'cloze' && !state.draft.text && state.text.front) state.draft = B.edit(state.draft, state.text.front);
    if (type === 'cloze' && to !== 'cloze' && !state.text.front) state.text.front = state.draft.text;
    type = to; box.classList.toggle('gaps', to === 'cloze');
    if (to === 'cloze') box.replaceChildren(passage());
    else box.replaceChildren(...(custom || BUILT_IN.basic).fields.flatMap((f, n, all) => {
      const area = h('textarea', { value: state.text[f.id] || '', rows: 1, maxLength: 50000, className: 'big', 'data-first': first === f.id ? '' : null, oninput: e => { state.text[f.id] = e.target.value; onchange(); } });
      // In a list of cards, Tab goes from text to text. Shift and Tab still reaches the picture buttons.
      if (next) area.onkeydown = e => { if (e.key !== 'Tab' || e.shiftKey) return; const after = [...box.querySelectorAll('textarea')][n + 1]; if (after ? (after.focus(), true) : next()) e.preventDefault(); };
      const has = fields?.[f.id];
      return [n ? h('div', { className: 'swap', 'aria-hidden': 'true' }, !custom && h('span', {}, icon(to === 'both' ? 'M8 19V5M4 9l4-4 4 4M16 5v14M12 15l4 4 4-4' : 'M12 4v16M5 13l7 7 7-7'))) : '',
        h('div', { className: 'part' }, h('label', { className: 'write' }, f.name, has?.sound && h('span', { className: 'dim' }, ' (has a sound)'), grow(area)), pictureBox(() => state.pics[f.id], p => { state.pics[f.id] = p; onchange(); }, f.name))].filter(Boolean);
    }));
    extra();
  };
  return { box, under, show };
}

// Example, notes, tags and source: a button each, which opens its box. On a wide screen "Edit card" shows the boxes at once.
// list: [name, box, what is in it now]
export function extras(list) {
  const tabs = list.map(([name, box, now]) => {
    const inside = h('div', { className: 'inside shut' }, box), label = h('span', { className: 'cut' }), b = h('button', { type: 'button', className: 'tab', 'aria-expanded': 'false', onclick: () => {
      const shut = inside.classList.toggle('shut'); b.setAttribute('aria-expanded', String(!shut)); draw(); if (!shut) inside.querySelector('input, textarea').focus();
    } }, label);
    const draw = () => { const t = now(); b.querySelector('svg')?.remove(); b.classList.toggle('empty', !t); label.textContent = t || name; b.setAttribute('aria-label', t ? `${name}: ${t}` : name); if (!t) withIcon(b, PLUS); };
    inside.addEventListener('input', draw); inside.addEventListener('change', draw); draw(); return { b, inside };
  });
  return h('div', { className: 'extras' }, h('div', { className: 'tabs' }, tabs.map(t => t.b)), tabs.map(t => t.inside));
}
export const sourceText = read => () => { const s = read(); return s ? [s.title, s.place].filter(Boolean).join(', ') : ''; };
export const note = (value, label) => { const a = h('textarea', { value: value || '', rows: 1, maxLength: 50000 }); return { a, box: field(label, grow(a)), read: () => a.value.trim() }; };

// What the card makes, in words.
export const makes = (type, n, custom) => n ? `Makes ${count(n, 'card')}${custom ? '' : { basic: ': front to back', both: ': each side asks for the other', cloze: n > 1 ? ': one for each blank' : ': one blank' }[type]}.`
  : type === 'cloze' ? 'No card yet. Write a passage, then tap the words to hide.' : 'No card yet. It needs a front and a back.';
export const cardCount = (now, custom) => cardsOf({ id: 'new', ...now }, custom || undefined).length;
