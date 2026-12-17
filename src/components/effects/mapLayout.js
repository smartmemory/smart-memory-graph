// =============================================================================
// Area-packed layout for the all-decisions map (UX-EFFECTS-ALL-DECISIONS-VIEW-1, polish round 3)
// =============================================================================
// Each area (a decision's domain) is laid out on its own, its chains left to right, then the area boxes are packed in
// rows so the map fills the canvas width instead of one tall column. Links inside an area are routed by dagre; links
// between areas (and to a draft, which has no area) are drawn straight from card edge to card edge. Returns an object
// with the small part of the dagre graph API the canvas reads: graph(), node(id), edge(source, target, name).

import dagre from 'dagre';

const GAP = 26;
const PAD = 18;
const TITLE = 34;
const NO_AREA = '';
// Room above the first row for the canvas's zoom buttons.
const TOP = 44;

// =============================================================================
// 1. One area
// =============================================================================

function layoutGroup(members, links, sizeOf) {
  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir: 'LR', ranksep: 46, nodesep: 26, marginx: 0, marginy: 0 });
  graph.setDefaultEdgeLabel(() => ({}));
  const ids = new Set(members.map(n => n.id));
  members.forEach(n => graph.setNode(n.id, sizeOf(n)));
  links.forEach((link, i) => {
    if (ids.has(link.source) && ids.has(link.target)) graph.setEdge(link.source, link.target,
      { width: Math.max(32, link.label.length * 7 + 12), height: 22, labelpos: 'c' }, String(i));
  });
  dagre.layout(graph);
  const { width, height } = graph.graph();
  return { graph, width: Math.max(width, 1), height: Math.max(height, 1) };
}

// =============================================================================
// 2. Packing the area boxes in rows
// =============================================================================

function boxOf(group) {
  const titled = group.area !== NO_AREA;
  return { width: group.width + 2 * PAD, height: group.height + PAD + (titled ? TITLE : PAD), titled };
}

/** Boxes in rows no wider than ``target``; returns the overall size and sets each box's left, top and row height. */
function shelves(boxes, target) {
  const rows = [];
  let row = null;
  for (const box of boxes) {
    if (!row || (row.width + GAP + box.width > target && row.boxes.length)) {
      row = { boxes: [], width: -GAP, height: 0 };
      rows.push(row);
    }
    row.boxes.push(box);
    row.width += GAP + box.width;
    row.height = Math.max(row.height, box.height);
  }
  let y = TOP;
  for (const r of rows) {
    let x = GAP;
    for (const box of r.boxes) {
      Object.assign(box, { left: x, top: y, height: r.height });
      x += box.width + GAP;
    }
    y += r.height + GAP;
  }
  return { width: Math.max(...rows.map(r => r.width)) + 2 * GAP, height: y };
}

/** The row width that lets the map be drawn largest on a canvas ``aspect`` times as wide as tall. */
function pack(boxes, aspect) {
  const natural = boxes.map(b => b.height);
  const total = boxes.reduce((sum, b) => sum + b.width + GAP, 0);
  const widest = Math.max(...boxes.map(b => b.width));
  let best = null;
  for (let rows = 1; rows <= boxes.length; rows++) {
    const target = Math.max(widest, total / rows);
    boxes.forEach((b, i) => { b.height = natural[i]; });
    const size = shelves(boxes, target);
    const scale = Math.min(aspect / size.width, 1 / size.height);
    if (!best || scale > best.scale + 1e-9) best = { target, scale };
  }
  boxes.forEach((b, i) => { b.height = natural[i]; });
  return shelves(boxes, best.target);
}

// =============================================================================
// 3. Links between areas
// =============================================================================

function port(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) * from.height >= Math.abs(dy) * from.width) {
    return { x: from.x + Math.sign(dx || 1) * from.width / 2, y: from.y };
  }
  return { x: from.x, y: from.y + Math.sign(dy || 1) * from.height / 2 };
}

/** A straight link from card edge to card edge. ``shift`` moves it sideways so links between the same two cards
 *  (each way) sit apart with readable labels: further on an up-down link, where labels sit side by side. */
