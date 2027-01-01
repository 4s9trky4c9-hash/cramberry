// The Today screen: the daily mix, its balance between areas, and what is left out of it.
// An area is a deck at the top of the library. Its sets are the decks in it that hold cards, itself included.
import * as S from './store.js';
import { studyDay } from './format.js';
import { addDays } from './schedule.js';
import { cardsOf } from './cards.js';
import { minutes, together } from './plan.js';
import { warning } from './sync.js';
import { today, held, ownBalance, wayPicker, examsTogether, longDay } from './study.js';
import { allDecks, finishTile, unfinishedCount, summary, layoutOf, back } from './decks.js';
import { looks, sticker, drawing } from './look.js';
import { h, act, button, count, go } from './ui.js';

export const GOAL = 10; // minutes a day, until the owner picks another number in Settings
export const goalOf = async () => (await S.find('settings', 'main'))?.goalMinutes ?? GOAL;

// Everything both screens show. areas: [{ id, name, look, sets: [{ id, name, out }], n, auto, reviews, most, done }]
async function load() {
  const [t, decks] = await Promise.all([today(), allDecks()]), filled = new Set(t.items.filter(i => cardsOf(i, layoutOf(i, t.layouts)).length).map(i => i.deck));
  const tops = decks.filter(d => !d.up), look = looks(tops), none = { n: 0, auto: 0, reviews: 0, most: 0, done: 0 };
  const areas = tops.map(top => ({ id: top.id, name: top.name, look: look.get(top.id), ...(t.areas.get(top.id) || none),
    sets: decks.filter(d => t.areaOf(d.id) === top.id && filled.has(d.id)).map(d => ({ id: d.id, name: d.id === top.id ? d.name : d.path.slice(top.name.length + 3), out: t.out.has(d.id) })) })).filter(a => a.sets.length);
  const items = new Map(t.items.map(i => [i.id, i])), singles = t.cardsOut.map(id => ({ id, item: items.get(id.split('/')[0]) })).filter(c => c.item);
  return { t, decks, areas, singles };
}
const setsIn = a => { const n = a.sets.filter(s => !s.out).length; return !n ? 'Left out' : n === a.sets.length ? 'All in' : `${n} of ${a.sets.length} in`; };
const outNote = areas => { const n = areas.flatMap(a => a.sets).filter(s => s.out).length; return n ? `${count(n, 'set')} left out until you put ${n === 1 ? 'it' : 'them'} back. Cards due there will wait.` : ''; };

// One button for each set. Pressed means it is in the mix.
const chips = (a, redraw) => h('div', { className: 'chips ' + a.look.colour, role: 'group', 'aria-label': `Sets in ${a.name}` }, a.sets.map(s => h('button', { type: 'button', 'aria-pressed': String(!s.out), 'data-key': 'set ' + s.id,
  onclick: act(async () => { await S.save([{ type: 'deck', ref: s.id, set: { mixOut: !s.out } }]); await redraw('set ' + s.id); }) }, !s.out && drawing('0 0 20 20', [['M3 11l5 5L17 4']]), h('span', {}, s.name))));

// Which card of an entry it is, for the list of single cards.
function cardName({ id, item }) {
  const part = id.split('/')[1], blank = item.fields?.passage?.parts?.find(p => p.blank === part);
  return summary(item) + (blank ? ` (blank: ${blank.text.trim()})` : part === 'backward' ? ' (reverse)' : '');
}
const singlesList = ({ singles, areas, t }, redraw, hint) => (singles.length > 0 || hint) && h('section', { className: 'singles' }, h('h2', {}, 'Single cards left out'),
  singles.map(c => h('div', { className: 'single' }, sticker(areas.find(a => a.id === t.areaOf(c.item.deck))?.look || { colour: 'yellow', doodle: 'star' }), h('span', { className: 'clip' }, cardName(c)),
    button('Put back', async () => { await S.save([{ type: 'card', ref: c.id, set: { mixOut: false } }]); await redraw(); }))),
  hint && h('p', { className: 'dim' }, `${singles.length ? '' : 'None. '}To leave a card out, tap ⋯ while you review the mix.`));

// A box that can draw itself again after a change, with the keyboard focus back where it was.
async function living(draw) {
  const box = h('div', {}); let turn = 0;
  const redraw = async key => { const mine = ++turn, kids = await draw(redraw); if (mine !== turn) return; box.replaceChildren(...kids.flat(Infinity).filter(Boolean)); if (key) box.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus(); };
  await redraw(); return box;
}

