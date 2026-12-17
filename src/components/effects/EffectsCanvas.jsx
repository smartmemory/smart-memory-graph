import { useId, useMemo, useState } from 'react';
import EffectsViewport from './EffectsViewport';
import dagre from 'dagre';
import { dependencyLayout, packedLayout, SMALL_MAP } from './mapLayout';

// A decision card has room for four lines of its text (polish round 3); a source note is a small chip.
const width = 224;
const height = 150;
const LABEL_CHARS = 96;

export const nodeSize = node => node.type === 'note' ? { width: 150, height: 44 } : { width, height };

/** A card's text cut at a word boundary with an ellipsis, never mid-word. The full text stays in the hover title and
 *  the detail panel; stored data is untouched. */
export function clipLabel(text, max = LABEL_CHARS) {
  const value = String(text || '').trim();
  if (value.length <= max) return value;
  const space = value.slice(0, max + 1).lastIndexOf(' ');
  const cut = space >= max * 0.6 ? space : max;
  return value.slice(0, cut).replace(/[\s,;:.\-\u2013\u2014(]+$/, '') + '\u2026';
}

// `groups`: the all-decisions map packs each area (a decision's domain) into a labelled box, the boxes in rows that
// fill the canvas width (mapLayout.js). Without areas it is the plain left-to-right layout.
function layout(nodes, links, extras, groups, aspect) {
  // WEB-REFINE-EFFECTS-1: a small map is one dependency graph with the area named on each card (no boxes).
  if (groups && nodes.some(n => n.area)) {
    return nodes.length > SMALL_MAP ? packedLayout(nodes, links, nodeSize, aspect) : dependencyLayout(nodes, links, nodeSize);
  }
  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir: 'LR', ranksep: 28, nodesep: 30, marginx: 22, marginy: 24 });
  graph.setDefaultEdgeLabel(() => ({}));
  nodes.forEach(n => graph.setNode(n.id, nodeSize(n)));
  links.forEach((link, i) => graph.setEdge(link.source, link.target,
    { width: Math.max(32, link.label.length * 7 + 12), height: 22, labelpos: 'c' }, String(i)));
  extras.forEach(({ key, anchor }) => {
    graph.setNode(key, { width: 158, height: 44 });
    if (graph.hasNode(anchor)) graph.setEdge(anchor, key, {});
  });
  dagre.layout(graph);
  return graph;
}

export function areaTitle(area) {
  return area.replace(/[-_]+/g, ' ').replace(/^./, c => c.toUpperCase());
}

// The boxes are drawn under the links and their titles over them, so a link between areas never hides a title.
function AreaBoxes({ graph, titles = false }) {
  return (graph.areas?.() || []).map(box => {
    const x = box.x - box.width / 2;
    const y = box.y - box.height / 2;
    return titles
      ? <text key={box.label} className="de-area-title" x={x + 14} y={y + 22}>{areaTitle(box.label)}</text>
      : <g key={box.label} className="de-area" data-area={box.label}>
        <rect x={x} y={y} width={box.width} height={box.height} rx="12" />
      </g>;
  });
}

/** What a card is: its area when no box names it (WEB-REFINE-EFFECTS-1), else its kind. */
export function cardKind(node, graph = null) {
  if (node.type === 'note') return 'Source note';
  if (node.type === 'entity') return 'Subject';
  return node.area && !graph?.areas ? areaTitle(node.area) : 'Decision';
}

export function FreshnessChip({ result }) {
  if (!result) return null;
  if (result.kind === 'computed') return <span className="de-chip">computed now</span>;
  return <span className="de-chip" data-stale={result.stale || undefined}>
    {result.stale ? '◷ stale · ' : ''}checked <time dateTime={result.checked_as_of}>{result.checked_as_of}</time>
  </span>;
}

function markers(id) {
  return ['link', 'ripple', 'conflict', 'why', 'replaces'].map(kind =>
    <marker key={kind} id={id + kind} viewBox="0 0 12 12" refX="11" refY="6"
      markerWidth="9" markerHeight="9" orient="auto" className={'de-marker de-' + kind}>
      <path d={kind === 'conflict' ? 'M0 1L8 6L0 11Z M10 1V11' : 'M1 1L10 6L1 11Z'} />
    </marker>);
}

function Edge({ edge, geometry, marker, dim, onConflict, onSuggestion }) {
  const { x, y, points, width: w } = geometry;
  const d = points.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join(' ');
  const hasButton = !!edge.partner;
  return <g data-edge={edge.kind} data-source={edge.source} data-target={edge.target}
    className={'de-edge de-' + edge.kind} data-dimmed={dim || undefined}>
    <title>{edge.suggestion ? 'Suggested by decision dependencies' : edge.label}{!hasButton && edge.freshness?.stale ? ' · stale' : ''}</title>
    <path d={d} strokeDasharray={edge.dashed ? '7 3' : undefined} markerEnd={'url(#' + marker + ')'} />
    {edge.suggestion ? <foreignObject x={x - w / 2 - 6} y={y - 14} width={w + 12} height="30">
      <button className="de-link-button" aria-label={`Link details: ${edge.source} to ${edge.target}`}
        onClick={() => onSuggestion(edge.suggestion)}>{edge.label || 'ⓘ'}</button>
    </foreignObject> : hasButton ? <foreignObject x={x - w / 2 - 6} y={y - 14} width={w + 12} height="30">
      <button className="de-link-button" onClick={() => onConflict(edge.partner)}>{edge.label}</button>
    </foreignObject> : <g className="de-edge-label">
      <rect x={x - w / 2} y={y - 9} width={w} height="18" rx="8" />
      <text x={x} y={y + 4} textAnchor="middle">{edge.label}</text>
    </g>}
  </g>;
}

