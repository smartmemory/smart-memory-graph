import { useEffect, useId, useMemo, useState } from 'react';
import EffectsViewport from './EffectsViewport';
import { areaTitle, cardDateFormatter, cardFace, cardKind, FOOT, groupFace, nameOf, nodeState, reviewLabel, textMeasurer, wordsOf } from './cards';
import { effectsLayout, isBoxed } from './mapLayout';
import { TOP } from './layeredLayout';
import { WORDS } from './layeredRoutes';
import { groupsTitle, stepTitle } from './folds';

export { areaTitle, cardDateFormatter, cardKind, clipLabel, formatDate, nameOf, nodeSize, nodeState, reviewLabel } from './cards';

const CORNER = 8;

// =============================================================================
// 1. Small parts
// =============================================================================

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

function StepTitles({ graph, reach, stacks }) {
  if (!reach) return null;
  const byKey = new Map(stacks.map(s => [s.key, s]));
  const total = (ids, what) => ids.reduce((sum, id) => sum + byKey.get(id)[what], 0);
  return graph.steps().map(step => {
    const title = step.ids.every(id => byKey.has(id)) ? groupsTitle(step.step, total(step.ids, 'count'), total(step.ids, 'suggested')) : stepTitle(step, reach);
    return title && <text key={step.step} className="de-column-title" x={step.left + 1} y={TOP - 9}>{title}</text>;
  });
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
    <marker key={kind} id={id + kind} viewBox="0 0 12 12" refX="10.5" refY="6" markerUnits="userSpaceOnUse"
      markerWidth="13" markerHeight="13" orient="auto" className={'de-marker de-' + kind}>
      <path d={kind === 'conflict' ? 'M0 1L8 6L0 11Z M10 1V11' : 'M1 1L10 6L1 11Z'} />
    </marker>);
}

// =============================================================================
// 2. Links
// =============================================================================

/** Level and upright stretches with round corners. */
export function pathData(points) {
  const spots = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.5);
  return spots.map((p, i) => {
    if (!i) return 'M' + p.x + ' ' + p.y;
    const next = spots[i + 1];
    if (!next) return 'L' + p.x + ' ' + p.y;
    const toward = q => {
      const far = Math.hypot(q.x - p.x, q.y - p.y);
      const step = Math.min(CORNER, far / 2) / far;
      return (p.x + (q.x - p.x) * step) + ' ' + (p.y + (q.y - p.y) * step);
    };
    return 'L' + toward(spots[i - 1]) + 'Q' + p.x + ' ' + p.y + ' ' + toward(next);
  }).join('');
}

function EdgeWords({ edge, ends, geometry: { x, y, width: w }, onConflict, onSuggestion }) {
  const words = wordsOf(edge);
  if (!words) return null;
  if (edge.suggestion || edge.partner) return <foreignObject x={x - w / 2} y={y - WORDS / 2} width={w} height={WORDS}>
    {edge.suggestion
      ? <button className="de-link-button" aria-label={`Link details: ${ends[0]} to ${ends[1]}`} onClick={() => onSuggestion(edge.suggestion)}>{words}</button>
      : <button className="de-link-button" onClick={() => onConflict(edge.partner)}>{words}</button>}
  </foreignObject>;
  return <g className="de-edge-label">
    <rect x={x - w / 2} y={y - 9} width={w} height="18" rx="4" />
    <text x={x} y={y + 4} textAnchor="middle">{words}</text>
  </g>;
}

function Edge({ edge, ends, geometry, marker, dim, near, ...actions }) {
  if (!geometry) return null;
  const own = near != null && (edge.source === near || edge.target === near);
  const stale = !edge.partner && edge.freshness?.stale;
  return <g data-edge={edge.kind} data-source={edge.source} data-target={edge.target} data-own={own || undefined}
    data-quiet={(near != null && !own) || undefined} className={'de-edge de-' + edge.kind} data-dimmed={dim || undefined}>
    <title>{edge.suggestion ? 'Suggested by decision dependencies' : edge.kind === 'ripple' ? ends.join(' ' + edge.label + ' ') : edge.label}{stale ? ' · stale' : ''}</title>
    <path d={pathData(geometry.points)} strokeDasharray={edge.dashed ? '7 3' : undefined} markerEnd={'url(#' + marker + ')'} />
    <EdgeWords edge={edge} ends={ends} geometry={geometry} {...actions} />
  </g>;
}

// =============================================================================
// 3. Cards
// =============================================================================

function Card({ node, card, box, step, dim, quiet, onSelect }) {
  const { state, face, meta } = card;
  return <foreignObject x={box.x - box.width / 2} y={box.y - box.height / 2} width={box.width} height={box.height}
    data-node={node.id} data-kind={node.type} data-dimmed={dim || undefined} data-quiet={quiet || undefined}>
    <button className="de-node" data-kind={node.type} onClick={() => onSelect(node.id)} title={String(node.label || '').trim()}
      data-conflict={state.partner || undefined} data-chosen={state.chosen || undefined}
      data-ghost={state.ghost || undefined} data-retired={state.fading || undefined}
      data-review={state.review?.hop} style={{ '--hop': state.review?.hop || 0 }}>
      <span className="de-meta">{step >= 0 && <b className="de-step"> {step + 1} </b>}
        {state.chosen && <b>Chosen decision · </b>}{meta}</span>
      <strong>{face.title}</strong>
      {card.tags.length > 0 && <span className="de-tags">{card.tags.map(tag => <span key={tag}>{tag}</span>)}</span>}
    </button>
  </foreignObject>;
}

