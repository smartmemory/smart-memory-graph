// The Effects view at the size the web app gives it, with 40 linked decisions (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1).
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import DecisionEffects from '../../src/components/effects/DecisionEffects.jsx';
import forty from './effects-forty.json';
import withdraw from './effects-withdraw.json';
import { crowded, email, pilots, refunds, standing } from './decisionEffects';

// =============================================================================
// 1. Sets of decisions
// =============================================================================

const today = '2026-12-24';
const AREAS = ['data-storage', 'access', 'billing', 'support', 'marketing'];

/** ``ids`` of the 40 around ``focus``, each with its distance from it. */
function part(focus, ids = forty.nodes.map(n => n.id)) {
  const edges = forty.edges.filter(e => ids.includes(e.source) && ids.includes(e.target));
  const hops = new Map([[focus, 0]]);
  for (const [id, hop] of hops) for (const e of edges) {
    const other = e.source === id ? e.target : e.target === id ? e.source : null;
    if (other && !hops.has(other)) hops.set(other, hop + 1);
  }
  return { nodes: forty.nodes.filter(n => hops.has(n.id)).map(n => ({ ...n, hop: hops.get(n.id) })), edges };
}

/** The 40 twice: the copy hangs on d01 as well, so the chosen decision has twice as many dependants. */
function eighty() {
  const copy = id => (id === 'd01' ? id : id + 'b');
  return {
    nodes: [...forty.nodes, ...forty.nodes.filter(n => n.id !== 'd01').map(n => ({ ...n, id: copy(n.id) }))],
    edges: [...forty.edges, ...forty.edges.map(e => ({ ...e, id: e.id + 'b', source: copy(e.source), target: copy(e.target) }))],
  };
}

const oneOf = (data, focus) => ({ data, effects: { data, focus, today, phase: 'standing', policy: 'propose', freshness: { kind: 'computed' },
  replaces: [], conflicts: [], review: [], possibly_related: [], overflow: [], whyPaths: {}, counts: { conflicts: 0, replaced: 0, to_review: 0 } } });
const allOf = data => ({ map: { data, focus: 'workspace', today, phase: 'standing', review: [], freshness: { kind: 'computed' },
  map: { shown: data.nodes.length, total: data.nodes.length, cap: 200, truncated: false } } });
const recorded = ({ data, decisionEffects }) => ({ data, effects: decisionEffects });
const twice = () => ({ nodes: [...forty.nodes, ...forty.nodes.map(n => ({ ...n, id: n.id + 'b' }))],
  edges: [...forty.edges, ...forty.edges.map(e => ({ ...e, id: e.id + 'b', source: e.source + 'b', target: e.target + 'b' }))] });
const inAreas = data => ({ ...data, nodes: data.nodes.map((n, i) => ({ ...n, area: AREAS[i % 7 % AREAS.length] })) });
const THREE = ['d01', 'd02', 'd08'];
const EIGHT = ['d01', 'd02', 'd03', 'd05', 'd08', 'd35', 'd37', 'd38'];

const cases = {
  one: () => oneOf(part('d01'), 'd01'), all: () => allOf(forty), 'one-80': () => oneOf(eighty(), 'd01'), 'all-80': () => allOf(twice()),
  'all-areas': () => allOf(inAreas(forty)), middle: () => oneOf(part('d17'), 'd17'),
  'one-1': () => oneOf(part('d01', ['d01']), 'd01'), 'one-3': () => oneOf(part('d01', THREE), 'd01'), 'one-8': () => oneOf(part('d01', EIGHT), 'd01'),
  'all-1': () => allOf(part('d01', ['d01'])), 'all-3': () => allOf(part('d01', THREE)), 'all-8': () => allOf(part('d01', EIGHT)),
  'all-8-areas': () => allOf(inAreas(part('d01', EIGHT))),
  leaf: () => oneOf(part('d33', ['d33', 'd22', 'd21', 'd11']), 'd33'),
  // The page's own preview of "We withdraw the rule that all customer data is stored in the EU region." on the 40.
  withdraw: () => ({ data: withdraw.data, effects: withdraw }),
  draft: () => recorded(email), replaces: () => recorded(pilots), replaced: () => recorded(refunds), note: () => recorded(standing), crowded: () => recorded(crowded()),
};

// =============================================================================
// 2. Host
// =============================================================================

function Host({ name, input }) {
  const [scope, setScope] = useState(input.map ? 'all' : 'one');
  const [refocus, setRefocus] = useState('');
  return <>
    <DecisionEffects {...input} scope={scope} onScope={setScope} mode="light" heading={null} className="de-page"
      actions={{ onRefocus: setRefocus, onFocusDecision: setRefocus, onCommit() {}, onCancel() {} }} />
    <output hidden>{refocus}</output>
  </>;
}

const root = createRoot(document.getElementById('root'));
window.show = name => {
  const input = cases[name]();
  const start = performance.now();
  flushSync(() => root.render(<Host key={name} name={name} input={input} />));
  window.opened = performance.now() - start;
};
window.caseNames = Object.keys(cases);
