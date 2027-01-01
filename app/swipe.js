// Lets a finger push a card aside. Touch only: a mouse or trackpad never moves it. Scrolling stays with the browser (touch-action in app.css).
import { h, toast } from './ui.js';

const EDGE = 24;      // a swipe from the very edge of the screen belongs to the phone: on an iPhone it goes back
const START = 10;     // how far before it is clear which way the finger is going
const FLICK = 0.5;    // pixels per millisecond
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// words: what left and right mean, or null while the card can only spring back.
// answer(right, gone) saves it, and says whether it did. gone: settles when the card has left the screen.
export function swipeable(card, words, answer) {
  const tags = words && words.map((w, i) => h('span', { className: 'tag ' + (i ? 'yes' : 'no'), 'aria-hidden': 'true' }, w)); if (tags) card.append(...tags);
  let d = null, sent = false, moved = -1e9;
  const place = (x, slow) => {
    card.style.transition = slow && !calm() ? 'transform .18s ease-out' : 'none';
    card.style.transform = x ? `translateX(${x}px)` + (calm() ? '' : ` rotate(${Math.max(-8, Math.min(8, x / 40))}deg)`) : '';
  };
  const show = x => tags?.forEach((t, i) => { t.style.opacity = (i ? x : -x) > 0 ? Math.min(1, Math.abs(x) / d.far) : 0; });
  const back = () => { place(0, true); tags?.forEach(t => { t.style.opacity = 0; }); };
  const stop = () => { if (!d) return; const was = d; d = null; removeEventListener('pointerdown', other, true); if (was.on) back(); };
  const other = e => { if (d && e.pointerId !== d.id) stop(); }; // a second finger, anywhere
  card.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !e.isPrimary || d || sent || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
    d = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, far: Math.min(120, card.offsetWidth * 0.3), path: [] };
    addEventListener('pointerdown', other, true);
  });
  card.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const x = e.clientX - d.x, y = e.clientY - d.y;
    if (!d.on) {
      if (Math.max(Math.abs(x), Math.abs(y)) < START) return;
      if (Math.abs(x) <= Math.abs(y)) return stop();
      d.on = true; const top = card.getBoundingClientRect().top; for (const t of tags || []) t.style.top = Math.max(0, 80 - top) + 16 + 'px'; // in sight on a long card too
    }
    moved = performance.now(); d.path = [...d.path.filter(p => moved - p[1] < 100), [x, moved]];
    place(words ? x : x / 4); show(x);
  });
  card.addEventListener('pointercancel', e => { if (e.pointerId === d?.id) stop(); });
  card.addEventListener('pointerup', async e => {
    if (!d || e.pointerId !== d.id) return;
    const now = performance.now(), x = e.clientX - d.x, late = d.path.filter(p => now - p[1] < 100), from = late[0], side = Math.sign(x);
    const speed = from && now > from[1] ? (x - from[0]) / (now - from[1]) * side : 0;
    // A finger that is already on its way back means no.
    const counts = words && d.on && speed > -FLICK && (Math.abs(x) >= d.far || (Math.abs(x) >= 40 && speed >= FLICK)); if (d.on) moved = now;
    if (!counts) return stop();
    d = null; sent = true; removeEventListener('pointerdown', other, true);
    place(side * (innerWidth + 60), true); tags.forEach((t, i) => { t.style.opacity = (i ? 1 : -1) === side ? 1 : 0; });
    let ok = false;
    try { ok = await answer(side > 0, new Promise(r => setTimeout(r, calm() ? 0 : 180))); } catch (err) { console.error(err); toast(err.message || 'Something went wrong'); }
    if (!ok) { sent = false; back(); }
  });
  // The end of a drag must not count as a tap as well.
  card.addEventListener('click', e => { if (performance.now() - moved < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
  return card;
}
