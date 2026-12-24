// =============================================================================
// Folds and column headings of one decision (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1)
// =============================================================================
// A decision that is not drawn hangs, folded, under the nearest box that is. Its button says how many there are and
// how they are tied to that box; one click draws them where they belong, a second folds them again.

import { reached } from './layeredColumns';

const CARRIES = new Set(['depends_on', 'ripple']);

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

/** ``Map(anchor id -> { ids, way })``: every hidden decision under the nearest drawn box, what depends on a box
 *  first; one tied to nothing drawn goes under the chosen decision. ``links`` covers drawn and hidden decisions. */
export function foldsOf(shown, hidden, links, focus) {
  const ties = neighboursOf(links);
  const left = new Set(hidden);
  const folds = new Map();
  const put = (anchor, id, way) => {
    if (!folds.has(anchor)) folds.set(anchor, { ids: [], way });
    const fold = folds.get(anchor);
    fold.ids.push(id);
    if (fold.way !== way) fold.way = 'around';
    left.delete(id);
  };
  for (const only of ['down', 'up', null]) {
    const walk = [...shown.map(id => ({ id, anchor: id, way: only })),
      ...[...folds].flatMap(([anchor, fold]) => fold.ids.map(id => ({ id, anchor, way: fold.way })))];
    for (const { id, anchor, way } of walk) for (const tie of ties.get(id) || []) {
      if (!left.has(tie.to) || (only && tie.way !== only)) continue;
      const how = only || 'around';
      put(anchor, tie.to, way && way !== how ? 'around' : how);
      walk.push({ id: tie.to, anchor, way: how });
    }
  }
  for (const id of left) put(focus, id, 'around');
  return folds;
}

export function foldLabel({ ids, way }, open) {
  const n = ids.length;
  if (open) return 'Fold ' + n + ' again';
  if (way === 'down') return n + ' more ' + (n === 1 ? 'depends' : 'depend') + ' on this';
  if (way === 'up') return 'This depends on ' + n + ' more';
  return n + ' more around this';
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
