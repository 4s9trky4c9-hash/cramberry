// Study areas, folders and sets. All three are stored as decks, and only "parent" says where one is.
// This file holds the rules for what can go where. No storage or screens here.
//   area     at the top of the library; holds folders and sets
//   folder   the same, but inside an area or another folder
//   set      holds cards
// A deck made before this existed has no "kind". It counts as a folder if it holds decks and no cards of its own.
import { within } from './tree.js';

export const FOLDER = 'folder'; // the only kind that is stored. At the top of the library it is an area.
export const NAMES = { area: ['study area', 'Study area'], folder: ['folder', 'Folder'], set: ['set', 'Set'] };

// THE RULE: may something of this kind go into a place of that kind? To be stricter (for example, sets only in
// folders, or no folders in folders), change this line. What is already somewhere else stays there until it is moved.
export const mayHold = (place, kind) => ['area', 'folder'].includes(place) && ['folder', 'set'].includes(kind);

// decks: from inOrder. items: all items. Returns deck id -> 'area', 'folder' or 'set'.
export function kindsOf(decks, items) {
  const own = new Set(items.map(i => i.deck)), around = new Set(decks.map(d => d.up).filter(Boolean));
  return new Map(decks.map(d => [d.id, d.kind === FOLDER || (around.has(d.id) && !own.has(d.id)) ? d.up ? 'folder' : 'area' : 'set']));
}
// Where a deck may go. An area that moves into another becomes a folder. Never into itself or something inside it.
export function placesFor(id, decks, kinds) {
  const mine = id ? within(new Map(decks.map(d => [d.id, d.up])), [id]) : new Set(), kind = kinds.get(id) === 'area' ? 'folder' : kinds.get(id) || 'set';
  return decks.filter(d => !mine.has(d.id) && mayHold(kinds.get(d.id), kind));
}
// Marks older decks as folders when something is put in or taken out, so that one stays a folder when it is empty.
export const mark = (ids, decks, kinds) => [...new Set(ids)].filter(id => id && kinds.get(id) !== 'set' && decks.find(d => d.id === id)?.kind !== FOLDER).map(id => ({ type: 'deck', ref: id, set: { kind: FOLDER } }));
