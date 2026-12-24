// =============================================================================
// Where the boxes stand and how the lines run (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1)
// =============================================================================
// Between two columns there is a lane. A line leaves a box sideways, turns up or down only inside a lane, and passes a
// column on a row of its own that is stacked with the boxes, so no line can run through a box. Lines of one kind from
// one box share a trunk (a "net"). Words on a line sit on its last level stretch, in a strip of the lane kept free.

import { flow } from './layeredColumns.js';

const ROW = 2;            // height of the row a passing line gets in a column
const GAP = { box: 18, mixed: 11, row: 9 };
const TRACK = 11;         // distance between two upright lines in a lane
const EDGE = 16;          // free space between a column and the first upright line; an arrowhead fits
const PORT = 12;          // distance between two lines on the same side of a box
const WORDS_PORT = 28;    // the same when they carry words
export const WORDS = 24;  // height of the words on a line

const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const push = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));

// =============================================================================
// 1. Items (boxes and rows) and nets
// =============================================================================

function makeItems(nodes, place, sizeOf) {
  const items = new Map();
  for (const node of nodes) {
    const { width, height, foot = 0 } = sizeOf(node);
    items.set(node.id, { id: node.id, ...place.get(node.id), width, card: height, foot, sides: { L: [], R: [] } });
  }
  return items;
}

/** One net per box, direction and kind. ``ahead`` goes right (and round to its own column), ``back`` goes left. */
function makeNets(links, items) {
  const nets = new Map();
  links.forEach((link, index) => {
    const { from, to } = flow(link);
    const a = items.get(from);
    const b = items.get(to);
    const back = b.column < a.column;
    const key = [from, back, link.kind, !!link.dashed].join('\u0000');
    if (!nets.has(key)) nets.set(key, { from: a, back, ends: [], rows: new Map() });
    nets.get(key).ends.push({ index, item: b, words: link.words || 0 });
  });
  return [...nets.values()];
}

/** The rows a net needs in the columns it passes, on the shelf it comes from. */
function addRows(nets, items) {
  nets.forEach((net, n) => {
    const step = net.back ? -1 : 1;
    const last = net.back ? Math.min(...net.ends.map(e => e.item.column)) : Math.max(...net.ends.map(e => e.item.column));
    for (let c = net.from.column + step; c !== last && (last - c) * step > 0; c += step) {
      const row = { id: '\u0000row' + n + ':' + c, column: c, shelf: net.from.shelf, order: 1e6, card: ROW, foot: 0, row: true, net };
      items.set(row.id, row);
      net.rows.set(c, row);
    }
  });
}

/** What a net joins in each lane it uses: ``left`` and ``right`` hold the items on either side of the lane. */
function laneParts(net) {
  const parts = new Map();
  const at = lane => { if (!parts.has(lane)) parts.set(lane, { net, left: [], right: [] }); return parts.get(lane); };
  const a = net.from.column;
  const first = at(net.back ? a - 1 : a);
  (net.back ? first.right : first.left).push({ item: net.from, side: net.back ? 'L' : 'R' });
  for (const [c, row] of net.rows) {
    at(c - 1).right.push({ item: row });
    at(c).left.push({ item: row });
  }
  for (const end of net.ends) {
    const c = end.item.column;
    if (net.back || c === a) at(c).left.push({ item: end.item, side: 'R', end });
    else at(c - 1).right.push({ item: end.item, side: 'L', end });
  }
  return parts;
}

/** Room on each side of a box for every line that ends there. */
function reservePorts(items, lanes) {
  for (const parts of lanes.values()) for (const part of parts) {
    for (const stop of [...part.left, ...part.right]) if (stop.side) stop.item.sides[stop.side].push({ part, stop });
  }
  for (const item of items.values()) {
    if (item.row) continue;
    for (const side of ['L', 'R']) {
      const steps = item.sides[side].map(p => (p.stop.end?.words ? WORDS_PORT : PORT));
      item[side] = steps.length ? Math.max(...steps) : 0;
      item.card = Math.max(item.card, item[side] * (steps.length - 1) + 20);
    }
  }
}

// =============================================================================
// 2. Order in the columns: fewest crossings
// =============================================================================

const gapOf = (a, b) => (a.row && b.row ? GAP.row : a.row || b.row ? GAP.mixed : GAP.box);
const tallOf = item => item.card + item.foot;
const middle = item => item.top + item.card / 2;