export function reviewLabel(state) {
  if (state === 'preview') return 'Would need review';
  if (state === 'checking') return 'Checking';
  return 'Needs review';
}

export function nodeState(node, effects, date, choices, cardDate = formatDate) {
  const today = date === effects.today;
  const focus = node.id === effects.focus;
  const ghost = focus && effects.phase !== 'standing';
  const held = ghost && effects.phase === 'held';
  const review = today ? effects.review.find(r => r.id === node.id && r.state !== 'reviewed') : undefined;
  const retiring = today && effects.phase === 'draft' && effects.replaces.includes(node.id);
  const retired = node.retiredAt && node.retiredAt <= date;
  const conflict = today && effects.conflicts.some(c => (focus || c.id === node.id) && !choices[c.id] && !c.resolution);
  const tags = [];
  if (ghost) tags.push(held ? 'held' : 'proposed');
  if (retiring) tags.push('retiring');
  if (retired) tags.push((node.retirement || 'replaced') + ' ' + cardDate(node.retiredAt));
  if (conflict) tags.push('× conflict');
  if (today && node.viaSuggested && (effects.suggestedLinks ?? 'dashed') === 'dashed') tags.push('via suggested link');
  if (review) tags.push('R' + review.hop + ' · ' + reviewLabel(review.state).toLowerCase());
  if ((node.ruleKind || node.check) && today) tags.push('check ' + ({ compiled: 'ok', unchecked: '?', stale: 'stale' })[node.check || 'unchecked']);
  const partner = conflict && !focus;
  return { ghost, held, partner, fading: !!(retiring || retired), review, tags };
}

export function formatDate(date) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00Z'));
}

// Use one calendar context for both ends of a replacement, even during replay.
export function cardDateFormatter(nodes, today) {
  const year = today.slice(0, 4);
  const crossYear = nodes.some(n => n.validFrom?.slice(0, 4) !== year || (n.retiredAt && n.retiredAt.slice(0, 4) !== year));
  return crossYear ? date => formatDate(date) + ' ' + date.slice(0, 4) : formatDate;
}

export default function EffectsCanvas({ loading, dateNodes = null, nodes, links, effects, date, path, choices, extras, onSelect, onConflict, onSuggestion, groups = false, empty, maxFit }) {
  const cardDate = cardDateFormatter(dateNodes ?? nodes, effects.today ?? date);
  const id = 'de' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [aspect, setAspect] = useState(1.8);
  const graph = useMemo(() => layout(nodes, links, extras, groups, aspect), [nodes, links, extras, groups, aspect]);
  if (!nodes.length) return <p className="de-empty" aria-busy={loading}>{empty || 'No rules in force on this date.'}</p>;
  const { width: w, height: h } = graph.graph();
  return <EffectsViewport loading={loading} key={w + ':' + h} width={w} height={h} maxFit={maxFit}
      onSize={groups ? size => setAspect(Math.round(10 * Math.min(3, Math.max(0.8, size.width / size.height))) / 10) : undefined}>
      <defs>{markers(id)}</defs>
      {groups && <AreaBoxes graph={graph} />}
      {links.map((edge, i) => {
        const marker = edge.kind === 'supersedes' ? 'replaces' : ['conflict', 'ripple', 'why', 'replaces'].includes(edge.kind) ? edge.kind : 'link';
        return <Edge key={i} edge={edge} geometry={graph.edge(edge.source, edge.target, String(i))}
          dim={path.length > 0 && edge.kind !== 'why'} marker={id + marker} onConflict={onConflict} onSuggestion={onSuggestion} />;
      })}
      {groups && <AreaBoxes graph={graph} titles />}
      {extras.map(extra => {
        const { x, y } = graph.node(extra.key);
        const points = graph.edge(extra.anchor, extra.key)?.points;
        return <g key={extra.key} data-stub={extra.stub || undefined} data-dimmed={path.length > 0 || undefined}>
          {points && <polyline className="de-dotted" points={points.map(p => p.x + ',' + p.y).join(' ')} />}
          <foreignObject x={x - 79} y={y - 22} width="158" height="44" className="de-pill-wrap">
            <button className="de-pill" onClick={extra.onClick} disabled={!extra.onClick}>{extra.label}</button>
          </foreignObject>
        </g>;
      })}
      {nodes.map(node => {
        const p = graph.node(node.id);
        const state = nodeState(node, effects, date, choices, cardDate);
        const step = path.indexOf(node.id);
        const size = nodeSize(node);
        return <foreignObject key={node.id} x={p.x - size.width / 2} y={p.y - size.height / 2}
          width={size.width} height={size.height} data-node={node.id} data-kind={node.type} data-dimmed={path.length > 0 && step < 0 || undefined}>
          <button className="de-node" data-kind={node.type} onClick={() => onSelect(node.id)} title={String(node.label || '').trim()}
            data-conflict={state.partner || undefined}
            data-ghost={state.ghost || undefined} data-retired={state.fading || undefined}
            data-review={state.review?.hop} style={{ '--hop': state.review?.hop || 0 }}>
            <span className="de-meta">{step >= 0 && <b className="de-step"> {step + 1} </b>}
              {cardKind(node, graph)} · {cardDate(node.validFrom)}</span>
            <strong>{clipLabel((state.ghost ? 'Draft: ' : '') + node.label)}</strong>
            <span className="de-tags">{state.tags.map(tag => <span key={tag}>{tag}</span>)}
              {state.review?.freshness.stale && <span>◷ stale</span>}</span>
          </button>
        </foreignObject>;
      })}
  </EffectsViewport>;
}
