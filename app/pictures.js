// Pictures on cards: showing them, making big ones smaller, and the box to add one in "Edit card" and "Add cards".
// A picture not saved yet is { id, type, data }, with a name for the time being. It is stored together with its card.
import * as S from './store.js';
import { newId } from './cards.js';
import { h, act } from './ui.js';
import { drawing } from './look.js';

const LONGEST = 1200, HEAVY = 600 * 1024, MOST = 60 * 1024 * 1024; // the longest side in dots; bytes
const KINDS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']; // naming these makes an iPhone hand over its photos as JPEG

// ---- Showing ----
// The latest ones stay ready, so that turning a card does not make its picture blink.
const ready = new Map();
async function load(p) {
  const m = p.data ? p : await S.getMedia(p.id); if (!m || !m.type.startsWith('image/')) return null;
  const e = { url: URL.createObjectURL(new Blob([m.data], { type: m.type })) }; ready.set(p.id, e);
  if (ready.size > 60) { const [old, { url }] = ready.entries().next().value; ready.delete(old); setTimeout(() => URL.revokeObjectURL(url), 10000); }
  return e;
}
// p: the id of a stored picture, or one that is not saved yet.
export function picture(p, alt = 'Picture') {
  if (typeof p === 'string') p = { id: p };
  const img = h('img', { className: 'pic', alt, decoding: 'sync', draggable: false }), gone = () => img.replaceWith(h('span', { className: 'dim pic-gone' }, '(This picture is not on this device yet)'));
  const put = e => { if (!e) return gone(); if (e.w) { img.width = e.w; img.height = e.h; } img.onload = () => { e.w = img.naturalWidth; e.h = img.naturalHeight; }; img.onerror = gone; img.src = e.url; };
  const have = ready.get(p.id); if (have) { ready.delete(p.id); ready.set(p.id, have); put(have); } else load(p).then(put).catch(e => { console.error(e); gone(); });
  return img;
}

// ---- Making smaller ----
const opened = blob => new Promise((ok, no) => {
  const url = URL.createObjectURL(blob), img = new Image(), end = fn => () => { fn(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  img.onload = end(() => img.naturalWidth && img.naturalHeight ? ok(img) : no(new Error('empty'))); img.onerror = end(() => no(new Error('not a picture'))); img.src = url;
});
// Photos can hold where and when they were taken. Drawing them again leaves that out.
const tells = data => { const u = new Uint8Array(data, 0, Math.min(data.byteLength, 65536)); for (let i = 0; i < u.length - 3; i++) if (u[i] === 69 && u[i + 1] === 120 && u[i + 2] === 105 && u[i + 3] === 102) return true; return false; };
// Returns { type, data }: as it was if it is small and plain, or else a smaller JPEG. Fails if it cannot be opened.
export async function shrink(blob) {
  if (blob.size > MOST) throw new Error('That picture is over 60 MB');
  let img; try { img = await opened(blob); } catch { throw new Error('That file could not be opened as a picture'); }
  const data = await blob.arrayBuffer(), w = img.naturalWidth, t = img.naturalHeight, by = Math.min(1, LONGEST / Math.max(w, t));
  if (by === 1 && data.byteLength <= HEAVY && KINDS.includes(blob.type) && !tells(data)) return { type: blob.type, data };
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * by)); c.height = Math.max(1, Math.round(t * by));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  const small = await new Promise(r => c.toBlob(r, 'image/jpeg', .86)); c.width = c.height = 0;
  if (!small) throw new Error('That picture could not be made smaller');
  return { type: 'image/jpeg', data: await small.arrayBuffer() };
}

// ---- Adding ----
const ICON = [['M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01']];
// get and set: the picture now, or null. name: the side it is on.
export function pictureBox(get, set, name) {
  const box = h('div', { className: 'picture' }), side = name.toLowerCase();
  const draw = focus => {
    const now = get(), input = h('input', { type: 'file', accept: KINDS.join(','), 'aria-label': `${now ? 'Replace the' : 'Add a'} picture: ${side}`, onchange: act(async e => {
      const f = e.target.files[0]; if (!f) return; box.classList.add('busy');
      try { set({ id: newId(), ...await shrink(f) }); draw(true); } finally { box.classList.remove('busy'); input.value = ''; }
    }) });
    const pick = h('label', { className: 'file small' }, drawing('0 0 24 24', ICON), now ? 'Replace' : 'Picture', input);
    box.replaceChildren(...(now ? [picture(now, `Picture: ${side}`), h('div', { className: 'two' }, pick, h('button', { type: 'button', className: 'small', 'aria-label': `Remove the picture: ${side}`, onclick: () => { set(null); draw(true); } }, 'Remove'))] : [pick]));
    if (focus) box.querySelector('input').focus({ preventScroll: true });
  };
  draw(); return box;
}
// Before saving: sets are items whose fields may name pictures that are not stored yet. Returns the items with the
// lasting names, and the files that S.save has to add with them.
export async function settle(sets, pics) {
  const fresh = [...new Map(pics.filter(p => p?.data).map(p => [p.id, p])).values()], { ids, files } = await S.prepareMedia(fresh), names = new Map(fresh.map((p, i) => [p.id, ids[i]]));
  const field = f => names.has(f?.image) ? { ...f, image: names.get(f.image) } : f;
  return { sets: sets.map(s => s.fields ? { ...s, fields: Object.fromEntries(Object.entries(s.fields).map(([k, f]) => [k, field(f)])) } : s), files };
}
