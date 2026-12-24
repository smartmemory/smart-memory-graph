// The legend: one key per mark or link a view can draw, and none for what it cannot (polish round 3).
const labels = {
  decision: 'Decision in force', note: 'Source note', proposed: 'Proposed (not saved)', retired: 'Replaced',
  review: 'Needs review', conflict: 'Conflict', replaces: 'Replaces', 'would-replace': 'Draft would replace',
  depends: 'Depends on (the arrow shows which way a change travels)', scoped: 'Kept both (scoped)', settled: 'Settled conflict', ripple: 'Review ripple',
  source: 'Comes from a note',
};

/** The one-decision view can draw every one of these. */
export const ONE_DECISION_KEYS = ['decision', 'note', 'proposed', 'retired', 'conflict', 'review', 'replaces',
  'would-replace', 'depends', 'settled', 'ripple', 'source'];

const mapEdgeKeys = { supersedes: 'replaces', depends_on: 'depends', contradicts: 'conflict', scoped: 'scoped' };

/** The keys the all-decisions map can draw for this workspace: decisions only (no notes), the link kinds the map
 *  holds on any date, today's review marks, and the draft's marks when a draft is shown. */
export function mapLegendKeys(map, draft) {
  const keys = new Set(['decision']);
  if (map.data.nodes.some(n => n.retiredAt)) keys.add('retired');
  if ((map.review || []).length) keys.add('review');
  for (const e of map.data.edges) if (mapEdgeKeys[e.type]) keys.add(mapEdgeKeys[e.type]);
  if (draft) {
    keys.add('proposed');
    if (draft.replaces?.length) keys.add('would-replace').add('retired');
    if (draft.conflicts?.length) keys.add('conflict');
    if (draft.review?.some(r => r.state !== 'reviewed')) keys.add('review').add('ripple');
  }
  return Object.keys(labels).filter(key => keys.has(key));
}

export default function EffectsLegend({ keys = ONE_DECISION_KEYS }) {
  return <section className="de-legend" aria-label="Legend"><h3>Legend</h3>
    <ul>{keys.map(kind => <li key={kind} data-key={kind}>
      <i aria-hidden="true" className={'de-key de-key-' + kind} />{labels[kind]}
    </li>)}</ul>
  </section>;
}
