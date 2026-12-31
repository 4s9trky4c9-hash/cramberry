// The logic behind marking blanks in a passage. No screen and no storage here.
// A draft is { text, blanks: [{ id, start, end }], gone, lost }, blanks in order and never overlapping.
import { newBlankId } from './cards.js';

// A word can hold an apostrophe, hyphen, point or slash inside (don't, U.S.C, and/or, 10,000), and signs like $ % § ♯.
const WORD = /[\p{L}\p{N}\p{M}\p{S}_%#&§]+(?:(?:['’.\-–/]|,(?=\p{N}))[\p{L}\p{N}\p{M}\p{S}_%#&§]+)*/gu;
export const words = text => [...text.matchAll(WORD)].map(m => ({ start: m.index, end: m.index + m[0].length }));

const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const inOrder = list => list.sort((a, b) => a.start - b.start);

export function fromParts(parts = []) {
  let text = ''; const blanks = [];
  for (const p of parts) { if (p.blank && p.text) blanks.push({ id: p.blank, start: text.length, end: text.length + p.text.length }); text += p.text; }
  return { text, blanks, gone: [], lost: [] };
}
export function toParts({ text, blanks }) {
  const parts = []; let at = 0;
  for (const b of blanks) {
    if (b.start > at) parts.push({ text: text.slice(at, b.start) });
    parts.push({ text: text.slice(b.start, b.end), blank: b.id }); at = b.end;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

// Replaces the blanks inside a range with one blank covering it. Keeps an id where it can,
// so reviews stay attached: the first blank's, or the one just removed from the same words.
function put(d, range) {
  const under = d.blanks.filter(b => overlaps(b, range)), back = d.gone.find(g => g.start === range.start && g.end === range.end);
  const id = under[0]?.id || (back && !d.blanks.some(b => b.id === back.id) ? back.id : newBlankId());
  return { ...d, blanks: inOrder([...d.blanks.filter(b => !under.includes(b)), { ...range, id }]), gone: [...d.gone.filter(g => g !== back), ...under.slice(1)] };
}
// Tapping a word. On a blank: shows it again. Beside a blank with only a space between: joins it,
// so tapping "reasonable" then "care" makes one blank. A comma or new line keeps blanks apart,
// so tapping through "duty, breach, causation" makes three.
export function tap(d, word) {
  const hit = d.blanks.find(b => overlaps(b, word));
  if (hit) return { ...d, blanks: d.blanks.filter(b => b !== hit), gone: [...d.gone, hit] };
  const near = (a, b) => /^[^\S\n]*$/.test(d.text.slice(a, b));
  const before = d.blanks.find(b => b.end <= word.start && near(b.end, word.start)), after = d.blanks.find(b => b.start >= word.end && near(word.end, b.start));
  return put(d, { start: before?.start ?? word.start, end: after?.end ?? word.end });
}
// Selecting text: always exactly one blank, stretched to whole words.
export function select(d, start, end) {
  const inside = words(d.text).filter(w => overlaps(w, { start, end }));
  return inside.length ? put(d, { start: inside[0].start, end: inside.at(-1).end }) : d;
}
export const wordsIn = (d, blank) => words(d.text).filter(w => overlaps(w, blank));
// One blank per word instead of one for the phrase.
export function split(d, blank) {
  const each = wordsIn(d, blank).map((w, i) => ({ ...w, id: i ? newBlankId() : blank.id }));
  return each.length < 2 ? d : { ...d, blanks: inOrder([...d.blanks.filter(b => b !== blank), ...each]) };
}
// The passage was typed in. Blanks stay on their words; one whose words were deleted goes,
// and comes back if the deletion is undone.
export function edit(d, text) {
  if (text === d.text) return d;
  const old = d.text, most = Math.min(old.length, text.length); let a = 0, z = 0;
  while (a < most && old[a] === text[a]) a++;
  while (z < most - a && old[old.length - 1 - z] === text[text.length - 1 - z]) z++;
  const oldEnd = old.length - z, newEnd = text.length - z, shift = newEnd - oldEnd, blanks = [], lost = [...d.lost];
  for (const b of d.blanks) {
    let { start, end } = b;
    if (end <= a) { /* before the change */ }
    else if (start >= oldEnd) { start += shift; end += shift; }
    else if (start <= a && end >= oldEnd) end += shift; // changed inside the blank
    else if (start < a) end = a;
    else if (end > oldEnd) { start = newEnd; end += shift; }
    else end = start;
    const t = text.slice(start, end), lead = t.length - t.trimStart().length;
    if (t.trim()) blanks.push({ ...b, start: start + lead, end: start + t.trimEnd().length });
    else lost.push({ text: old, blank: b });
  }
  for (const l of lost) if (l.text === text && !blanks.some(b => b.id === l.blank.id || overlaps(b, l.blank))) blanks.push(l.blank);
  return { text, blanks: inOrder(blanks), gone: [], lost: lost.filter(l => l.text !== text).slice(-50) };
}
