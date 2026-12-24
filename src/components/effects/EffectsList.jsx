// =============================================================================
// The list view of the effects graph (WEB-REFINE-EFFECTS-1)
// =============================================================================
// The same visible nodes and directed links the canvas draws at the chosen date, as rows: each decision with its area
// and date, the links it starts (named, as buttons to the other decision) and how many links point at it. Built from
// the canvas's own props, so switching between Graph and List never reads anything again.

import { cardDateFormatter, cardKind, clipLabel, nameOf, nodeState } from './EffectsCanvas';

// =============================================================================
// 1. Rows
// =============================================================================

/** One row per node, in the order given; every link appears once as outgoing (on its source) and once as incoming
 *  (on its target). A link kind the list does not know keeps its own label. */
export function listRows(nodes, links) {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const rows = new Map(nodes.map(n => [n.id, { node: n, outgoing: [], incoming: [] }]));
  for (const link of links) {
    const source = byId.get(link.source);
    const target = byId.get(link.target);
    if (!source || !target) continue;
    const label = String(link.label || link.kind || 'link');
    rows.get(source.id).outgoing.push({ ...link, label, other: target });
    rows.get(target.id).incoming.push({ ...link, label, other: source });
  }
  return [...rows.values()];
}

function groupByLabel(items) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.label)) groups.set(item.label, []);
    groups.get(item.label).push(item);
  }
  return [...groups];
}

const heading = label => label.charAt(0).toUpperCase() + label.slice(1);
// Plural verbs for the link labels the views draw; any other label is shown as it is.
const PLURAL = { 'depends on': 'depend on', replaces: 'replace', 'triggers review of': 'trigger review of' };

function incomingLine(label, items) {
  const noun = items.every(i => i.other.type === 'decision' || !i.other.type) ? 'decision' : 'item';
  const n = items.length;
  if (n === 1) return '1 ' + noun + ' ' + label + ' this';
  return n + ' ' + noun + 's ' + (PLURAL[label] || label) + ' this';
}

// =============================================================================
// 2. View
// =============================================================================

function Others({ items, onSelect }) {
  return <ul className="de-list-links">{items.map((item, i) =>
    <li key={item.other.id + ':' + i}><button type="button" className="de-list-link" data-select={item.other.id}
      onClick={() => onSelect(item.other.id)}>{clipLabel(item.other.label, 120)}</button></li>)}</ul>;
}

export default function EffectsList({ nodes, links, effects, date, choices = {}, onSelect, dateNodes = null, empty }) {
  const cardDate = cardDateFormatter(dateNodes ?? nodes, effects.today ?? date);
  const rows = listRows(nodes, links);
  if (!rows.length) return <p className="de-empty">{empty || 'No rules in force on this date.'}</p>;
  return <ul className="de-list" aria-label="Decisions as a list">
    {rows.map(({ node, outgoing, incoming }) => {
      const state = nodeState(node, effects, date, choices, cardDate);
      return <li key={node.id} className="de-list-row" data-node={node.id} data-ghost={state.ghost || undefined}
        data-conflict={state.partner || undefined} data-retired={state.fading || undefined} data-review={state.review?.hop}>
        <span className="de-meta">{cardKind(node)} · {cardDate(node.validFrom)}</span>
        <button type="button" className="de-list-title" data-select={node.id} onClick={() => onSelect(node.id)}>
          {(state.ghost ? 'Draft: ' : '') + nameOf(node)}</button>
        {(state.tags.length > 0 || state.review?.freshness.stale) && <span className="de-tags">{state.tags.map(tag => <span key={tag}>{tag}</span>)}
          {state.review?.freshness.stale && <span>◷ stale</span>}</span>}
        {groupByLabel(outgoing).map(([label, items]) => <div key={'out:' + label} className="de-list-group" data-direction="outgoing">
          <small>{heading(label)}</small><Others items={items} onSelect={onSelect} /></div>)}
        {groupByLabel(incoming).map(([label, items]) => <div key={'in:' + label} className="de-list-group" data-direction="incoming">
          <small>{incomingLine(label, items)}</small><Others items={items} onSelect={onSelect} /></div>)}
      </li>;
    })}
  </ul>;
}
