// The fill-in-the-blank editor: write the passage, then tap or select the words to hide.
import * as B from './blanks.js';
import { h, grow } from './ui.js';

const span = (d, a, z) => d.text.slice(a, z);

let made = 0; // several can be on one screen, and each word needs its own name
export function passageEditor(draft, onchange, first) {
  const me = `word-${++made}-`;
  const box = h('textarea', { className: 'big', rows: 1, maxLength: 50000, value: draft.text, 'data-first': first && !draft.text ? '' : null, placeholder: 'Write or paste the rule, list or sentence', oninput: () => set(B.edit(draft, box.value)) });
  // The area is one keyboard stop and arrows move inside it. Focusable words would stop Chrome from selecting across them.
  const marks = h('div', { className: 'marks', role: 'group', tabIndex: 0, 'aria-label': 'Words to hide. Arrow keys move, space hides.' }), hint = h('p', { className: 'dim' });
  let current = 0, touch = false, dragged = false;

  const set = d => { draft = d; draw(); onchange(d); };
  function word(w, i, on) { return h('span', { role: 'button', id: me + i, 'aria-pressed': String(on), 'data-i': i }, span(draft, w.start, w.end)); }
  function here(i) { marks.querySelector('.here')?.classList.remove('here'); current = i; marks.querySelector(`[data-i="${i}"]`)?.classList.add('here'); marks.setAttribute('aria-activedescendant', me + i); }
  function draw() {
    const all = B.words(draft.text), kids = []; current = Math.min(current, Math.max(0, all.length - 1));
    let at = 0, group = null;
    all.forEach((w, i) => {
      const b = draft.blanks.find(b => b.start < w.end && w.start < b.end), gap = span(draft, at, w.start);
      if (group && group.b === b) group.el.append(gap, word(w, i, true));
      else { kids.push(gap); group = b ? { b, el: h('span', { className: 'blank' }, word(w, i, true)) } : null; kids.push(group?.el || word(w, i, false)); }
      at = w.end;
    });
    // Exactly the passage's own text, so a selection's position here is its position there.
    marks.replaceChildren(...kids, span(draft, at));
    marks.hidden = hint.hidden = !all.length;
    hint.textContent = matchMedia('(pointer: coarse)').matches ? 'Tap the words to hide. Tap again to undo.' : 'Click words, or select a phrase, to hide them. Click again to undo.';
    here(current);
  }
  const toggle = i => { current = i; set(B.tap(draft, B.words(draft.text)[i])); };
  const offset = (node, n) => {
    if (!marks.contains(node)) return marks.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING ? 0 : draft.text.length;
    const r = document.createRange(); r.selectNodeContents(marks); r.setEnd(node, n); return r.toString().length;
  };
  marks.onpointerdown = e => { touch = e.pointerType === 'touch'; dragged = false; };
  marks.onmousedown = e => {
    // A second quick click must not make the browser select a word or the whole passage: it counts as one click.
    if (e.detail > 1) return e.preventDefault();
    document.addEventListener('mouseup', drop, { once: true });
  };
  const drop = () => {
    const s = getSelection(); if (touch || s.isCollapsed || !s.rangeCount) return;
    const r = s.getRangeAt(0), a = offset(r.startContainer, r.startOffset), z = offset(r.endContainer, r.endOffset);
    if (z > a) { dragged = true; s.removeAllRanges(); set(B.select(draft, a, z)); }
  };
  marks.onclick = e => {
    const el = e.target.closest('[data-i]');
    if (dragged) { dragged = false; return; }
    if (el && (touch || e.detail < 2)) toggle(Number(el.dataset.i));
  };
  marks.onkeydown = e => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (e.metaKey || e.ctrlKey || marks.hidden) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(current); }
    else if (step) { e.preventDefault(); if (marks.querySelector(`[data-i="${current + step}"]`)) here(current + step); marks.querySelector('.here').scrollIntoView({ block: 'nearest' }); }
  };
  draw();
  return h('div', { className: 'passage' }, h('label', { className: 'part' }, 'Passage', grow(box)), hint, marks);
}

// How one blank will be asked, with a little of the text around it.
export function question(draft, id) {
  const mine = draft.blanks.filter(b => b.id === id), b = mine[0], near = B.words(draft.text).filter(w => w.start >= b.start - 90 && w.end <= b.end + 90);
  const from = b.start <= 90 ? 0 : Math.min(near[0].start, b.start), to = b.end + 90 >= draft.text.length ? draft.text.length : Math.max(near.at(-1).end, b.end);
  const kids = [from ? '…' : '']; let at = from;
  for (const m of mine.filter(m => m.start < to)) { kids.push(span(draft, at, m.start), h('span', { className: 'gap', 'aria-label': 'blank' })); at = m.end; }
  kids.push(span(draft, at, to), to < draft.text.length ? '…' : '');
  return h('div', { className: 'card' }, h('p', { className: 'ask' }, kids), h('p', { className: 'answer' }, span(draft, b.start, b.end)));
}
