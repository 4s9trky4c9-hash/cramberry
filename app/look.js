// The colour and doodle of each area (a deck at the top of the library). Nothing is stored: both are worked out from
// the deck's name and id, so every device shows the same.
const COLOURS = ['yellow', 'blue', 'purple', 'orange', 'green', 'pink', 'teal', 'lime']; // the colours themselves are in app.css

// Drawn on a 64 by 64 square. f: filled with white.
const DOODLES = {
  speech: [['M8 10h48v34H32L18 57V44H8z', 'f'], ['M20 23h24M20 33h15']],
  note: [['M24 46V13l29-6v33M24 22l29-6'], ['M25 47a9 7 0 1 0-18 0 9 7 0 1 0 18 0M54 41a9 7 0 1 0-18 0 9 7 0 1 0 18 0', 'f']],
  scales: [['M32 9v44M18 55h28M10 18h44'], ['M12 19L4 37h17zM52 19l-9 18h17z', 'f']],
  book: [['M32 16C24 9 14 9 6 12v38c9-3 18-2 26 4 8-6 17-7 26-4V12c-8-3-18-3-26 4z', 'f'], ['M32 16v38M14 23l10 2M14 33l10 2M50 23l-10 2M50 33l-10 2']],
  flask: [['M24 8h16M27 8v18L10 50q-3 7 5 7h34q8 0 5-7L37 26V8', 'f'], ['M19 41h26']],
  shapes: [['M8 54L30 12l22 42z', 'f'], ['M30 54V40M22 40h16']],
  globe: [['M57 32a25 25 0 1 0-50 0 25 25 0 1 0 50 0', 'f'], ['M7 32h50M32 7c-14 14-14 36 0 50M32 7c14 14 14 36 0 50']],
  heart: [['M32 55C8 38 5 26 9 18c5-10 18-9 23 1 5-10 18-11 23-1 4 8 1 20-23 37z', 'f'], ['M12 33h10l5-9 7 16 5-7h12']],
  code: [['M6 10h52v44H6z', 'f'], ['M24 24l-9 8 9 8M40 24l9 8-9 8']],
  pencil: [['M10 54l4-15L43 10l11 11-29 29z', 'f'], ['M36 17l11 11']],
  star: [['M32 7l8 17 18 2-13 13 3 18-16-9-16 9 3-18L6 26l18-2z', 'f']],
  bulb: [['M23 44c-1-7-9-10-9-21a18 18 0 0 1 36 0c0 11-8 14-9 21z', 'f'], ['M25 54h14M32 44V30']]
};
const GUESSES = [
  [/\b(law|laws|legal|torts?|contracts?|property|constitution\w*|crim\w*|evidence|civ\w* pro\w*|bar exam)\b/, 'scales', 'purple'],
  [/\b(music|piano|guitar|chords?|notes?|intervals?|song\w*|violin|ear training|scales)\b/, 'note', 'blue'],
  [/\b(spanish|french|german|italian|portuguese|japanese|chinese|mandarin|korean|arabic|russian|latin|greek|hebrew|hindi|english|languages?|español|grammar|verbs?)\b/, 'speech', 'yellow'],
  [/\b(books?|words?|vocab\w*|reading|literature|novels?|poe\w+)\b/, 'book', 'orange'],
  [/\b(chem\w*|physics|science|lab)\b/, 'flask', 'green'], [/\b(math\w*|algebra|calculus|geometry|statistics)\b/, 'shapes', 'teal'],
  [/\b(geograph\w*|history|countries|capitals|world|travel)\b/, 'globe', 'teal'], [/\b(med\w*|anatomy|biolog\w*|health|nurs\w*|body)\b/, 'heart', 'pink'],
  [/\b(cod\w+|program\w*|javascript|python|computer\w*|software)\b/, 'code', 'lime']
];
const hash = text => { let n = 7; for (const c of text) n = Math.imul(n, 31) + c.charCodeAt(0) >>> 0; return n; };

// tops: the decks at the top. Returns deck id -> { colour, doodle }. Two areas share a colour only when all are taken.
export function looks(tops) {
  const out = new Map(), used = new Set();
  for (const d of [...tops].sort((a, b) => a.id < b.id ? -1 : 1)) {
    const text = `${d.name || ''} ${d.subject || ''}`.toLowerCase(), guess = GUESSES.find(g => g[0].test(text)), n = hash(d.id);
    const first = guess ? COLOURS.indexOf(guess[2]) : n % COLOURS.length, order = COLOURS.map((_, i) => COLOURS[(first + i) % COLOURS.length]);
    const colour = order.find(c => !used.has(c)) || order[0]; used.add(colour);
    out.set(d.id, { colour, doodle: guess ? guess[1] : ['pencil', 'star', 'bulb'][n % 3] });
  }
  return out;
}
const NS = 'http://www.w3.org/2000/svg';
// Any SVG element. Colours come from classes in app.css.
export function svg(tag, props, ...kids) {
  const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  e.append(...kids.flat(Infinity).filter(k => k != null && k !== false)); return e;
}
export function drawing(box, paths) {
  const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true');
  for (const [d, filled] of paths) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); if (filled) p.setAttribute('class', 'f'); s.append(p); }
  return s;
}
export function sticker(look) {
  const e = document.createElement('span'); e.className = 'sticker ' + look.colour; e.append(drawing('0 0 64 64', DOODLES[look.doodle])); return e;
}
