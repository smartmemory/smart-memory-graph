// =============================================================================
// Which column every decision stands in (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1)
// =============================================================================
// A change travels left to right: what a decision depends on stands left of it, what depends on it stands right. One
// decision: columns count the steps from the chosen one. All decisions: each area, or without areas each linked group,
// gets its own columns, and the groups are set on shelves that share one grid of columns. layeredRoutes.js draws on it.

// =============================================================================
// 1. Direction and steps
// =============================================================================

const AGAINST = new Set(['depends_on', 'comes_from']);

/** The way a change travels along a link: "B depends on A" carries a change of A to B. */
export function flow(link) {
  return AGAINST.has(link.kind) ? { from: link.target, to: link.source } : { from: link.source, to: link.target };
}

function neighbours(ids, links) {
  const next = new Map(ids.map(id => [id, []]));
  const before = new Map(ids.map(id => [id, []]));
  for (const link of links) {
    const { from, to } = flow(link);
    if (from === to || !next.has(from) || !next.has(to)) continue;
    next.get(from).push(to);
    before.get(to).push(from);
  }
  return { next, before };
}

/** Everything a change of ``start`` reaches, with the number of steps (0 for itself). */
export function reached(start, links) {
  const ids = [...new Set([start, ...links.flatMap(l => [l.source, l.target])])];
  const { next } = neighbours(ids, links);
  const steps = new Map([[start, 0]]);
  for (const [id, step] of steps) for (const to of next.get(id)) if (!steps.has(to)) steps.set(to, step + 1);
  return steps;
}

/** Steps from the chosen decision: right of it what a change reaches, then everything else beside what it is tied to. */
function stepsFrom(focus, ids, links) {
  const { next, before } = neighbours(ids, links);
  const steps = new Map([...reached(focus, links)].filter(([id]) => next.has(id)));
  for (const [id, step] of steps) {
    for (const to of next.get(id)) if (!steps.has(to)) steps.set(to, step + 1);
    for (const from of before.get(id)) if (!steps.has(from)) steps.set(from, step - 1);
  }
  for (const id of ids) if (!steps.has(id)) steps.set(id, 0);
  return steps;
}

/** Longest way from a start, a loop cut where it closes; a start stands right before the first thing it leads to. */
function stepsByDepth(ids, links) {
  const { next, before } = neighbours(ids, links);
  const steps = new Map();
  const open = new Set();
  const visit = id => {
    if (steps.has(id)) return steps.get(id);
    open.add(id);
    const depth = Math.max(0, ...before.get(id).filter(from => !open.has(from)).map(from => visit(from) + 1));
    open.delete(id);
    steps.set(id, depth);
    return depth;
  };
  ids.forEach(visit);
  for (const id of ids) {
    if (!before.get(id).length && next.get(id).length) steps.set(id, Math.max(0, Math.min(...next.get(id).map(to => steps.get(to))) - 1));
  }
  return steps;
}

// =============================================================================
// 2. The columns of one group
// =============================================================================

/** The order a reader meets the boxes: each one followed by what hangs on it. */
function walkOrder(ids, links, steps) {
  const { next } = neighbours(ids, links);
  const seen = new Set();
  const order = [];
  const visit = id => {
    if (seen.has(id)) return;
    seen.add(id);
    order.push(id);
    next.get(id).forEach(visit);
  };
  [...ids].sort((a, b) => steps.get(a) - steps.get(b)).forEach(visit);
  return new Map(order.map((id, i) => [id, i]));
}

/** One step taller than ``limit`` becomes several columns side by side, filled evenly. */
function split(ids, heightOf, limit) {
  const total = ids.reduce((sum, id) => sum + heightOf(id), 0);
  const columns = Array.from({ length: Math.max(1, Math.ceil(total / limit)) }, () => ({ ids: [], height: 0 }));
  for (const id of ids) {
    const column = columns.reduce((best, c) => (c.height < best.height - 1 ? c : best));
    column.ids.push(id);
    column.height += heightOf(id);
  }
  return columns.map(c => c.ids);
}

/** Unlinked decisions in a block about ``aspect`` times as wide as tall. */
function block(ids, heightOf, limit, aspect, columnWidth) {
  const total = ids.reduce((sum, id) => sum + heightOf(id), 0);
  const wide = Math.round(Math.sqrt(total * aspect / columnWidth));
  return split(ids, heightOf, Math.min(limit, total / Math.max(1, Math.min(ids.length, wide)) * 1.02));
}

