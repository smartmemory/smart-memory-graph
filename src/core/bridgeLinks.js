// UX-GRAPH-HIDE-EXTRACTED-BY-DEFAULT-1: when extracted details (entity nodes) are hidden, two
// memories (decisions, notes) that were joined only THROUGH a hidden entity would fall apart into
// loose dots. A bridge link draws that relation directly, lighter, labelled by the shared things.
//
// Rule (view only, nothing stored):
//   1. For each hidden entity, collect the shown memory nodes it is linked to (either direction).
//      An entity linked to fewer than 2 shown memories joins nothing; one linked to more than
//      MAX_SHARERS is too generic to say anything about a pair and is skipped.
//   2. Every pair of those memories shares that entity. Pairs that already have a shown direct
//      link get no bridge.
//   3. Pairs are ranked by how many hidden things they share (more first), then by how specific
//      the rarest shared thing is (fewer sharers first), then by id for a stable result.
//   4. Bridges are taken in that order while both ends have fewer than PER_NODE bridges, up to
//      MAX_TOTAL in all.

export const BRIDGE_EDGE_TYPE = 'SHARED_DETAIL';
export const BRIDGE_LIMITS = Object.freeze({ MAX_SHARERS: 40, PER_NODE: 3, MAX_TOTAL: 400, MAX_LABELS: 3 });

const pairKey = (a, b) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);

/**
 * @param {Array<{id:string,label?:string,category?:string}>} nodes - every loaded node
 * @param {Array<{source:string,target:string,type?:string}>} edges - every loaded edge
 * @param {Set<string>} shownIds - ids of the nodes the filters show
 * @param {{ shownEdge?: (edge) => boolean, limits?: object }} [opts]
 * @returns {Array<{id:string,source:string,target:string,via:string[],shared:number}>}
 */
export function computeBridgeLinks(nodes, edges, shownIds, opts = {}) {
  const limits = { ...BRIDGE_LIMITS, ...(opts.limits || {}) };
  const shownEdge = opts.shownEdge || (() => true);
  const byId = new Map();
  for (const n of nodes || []) if (n && n.id) byId.set(n.id, n);
  const isShownMemory = (id) => shownIds.has(id) && byId.get(id)?.category !== 'entity';
  const isHiddenEntity = (id) => !shownIds.has(id) && byId.get(id)?.category === 'entity';

  // Step 1: hidden entity -> shown memories; and the pairs already linked directly.
  const sharers = new Map();
  const direct = new Set();
  const addSharer = (entityId, memId) => {
    if (!sharers.has(entityId)) sharers.set(entityId, new Set());
    sharers.get(entityId).add(memId);
  };
  for (const e of edges || []) {
    const { source, target } = e;
    if (!source || !target || source === target) continue;
    if (shownIds.has(source) && shownIds.has(target) && shownEdge(e)) direct.add(pairKey(source, target));
    if (isHiddenEntity(source) && isShownMemory(target)) addSharer(source, target);
    else if (isHiddenEntity(target) && isShownMemory(source)) addSharer(target, source);
  }

  // Step 2: pairs sharing a hidden entity.
  const pairs = new Map();
  for (const [entityId, mems] of sharers) {
    if (mems.size < 2 || mems.size > limits.MAX_SHARERS) continue;
    const list = [...mems].sort();
    const label = byId.get(entityId)?.label || entityId;
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const key = pairKey(list[i], list[j]);
        if (direct.has(key)) continue;
        let p = pairs.get(key);
        if (!p) {
          p = { a: list[i], b: list[j], via: [], rarest: Infinity };
          pairs.set(key, p);
        }
        p.via.push({ label, size: mems.size });
        p.rarest = Math.min(p.rarest, mems.size);
      }
    }
  }

  // Step 3: rank.
  const ranked = [...pairs.values()].sort((x, y) => (
    y.via.length - x.via.length || x.rarest - y.rarest || (x.a < y.a ? -1 : x.a > y.a ? 1 : 0) || (x.b < y.b ? -1 : 1)
  ));

  // Step 4: take within the caps.
  const perNode = new Map();
  const out = [];
  for (const p of ranked) {
    if (out.length >= limits.MAX_TOTAL) break;
    if ((perNode.get(p.a) || 0) >= limits.PER_NODE || (perNode.get(p.b) || 0) >= limits.PER_NODE) continue;
    perNode.set(p.a, (perNode.get(p.a) || 0) + 1);
    perNode.set(p.b, (perNode.get(p.b) || 0) + 1);
    const via = p.via.sort((x, y) => x.size - y.size || (x.label < y.label ? -1 : 1)).map((v) => v.label);
    out.push({ id: `bridge:${pairKey(p.a, p.b).replace('\u0000', '|')}`, source: p.a, target: p.b, via, shared: via.length });
  }
  return out;
}

/** Hover text for a bridge: "Both mention Postgres, Redis +2". */
export function bridgeLabel(via, max = BRIDGE_LIMITS.MAX_LABELS) {
  const list = via || [];
  const head = list.slice(0, max).join(', ');
  return list.length > max ? `Both mention ${head} +${list.length - max}` : `Both mention ${head}`;
}

/** Cytoscape element for a bridge link. */
export function bridgeToCyElement(bridge) {
  return {
    group: 'edges',
    data: {
      id: bridge.id,
      source: bridge.source,
      target: bridge.target,
      type: BRIDGE_EDGE_TYPE,
      bridge: true,
      via: bridge.via,
      bridgeLabel: bridgeLabel(bridge.via),
      weight: Math.min(2, 0.4 + 0.2 * bridge.shared),
    },
    classes: 'bridge',
  };
}
