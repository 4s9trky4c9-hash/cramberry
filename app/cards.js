// Turns what the owner writes (items) into what they are asked (cards). No storage here.
//
// An item is written once and can produce several cards:
//   basic   one card, front -> back
//   both    two cards, one in each direction
//   cloze   a passage with blanks, one card per blank
//   custom  the deck's own fields, one card per combination the layout lists
// A card's id is "<item id>/<part>", so every device works out the same id by itself,
// and reviews stay attached when the text, a field's name or the order changes.

export const BUILT_IN = {
  basic: { name: 'Basic', fields: [{ id: 'front', name: 'Front' }, { id: 'back', name: 'Back' }],
    cards: [{ id: 'forward', front: ['front'], back: ['back'] }] },
  both: { name: 'Both directions', fields: [{ id: 'front', name: 'Front' }, { id: 'back', name: 'Back' }],
    cards: [{ id: 'forward', front: ['front'], back: ['back'] }, { id: 'backward', front: ['back'], back: ['front'] }] },
  cloze: { name: 'Fill in the blank', fields: [{ id: 'passage', name: 'Passage' }], cards: [] }
};

const filled = f => !!f && !!(f.text?.trim() || f.image || f.sound || f.parts?.length);
const blanksIn = item => [...new Set((item.fields?.passage?.parts || []).filter(p => p.blank && p.text.trim()).map(p => p.blank))];

// `layout` is only needed for custom layouts.
// Returns [{ id, item, part, front: [field ids], back: [field ids] }], or { ..., blank } for a passage.
// A card with nothing to ask or nothing to answer is left out until it is filled in.
export function cardsOf(item, layout = BUILT_IN[item.layout]) {
  const card = part => ({ id: `${item.id}/${part}`, item: item.id, part });
  if (item.layout === 'cloze') return blanksIn(item).map(b => ({ ...card(b), blank: b }));
  const has = id => filled(item.fields?.[id]);
  return (layout?.cards || [])
    .map(c => ({ ...card(c.id), front: c.front.filter(has), back: c.back.filter(has) }))
    .filter(c => c.front.length && c.back.length);
}
// True for quick-adds that still need an answer.
export const isUnfinished = (item, layout) => cardsOf(item, layout).length === 0;

export const newId = () => crypto.randomUUID();
// Blank ids are random and never reused, so a new blank cannot inherit an old one's reviews.
export const newBlankId = () => 'b' + crypto.randomUUID().replace(/-/g, '').slice(0, 10);