/** The buttons hung under a card: its fold, and what the server left out. */
function Foot({ box, extras, dim, quiet }) {
  return extras.map((extra, i) => <foreignObject key={extra.key} x={box.x - box.width / 2 + 10} width={box.width - 20} height={FOOT}
    y={box.y + box.height / 2 + i * FOOT} data-stub={extra.stub || undefined} data-dimmed={dim || undefined} data-quiet={quiet || undefined}>
    <button className="de-pill" onClick={extra.onClick} disabled={!extra.onClick} aria-expanded={extra.open}>
      {extra.open != null && <span aria-hidden="true">{extra.open ? '− ' : '+ '}</span>}{extra.label}</button>
  </foreignObject>);
}

const stackSays = stack => stack.label + (stack.note && ' (' + stack.note + ')');

/** The decisions not drawn beside a box: how many, how they are tied to it, the strongest names. A click draws them. */
function Stack({ stack, face, box, dim, quiet, onStack }) {
  const says = stackSays(stack);
  return <foreignObject x={box.x - box.width / 2} y={box.y - box.height / 2} width={box.width} height={box.height}
    data-fold={stack.key} data-dimmed={dim || undefined} data-quiet={quiet || undefined}>
    <button className="de-group" aria-expanded={false} onClick={() => onStack(stack.anchor)} aria-label={says + ': ' + stack.of + '. Open: ' + stack.names.join(' ')}
      title={says + ': ' + stack.of + '\n\n' + stack.names.join('\n')}>
      <strong><span aria-hidden="true">+ </span>{face.label}</strong>
      {face.lines.map((line, i) => <span key={i} data-note={(face.noted && !i) || undefined}>{line}</span>)}
    </button>
  </foreignObject>;
}

/** The whole text over a card whose words were cut, while the keyboard is on it (the mouse gets the title). */
function FullText({ node, card, box }) {
  if (!card?.face.clipped) return null;
  return <foreignObject className="de-full" aria-hidden="true" x={box.x - box.width / 2} y={box.y - box.height / 2} width={box.width} height={box.height}>
    <div style={{ minHeight: box.height }}>{node.label}</div></foreignObject>;
}

function StackNames({ stack, box }) {
  return <foreignObject className="de-full" aria-hidden="true" x={box.x - box.width / 2} y={box.y - box.height / 2} width={box.width} height={box.height}>
    <div data-names><strong>{stackSays(stack)}</strong>{stack.names.map((name, i) => <span key={i}>{name}</span>)}</div></foreignObject>;
}

// =============================================================================
// 4. The canvas
// =============================================================================

