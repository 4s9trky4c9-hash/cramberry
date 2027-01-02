// How it's growing: the berry bush, what trips the owner up, how long things last and when they study.
// An area and a single card can be looked at up close. The sums are in stats.js.
import * as S from './store.js';
import { studyDay } from './format.js';
import { BUILT_IN, cardsOf } from './cards.js';
import { addDays, daysBetween, stateOf, dueWith } from './schedule.js';
import { rulesFor } from './plan.js';
import { ups, topOf } from './tree.js';
import { practice } from './study.js';
import { allDecks, layoutOf, summary, back } from './decks.js';
import { goalOf } from './mix.js';
import { looks, sticker, drawing, svg } from './look.js';
import { picture } from './pictures.js';
import { h, button, count, pills, go } from './ui.js';
import * as N from './stats.js';

const RANGES = [[30, '30 days'], [90, '90 days'], [0, 'All time']];
const short = day => new Date(day + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric' });
const up = text => text[0].toUpperCase() + text.slice(1);

// cards: every card with at least one review: [{ id, name, deck, area, log, memory }]. total: area -> all its cards.
async function load() {
  const [decks, items, layouts, progress, range] = await Promise.all([allDecks(), S.all('item'), S.layouts(), S.progress(), S.local.get('range')]);
  const day = studyDay(), days = range ?? 30, up = ups(decks), byId = new Map(decks.map(d => [d.id, d])), tops = decks.filter(d => !d.up), look = looks(tops), cards = [], total = new Map();
  for (const item of items) {
    if (!byId.has(item.deck)) continue;
    const area = topOf(up, item.deck);
    for (const card of cardsOf(item, layoutOf(item, layouts))) {
      total.set(area, (total.get(area) || 0) + 1);
      const log = progress.get(card.id)?.filter(r => r[5] !== 'match'); if (log?.length) // a game is time spent, not an answer
        cards.push({ id: card.id, card, item, name: nameOf(item, card, layouts), deck: item.deck, area, log, memory: N.memoryOf(log) });
    }
  }
  const areas = tops.map(d => { const mine = cards.filter(c => c.area === d.id); return { id: d.id, name: d.name, look: look.get(d.id), cards: mine, total: total.get(d.id) || 0, lasts: N.lasting(mine.map(c => c.memory), day) }; });
  const setName = id => { const d = byId.get(id), top = byId.get(topOf(up, id)); return d === top ? [d.name, ''] : [d.path.slice(top.name.length + 3), top.name]; };
  const all = [...progress.values()], first = all.flat().reduce((a, r) => r[3] < a ? r[3] : a, day);
  return { day, days, from: days ? addDays(day, 1 - days) : '', start: days ? addDays(day, 1 - days) : first, decks, byId, areas, cards, all, layouts, setName };
}
// What is asked, in a few words. For a blank: the words around it.
export function nameOf(item, card, layouts) {
  if (!card.blank) { const f = card.front.map(id => item.fields[id]?.text?.trim()).find(Boolean); return f || summary(item); }
  const parts = item.fields.passage.parts, at = parts.findIndex(p => p.blank === card.blank), words = list => list.map(p => p.text).join('').trim().split(/\s+/), before = words(parts.slice(0, at)), after = words(parts.slice(at + 1));
  return [before.length > 5 && '…', ...before.slice(-5), '____', ...after.slice(0, 4), after.length > 4 && '…'].filter(Boolean).join(' ');
}
// One side of a card up close, with its picture.
const side = ({ item, card }, which, text) => { const pics = (card[which] || []).map(id => item.fields[id]?.image).filter(Boolean); return h('div', { className: 'side1' }, pics.map(id => picture(id)), !(pics.length && /^\(picture/.test(text)) && h('p', {}, text)); };
export const answerOf = ({ item, card }) => card.blank ? item.fields.passage.parts.filter(p => p.blank === card.blank).map(p => p.text).join(' … ') : card.back.map(id => item.fields[id]?.text?.trim()).filter(Boolean).join('\n') || '(picture or sound)';

// ---- Small pieces ----
const part = (title, note, ...kids) => h('section', { className: 'part' }, h('h2', {}, title), note && h('p', { className: 'note' }, note), ...kids);
const facts = list => h('div', { className: 'facts' }, list.filter(Boolean).map(([big, small]) => h('p', {}, h('strong', {}, big === 'under a day' ? '< 1 day' : big), h('span', {}, small))));
const berry = (stage, cls = '') => h('img', { src: `icons/berry${stage[3] === 'ripe' ? '' : '-' + stage[3]}.svg`, alt: '', className: 'berry ' + cls });
const cardLink = id => '#/card/' + encodeURIComponent(id);
// The latest answers, oldest first: a cross for each miss.
const dots = last => h('span', { className: 'marksrow', role: 'img', 'aria-label': 'Latest answers, oldest first: ' + last.map(m => m ? 'missed' : 'right').join(', ') }, last.map(m => mark(m, true)));
const mark = (missed, plain) => svg('svg', { viewBox: '0 0 24 24', class: 'mark' + (missed ? ' miss' : plain ? '' : ' right'), 'aria-hidden': 'true' }, svg('circle', { cx: 12, cy: 12, r: 10 }), missed ? svg('path', { d: 'M8.5 8.5l7 7M15.5 8.5l-7 7' }) : !plain && svg('path', { d: 'M7.5 12.5l3 3 6-6.5' }));
const meter = (percent, label, cls) => { const fill = h('i', {}); fill.style.width = percent + '%'; return h('div', { className: 'meter ' + cls, role: 'img', 'aria-label': label }, fill); };
const spanText = days => days ? `the last ${days} days` : 'all your reviews';
const ranges = d => pills('How far back', RANGES, d.days, v => S.local.set('range', v).then(() => dispatchEvent(new Event('hashchange'))));

// ---- The bush ----
// Places for the berries: across, down and width, in hundredths of the bush.
const PLACES = { 1: [[50, 17, 30]], 2: [[30, 22, 26], [68, 18, 26]], 3: [[32, 11, 23], [68, 9, 23], [50, 46, 23]], 4: [[31, 11, 22], [68, 7, 22], [32, 46, 22], [68, 45, 22]], 6: [[30, 9, 17], [67, 5, 17], [23, 33, 17], [74, 31, 17], [34, 56, 17], [66, 56, 17]], 9: [[28, 8, 13], [52, 2, 13], [76, 10, 13], [20, 30, 13], [50, 27, 13], [80, 33, 13], [28, 54, 13], [52, 53, 13], [75, 56, 13]] };
const BLOBS = [[150, 300, 105], [190, 170, 110], [320, 100, 110], [470, 95, 112], [610, 160, 112], [665, 290, 108], [600, 410, 100], [470, 450, 100], [330, 455, 100], [205, 410, 100]];
function bush(areas) {
  const shown = areas.slice(0, 9), places = PLACES[[1, 2, 3, 4, 6, 9].find(n => n >= shown.length)] || [], circles = () => BLOBS.map(([cx, cy, r]) => svg('circle', { cx, cy, r })), trunk = 'M380 480l-14 168h72l-14-168z';
  return h('div', { className: 'bush' + (shown.length > 4 ? ' many' : '') },
    svg('svg', { viewBox: '0 -30 800 720', 'aria-hidden': 'true' }, svg('g', { class: 'rim' }, svg('path', { d: trunk }), circles()), svg('path', { class: 'trunk', d: trunk }), svg('path', { class: 'ground', d: 'M60 650h680M120 650l-10-22M140 650l8-26M640 650l-8-26M660 650l12-22' }),
      svg('g', { class: 'edge' }, circles()), svg('g', { class: 'leaves' }, circles(), svg('ellipse', { cx: 410, cy: 280, rx: 260, ry: 200 })), svg('path', { class: 'curl', d: 'M395 60q30-22 62 0M112 250q-22 32-4 66M706 250q20 30 4 62M392 488q24 20 54 0' })),
    shown.map((a, i) => { const [x, y, w] = places[i], stage = N.stageOf(a.lasts), e = h('a', { href: '#/area/' + a.id, className: a.look.colour, 'aria-label': `${a.name}: ${stage[0].toLowerCase()}, lasts about ${N.time(a.lasts)}` }, berry(stage), h('span', {}, a.name)); e.style.left = x + '%'; e.style.top = y + '%'; e.firstChild.style.width = w * 2.6 + '%'; return e; }));
}
const legend = () => h('ul', { className: 'legend' }, N.STAGES.map((s, i) => h('li', {}, berry(s, 's' + i), h('strong', {}, s[0]), h('span', {}, s[1]))));

// ---- How long things last ----
// One small chart for each area, all on one scale. Areas never share a chart: some of their colours look alike to some eyes.
function curve(memories, d, top, label, wide) {
  const days = N.spots(d.start, d.day), W = 350, H = wide ? 190 : 118, x = i => days.length > 1 ? 9 + i * (W - 18) / (days.length - 1) : W - 9, y = s => H - 24 - Math.min(1, s / top[0]) * (H - 46);
  const dots = days.map((day, i) => [i, N.lasting(memories, day)]).filter(([, s]) => s != null), path = 'M' + dots.map(([i, s]) => `${x(i).toFixed(1)} ${y(s).toFixed(1)}`).join('L'), end = dots.at(-1); if (!end) return null;
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'curve', role: 'img', 'aria-label': `${label}: ` + dots.filter((_, i) => i === 0 || i === dots.length - 1).map(([i, s]) => `${days[i] === d.day ? 'now' : short(days[i])} about ${N.time(s)}`).join(', ') },
    [[0], [top[0] / 2, top[2]], [top[0], top[1]]].map(([s, text]) => [svg('path', { class: 'grid', d: `M9 ${y(s)}H${W - 9}` }), text && svg('text', { x: 9, y: y(s) - 5 }, text)]),
    dots.length > 1 && [svg('path', { class: 'under', d: path }), svg('path', { class: 'over', d: path })], svg('circle', { cx: x(end[0]), cy: y(end[1]), r: 7 }),
    dots.map(([i, s]) => svg('circle', { class: 'spot', cx: x(i), cy: y(s), r: 14 }, svg('title', {}, `${days[i] === d.day ? 'Now' : short(days[i])}: about ${N.time(s)}`))),
    days.length > 1 && svg('text', { x: 9, y: H - 5 }, short(d.start)), svg('text', { x: W - 9, y: H - 5, class: 'right' }, 'now'));
}
const scale = (areas, d) => N.scaleFor(Math.max(...areas.flatMap(a => N.spots(d.start, d.day).map(day => N.lasting(a.cards.map(c => c.memory), day) || 0))));

