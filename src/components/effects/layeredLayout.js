// =============================================================================
// The layout of the Effects graph (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1)
// =============================================================================
// dagre places boxes well but draws its lines through them and stacks a wide step in one tall column, so the view has
// its own small layout: columns (layeredColumns.js), then heights and lines (layeredRoutes.js). Plain numbers in and
// out, no page needed. The result answers the few questions the canvas asks: graph(), node(id), edge(source, target, i).

import { placeInColumns } from './layeredColumns.js';
import { routeLayers } from './layeredRoutes.js';

/** The width of a card: five of them, a draft and all it touches, stand side by side on a desktop canvas. */
export const COLUMN = 232;
/** Free space above the boxes: the zoom buttons and the column headings. */
export const TOP = 66;
const SIDE = 24;
const BELOW = 22;
const WIDEST_LANE = 220;
const AREA = { title: 38, pad: 16 };
const ROOM = { width: 1475, height: 720 };

/** A date before the first decision leaves nothing to draw. */
const EMPTY = { graph: () => ({ width: 1, height: 1 }), node: () => undefined, edge: () => undefined, steps: () => [], order: () => [] };

export function layeredLayout(nodes, links, sizeOf, { focus = null, room = ROOM } = {}) {
  if (!nodes.length) return EMPTY;
  const titled = focus == null && nodes.some(n => n.area);
  const known = new Set(nodes.map(n => n.id));
  const drawn = links.map((link, index) => ({ ...link, index })).filter(l => known.has(l.source) && known.has(l.target) && l.source !== l.target);
  const tall = Math.max(380, room.height - TOP - BELOW);
  const heightOf = id => { const { height, foot = 0 } = sizes.get(id); return height + foot + 18; };
  const sizes = new Map(nodes.map(n => [n.id, sizeOf(n)]));
  const placed = placeInColumns(nodes, drawn, { focus, heightOf, limit: tall + 18, aspect: room.width / room.height, columnWidth: COLUMN + 80 });
  const titles = Array.from({ length: placed.shelves }, (_, s) => (placed.groups.some(g => g.shelf === s && g.title) ? AREA.title : 0));
  const routed = routeLayers(nodes, drawn, n => sizes.get(n.id), placed, { column: COLUMN, room: room.width, side: titled ? SIDE + AREA.pad : SIDE,
    widest: WIDEST_LANE, boxed: titled ? 2 * AREA.pad : 0, titled: titles, top: TOP, tall: focus == null ? 0 : Math.min(tall, room.height), between: titled ? 26 : 40, below: BELOW });
  const byIndex = new Map([...routed.edges].map(([i, line]) => [drawn[i].index, line]));
  const areas = placed.groups.filter(g => g.title).map(g => {
    const [first, last] = [routed.columns[g.first], routed.columns[g.first + g.columns.length - 1]];
    const { top, bottom } = routed.bands[g.shelf];
    return { label: g.title, x: (first.left + last.right) / 2, y: (top + bottom) / 2, width: last.right - first.left + 2 * AREA.pad, height: bottom - top };
  });
  return {
    graph: () => ({ width: routed.width, height: routed.height }),
    node: id => routed.boxes.get(id),
    edge: (source, target, index) => byIndex.get(Number(index)),
    ...(titled && { areas: () => areas }),
    /** Each step from the chosen decision and where its columns stand. */
    steps: () => [...new Set(placed.groups[0].columns.map(c => c.step))].map(step => {
      const own = placed.groups[0].columns.map((c, i) => (c.step === step ? i : -1)).filter(i => i >= 0);
      return { step, ids: placed.groups[0].columns.filter(c => c.step === step).flatMap(c => c.ids), left: routed.columns[own[0]].left, right: routed.columns[own.at(-1)].right };
    }),
    /** The ids in reading order: column by column, each from the top. */
    order: () => [...routed.boxes].sort(([, a], [, b]) => a.column - b.column || a.y - b.y).map(([id]) => id),
  };
}