// Seven dots for the last seven study days, and how far today is towards the goal.
function habit(t, goal) {
  const log = [...t.progress.values()].flat(), days = new Set(log.map(r => r[3])), week = Array.from({ length: 7 }, (_, i) => days.has(addDays(t.day, i - 6))), on = week.filter(Boolean).length;
  const spent = Math.round(log.filter(r => r[3] === t.day).reduce((n, r) => n + Math.min(r[6] || 0, 60000), 0) / 60000);
  return h('div', { className: 'habit' }, goal > 0 && [h('p', {}, h('span', {}, `Goal: ${count(goal, 'minute')} a day`), h('span', {}, spent >= goal ? `${spent} done ✓` : `${spent} done`)), h('progress', { max: goal, value: Math.min(spent, goal), 'aria-label': 'Minutes studied today' })],
    h('p', {}, h('span', { className: 'dots', 'aria-hidden': 'true' }, week.map(d => h('i', { className: d ? 'on' : '' }))), h('span', {}, `${on} of the last 7 days`)));
}

export async function todayScreen() {
  const [unsynced, way, goal] = await Promise.all([warning(), wayPicker(), goalOf()]);
  const head = h('div', { className: 'head' }, h('img', { src: 'icons/berry.svg', alt: '', className: 'berry' }), h('div', {}, h('p', { className: 'dim' }, new Date(studyDay() + 'T12:00').toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })), h('h1', {}, 'Today\u2019s mix')), h('button', { type: 'button', className: 'gear', 'aria-label': 'Settings', onclick: () => go('/settings') }, drawing('0 0 24 24', [['M4 7h9M19 7h1M4 17h1M11 17h9'], ['M19 7a3 3 0 1 0-6 0 3 3 0 1 0 6 0M11 17a3 3 0 1 0-6 0 3 3 0 1 0 6 0']])));
  const late = unsynced && h('p', { className: 'exam high warn' }, unsynced);
  const box = await living(async redraw => {
    const all = await load(), { t, decks, areas } = all;
    if (!areas.length) return [h('div', { className: 'one' }, head, late, !decks.length ? h('section', {}, h('p', {}, 'Make a study area to begin, for example "Spanish".'), button('New study area', () => go('/area-new'), true)) : h('section', {}, h('p', {}, 'No cards to study yet.'), button('Add a card', () => go('/quick'), true)), finishTile(unfinishedCount(t.items, t.layouts)))];

    // ---- The jar: one layer for each area, as high as its share ----
    const layers = areas.map(a => h('div', { className: 'layer ' + a.look.colour })), jar = h('div', { className: 'jar', role: 'img' }, h('div', { className: 'lid', 'aria-hidden': 'true' }), h('div', { className: 'glass', 'aria-hidden': 'true' }, layers));
    const sum = h('p', { className: 'sum', 'aria-live': 'polite' }), start = button('Start the mix', async () => { await saving; go('/study'); }, true), note = h('p', {}), why = h('div', {}, held(t)), totals = areas.map(() => h('span', {}));
    const reset = button('Reset', async () => { await saving; await S.local.del('balance'); await redraw('reset'); }); reset.dataset.key = 'reset'; reset.setAttribute('aria-label', 'Back to the app\u2019s balance');
    const extra = t.queue.length - areas.reduce((n, a) => n + a.n, 0); // cards whose deck has not arrived from sync yet
    const show = () => {
      const n = areas.reduce((k, a) => k + a.n, extra), wait = areas.reduce((k, a) => k + Math.max(0, a.reviews - a.n), 0), own = areas.some(a => a.n !== a.auto), mins = minutes(t.progress, n);
      areas.forEach((a, i) => { layers[i].style.flexGrow = a.n; layers[i].hidden = !a.n; layers[i].replaceChildren(a.n / n > .07 ? h('span', {}, `${a.name} ${a.n}`) : ''); totals[i].textContent = a.n || a.most ? count(a.n, 'card') : a.sets.every(s => s.out) ? '' : t.waiting.has(a.id) ? 'none in the mix' : a.done ? 'done' : 'nothing due'; });
      jar.setAttribute('aria-label', n ? 'Today\u2019s mix: ' + areas.filter(a => a.n).map(a => `${a.name} ${a.n}`).join(', ') : 'An empty jar');
      sum.textContent = n ? `${count(n, 'card')}, about ${count(mins, 'minute')}` : areas.every(a => a.sets.every(s => s.out)) ? 'Every set is left out.' : t.waiting.size ? 'Nothing left in the mix today. Cards you left out of it are due.' : t.progress.size ? 'Nothing left to review today.' : 'No cards for today.';
      start.hidden = way.hidden = !n; reset.hidden = !own;
      note.replaceChildren([own ? 'Your own balance, for today.' : 'This is the app\u2019s balance.', wait > 0 && `${count(wait, 'due card')} will wait.`, outNote(areas)].filter(Boolean).join(' '));
    };

    // ---- The sliders ----
    // Kept as a total for the whole day, so cards already finished today are not given again.
    let saving = Promise.resolve();
    const keep = a => { saving = saving.then(async () => { const want = { ...await ownBalance() }; if (a.n === a.auto) delete want[a.id]; else want[a.id] = a.n + a.done; await S.local.set('balance', { day: studyDay(), want }); why.replaceChildren(...[held(await today())].filter(Boolean)); }).catch(e => console.error(e)); return saving; };
    const rows = areas.map((a, i) => {
      const most = Math.max(a.n, Math.min(a.most, Math.max(2 * a.auto, a.auto + 10))), id = 'area-' + i, slider = h('input', { type: 'range', id, min: 0, max: Math.max(1, most), step: 1, className: a.look.colour, disabled: !most, 'aria-valuetext': count(a.n, 'card') });
      slider.value = a.n; slider.oninput = () => { a.n = Number(slider.value); slider.setAttribute('aria-valuetext', count(a.n, 'card')); show(); }; slider.onchange = () => keep(a);
      return h('div', { className: 'area' }, sticker(a.look), h('div', {}, h('div', { className: 'line' }, h('label', { htmlFor: id }, a.name), totals[i], h('a', { className: 'sets', href: '#/mix', 'aria-label': `Choose sets in ${a.name}: ${setsIn(a)}` }, setsIn(a), h('span', { 'aria-hidden': 'true' }, '›'))), slider, chips(a, redraw)));
    });
    show();
    const grouped = new Set(together(t.exams).flatMap(g => g.decks)), exam = d => t.exams.get(d.id);
    return [h('div', { className: 'mix' }, head,
      h('div', { className: 'pour' }, late, jar, sum, start, way, why, h('a', { className: 'toplay', href: '#/play' }, 'Play a game', h('span', { 'aria-hidden': 'true' }, '›')),
        examsTogether(t.exams, new Map(decks.map(d => [d.id, d.path]))),
        decks.filter(d => !grouped.has(d.id) && exam(d)?.left > exam(d)?.room && exam(d).perDay > exam(d).limit).map(d => h('p', { className: 'dim' }, `${d.path}: up to ${count(exam(d).perDay, 'new card')} a day, for the exam on ${longDay(d.examDate)}.`)),
        decks.filter(d => t.out.has(d.id) && d.examDate > t.day).map(d => h('p', { className: 'warn' }, `${d.path} is left out, and its exam is on ${longDay(d.examDate)}.`))),
      h('div', { className: 'side' }, h('h2', {}, 'A little more, a little less'), rows, h('div', { className: 'line' }, note, reset), h('div', { className: 'inline' }, singlesList(all, redraw)), habit(t, goal), finishTile(unfinishedCount(t.items, t.layouts))))];
  });
  box.className = 'wide'; return [box];
}

// Choosing what goes in, on a phone. A wide screen has the same buttons under each slider.
export async function mixScreen() {
  const box = await living(async redraw => {
    const all = await load(), { areas } = all, sets = areas.flatMap(a => a.sets);
    return [back('/', 'Today\u2019s mix'), h('h1', {}, 'What\u2019s in the mix'), h('p', {}, sets.length ? `${sets.filter(s => !s.out).length} of ${count(sets.length, 'set')} ${sets.length === 1 ? 'is' : 'are'} in. Tap one to leave it out or put it back.` : 'No cards to study yet.'),
      areas.map(a => h('div', { className: 'area' }, sticker(a.look), h('div', {}, h('div', { className: 'line' }, h('h2', {}, a.name), h('span', {}, setsIn(a))), chips(a, redraw)))),
      h('p', {}, outNote(areas)), singlesList(all, redraw, true), button('Done', () => go('/'), true)];
  });
  box.className = 'one pick'; return [box];
}
