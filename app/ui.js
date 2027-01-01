// Small helpers shared by all screens.
export const $ = id => document.getElementById(id);
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) if (v != null) { if (k in e) e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.flat(Infinity).filter(k => k != null && k !== false)); // text only, never HTML
  return e;
}
let toastTimer, toastFor;
export function toast(message, undo, ms = undo ? 12000 : 6000) {
  $('toast').replaceChildren(message, ...(undo ? [button('Undo', undo)] : []));
  toastFor = location.hash; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').replaceChildren(), ms);
}
// A message belongs to the screen it was shown for, and goes away with it.
export const clearToast = () => { if (toastFor !== location.hash) $('toast').replaceChildren(); };
// Runs an action, blocks double taps, and shows any error in plain words.
export const act = fn => async ev => {
  const b = ev.currentTarget, isButton = b instanceof HTMLButtonElement;
  $('toast').replaceChildren();
  if (isButton) b.disabled = true;
  try { await fn(ev); } catch (e) { console.error(e); toast(e.message || 'Something went wrong'); }
  finally { if (isButton) b.disabled = false; }
};
export const button = (label, fn, main) => h('button', { type: 'button', className: main ? 'main' : '', onclick: act(fn) }, label);
export const section = (title, ...kids) => h('section', {}, title && h('h2', {}, title), ...kids);
export const rows = pairs => h('dl', {}, pairs.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]));
export const count = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const field = (label, control) => h('label', {}, label, control);
// A text box as tall as what is in it: an unseen copy of the words, underneath, sets the height.
export function grow(area) {
  const box = h('span', { className: 'grow' }, area), copy = () => box.setAttribute('data-copy', area.value + ' ');
  area.addEventListener('input', copy); copy(); return box;
}
// Pick one of a few. onpick is called with the value.
export function pills(label, options, value, onpick) {
  const box = h('div', { className: 'pills', role: 'group', 'aria-label': label }, options.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: e => {
    for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    onpick(v);
  } }, t)));
  return box;
}

// Screens are addresses after "#", so the back button and back swipe work.
export const go = path => { leave.fresh = true; if (location.hash === '#' + path) dispatchEvent(new Event('hashchange')); else location.hash = path; };
// A screen with unsaved typing sets this to a function that says so.
// "drop" runs when the owner leaves without saving.
// "fresh" asks the next screen to put the cursor in its first box.
export const leave = { dirty: null, drop: null, fresh: false };