// ---- What is missed ----
function misses(cards, d, most) {
  const byId = new Map(cards.map(c => [c.id, c]));
  return N.missedMost(cards.map(c => [c.id, [c.log]]), d.from).sort(N.byMisses).slice(0, most).map(m => ({ ...m, card: byId.get(m.key) }));
}
const practiceAll = (list, from) => button(list.length === 1 ? 'Practice this card' : `Practice these ${list.length}`, () => practice(list.map(m => m.key), from), true);
const missedText = m => `missed ${m.missed} of ${m.of}`;

// ---- When the owner studies ----
function columns(list, label, goal, values) {
  const most = Math.max(10, goal || 0, ...list.map(x => x[1])), step = most <= 20 ? 10 : most <= 60 ? 20 : 60, W = 350, H = 150, w = W / list.length, y = n => H - 24 - n / (most * 1.06) * (H - 46), base = H - 24;
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'columns', role: 'img', 'aria-label': label + ': ' + list.map(([t, n]) => `${t} ${Math.round(n)}`).join(', ') },
    Array.from({ length: Math.floor(most / step) }, (_, i) => svg('path', { class: 'grid', d: `M0 ${y((i + 1) * step)}H${W}` })),
    list.map(([t, n], i) => { const wide = Math.min(24, w - 6), x = i * w + (w - wide) / 2, high = Math.max(3, base - y(n)); return [n > 0 && svg('path', { class: 'column', d: `M${x} ${base}v${-(high - 4 > 0 ? high - 4 : 0)}q0 ${-Math.min(4, high)} 4 ${-Math.min(4, high)}h${wide - 8}q4 0 4 ${Math.min(4, high)}V${base}z` }, svg('title', {}, `${t}: ${count(Math.round(n), 'minute')}`)), values && svg('text', { x: x + wide / 2, y: (n > 0 ? y(n) : base) - 6, class: 'middle' }, n > 0 && n < .5 ? '<1' : Math.round(n))]; }),
    svg('path', { class: 'base', d: `M0 ${base}H${W}` }), goal > 0 && svg('path', { class: 'goal', d: `M0 ${y(goal)}H${W}` }),
    values ? list.map(([t], i) => svg('text', { x: i * w + w / 2, y: H - 5, class: 'middle' }, t)) : [svg('text', { x: 2, y: H - 5 }, list[0][0]), svg('text', { x: W - 2, y: H - 5, class: 'right' }, 'today')]);
}
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function study(d, goal) {
  const s = N.habits(d.all, d.day, d.from); if (!s) return null;
  const best = s.week.indexOf(Math.max(...s.week)), usual = s.usual == null ? null : Math.round(s.usual), days = s.days.map(([day, n]) => [short(day), n]);
  return part('When you study', s.known >= 14 && s.week[best] > 0 && `${DAYS[best]} is your busiest day.`,
    facts([[String(s.row), s.row === 1 ? 'day in a row' : 'days in a row'], usual != null && [usual ? `${usual} min` : 'under 1 min', 'on a day you study'], [String(s.on), 'of the last 14 days']]),
    h('div', { className: 'pair' }, h('div', {}, h('h3', {}, 'Minutes a day'), columns(days, 'Minutes a day, last 14 days', goal), goal > 0 && h('p', { className: 'note' }, `Dashed line: your goal, ${count(goal, 'minute')}`),
      h('details', {}, h('summary', {}, 'See the numbers'), h('dl', {}, s.days.filter(x => x[2]).reverse().map(([day, n]) => [h('dt', {}, short(day)), h('dd', {}, n < .5 ? 'under 1 min' : `${Math.round(n)} min`)])))),
      s.known >= 7 && h('div', {}, h('h3', {}, 'Average by weekday'), columns(WEEK.map((t, i) => [t, s.week[i]]), 'Average minutes by weekday', 0, true))));
}