function straight(a, b, label, shift = 0) {
  const start = port(a, b);
  const end = port(b, a);
  const upright = Math.abs(end.y - start.y) > Math.abs(end.x - start.x);
  const width = Math.max(32, label.length * 7 + 12);
  const step = shift * (upright ? width / 2 + 8 : 26);
  const move = p => (upright ? { x: p.x + step, y: p.y } : { x: p.x, y: p.y + step });
  const [p, q] = [move(start), move(end)];
  return { points: [p, q], x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, width };
}

// =============================================================================
// 4. Public
// =============================================================================

export const areaKey = area => 'de-area:' + area;

export function packedLayout(nodes, links, sizeOf, aspect = 1.8) {
  const byArea = new Map();
  for (const n of nodes) {
    const key = n.area || NO_AREA;
    if (!byArea.has(key)) byArea.set(key, []);
    byArea.get(key).push(n);
  }
  const groups = [...byArea].map(([area, members]) => ({ area, ...layoutGroup(members, links, sizeOf) }));
  const boxes = groups.map(boxOf);
  const size = pack(boxes, aspect);
  const placed = new Map();
  const edges = new Map();
  const areas = new Map();
  groups.forEach((group, i) => {
    const box = boxes[i];
    const dx = box.left + PAD + (box.width - 2 * PAD - group.width) / 2;
    const top = box.titled ? TITLE : PAD;
    const dy = box.top + top + (box.height - top - PAD - group.height) / 2;
    if (box.titled) areas.set(areaKey(group.area), { x: box.left + box.width / 2, y: box.top + box.height / 2,
      width: box.width, height: box.height, label: group.area });
    for (const id of group.graph.nodes()) {
      const p = group.graph.node(id);
      placed.set(id, { ...p, x: p.x + dx, y: p.y + dy });
    }
    for (const e of group.graph.edges()) {
      const g = group.graph.edge(e);
      edges.set(e.v + '\u0000' + e.w + '\u0000' + e.name, { ...g, x: g.x + dx, y: g.y + dy,
        points: g.points.map(p => ({ x: p.x + dx, y: p.y + dy })) });
    }
  });
  const pairOf = link => [link.source, link.target].sort().join('\u0000');
  const crossing = links.map((link, i) => ({ link, key: link.source + '\u0000' + link.target + '\u0000' + i }))
    .filter(({ link, key }) => !edges.has(key) && placed.has(link.source) && placed.has(link.target));
  const perPair = new Map();
  for (const c of crossing) perPair.set(pairOf(c.link), (perPair.get(pairOf(c.link)) || 0) + 1);
  const seen = new Map();
  for (const { link, key } of crossing) {
    const pair = pairOf(link);
    const index = seen.get(pair) || 0;
    seen.set(pair, index + 1);
    // Measured from a fixed direction (the sorted pair), so links each way between two cards land on opposite sides.
    const forward = [link.source, link.target].sort()[0] === link.source;
    const a = placed.get(forward ? link.source : link.target);
    const b = placed.get(forward ? link.target : link.source);
    const line = straight(a, b, link.label, index - (perPair.get(pair) - 1) / 2);
    edges.set(key, forward ? line : { ...line, points: [...line.points].reverse() });
  }
  return {
    graph: () => size,
    node: id => placed.get(id) || areas.get(id),
    edge: (source, target, name) => edges.get(source + '\u0000' + target + '\u0000' + name),
    areas: () => [...areas.values()],
  };
}

// =============================================================================
// 5. Small maps (WEB-REFINE-EFFECTS-1)
// =============================================================================
// A map of at most SMALL_MAP decisions is drawn as one dependency graph, the area named on each card instead of a box
// around it: with boxes, a link between two areas could pass behind a card of a third. Larger maps keep the boxes.

export const SMALL_MAP = 6;

export function dependencyLayout(nodes, links, sizeOf) {
  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir: 'LR', ranksep: 46, nodesep: 30, marginx: 22, marginy: TOP });
  graph.setDefaultEdgeLabel(() => ({}));
  nodes.forEach(n => graph.setNode(n.id, sizeOf(n)));
  links.forEach((link, i) => graph.setEdge(link.source, link.target,
    { width: Math.max(32, String(link.label || '').length * 7 + 12), height: 22, labelpos: 'c' }, String(i)));
  dagre.layout(graph);
  return {
    graph: () => graph.graph(),
    node: id => graph.node(id),
    edge: (source, target, name) => graph.edge(source, target, name),
  };
}
