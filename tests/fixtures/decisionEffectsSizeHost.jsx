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

/** The 40 twice, 80 cards: the copy hangs on d01 as well, so the chosen decision has twice as many dependants, and the
 *  copy of d01 itself stands at the far end, behind the last of the copies. */
function eighty() {
  const copy = id => (id === 'd01' ? id : id + 'b');
  const last = forty.nodes.reduce((far, n) => (n.hop > far.hop ? n : far));
  return {
    nodes: [...forty.nodes, ...forty.nodes.map(n => (n.id === 'd01' ? { ...n, id: 'd01b', hop: last.hop + 1 } : { ...n, id: copy(n.id) }))],
    edges: [...forty.edges, ...forty.edges.map(e => ({ ...e, id: e.id + 'b', source: copy(e.source), target: copy(e.target) })),
      { id: 'e-far', source: 'd01b', target: last.id + 'b', type: 'depends_on' }],
  };
}

const oneOf = (data, focus) => ({ data, effects: { data, focus, today, phase: 'standing', policy: 'propose', freshness: { kind: 'computed' },
  replaces: [], conflicts: [], review: [], possibly_related: [], overflow: [], whyPaths: {}, counts: { conflicts: 0, replaced: 0, to_review: 0 } } });
const allOf = data => ({ map: { data, focus: 'workspace', today, phase: 'standing', review: [], freshness: { kind: 'computed' },
  map: { shown: data.nodes.length, total: data.nodes.length, cap: 200, truncated: false } } });
const recorded = ({ data, decisionEffects }) => ({ data, effects: decisionEffects });
const twice = () => ({ nodes: [...forty.nodes, ...forty.nodes.map(n => ({ ...n, id: n.id + 'b' }))],
  edges: [...forty.edges, ...forty.edges.map(e => ({ ...e, id: e.id + 'b', source: e.source + 'b', target: e.target + 'b' }))] });
/** 500 cards, every dependant with two parents: the busiest lanes a workspace of that size can be expected to have. */
const busy = (half = 250) => ({ nodes: Array.from({ length: 2 * half }, (_, i) => ({ id: 'b' + i, label: 'Rule ' + i, type: 'decision', hop: 0, validFrom: today, area: 'A' })),
  edges: Array.from({ length: half }, (_, i) => [half + i, half + ((i + 71) % half)].map(to => ({ id: to + '>' + i, source: 'b' + to, target: 'b' + i, type: 'depends_on' }))).flat() });
const inAreas = data => ({ ...data, nodes: data.nodes.map((n, i) => ({ ...n, area: AREAS[i % 7 % AREAS.length] })) });
const THREE = ['d01', 'd02', 'd08'];
const EIGHT = ['d01', 'd02', 'd03', 'd05', 'd08', 'd35', 'd37', 'd38'];

/** A draft made today that replaces a rule of today, with 15 decisions of the day before behind that rule. */
function lateRule() {
  const data = { nodes: [{ id: 'draft', label: 'A new rule', type: 'decision', hop: 0, validFrom: today }, { id: 'rule', label: 'The rule of today', type: 'decision', hop: 1, validFrom: today },
    ...forty.nodes.slice(1, 16).map(n => ({ ...n, hop: 2, validFrom: '2026-12-23' }))], edges: forty.nodes.slice(1, 16).map(n => ({ id: n.id + '>rule', source: n.id, target: 'rule', type: 'depends_on' })) };
  const set = oneOf(data, 'draft');
  return { data, effects: { ...set.effects, phase: 'draft', policy: 'save', replaces: ['rule'], conflict_check: { state: 'nothing_to_check', checked: 0, cap: 10, omitted: 0 } } };
}

/** The 40 with every other link past the first step only suggested. */
const suggested = () => oneOf({ ...forty, edges: forty.edges.map((e, i) => (e.target !== 'd01' && i % 2 ? { ...e, suggested: true } : e)) }, 'd01');

const cases = {
  'late-rule': lateRule, suggested,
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

/** Only for the time it takes; walking its 500 lines against 500 cards in the page would take minutes. */
const busy500 = { 'all-500': () => allOf(busy()) };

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
/** Shows a set. ``window.opened`` is the time from the call until the drawing, measured in the page's own size and font,
 *  has been painted: the first render lays out before the canvas has a size. */
window.show = async name => {
  const input = (cases[name] || busy500[name])();
  const start = performance.now();
  flushSync(() => root.render(<Host key={name} name={name} input={input} />));
  await document.fonts.ready;
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  window.opened = performance.now() - start;
};
window.caseNames = Object.keys(cases);