// ---- The screens ----
const wrap = (cls, ...kids) => [h('div', { className: 'stats ' + cls }, ...kids)];
export async function progressScreen() {
  const [d, goal] = await Promise.all([load(), goalOf()]), grown = d.areas.filter(a => a.lasts != null).sort((a, b) => b.lasts - a.lasts), rest = d.areas.filter(a => a.lasts == null && a.total);
  const head = h('div', { className: 'intro' }, h('h1', {}, 'How it\u2019s growing'), h('p', {}, grown.length ? 'A berry ripens as your memory of it lasts longer. Tap one to look closer.' : 'Review some cards, and your first berry will grow here.')), intro = h('div', { className: 'intro' }, legend(),
    grown.length > 9 && h('p', { className: 'note' }, 'Also growing: ', grown.slice(9).map((a, i) => [i ? ', ' : '', h('a', { href: '#/area/' + a.id }, a.name)]), '.'), rest.length > 0 && h('p', { className: 'note' }, `Not started yet: ${rest.map(a => a.name).join(', ')}.`), d.all.length > 0 && ranges(d));
  const top = h('div', { className: 'hero' }, head, bush(grown), intro); if (!d.all.length) return wrap('', top);

  const look = new Map(d.areas.map(a => [a.id, a.look])), sets = new Map(); for (const c of d.cards) sets.set(c.deck, [...(sets.get(c.deck) || []), c.log]);
  const worst = N.missedMost([...sets], d.from, 3).sort(N.byRate).slice(0, 5), cards = misses(d.cards, d, 4), ways = N.byWay(d.cards.map(c => c.log), d.from), areaOf = id => d.cards.find(c => c.deck === id).area;
  const trips = part('What trips you up', worst.length > 1 && worst[0].of >= 10 && `Most misses: ${d.setName(worst[0].key)[0]}.`,
    cards.length ? h('div', { className: 'pair' },
      worst.length > 0 && h('div', {}, h('h3', {}, 'Sets you miss most'), h('ul', { className: 'plain' }, worst.map(m => { const [name, area] = d.setName(m.key), l = look.get(areaOf(m.key)); return h('li', { className: 'set' }, sticker(l), h('div', {}, h('p', { className: 'ends' }, h('span', {}, h('strong', {}, name), area && `, ${area}`), h('strong', {}, `${N.share(m.missed, m.of)}%`)), meter(N.share(m.missed, m.of), up(missedText(m)), l.colour), h('p', { className: 'small' }, missedText(m)))); }))),
      h('div', {}, h('h3', {}, 'Cards you miss most'), h('ul', { className: 'plain' }, cards.map(m => { const [name, area] = d.setName(m.card.deck); return h('li', {}, h('a', { className: 'missed', href: cardLink(m.key) }, sticker(look.get(m.card.area)), h('span', {}, h('strong', { className: 'clip' }, m.card.name), h('span', { className: 'small' }, [area, name].filter(Boolean).join(', ')), h('span', { className: 'marksline' }, dots(m.last), h('span', { className: 'small' }, missedText(m)))))); })), practiceAll(cards, 'progress')))
      : h('p', {}, `Nothing missed in ${spanText(d.days)}.`),
    h('p', { className: 'note' }, 'A card counts once a day, by your first answer.'));
  const games = ways.length > 0 && part('How you do each way', null, h('ul', { className: 'plain' }, ways.map(w => h('li', { className: 'way' }, h('span', {}, w.way), h('div', { title: count(w.of, 'answer') }, meter(w.right, `${w.right}% right, ${count(w.of, 'answer')}`, 'bare')), h('strong', {}, `${w.right}%`)))), h('p', { className: 'note' }, 'How often you were right. Typing is harder than flipping a card, so compare each with itself over time.'));
  const top3 = grown.length && scale(grown, d), memory = grown.length > 0 && part('How long you remember', 'How long a typical card lasts in each area, all on the same scale. New cards pull it down at first.',
    h('div', { className: 'curves' }, grown.map(a => h('a', { href: '#/area/' + a.id, className: a.look.colour }, h('span', { className: 'ends' }, sticker(a.look), h('strong', {}, a.name), h('span', {}, N.time(a.lasts))), curve(a.cards.map(c => c.memory), d, top3, a.name)))));
  return wrap('', top, trips, games, memory, study(d, goal));
}

