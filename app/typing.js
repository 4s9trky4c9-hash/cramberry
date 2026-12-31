// Checks a typed answer. No screen and no storage here.
import { BUILT_IN } from './cards.js';

const tidy = s => s.normalize('NFC').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();
// Signs a phone or keyboard swaps by itself, or cannot type.
const plain = s => s.replace(/[‘’ʼ´]/g, "'").replace(/[“”„«»]/g, '"').replace(/[‐‑–—−]/g, '-').replace(/…/g, '...').replace(/♯/g, '#').replace(/♭/g, 'b');
// Sentence punctuation at the edge of a word. Inside a word or number (3.5, it's) it counts.
const noPunctuation = s => s.replace(/(^|\s)[.,;:!?¡¿"]+/g, '$1').replace(/[.,;:!?"]+(?=\s|$)/g, '').replace(/\s+/g, ' ').trim() || s;
const lower = s => s.toLowerCase();
// Only the accents of Latin, Greek and Cyrillic letters. In other scripts such marks are letters in their own right.
const noAccents = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
const letters = s => s.match(/\P{M}\p{M}*|\p{M}+/gu) || [];

// Lines the two up and marks what differs: [[text, differs]] for each.
function compare(a, b) {
  const x = letters(a), y = letters(b), key = c => noAccents(lower(plain(c))), kx = x.map(key), ky = y.map(key);
  const n = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) n[i][j] = kx[i] === ky[j] ? n[i + 1][j + 1] + 1 : Math.max(n[i + 1][j], n[i][j + 1]);
  // Too different for marks to help
  if (n[0][0] * 2 < Math.max(x.length, y.length)) return [[[a, false]], [[b, false]]];
  const left = [], right = [], add = (list, c, off) => { if (list.at(-1)?.[1] === off) list.at(-1)[0] += c; else list.push([c, off]); };
  let i = 0, j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && kx[i] === ky[j]) { const off = plain(x[i]) !== plain(y[j]); add(left, x[i++], off); add(right, y[j++], off); }
    else if (j >= y.length || (i < x.length && n[i + 1][j] >= n[i][j + 1])) add(left, x[i++], true);
    else add(right, y[j++], true);
  }
  return [left, right];
}

// result: right, almost (only accents are off) or wrong. off: what was forgiven.
export function check(typed, answer) {
  const a = tidy(typed), b = tidy(answer), p = plain(a), q = plain(b), [you, right] = compare(a, b), done = (result, off = '') => ({ result, off, you, right });
  if (p === q) return done('right');
  if (lower(p) === lower(q)) return done('right', 'capitals');
  if (noPunctuation(p) === noPunctuation(q)) return done('right', 'punctuation');
  const c = lower(noPunctuation(p)), d = lower(noPunctuation(q));
  return c === d ? done('right', 'capitals and punctuation') : noAccents(c) === noAccents(d) ? done('almost', 'accent') : done('wrong');
}

// The text to type for a card, or null if it is better flipped: a picture or sound, several fields or lines,
// or a long answer that nobody would type word for word.
export const LONGEST = 6;
export function answerTo({ item, card }, layouts) {
  const texts = card.blank ? [...new Set(item.fields.passage.parts.filter(p => p.blank === card.blank).map(p => tidy(p.text)))]
    : card.back.map(id => item.fields[id]?.text?.trim() || '');
  const layout = BUILT_IN[item.layout] || layouts.get(item.layout), t = texts[0];
  return layout && texts.length === 1 && t && !/\n/.test(t) && t.length <= 80 && t.split(/\s+/).length <= LONGEST ? tidy(t) : null;
}
