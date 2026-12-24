const rankByKind = { focus: 0, retiring: 1, conflict: 2, review: 3, why: 4, neighbour: 5 };

export function visibleReview(effects) {
  return effects.review.filter(item => item.state !== 'reviewed');
}

/** The most cards one decision opens with, and the most of them from its first step. All of them can be read at once on
 *  a 1080p screen; more than that is grouped (folds.js). */
const OPENING = 14;
const FIRST_STEP = 12;

// Pick the focused window before layout. Never query an adapter to fill a gap.
// ``hidden`` holds the nodes that did not fit; ``overflow`` counts them after what the server itself left out.
export function focusWindow(data, effects, date, showRetired, path) {
  const today = date === effects.today;
  const draft = effects.phase !== 'standing';
  const retire = new Set(today ? effects.replaces : []);
  const conflicts = new Set(today ? effects.conflicts.map(c => c.id) : []);
  const reviews = new Map(today ? visibleReview(effects).map(r => [r.id, r]) : []);
  const why = new Set(path);
  const overflow = [];
  const hidden = [];
  for (const stub of effects.overflow || []) {
    if (stub.date === date && stub.count > 0) overflow.push({ ...stub });
  }
  const candidates = [];
  for (const node of data.nodes) {
    if (node.validFrom > date || (!today && draft && node.id === effects.focus)) continue;
    if (node.retiredAt < date && !showRetired && !why.has(node.id)) continue;
    let kind = 'neighbour';
    const hop = node.hop;
    if (node.id === effects.focus) kind = 'focus';
    else if (retire.has(node.id)) kind = 'retiring';
    else if (conflicts.has(node.id)) kind = 'conflict';
    // Ripples have no hop limit (DEMO-1204-RIPPLE-NO-HOP-LIMIT-1): a review node is drawn or grouped at any hop.
    else if (reviews.has(node.id)) kind = 'review';
    else if (why.has(node.id)) kind = 'why';
    // Steps from the decision in question: for a draft, from the rules it touches.
    const step = ['focus', 'retiring', 'conflict', 'why'].includes(kind) || why.has(node.id) ? 0
      : draft && kind === 'review' ? reviews.get(node.id).hop : Math.max(1, hop || 1);
    candidates.push({ node, kind, hop, step });
  }
  candidates.sort((a, b) => a.step - b.step || rankByKind[a.kind] - rankByKind[b.kind] || (b.node.importance || 0) - (a.node.importance || 0));
  const nodes = [];
  let subjects = 0;
  const steps = [...new Set(candidates.map(c => c.step))];
  let full = false;
  for (const step of steps) {
    const members = candidates.filter(c => c.step === step);
    // On an earlier date the nearest decisions may stand farther out: that step then opens the view, as step 1 does,
    // so there is a card to hang the groups on whenever there is a decision at all.
    const opens = step === 1 || (step > 1 && !nodes.length);
    // A step farther out is drawn whole or not at all.
    if (step > 1 && !opens && nodes.length + members.length > OPENING) full = true;
    members.forEach(({ node, hop }, i) => {
      const subjectFits = node.type !== 'entity' || subjects < 5 || why.has(node.id);
      if (!full && subjectFits && (!opens || i < FIRST_STEP || candidates.length <= OPENING)) {
        if (node.type === 'entity') subjects++;
        nodes.push(node);
      } else {
        overflow.push({ hop, branchId: node.id, count: 1 });
        hidden.push(node);
      }
    });
  }
  return { nodes, hidden, overflow };
}