export async function areaScreen(id) {
  const d = await load(), a = d.areas.find(x => x.id === id); if (!a) return wrap('near', back('/progress', 'Your bush'), h('p', {}, 'That area is not here. It may have been deleted.'));
  const right = N.rightShare(a.cards.map(c => c.log), d.from), memories = a.cards.map(c => c.memory), before = N.lasting(memories, d.start), cards = misses(a.cards, d, 5), sets = d.decks.map(k => ({ id: k.id, cards: a.cards.filter(c => c.deck === k.id) })).filter(s => s.cards.length).map(s => ({ ...s, lasts: N.lasting(s.cards.map(c => c.memory), d.day) })).sort((x, y) => (y.lasts || 0) - (x.lasts || 0));
  const change = a.lasts == null ? null : before == null ? `You started this in ${spanText(d.days)}.` : N.time(before) === N.time(a.lasts) ? 'About the same as before.' : `${a.lasts > before ? 'Up' : 'Down'} from ${N.time(before)}.`;
  return wrap('near', back('/progress', 'Your bush'), h('div', { className: 'name' }, sticker(a.look), h('h1', {}, a.name)), ranges(d),
    h('div', { className: 'pair' }, h('div', {}, facts([a.lasts != null && [N.time(a.lasts), 'memory lasts'], right != null && [`${right}%`, 'right, ' + (d.days ? `${d.days} days` : 'all time')], [String(a.total), a.total === 1 ? 'card' : 'cards']]),
      a.lasts != null && part('How long you remember it', d.days ? change : null, h('div', { className: a.look.colour }, curve(memories, d, scale([a], d), a.name, true)))),
      h('div', {}, sets.length > 0 && part('Its sets', null, h('ul', { className: 'plain' }, sets.map(s => { const r = N.rightShare(s.cards.map(c => c.log), d.from); return h('li', {}, h('a', { className: 'missed', href: '#/deck/' + s.id }, s.lasts != null && berry(N.stageOf(s.lasts)), h('span', {}, h('strong', {}, d.setName(s.id)[0]), h('span', { className: 'small' }, `${count(s.cards.length, 'card')} studied` + (s.lasts != null ? `, lasts ${N.time(s.lasts)}` : ''))), r != null && h('strong', {}, `${r}%`, h('span', { className: 'small' }, 'right')))); }))),
        part('Cards you miss most', cards.length ? 'Tap one to see why.' : null, cards.length ? [h('ul', { className: 'plain' }, cards.map(m => h('li', {}, h('a', { className: 'missed', href: cardLink(m.key) }, h('strong', { className: 'clip' }, m.card.name), h('span', { className: 'small' }, missedText(m)), h('span', { 'aria-hidden': 'true' }, '›'))))), practiceAll(cards, 'area/' + id)] : h('p', {}, `Nothing missed in ${spanText(d.days)}.`)))));
}

