// =============================================================================
// Folds and column headings of one decision (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1)
// =============================================================================
// A decision that is not drawn is in the group beside the nearest box that is. The group is one card: how many there
// are, how they are tied to that box and the strongest names. One click draws them where they belong, a second folds
// them again. A large group opens one step at a time, so the reader never gets a wall of cards from one click.

import { reached } from './layeredColumns';

const CARRIES = new Set(['depends_on', 'ripple']);
/** A group of at most this many opens whole. */
const WHOLE = 6;

// =============================================================================
// 1. Folds
// =============================================================================

function neighboursOf(links) {
  const ties = new Map();
  const add = (a, b, way) => { if (!ties.has(a)) ties.set(a, []); ties.get(a).push({ to: b, way }); };
  for (const { source, target, kind } of links) {
    const [from, to] = kind === 'depends_on' ? [target, source] : [source, target];
    add(from, to, CARRIES.has(kind) ? 'down' : 'around');
    add(to, from, CARRIES.has(kind) ? 'up' : 'around');
  }
  return ties;
}

/** ``Map(anchor id -> { ids, next, way })``: every hidden decision under the nearest drawn box, what depends on a box
 *  first (``next``: tied to it directly); one tied to nothing drawn goes under the chosen decision. ``links`` covers drawn and hidden decisions. */
export function foldsOf(shown, hidden, links, focus) {
  const ties = neighboursOf(links);
  const left = new Set(hidden);
  const folds = new Map();
  const put = (anchor, id, way, direct) => {
    if (!folds.has(anchor)) folds.set(anchor, { ids: [], next: [], way });
    const fold = folds.get(anchor);
    fold.ids.push(id);
    if (direct) fold.next.push(id);
    if (fold.way !== way) fold.way = 'around';
    left.delete(id);
  };
  for (const only of ['down', 'up', null]) {
    const walk = [...shown.map(id => ({ id, anchor: id, way: only })),
      ...[...folds].flatMap(([anchor, fold]) => fold.ids.map(id => ({ id, anchor, way: fold.way })))];
    for (const { id, anchor, way } of walk) for (const tie of ties.get(id) || []) {
      if (!left.has(tie.to) || (only && tie.way !== only)) continue;
      const how = only || 'around';
      put(anchor, tie.to, way && way !== how ? 'around' : how, id === anchor);
      walk.push({ id: tie.to, anchor, way: how });
    }
  }
  for (const id of left) put(focus, id, 'around', true);
  return folds;
}

/** What is drawn with the folds in ``opened`` open: ``closed`` folds are the groups, ``open`` ones say what they added. */
export function unfold(shown, hidden, links, focus, opened) {
  const drawn = new Set(shown);
  const closed = [];
  const open = [];
  const walk = (boxes, rest, at) => {
    for (const [anchor, fold] of foldsOf(boxes, rest, links, at)) {
      if (!opened.has(anchor)) { closed.push({ anchor, ...fold }); continue; }
      const next = fold.ids.length <= WHOLE ? fold.ids : fold.next;
      next.forEach(id => drawn.add(id));
      open.push({ anchor, count: next.length });
      const further = fold.ids.filter(id => !drawn.has(id));
      if (further.length) walk(next, further, next[0]);
    }
  };
  if (hidden.length) walk(shown, hidden, focus);
  return { drawn, closed, open };
}

/** The strongest first: by importance, then by how many decisions depend on it. */
export function strongest(nodes, links) {
  const carried = new Map();
  for (const l of links) if (l.kind === 'depends_on') carried.set(l.target, (carried.get(l.target) || 0) + 1);
  return [...nodes].sort((a, b) => (b.importance || 0) - (a.importance || 0) || (carried.get(b.id) || 0) - (carried.get(a.id) || 0));
}

export function foldLabel({ ids, way }) {
  const n = ids.length;
  if (way === 'down') return n + ' more ' + (n === 1 ? 'depends' : 'depend') + ' on it';
  if (way === 'up') return 'It depends on ' + n + ' more';
  return n + ' more around it';
}

// =============================================================================
// 2. Column headings
// =============================================================================

/** How far a change of ``focus`` reaches, and what it rests on, over drawn and folded decisions alike. */
export function reachOf(focus, links) {
  const carrying = links.filter(l => CARRIES.has(l.kind) && !l.dashed);
  const turned = carrying.map(l => ({ ...l, source: l.target, target: l.source }));
  return { down: reached(focus, carrying), up: reached(focus, turned) };
}

function countText(ids, map, step) {
  const own = ids.filter(id => map.has(id));
  if (!own.length) return null;
  const all = [...map.values()].filter(s => s === step).length;
  if (own.length < all) return { n: own.length, text: own.length + ' of ' + all };
  return { n: own.length, text: own.length < ids.length ? own.length + ' of these' : 'these ' + own.length, one: ids.length === 1 };
}

/** The heading over the columns of one step from the chosen decision, or null when it would not be true. */
export function stepTitle({ step, ids }, reach) {
  const count = step && countText(ids, step > 0 ? reach.down : reach.up, Math.abs(step));
  if (!count) return null;
  const what = count.one ? 'this one' : count.text;
  if (step === 1) return 'A change here reaches ' + what + ' first';
  if (step > 1) return 'then ' + what;
  return step === -1 ? 'It depends on ' + what : 'which ' + (count.n === 1 ? 'depends' : 'depend') + ' on ' + what;
}

/** The heading over a column of groups. */
export function groupsTitle(step, count) {
  return step > 0 ? 'then ' + count + ' more, in groups' : count + ' more behind, in groups';
}
