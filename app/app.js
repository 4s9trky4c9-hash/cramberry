// Chooses the screen for the current address and draws it.
import { $, h, toast, clearToast, leave } from './ui.js';
import { settingsScreen, refreshSync } from './sync-screen.js';
import { studyScreen, practiceScreen } from './study.js';
import { progressScreen, areaScreen, cardScreen } from './progress.js';
import { playScreen, matchScreen } from './play.js';
import { todayScreen, mixScreen } from './mix.js';
import { library, deckScreen, deckForm, moveScreen, toFinish } from './decks.js';
import { takeOver, setUp } from './install.js';
import { trashScreen } from './trash.js';
import { start as startSync, auto } from './sync.js';
import { quickAdd, editor } from './editor.js';
import { addCards } from './add.js';
import { importScreen } from './import.js';

const SCREENS = {
  '': todayScreen, mix: mixScreen, study: studyScreen, practice: practiceScreen, progress: progressScreen, area: areaScreen, card: cardScreen, play: playScreen, match: matchScreen, library, deck: deckScreen, 'area-new': bring => deckForm(null, { kind: 'area', bring }), 'folder-new': parent => deckForm(null, { kind: 'folder', parent }), 'deck-new': parent => deckForm(null, { parent }), 'deck-edit': id => deckForm(id), move: moveScreen, finish: toFinish, trash: () => trashScreen(render),
  quick: quickAdd, add: addCards, import: importScreen, item: editor, settings: () => settingsScreen(render)
};
const FULL = ['study', 'practice', 'match']; // these fill the screen
const icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); for (const [k, v] of [['viewBox', '0 0 24 24'], ['aria-hidden', 'true']]) s.setAttribute(k, v); p.setAttribute('d', d); s.append(p); return s; };
const link = (to, label, d, cls) => h('a', { href: '#' + to, className: cls || '', 'aria-label': label }, icon(d), !cls && label);

const address = () => location.hash.replace(/^#\/?/, '');
let turn = 0, shown = null;
async function render() {
  const mine = ++turn, here = address(), [name, id] = here.split('/');
  const kids = await (SCREENS[name] || todayScreen)(id && decodeURIComponent(id));
  if (mine !== turn) return;
  document.body.classList.toggle('studying', FULL.includes(name)); document.body.classList.toggle('editing', name === 'add' || name === 'item');
  $('main').replaceChildren(...kids.filter(Boolean)); $('main').dataset.screen = here;
  for (const a of $('nav').children) { const on = a.hash === '#/' + ({ '': '', mix: '', play: '', settings: '', quick: 'quick', progress: 'progress', area: 'progress', card: 'progress' }[name] ?? 'library'); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (shown != null && FULL.includes(shown.split('/')[0]) && !FULL.includes(name)) auto(); // a review or game just ended
  if (shown !== here || leave.fresh) { scrollTo(0, 0); $('main').querySelector('[data-first]')?.focus(); }
  shown = here; leave.fresh = false;
}
// After a background sync: show what arrived, unless that would disturb something.
function synced(out) {
  const name = address().split('/')[0], busy = leave.dirty?.() || document.querySelector('main details[open], .plus[aria-expanded=true]') || $('toast').querySelector('button') || document.querySelector('input[type=range]:active');
  if (name === 'settings') refreshSync().catch(e => console.error(e));
  else if (out?.received && !busy && ['', 'mix', 'library', 'deck', 'move', 'finish', 'trash', 'progress', 'area', 'card', 'play'].includes(name)) draw();
}
const draw = () => render().catch(e => { console.error(e); toast(e.message || 'Something went wrong'); });
function start() {
  $('nav').append(link('/', 'Today', 'M3 11l9-7 9 7v9H3z'), link('/progress', 'Bush', 'M12 21.5V13M4.3 12a5.2 5.2 0 0 1 2.5-7.7 6 6 0 0 1 10.4 0 5.2 5.2 0 0 1 2.5 7.7 4.3 4.3 0 0 1-4.3 2.6H8.6A4.3 4.3 0 0 1 4.3 12z'), link('/library', 'Library', 'M3 4h18v16H3z M3 9h18'), link('/quick', 'Quick add', 'M12 5v14M5 12h14', 'add'));
  addEventListener('hashchange', () => {
    if (leave.dirty?.()) {
      if (address() === shown) return;
      if (!confirm('Leave without saving what you typed?')) { history.replaceState(null, '', '#/' + shown); return; }
    }
    leave.drop?.(); leave.dirty = leave.drop = null; clearToast(); draw();
  });
  addEventListener('beforeunload', e => { if (leave.dirty?.()) e.preventDefault(); });
  draw();
  setUp().catch(e => console.error(e));
  startSync(synced).catch(e => console.error(e));
}
// Without this app's own bar, the page around this script is the Stage 1 test page.
if ($('nav')) start(); else takeOver();
