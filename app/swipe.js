// Lets a finger push a card aside. Touch only: a mouse or trackpad never moves it.
// A thumb moves in a slant or an arc, and a browser likes to take that for a scroll, which would end the swipe. So when the
// whole card fits on the screen nothing scrolls at all, and on a taller one a slant counts as sideways and the scroll is called off.
import { h, toast } from './ui.js';

const EDGE = 24;      // a swipe from the very edge of the screen belongs to the phone: on an iPhone it goes back
const START = 6;      // how far before it is clear which way the finger is going: sooner than a phone starts to scroll
const SLANT = 0.6;    // sideways enough, next to up or down: up to about 60 degrees
const FLICK = 0.5;    // pixels per millisecond
const REST = 600;     // ms. At the end of a tall card, up is free once the scrolling has settled, so that one flick too many is no answer
const HOME = 40;      // the bottom edge belongs to the phone too
let scrolled = -1e9; addEventListener('scroll', () => { scrolled = performance.now(); }, { passive: true });
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// words: what each way means: { left, right, up }. Without "up" only the other two count, and without words the card can only spring back.
// answer(way, gone) saves it, and says whether it did. gone: settles when the card has left the screen.
export function swipeable(card, words, answer) {
  const tags = Object.entries(words || {}).map(([way, w]) => h('span', { className: 'tag ' + way, 'aria-hidden': 'true' }, w)); card.append(...tags);
  let d = null, sent = false, moved = -1e9;
  const fits = () => document.scrollingElement.scrollHeight <= innerHeight + 1;
  // The browser asks for this before the finger lands. Pictures and turning the phone change it.
  const watch = new ResizeObserver(() => { if (card.isConnected) card.classList.toggle('still', fits()); else watch.disconnect(); }); watch.observe(card);
  const atEnd = () => scrollY + innerHeight >= document.scrollingElement.scrollHeight - 2 && performance.now() - scrolled > REST;
  // Which way a movement points. Sideways has the wider share, because a thumb slants. It is judged again all the way, so a
  // right swipe that begins with a little arc upwards is still a right swipe.
  const way = (x, y) => Math.abs(x) >= Math.abs(y) * SLANT ? (x < 0 ? 'left' : 'right') : y < 0 && d.up ? 'up' : null;
  // How far up the card is shown: nothing while the finger points sideways, and then more and more, without a jump.
  const lift = (x, y) => d.up && y < 0 ? Math.min(0, y + Math.abs(x) / SLANT) : 0;
  const place = (x, slow, y = 0) => {
    card.style.transition = slow && !calm() ? 'transform .18s ease-out' : 'none';
    card.style.transform = x || y ? `translateX(${x}px)` + (y ? ` translateY(${y}px)` : '') + (calm() ? '' : ` rotate(${Math.max(-8, Math.min(8, x / 40))}deg)`) : '';
  };
  const only = (to, much) => tags.forEach(t => { t.style.opacity = t.classList.contains(to) ? much : 0; });
  const back = () => { place(0, true); only(null); };
  const stop = () => { if (!d) return; const was = d; d = null; removeEventListener('pointerdown', other, true); if (was.on) back(); };
  const other = e => { if (d && e.pointerId !== d.id) stop(); }; // a second finger, anywhere
  card.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !e.isPrimary || d || sent || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
    d = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, still: fits(), up: !!words?.up && (fits() || atEnd()) && e.clientY < innerHeight - HOME, far: Math.min(120, card.offsetWidth * 0.3), path: [] };
    addEventListener('pointerdown', other, true);
  });
  card.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const x = e.clientX - d.x, y = e.clientY - d.y;
    if (!d.on) {
      if (Math.max(Math.abs(x), Math.abs(y)) < START) return;
      // Up or down so far. With nothing to scroll it can still turn into a swipe.
      const to = way(x, y); if (!to) return d.still ? undefined : stop();
      if (to !== 'up' && Math.abs(x) < START) return;
      d.on = true; d.top = card.getBoundingClientRect().top; for (const t of tags) t.style.top = Math.max(0, 80 - d.top) + 16 + 'px'; // in sight on a long card too
    }
    moved = performance.now(); d.path = [...d.path.filter(p => moved - p[1] < 100), [x, moved, y]];
    const to = way(x, y), high = lift(x, y); place(words ? x : x / 4, false, high);
    const tag = d.up && tags.find(t => t.classList.contains('up')); if (tag) tag.style.top = Math.max(16, 80 - d.top - high) + 'px'; // stays in sight as the card goes up
    only(to, Math.min(1, (to === 'up' ? -high : Math.abs(x)) / d.far));
  });
  // Calls off the scroll that the browser would begin.
  card.addEventListener('touchmove', e => { if (e.cancelable && e.touches.length === 1 && (sent || d && (d.still || d.on))) e.preventDefault(); }, { passive: false });
  card.addEventListener('pointercancel', e => { if (e.pointerId === d?.id) stop(); });
  card.addEventListener('pointerup', async e => {
    if (!d || e.pointerId !== d.id) return;
    const now = performance.now(), x = e.clientX - d.x, y = e.clientY - d.y, to = way(x, y), up = to === 'up', far = up ? -y : Math.abs(x), late = d.path.filter(p => now - p[1] < 100), from = late[0];
    const speed = from && now > from[1] ? (up ? from[2] - y : (x - from[0]) * Math.sign(x)) / (now - from[1]) : 0;
    // A finger that is already on its way back means no.
    const counts = words && to && d.on && speed > -FLICK && (far >= d.far || (far >= 40 && speed >= FLICK)); if (d.on) moved = now;
    if (!counts) return stop();
    d = null; sent = true; removeEventListener('pointerdown', other, true);
    if (up) place(x, true, -innerHeight); else place(Math.sign(x) * (innerWidth + 60), true); only(to, 1);
    let ok = false;
    try { ok = await answer(to, new Promise(r => setTimeout(r, calm() ? 0 : 180))); } catch (err) { console.error(err); toast(err.message || 'Something went wrong'); }
    if (!ok) { sent = false; back(); }
  });
  // The end of a drag must not count as a tap as well.
  card.addEventListener('click', e => { if (performance.now() - moved < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
  return card;
}