export function graphLinks(data, effects, nodes, today, path, choices) {
  const ids = new Set(nodes.map(n => n.id));
  const links = [];
  const add = (source, target, kind, label, extra = {}) => {
    if (ids.has(source) && ids.has(target)) links.push({ source, target, kind, label, ...extra });
  };
  const suggested = data.edges.filter(e => e.type === 'depends_on' && e.suggested);
  const hasSuggestedParent = (id, via) => suggested.some(e => e.source === id && e.target === via);
  if (today) {
    for (const id of effects.replaces) add(effects.focus, id, 'replaces', 'replaces');
    for (const c of effects.conflicts) {
      const pending = choices[c.id];
      const kind = c.resolution ? 'settled' : pending ? 'pending' : 'conflict';
      const settled = c.resolution?.choice;
      const label = (settled === 'keep_both_scoped' ? 'scoped' : settled) || (pending ? 'pending: ' + pending.choice : 'conflict');
      add(effects.focus, c.id, kind, label + (c.freshness?.stale ? ' · ◷ stale' : ''),
        { partner: c.id, freshness: c.freshness });
    }
    for (const r of visibleReview(effects)) {
      if (!hasSuggestedParent(r.id, r.via)) add(r.via, r.id, 'ripple', 'triggers review of');
    }
  }
  const pair = (a, b) => JSON.stringify([a, b].sort());
  const overlayPairs = new Set(links.map(e => pair(e.source, e.target)));
  for (const e of data.edges) {
    const i = path.indexOf(e.source);
    const j = path.indexOf(e.target);
    const onPath = i >= 0 && j >= 0 && Math.abs(i - j) === 1;
    if (e.type === 'depends_on' && e.suggested) {
      if (effects.suggestedLinks === 'suggest_only') continue;
      const dashed = effects.suggestedLinks !== 'treat_as_real';
      add(e.source, e.target, 'depends_on', dashed ? 'suggested' : '', { suggestion: e, dashed });
    } else if (onPath) {
      add(path[Math.min(i, j)], path[Math.max(i, j)], 'why', e.derived ? 'derived' : 'why', { freshness: e.freshness });
    } else if (!e.derived && !overlayPairs.has(pair(e.source, e.target))) {
      const label = { comes_from: 'source', supersedes: 'replaces', depends_on: 'depends on' }[e.type];
      add(e.source, e.target, e.type, label);
    }
  }
  return links;
}

// =============================================================================
// All-decisions map (UX-EFFECTS-ALL-DECISIONS-VIEW-1)
// =============================================================================

const mapLabels = { supersedes: 'replaces', depends_on: 'depends on', contradicts: 'conflicts', scoped: 'scoped' };
const mapKinds = { supersedes: 'supersedes', depends_on: 'depends_on', contradicts: 'conflict', scoped: 'settled' };

/** The marks a node is drawn with on the map: the draft's when one is shown, else today's review marks. */
export function mapEffects(map, draft) {
  if (draft) return draft;
  return { focus: null, today: map.today, phase: 'standing', review: map.review || [], replaces: [], conflicts: [] };
}

/** A draft has no area of its own yet: it is drawn in the area of the first decision it would replace, conflict
 *  with or send to review, so its links stay short. Display only; nothing is stored. */
function withArea(node, draft, map) {
  if (!node || node.area) return node;
  const near = [...(draft.replaces || []), ...(draft.conflicts || []).map(c => c.id), ...(draft.review || []).map(r => r.id)];
  const areas = new Map(map.data.nodes.map(n => [n.id, n.area]));
  const area = near.map(id => areas.get(id)).find(Boolean);
  return area ? { ...node, area } : node;
}

/** Every decision of the map in force or replaced on ``date`` (none made after it), the links between them, and a
 *  draft with what it would replace, conflict with and send to review highlighted among all the others. */
export function mapWindow(map, draft, date, showRetired, choices = {}) {
  const nodes = map.data.nodes.filter(n => n.validFrom <= date && (showRetired || !(n.retiredAt && n.retiredAt <= date)));
  const today = date === map.today;
  const draftNode = today && draft ? withArea(draft.data.nodes.find(n => n.id === draft.focus), draft, map) : null;
  const shown = draftNode && !nodes.some(n => n.id === draftNode.id) ? [...nodes, draftNode] : nodes;
  const ids = new Set(shown.map(n => n.id));
  const links = [];
  for (const e of map.data.edges) {
    if (!ids.has(e.source) || !ids.has(e.target) || !mapLabels[e.type]) continue;
    links.push({ source: e.source, target: e.target, kind: mapKinds[e.type], label: mapLabels[e.type] });
  }
  if (draftNode) links.push(...graphLinks({ edges: [] }, draft, shown, true, [], choices));
  return { nodes: shown, links };
}

/** "Showing N of M decisions", with "at least" when the server could not count them all. */
export function mapCountLabel(info, shownToday) {
  if (!info) return `${shownToday} decisions`;
  const total = (info.totalIsLowerBound ? 'at least ' : '') + info.total;
  return info.truncated ? `Showing ${info.shown} of ${total} decisions` : `${info.total} decisions`;
}