function makeCells(items) {
  const cells = new Map();
  for (const item of items.values()) push(cells, item.shelf + ':' + item.column, item);
  for (const cell of cells.values()) cell.sort((a, b) => a.order - b.order);
  return [...cells.values()].sort((a, b) => a[0].column - b[0].column);
}

function stack(cell) {
  let y = 0;
  cell.forEach((item, i) => { y += i ? gapOf(cell[i - 1], item) : 0; item.top = y; y += tallOf(item); });
  cell.forEach(item => { item.top -= y / 2; item.top += item.shelf * 1e4; });
  return y;
}

function pairsOf(lanes) {
  const pairs = new Map();
  for (const [lane, parts] of lanes) for (const part of parts) for (const a of part.left) for (const b of part.right) push(pairs, lane, [a.item, b.item]);
  return pairs;
}

/** How many pairs of ``values`` stand in falling order, counted while merging (n log n, not every pair). */
function falling(values) {
  if (values.length < 2) return 0;
  const half = values.length >> 1;
  const [a, b] = [values.slice(0, half), values.slice(half)];
  let count = falling(a) + falling(b);
  for (let i = 0, j = 0, k = 0; k < values.length; k++) {
    if (j === b.length || (i < a.length && a[i] <= b[j])) values[k] = a[i++];
    else { values[k] = b[j++]; count += a.length - i; }
  }
  return count;
}

