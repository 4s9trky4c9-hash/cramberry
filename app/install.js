// Installing, working offline, and moving to a new version.
import * as S from './store.js';
import { $, h, button, act, leave } from './ui.js';

const register = () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
export const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export const version = async () => (await window.caches?.keys() || []).find(k => k.startsWith('app-cramberry-'))?.slice(14) || null;

// The Stage 1 test page keeps its own offline copy and, in a browser that has opened it, answers for every
// address below it, this app's too. Its page then loads this script. Once this app's own offline copy is
// in place, that one answers here instead, so loading again opens the app. The test page is not changed.
export async function takeOver() {
  const say = m => $('main')?.replaceChildren(m);
  say('Opening Cramberry…');
  try {
    const tries = Number(sessionStorage.takeOver || 0); if (tries >= 3) throw new Error('tried ' + tries + ' times');
    sessionStorage.takeOver = tries + 1;
    const reg = await register(), w = reg.installing || reg.waiting || reg.active;
    if (w.state !== 'activated') await new Promise((ok, no) => w.addEventListener('statechange', () => { if (w.state === 'activated') ok(); else if (w.state === 'redundant') no(new Error('could not save the app')); }));
    location.reload();
  } catch (e) { console.error(e); sessionStorage.removeItem('takeOver'); say('Cramberry could not open. Check the internet connection, then open this page again.'); }
}

const notice = (...kids) => { const box = h('div', { className: 'banner' }, ...kids); $('notice').append(box); return box; };
export async function setUp() {
  sessionStorage.removeItem('takeOver');
  if (navigator.storage?.persist && !await navigator.storage.persisted()) await navigator.storage.persist(); // ask the browser not to clear the cards
  if (!installed() && !await S.local.get('hideInstall')) {
    const how = /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'In Safari, tap Share, then "Add to Home Screen". Then open it from there.'
      : /Mac/.test(navigator.userAgent) ? 'Safari: File menu, "Add to Dock". Chrome: the install icon in the address bar. Then open it from there.' : 'Edge or Chrome: the install icon in the address bar.';
    const box = notice(h('strong', {}, 'Install Cramberry first if you can'), h('p', {}, how), h('p', { className: 'dim' }, 'You can add cards here too, but the installed app may keep its own set. Sync brings the two together.'),
      button('Hide this', async () => { await S.local.set('hideInstall', true); box.remove(); }));
  }
  if (!('serviceWorker' in navigator)) return;
  let had = !!navigator.serviceWorker.controller, told = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const w = navigator.serviceWorker.controller, go = () => { if (w.state === 'activated' && !leave.dirty?.()) location.reload(); };
    if (!had) { had = true; return; }
    // Safari's engine can stop a new version for good if the page reloads before it has fully started.
    if (w.state === 'activated') go(); else w.addEventListener('statechange', go);
  });
  const reg = await register();
  const offer = () => {
    if (!reg.waiting || !navigator.serviceWorker.controller || told) return;
    told = true;
    notice(h('strong', {}, 'A new version is ready'), h('p', {}, 'Your cards are not affected.'), h('button', { type: 'button', onclick: act(() => {
      if (leave.dirty?.()) throw new Error('Save what you are typing first'); reg.waiting?.postMessage('update');
    }) }, 'Update now'));
  };
  offer(); reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', offer); });
  // An installed app can stay open for days, so look again when it comes back to the front.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
}
