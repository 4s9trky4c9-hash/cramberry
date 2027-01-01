// Play: short games with the owner's own cards. So far there is one, Berry match.
// A game never changes when a card comes back, and a wrong turn is not a missed card: in a game it is often only bad luck.
import * as S from './store.js';
import { studyDay } from './format.js';
import { cardsOf } from './cards.js';
import { ups, topOf } from './tree.js';
import { allDecks, layoutOf, back } from './decks.js';
import { nameOf } from './progress.js';
import { picture } from './pictures.js';
import { looks, sticker, drawing } from './look.js';
import { h, act, button, pills, go } from './ui.js';

const LONGEST = 60, FEWEST = 3; // letters on one side; pairs in one game
const shuffle = list => { const l = [...list]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const same = text => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

// Every card with a short question and a short answer. A side with only a picture counts as short: [{ id, item, area, sides, pics, known }].
async function load() {
  const [decks, items, layouts, progress, cards] = await Promise.all([allDecks(), S.all('item'), S.layouts(), S.progress(), S.all('card')]), day = studyDay();
  const up = ups(decks), known = new Set(decks.map(d => d.id)), tops = decks.filter(d => !d.up), look = looks(tops), off = new Set(cards.filter(c => c.paused === 'always' || c.paused > day).map(c => c.id)), out = [];
  for (const item of items) for (const card of known.has(item.deck) ? cardsOf(item, layoutOf(item, layouts)) : []) {
    const pic = ids => ids?.length === 1 && !item.fields[ids[0]].text?.trim() && item.fields[ids[0]].image || null, side = ids => ids.length !== 1 ? '' : pic(ids) ? 'picture ' + pic(ids) : (item.fields[ids[0]].text || '').trim();
    const sides = card.blank ? [nameOf(item, card, layouts), item.fields.passage.parts.filter(p => p.blank === card.blank).map(p => p.text).join(' … ').trim()] : [side(card.front), side(card.back)];
    if (!off.has(card.id) && sides.every(s => s && s.length <= LONGEST)) out.push({ id: card.id, item: item.id, area: topOf(up, item.deck), sides, pics: [pic(card.front), pic(card.back)], known: progress.has(card.id) });
  }
  return { cards: out, look, areas: tops.map(d => ({ id: d.id, name: d.name })).filter(a => out.some(c => c.area === a.id)) };
}
// Six pairs, or four or three when there are not enough. Cards already studied come first. No two tiles may say the same,
// and only one card of an entry is used, so that there is only ever one right partner.
export function deal(cards) {
  const got = [], used = new Set();
  for (const c of [...shuffle(cards.filter(c => c.known)), ...shuffle(cards.filter(c => !c.known))]) {
    const marks = ['item ' + c.item, ...c.sides.map(s => 'says ' + same(s))];
    if (got.length === 6) break;
    if (new Set(marks).size === 3 && !marks.some(m => used.has(m))) { got.push(c); marks.forEach(m => used.add(m)); }
  }
  return got.slice(0, got.length >= 6 ? 6 : got.length >= 4 ? 4 : got.length >= FEWEST ? 3 : 0);
}
const TWO = [['M8 15l20-4 5 24-20 4z', 'f'], ['M36 27l20 3-4 25-20-3z', 'f']];

export async function playScreen() {
  const d = await load(), kept = await S.local.get('play') || ''; let area = d.areas.some(a => a.id === kept) ? kept : '';
  const game = h('div', {}), show = () => {
    const ok = deal(d.cards.filter(c => !area || c.area === area)).length > 0, pic = h('span', { className: 'sticker pink' }, drawing('0 0 64 64', TWO));
    game.replaceChildren(ok ? h('a', { className: 'game', href: '#/match/' + area }, pic, h('span', {}, h('strong', {}, 'Berry match'), h('span', { className: 'dim' }, 'Flip two that belong together.')))
      : h('div', { className: 'game off' }, pic, h('span', {}, h('strong', {}, 'Berry match'), h('span', { className: 'dim' }, `It needs at least ${FEWEST} different cards with a short question and a short answer${area ? ' in this area' : ''}.`))));
  };
  show();
  return [h('div', { className: 'one play' }, back('/', 'Today'), h('h1', {}, 'Play'), h('p', {}, 'A short game with your own cards. It never changes when a card comes back.'),
    d.areas.length > 1 && pills('Which cards', [['', 'All areas'], ...d.areas.map(a => [a.id, a.name])], area, v => { area = v; show(); return S.local.set('play', v); }), game)];
}

// ---- Berry match ----
// Makes the words smaller until they fit on their tile without breaking one in two. Only a very long word still breaks.
function fit(tile) {
  const words = tile.firstChild; tile.style.fontSize = ''; words.classList.remove('break');
  const over = () => words.scrollWidth > words.clientWidth + 1 || words.offsetHeight > tile.clientHeight - 4;
  let size = parseFloat(getComputedStyle(tile).fontSize); while (over() && size > 12) tile.style.fontSize = --size + 'px';
  if (over()) words.classList.add('break');
}
export async function matchScreen(area = '') {
  const d = await load(), box = h('div', { className: 'study match' });
  const start = () => {
    const pairs = deal(d.cards.filter(c => !area || c.area === area)), close = h('a', { className: 'close', href: '#/play', 'aria-label': 'End game' }, '✕');
    if (!pairs.length) return box.replaceChildren(h('div', { className: 'top' }, close, h('h1', {}, 'Berry match')), h('p', {}, `There are not enough cards for a game here. It needs at least ${FEWEST}.`));
    const tiles = shuffle(pairs.flatMap((c, i) => c.sides.map((text, k) => ({ pair: i, text: c.pics[k] ? 'Picture' : text, pic: c.pics[k], look: d.look.get(c.area) })))), got = new Set(); let open = [], since = performance.now();
    const found = h('strong', {}), say = h('p', { role: 'status' }), after = h('div', { className: 'row after', hidden: true }, button('Play again', start, true), button('Done', () => go('/play')));
    const draw = () => {
      after.hidden = got.size < pairs.length; // first, because it takes room from the tiles
      tiles.forEach((t, i) => {
        const done = got.has(t.pair), up = done || open.includes(i);
        t.el.className = 'berrytile' + (up ? ` up ${t.look.colour}` : '') + (done ? ' done' : ''); t.el.setAttribute('aria-label', up ? t.text + (done ? ', matched' : '') : `Card ${i + 1}, face down`);
        t.el.replaceChildren(up && t.pic ? t.shown ||= picture(t.pic, '') : up ? h('span', {}, t.text) : h('img', { src: 'icons/berry.svg', alt: '', className: 'berry' }));
        if (up && !t.pic) fit(t.el); else t.el.style.fontSize = '';
      });
      found.textContent = `${got.size} of ${pairs.length}`; found.setAttribute('aria-label', `${got.size} of ${pairs.length} pairs found`);
      say.textContent = got.size === pairs.length ? 'All matched!' : open.length === 2 ? 'Not a pair. Tap any card to go on.' : open.length ? 'Now find its partner.' : got.size ? 'A pair! Turn over two more.' : 'Turn over two that belong together.';
    };
    const turn = async i => {
      const t = tiles[i]; if (got.has(t.pair)) return;
      if (open.length === 2) { const was = open; open = []; if (was.includes(i)) return draw(); }
      if (open.includes(i)) return;
      if (!open.length || tiles[open[0]].pair !== t.pair) { open.push(i); return draw(); }
      open = []; got.add(t.pair); draw(); if (got.size === pairs.length) after.firstChild.focus({ preventScroll: true });
      // Kept only as time spent: see STORAGE.md.
      const ms = Math.min(Math.round(performance.now() - since), 864e5); since = performance.now(); await S.review(pairs[t.pair].id, 3, 'match', ms);
    };
    tiles.forEach((t, i) => { const run = act(() => turn(i)); t.el = h('button', { type: 'button', onclick: () => run({ currentTarget: null }) }); });
    draw();
    box.replaceChildren(h('div', { className: 'top' }, close, h('h1', {}, 'Berry match'), found), say, h('div', { className: `board n${pairs.length}`, role: 'group', 'aria-label': 'Cards' }, tiles.map(t => t.el)), after);
  };
  start(); return [box];
}
