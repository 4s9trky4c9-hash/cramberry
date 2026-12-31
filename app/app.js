// Chooses the screen for the current address and draws it.
import { $, h, toast, leave } from './ui.js';
import { syncScreen } from './sync-screen.js';
import { library, deckScreen, deckForm, toFinish } from './decks.js';
import { quickAdd, editor } from './editor.js';

const SCREENS = {
  '': library, deck: deckScreen, 'deck-new': deckForm, 'deck-edit': deckForm, finish: toFinish,
  quick: quickAdd, add: deck => editor({ deck }), item: id => editor({ id }), sync: () => syncScreen(render)
};
const icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); for (const [k, v] of [['viewBox', '0 0 24 24'], ['aria-hidden', 'true']]) s.setAttribute(k, v); p.setAttribute('d', d); s.append(p); return s; };
const link = (to, label, d, cls) => h('a', { href: '#' + to, className: cls || '', 'aria-label': label }, icon(d), !cls && label);
$('nav').append(link('/', 'Library', 'M3 4h18v16H3z M3 9h18'), link('/quick', 'Quick add', 'M12 5v14M5 12h14', 'add'), link('/sync', 'Sync', 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5'));

const address = () => location.hash.replace(/^#\/?/, '');
let turn = 0, shown = null;
async function render() {
  const mine = ++turn, here = address(), [name, id] = here.split('/');
  const kids = await (SCREENS[name] || library)(id && decodeURIComponent(id));
  if (mine !== turn) return;
  $('main').replaceChildren(...kids.filter(Boolean)); $('main').dataset.screen = here;
  for (const a of $('nav').children) { const on = a.hash === '#/' + (['quick', 'sync'].includes(name) ? name : ''); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (shown !== here || leave.fresh) { scrollTo(0, 0); $('main').querySelector('[data-first]')?.focus(); }
  shown = here; leave.fresh = false;
}
const draw = () => render().catch(e => { console.error(e); toast(e.message || 'Something went wrong'); });
addEventListener('hashchange', () => {
  if (leave.dirty?.()) {
    if (address() === shown) return;
    if (!confirm('Leave without saving what you typed?')) { history.replaceState(null, '', '#/' + shown); return; }
  }
  leave.dirty = null; draw();
});
addEventListener('beforeunload', e => { if (leave.dirty?.()) e.preventDefault(); });
draw();