/** The canvas size and font once it is on the page; ``fonts`` counts up when a web font arrives. */
function useRoom() {
  const [room, setRoom] = useState(null);
  const [fonts, setFonts] = useState(0);
  useEffect(() => {
    let live = true;
    document.fonts?.ready.then(() => { if (live) setFonts(1); });
    return () => { live = false; };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const measure = useMemo(() => textMeasurer(room?.family), [room?.family, fonts]);
  const onSize = useMemo(() => next => setRoom(old =>
    (old && old.width === next.width && old.height === next.height && old.family === next.family ? old : next)), []);
  return { room: room || undefined, measure, onSize };
}

function useCards({ nodes, dateNodes, effects, date, choices, groups, measure }) {
  return useMemo(() => {
    const cardDate = cardDateFormatter(dateNodes ?? nodes, effects.today ?? date);
    const boxed = isBoxed(nodes, groups);
    return new Map(nodes.map(node => {
      const state = nodeState(node, effects, date, choices, cardDate, !groups);
      const tags = [...state.tags, ...(state.review?.freshness.stale ? ['◷ stale'] : [])];
      const kind = !groups && state.review ? reviewLabel(state.review.state) : cardKind(node, boxed);
      return [node.id, { state, tags, meta: (state.chosen && kind === 'Decision' ? '' : kind + ' · ') + cardDate(node.validFrom),
        face: cardFace(node, (state.ghost ? 'Draft: ' : '') + node.label, tags, measure) }];
    }));
  }, [nodes, dateNodes, effects, date, choices, groups, measure]);
}

/** The box the reader is on, by mouse or keyboard. */
function useNear() {
  const [near, setNear] = useState({ id: null });
  const find = event => { const box = event.target.closest('[data-node], [data-fold]'); return box?.dataset.node ?? box?.dataset.fold ?? null; };
  const set = (id, keys) => setNear(old => (old.id === id && old.keys === keys ? old : { id, keys }));
  return { near, watch: {
    onPointerOver: event => { if (event.pointerType === 'mouse') set(find(event), false); },
    onPointerLeave: () => set(null, false),
    onFocus: event => { if (event.target.matches(':focus-visible')) set(find(event), true); },
    onBlur: () => set(null, false),
  } };
}

/** The groups with their faces, and the nodes and links that place them in the drawing. */
function useStacks(stacks, nodes, links, measure) {
  return useMemo(() => {
    const names = stacks.length > 4 ? 2 : 3;
    return { byKey: new Map(stacks.map(s => [s.key, { stack: s, face: groupFace(s.label, s.names.slice(0, names), measure, s.note) }])),
      nodes: [...nodes, ...stacks.map(s => ({ id: s.key }))],
      links: [...links, ...stacks.map(s => ({ kind: 'fold', label: s.label, ...(s.way === 'up' ? { source: s.key, target: s.anchor } : { source: s.anchor, target: s.key }) }))] };
  }, [stacks, nodes, links, measure]);
}

/** What must be in view at the start: all that is tied to the chosen decision, and for a draft to the rules it touches. */
function firstStep(focus, effects, links) {
  const main = new Set([focus, ...(effects.phase === 'standing' ? [] : effects.replaces)]);
  return links.flatMap(l => (main.has(l.source) ? [l.target] : main.has(l.target) ? [l.source] : []));
}

const NO_STACKS = [];
const MARKERS = { supersedes: 'replaces', conflict: 'conflict', ripple: 'ripple', why: 'why', replaces: 'replaces' };

export default function EffectsCanvas({ loading, dateNodes = null, nodes, links, effects, date, path, choices, extras, onSelect, onConflict, onSuggestion, groups = false, empty, maxFit, reach = null, fold = null, selected = null, stacks = NO_STACKS, onStack }) {
  const id = 'de' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const { room, measure, onSize } = useRoom();
  const cards = useCards({ nodes, dateNodes, effects, date, choices, groups, measure });
  const footOf = useMemo(() => Map.groupBy ? Map.groupBy(extras, e => e.anchor) : extras.reduce((m, e) => m.set(e.anchor, [...(m.get(e.anchor) || []), e]), new Map()), [extras]);
  const focus = groups ? null : effects.focus;
  const { byKey, ...drawn } = useStacks(stacks, nodes, links, measure);
  const graph = useMemo(() => effectsLayout(drawn.nodes, drawn.links, n => byKey.get(n.id)?.face || { ...cards.get(n.id).face, foot: (footOf.get(n.id)?.length || 0) * FOOT },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    { focus, groups, room, measure }), [byKey, cards, footOf, focus, groups, room, measure]);
  const open = useMemo(() => ({ focus, near: focus == null ? [] : firstStep(focus, effects, links) }), [focus, effects, links]);
  const { near, watch } = useNear();
  if (!nodes.length) return <p className="de-empty" aria-busy={loading}>{empty || 'No rules in force on this date.'}</p>;
  const byId = new Map(nodes.map(n => [n.id, n]));
  const on = path.length ? null : byId.has(near.id) || byKey.has(near.id) ? near.id : byId.has(selected) ? selected : null;
  const tied = new Set(on == null ? [] : drawn.links.flatMap(l => (l.source === on || l.target === on ? [l.source, l.target] : [on])));
  return <EffectsViewport loading={loading} graph={graph} maxFit={maxFit} open={open} fold={fold} onSize={onSize} weigh={id => byKey.get(id)?.stack.count || 1}>
    <defs>{markers(id)}</defs>
    <g {...watch}>
      {groups && <AreaBoxes graph={graph} />}
      <StepTitles graph={graph} reach={reach} stacks={stacks} />
      {drawn.links.map((edge, i) => <Edge ends={[nameOf(byId.get(edge.source)), nameOf(byId.get(edge.target))]} key={i} edge={edge} geometry={graph.edge(edge.source, edge.target, i)} near={on}
        dim={path.length > 0 && edge.kind !== 'why'} marker={id + (MARKERS[edge.kind] || 'link')} onConflict={onConflict} onSuggestion={onSuggestion} />)}
      {groups && <AreaBoxes graph={graph} titles />}
      {graph.order().flatMap(key => {
        const step = path.indexOf(key);
        const shared = { box: graph.node(key), dim: path.length > 0 && step < 0, quiet: on != null && !tied.has(key) };
        if (byKey.has(key)) return <Stack key={key} {...byKey.get(key)} onStack={onStack} {...shared} />;
        return [<Card key={key} node={byId.get(key)} card={cards.get(key)} step={step} onSelect={onSelect} {...shared} />,
          footOf.has(key) && <Foot key={'foot:' + key} extras={footOf.get(key)} {...shared} />];
      })}
      {near.keys && byKey.has(near.id) && <StackNames stack={byKey.get(near.id).stack} box={graph.node(near.id)} />}
      {near.keys && byId.has(near.id) && <FullText node={byId.get(near.id)} card={cards.get(near.id)} box={graph.node(near.id)} />}
    </g>
  </EffectsViewport>;
}