export async function cardScreen(id) {
  const d = await load(), c = d.cards.find(x => x.id === id); if (!c) return wrap('near', back('/progress', 'Your bush'), h('p', {}, 'That card is not here. It may have been deleted, or not studied yet.'));
  const area = d.areas.find(a => a.id === c.area), state = stateOf(c.log), due = state && dueWith(rulesFor(d.byId.get(c.deck)).exam, c.id, state, d.day), wait = due && daysBetween(d.day, due), all = N.results(c.log), missed = all.filter(Boolean).length, mixed = N.mixUps(c.log).slice(0, 4), list = N.answers(c.log), rows = h('ol', { className: 'plain log' }); let at = 0;
  const more = button('Show more', () => add()), add = () => { rows.append(...list.slice(at, at += 12).map(r => h('li', {}, mark(r.missed), h('span', {}, h('strong', {}, r.missed ? 'Missed' : 'Right'), ` in ${r.way}`, r.said && h('span', { className: 'small' }, `You wrote \u201c${r.said}\u201d`)), h('span', { className: 'small' }, r.day === d.day ? 'Today' : short(r.day))))); more.hidden = at >= list.length; }; add();
  return wrap('near', back('/area/' + area.id, area.name), h('div', { className: 'pair' }, h('div', {}, h('div', { className: 'face2' }, side(c, 'front', c.name), side(c, 'back', answerOf(c))),
    facts([wait != null && [wait > 0 ? N.time(wait) : 'Today', wait > 0 ? 'until it comes back' : 'it comes back'], [`${missed} of ${all.length}`, 'missed'], state && [N.time(state.s), 'memory lasts']]),
    h('div', { className: 'two' }, button('Edit card', () => go('/item/' + c.item.id)), button('Practice it', () => practice([id], 'card/' + encodeURIComponent(id)), true))),
  h('div', {}, mixed.length > 0 && part('What you mix it up with', null, h('ul', { className: 'plain words' }, mixed.map(([t, n]) => h('li', {}, h('strong', {}, t), `, ${n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times'}`)))), N.onlyBySight(c.log) && h('p', {}, 'You know it when you see it, and miss it when you have to write it.'), part('Every answer', null, rows, more))));
}