function columnsOf(group, links, { focus, heightOf, limit, aspect, columnWidth }) {
  const ids = group.ids;
  const inside = links.filter(l => ids.includes(l.source) && ids.includes(l.target) && l.source !== l.target);
  if (!inside.length && focus == null) return block(ids, heightOf, limit, group.title == null ? aspect : 1, columnWidth).map(c => ({ ids: c, step: 0 }));
  const steps = focus == null ? stepsByDepth(ids, inside) : stepsFrom(focus, ids, inside);
  const order = walkOrder(ids, inside, steps);
  const linked = new Set(inside.flatMap(l => [l.source, l.target]));
  const lone = focus == null ? ids.filter(id => !linked.has(id)) : [];
  const byStep = new Map();
  for (const id of [...ids].sort((a, b) => order.get(a) - order.get(b))) {
    if (lone.includes(id)) continue;
    if (!byStep.has(steps.get(id))) byStep.set(steps.get(id), []);
    byStep.get(steps.get(id)).push(id);
  }
  const columns = [...byStep].sort(([a], [b]) => a - b).flatMap(([step, members]) => split(members, heightOf, limit).map(c => ({ ids: c, step })));
  // Unlinked ones of a titled area fill its shortest columns.
  const tall = c => c.ids.reduce((sum, id) => sum + heightOf(id), 0);
  for (const id of lone) {
    const shortest = columns.reduce((best, c) => (tall(c) < tall(best) ? c : best));
    if (tall(shortest) + heightOf(id) <= limit) shortest.ids.push(id);
    else columns.push({ ids: [id], step: columns.at(-1).step + 1 });
  }
  return columns;
}

// =============================================================================
// 3. Groups on shelves
// =============================================================================

/** The areas in the order they appear; without areas the linked groups, largest first, then the unlinked decisions. */
function groupsOf(nodes, links, focus) {
  if (focus != null) return [{ ids: nodes.map(n => n.id) }];
  if (nodes.some(n => n.area)) {
    const areas = new Map();
    for (const n of nodes) areas.set(n.area || '', [...(areas.get(n.area || '') || []), n.id]);
    return [...areas].map(([title, ids]) => ({ ids, title: title || undefined }));
  }
  const root = new Map(nodes.map(n => [n.id, n.id]));
  const find = id => { while (root.get(id) !== id) id = root.get(id); return id; };
  for (const l of links) if (root.has(l.source) && root.has(l.target)) root.set(find(l.source), find(l.target));
  const parts = new Map();
  for (const n of nodes) parts.set(find(n.id), [...(parts.get(find(n.id)) || []), n.id]);
  const lone = [...parts.values()].filter(ids => ids.length === 1).flat();
  const linked = [...parts.values()].filter(ids => ids.length > 1).sort((a, b) => b.length - a.length);
  return [...linked, ...(lone.length ? [lone] : [])].map(ids => ({ ids }));
}

function shelve(groups, wide) {
  let shelf = -1;
  let used = Infinity;
  for (const group of groups) {
    if (used + group.columns.length > wide) { shelf++; used = 0; }
    Object.assign(group, { shelf, first: used });
    used += group.columns.length;
  }
  return shelf + 1;
}

/** Shelves as wide as lets the whole map be drawn largest on a canvas ``aspect`` times as wide as tall. */
function pack(groups, { heightOf, aspect, columnWidth }) {
  const heights = groups.map(g => Math.max(...g.columns.map(c => c.ids.reduce((sum, id) => sum + heightOf(id), 0))) + 60);
  const widest = Math.max(...groups.map(g => g.columns.length));
  const all = groups.reduce((sum, g) => sum + g.columns.length, 0);
  let best = null;
  for (let wide = widest; wide <= all; wide++) {
    const shelves = shelve(groups, wide);
    const tall = Array.from({ length: shelves }, (_, s) => Math.max(...groups.map((g, i) => (g.shelf === s ? heights[i] : 0)))).reduce((a, b) => a + b, 0);
    const across = Math.max(...groups.map(g => g.first + g.columns.length)) * columnWidth;
    const scale = Math.min(aspect / across, 1 / tall);
    if (!best || scale > best.scale + 1e-9) best = { wide, scale };
  }
  return shelve(groups, best.wide);
}

/** Every node's column and shelf: ``{ groups, place: Map(id -> { column, shelf, order }), columns, shelves }``. */
export function placeInColumns(nodes, links, options) {
  const groups = groupsOf(nodes, links, options.focus);
  for (const group of groups) group.columns = columnsOf(group, links, options);
  const shelves = pack(groups, options);
  const place = new Map();
  for (const group of groups) group.columns.forEach((column, c) => column.ids.forEach((id, order) =>
    place.set(id, { column: group.first + c, shelf: group.shelf, order })));
  return { groups, place, shelves, columns: Math.max(...groups.map(g => g.first + g.columns.length)) };
}