function crossings(pairs) {
  let count = 0;
  for (const list of pairs.values()) {
    const lines = list.map(([a, b]) => [middle(a), middle(b)]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    count += falling(lines.map(line => line[1]));
  }
  return count;
}

function order(cells, pairs) {
  const before = new Map();
  const after = new Map();
  for (const list of pairs.values()) for (const [a, b] of list) { push(after, a, b); push(before, b, a); }
  cells.forEach(stack);
  let best = { count: crossings(pairs), cells: cells.map(c => [...c]) };
  for (let round = 0; round < 16 && best.count; round++) {
    const side = round % 2 ? after : before;
    for (const cell of round % 2 ? [...cells].reverse() : cells) {
      const wish = new Map(cell.map(item => [item, side.has(item) ? mean(side.get(item).map(middle)) : middle(item)]));
      cell.sort((a, b) => wish.get(a) - wish.get(b));
      stack(cell);
    }
    const count = crossings(pairs);
    if (count < best.count) best = { count, cells: cells.map(c => [...c]) };
  }
  cells.forEach((cell, i) => { cell.splice(0, cell.length, ...best.cells[i]); stack(cell); });
  return { before, after };
}

// =============================================================================
// 3. Heights: every box as level as possible with what it is tied to
// =============================================================================

/** The closest tops to ``wish`` that keep the order and the gaps, inside [low, high]. */
function settle(cell, wish, low, high) {
  const offsets = [];
  cell.forEach((item, i) => offsets.push(i ? offsets[i - 1] + tallOf(cell[i - 1]) + gapOf(cell[i - 1], item) : 0));
  const runs = [];
  cell.forEach((item, i) => {
    let run = { sum: (wish[i] - offsets[i]) * (item.row ? 2 : 1), weight: item.row ? 2 : 1, count: 1 };
    while (runs.length && runs.at(-1).sum / runs.at(-1).weight >= run.sum / run.weight) {
      const last = runs.pop();
      run = { sum: run.sum + last.sum, weight: run.weight + last.weight, count: run.count + last.count };
    }
    runs.push(run);
  });
  const room = high - (offsets.at(-1) + tallOf(cell.at(-1)));
  let i = 0;
  for (const run of runs) for (let k = 0; k < run.count; k++, i++) {
    cell[i].top = Math.min(Math.max(run.sum / run.weight, low), Math.max(room, low)) + offsets[i];
  }
}

function heights(cells, ties, { shelves, titled, top, tall, between }) {
  const need = Array(shelves).fill(0);
  for (const cell of cells) need[cell[0].shelf] = Math.max(need[cell[0].shelf], stack(cell));
  if (shelves === 1) need[0] = Math.max(need[0], tall);
  const bands = [];
  let y = top;
  need.forEach((height, s) => {
    const low = y + (titled[s] ? titled[s] : 0);
    bands.push({ top: y, low, high: low + height, bottom: low + height + (titled[s] ? 18 : 0) });
    y = bands[s].bottom + between;
  });
  for (const cell of cells) {
    const { low, high } = bands[cell[0].shelf];
    for (const item of cell) item.top += -cell[0].shelf * 1e4 + (low + high) / 2;
  }
  for (let round = 0; round < 10; round++) {
    const sides = round >= 8 ? [ties.before, ties.after] : [round % 2 ? ties.after : ties.before];
    for (const cell of round % 2 ? [...cells].reverse() : cells) {
      const wish = cell.map(item => {
        const tied = sides.flatMap(side => side.get(item) || []);
        return tied.length ? mean(tied.map(middle)) - item.card / 2 : item.top;
      });
      settle(cell, wish, bands[cell[0].shelf].low, bands[cell[0].shelf].high);
    }
  }
  return bands;
}

// =============================================================================
// 4. Where a line meets a box, and its place in the lane
// =============================================================================

function setPorts(items) {
  for (const item of items.values()) {
    if (item.row) continue;
    for (const side of ['L', 'R']) {
      const ports = item.sides[side];
      const others = ({ part, stop }) => mean([...part.left, ...part.right].filter(s => s !== stop).map(s => middle(s.item)));
      const sorted = ports.map(port => ({ stop: port.stop, y: others(port) })).sort((a, b) => a.y - b.y);
      sorted.forEach(({ stop }, i) => { stop.y = middle(item) + (i - (sorted.length - 1) / 2) * item[side]; });
    }
  }
}

function measurePart(part) {
  for (const stop of [...part.left, ...part.right]) stop.y ??= middle(stop.item);
  const ys = [...part.left, ...part.right].map(s => s.y);
  Object.assign(part, { from: Math.min(...ys), to: Math.max(...ys) });
  part.level = part.to - part.from < 0.5;
}

/** What it costs to draw ``a`` left of ``b``: crossings, and far worse, two lines on one another. */
function cost(a, b) {
  const crossed = (stops, part) => stops.filter(s => s.y > part.from + 0.5 && s.y < part.to - 0.5).length;
  let sum = crossed(a.right, b) + crossed(b.left, a);
  for (const r of a.right) for (const l of b.left) if (Math.abs(r.y - l.y) < 5) sum += 1000;
  return sum;
}

/** ``bent`` in the order with the fewest crossings that moving one line at a time finds. Moving a line past one other
 *  changes only what those two cost, so every place for it is weighed in one pass over the lane. */
function untangled(bent) {
  const count = bent.length;
  // costs[a * count + b]: ``a`` left of ``b``.
  const costs = new Float64Array(count * count);
  bent.forEach((a, i) => bent.forEach((b, j) => { if (i !== j) costs[i * count + j] = cost(a, b); }));
  const lined = bent.map((_, i) => i);
  for (let moved = true, round = 0; moved && round < 6; round++) {
    moved = false;
    for (let part = 0; part < count; part++) {
      const at = lined.indexOf(part);
      lined.splice(at, 1);
      // What the lane costs with ``part`` in each place, less what it costs in the first one.
      let sum = 0;
      let here = 0;
      const sums = [0];
      lined.forEach((other, i) => {
        sum += costs[other * count + part] - costs[part * count + other];
        sums.push(sum);
        if (i + 1 === at) here = sum;
      });
      let best = at;
      let least = here;
      sums.forEach((value, i) => { if (value < least) { least = value; best = i; } });
      lined.splice(best, 0, part);
      if (best !== at) moved = true;
    }
  }
  return lined.map(i => bent[i]);
}

/** Tracks from left to right; two upright lines share one when they are clear of each other. */
function setTracks(parts) {
  const bent = parts.filter(p => !p.level).sort((a, b) => mean([...a.left].map(s => s.y)) - mean([...b.left].map(s => s.y)));
  const lined = untangled(bent);
  lined.forEach((part, i) => {
    part.track = 0;
    for (const other of lined.slice(0, i)) {
      if (other.from < part.to + 10 && part.from < other.to + 10) part.track = Math.max(part.track, other.track + 1);
    }
  });
  return Math.max(0, ...lined.map(p => p.track + 1));
}

// =============================================================================
// 5. Widths and paths
// =============================================================================

const wordsOn = stops => Math.max(0, ...stops.map(s => s.end?.words || 0));

function setWidths(lanes, columns, { column, room, side, widest, boxed }) {
  const tracks = [];
  for (let l = 0; l < columns; l++) {
    const parts = lanes.get(l) || [];
    const count = setTracks(parts);
    const words = { left: wordsOn(parts.flatMap(p => p.left)), right: wordsOn(parts.flatMap(p => p.right)) };
    // An arrowhead, then the words, then the upright lines.
    const strip = { left: EDGE + (words.left && words.left + 8), right: EDGE + (words.right && words.right + 8) };
    const need = parts.length || l < columns - 1 ? strip.left + strip.right + Math.max(0, count - 1) * TRACK : 0;
    tracks.push({ parts, count, strip, width: Math.max(need, l < columns - 1 ? 44 + boxed : 0) });
  }
  const inner = tracks.slice(0, -1);
  const spare = room - 2 * side - columns * column - tracks.reduce((sum, t) => sum + t.width, 0);
  if (spare > 0) for (const t of inner) t.width = Math.max(t.width, Math.min(widest, t.width + spare / inner.length));
  let x = side;
  return tracks.map(t => {
    const left = x;
    const lane = left + column;
    const free = t.width - t.strip.left - t.strip.right - Math.max(0, t.count - 1) * TRACK;
    for (const part of t.parts) part.x = lane + t.strip.left + Math.max(0, free) / 2 + (part.track || 0) * TRACK;
    x = lane + t.width;
    return { left, right: lane, end: x };
  });
}

function pathOf(net, end, parts, middleOf) {
  const { from, back } = net;
  const own = parts.get(back ? from.column - 1 : from.column);
  const start = (back ? own.right : own.left).find(s => s.item === from && !s.end);
  const points = [{ x: middleOf(from) + (back ? -1 : 1) * from.width / 2, y: start.y }];
  const turn = (part, y) => {
    if (!part.level) points.push({ x: part.x, y: points.at(-1).y }, { x: part.x, y });
  };
  const same = !back && end.item.column === from.column;
  const step = back ? -1 : 1;
  const lastLane = back ? end.item.column : same ? from.column : end.item.column - 1;
  for (let lane = back ? from.column - 1 : from.column; lane !== lastLane; lane += step) turn(parts.get(lane), middle(net.rows.get(back ? lane : lane + 1)));
  const last = parts.get(lastLane);
  const stop = [...last.left, ...last.right].find(s => s.end === end);
  turn(last, stop.y);
  const right = back || same;
  points.push({ x: middleOf(end.item) + (right ? 1 : -1) * end.item.width / 2, y: stop.y });
  const tip = points.at(-1);
  return { points, x: tip.x + (right ? 1 : -1) * (EDGE + 2 + end.words / 2), y: tip.y, width: end.words };
}

// =============================================================================
// 6. Public
// =============================================================================

/** Places every node and draws every link on the grid of ``placed`` (placeInColumns). */
export function routeLayers(nodes, links, sizeOf, placed, options) {
  const items = makeItems(nodes, placed.place, sizeOf);
  const nets = makeNets(links, items);
  addRows(nets, items);
  const lanes = new Map();
  const partsOf = new Map(nets.map(net => [net, laneParts(net)]));
  for (const parts of partsOf.values()) for (const [lane, part] of parts) push(lanes, lane, part);
  reservePorts(items, lanes);
  const cells = makeCells(items);
  const ties = order(cells, pairsOf(lanes));
  const bands = heights(cells, ties, { ...options, shelves: placed.shelves });
  setPorts(items);
  for (const parts of lanes.values()) parts.forEach(measurePart);
  const columns = setWidths(lanes, placed.columns, options);
  const middleOf = item => {
    const { left, right } = columns[item.column];
    if (item.width >= right - left) return (left + right) / 2;
    return item.sides.R.length > item.sides.L.length ? right - item.width / 2 : left + item.width / 2;
  };
  const edges = new Map();
  for (const net of nets) for (const end of net.ends) edges.set(end.index, pathOf(net, end, partsOf.get(net), middleOf));
  const boxes = new Map();
  for (const node of nodes) {
    const item = items.get(node.id);
    boxes.set(node.id, { x: middleOf(item), y: middle(item), width: item.width, height: item.card, foot: item.foot, column: item.column });
  }
  return { boxes, edges, columns, bands, width: columns.at(-1).end + options.side, height: bands.at(-1).bottom + options.below };
}
