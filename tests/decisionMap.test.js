// UX-EFFECTS-ALL-DECISIONS-VIEW-1: the all-decisions map. Ground truth is the unit's frozen notes
// (smart-memory-ops/units/UX-EFFECTS-ALL-DECISIONS-VIEW-1/real-use-notes-frozen.md): 9 decisions, 5 links on the v4
// workspace; 3 decisions and 0 links on 2026-01-01; 5 decisions and 2 links on 2026-03-01 with #2 replaced; 6 on
// 2026-03-20 with the site pause (#6) still current. Asserts the mechanism: the nodes and edges drawn.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import DecisionEffects from '../src/components/effects/DecisionEffects.jsx';
import { mapCountLabel, mapWindow } from '../src/components/effects/focusGraph.js';
import { createSDKAdapter } from '../src/adapters/sdkAdapter.js';
import { createFetchAdapter } from '../src/adapters/fetchAdapter.js';

const today = '2026-12-01';
const dec = (id, validFrom, area, retiredAt) => ({ id, label: 'Decision ' + id, type: 'decision', hop: 0, validFrom, area,
  ...(retiredAt && { retiredAt, retirement: 'replaced' }) });
const map = {
  data: {
    nodes: [
      dec('1', '2025-10-01', 'quality', '2026-06-01'), dec('2', '2025-10-01', 'protocol', '2026-02-11'),
      dec('3', '2025-12-03', 'enrolment', '2026-05-22'), dec('4', '2026-02-10', 'safety'),
      dec('5', '2026-02-11', 'protocol'), dec('6', '2026-03-09', 'site-management', '2026-04-13'),
      dec('7', '2026-04-13', 'site-management'), dec('8', '2026-05-22', 'enrolment'), dec('9', '2026-06-01', 'quality'),
    ],
    edges: [
      { id: 'a', source: '4', target: '5', type: 'depends_on' }, { id: 'b', source: '5', target: '2', type: 'supersedes' },
      { id: 'c', source: '8', target: '3', type: 'supersedes' }, { id: 'd', source: '9', target: '1', type: 'supersedes' },
      { id: 'e', source: '7', target: '6', type: 'supersedes' },
    ],
  },
  focus: 'workspace', today, phase: 'standing', review: [], freshness: { kind: 'computed' },
  map: { shown: 9, total: 9, cap: 200, truncated: false },
};
const ids = window => window.nodes.map(n => n.id).sort();

it('shows every decision and every link today, labelled by kind', () => {
  const { nodes, links } = mapWindow(map, null, today, true);
  expect(nodes).toHaveLength(9);
  expect(links.map(l => l.label).sort()).toEqual(['depends on', 'replaces', 'replaces', 'replaces', 'replaces']);
});

it('shows the workspace as of a date: later decisions absent, a rule replaced later still current', () => {
  expect(ids(mapWindow(map, null, '2026-01-01', true))).toEqual(['1', '2', '3']);
  expect(mapWindow(map, null, '2026-01-01', true).links).toHaveLength(0);
  const march = mapWindow(map, null, '2026-03-01', true);
  expect(ids(march)).toEqual(['1', '2', '3', '4', '5']);
  expect(march.links).toHaveLength(2);
  const pause = mapWindow(map, null, '2026-03-20', true).nodes.find(n => n.id === '6');
  expect(pause.retiredAt > '2026-03-20').toBe(true);
  expect(mapWindow(map, null, today, false).nodes).toHaveLength(5);
});

it('puts a draft on the map with what it replaces and conflicts with, among all the others', () => {
  const draft = { focus: 'draft', today, phase: 'draft', policy: 'save', replaces: ['5'],
    conflicts: [{ id: '4', why: 'dose', freshness: { kind: 'computed' } }], review: [], drops: [],
    data: { nodes: [{ id: 'draft', label: 'Weekly LFTs to week 12', type: 'decision', hop: 0, validFrom: today }], edges: [] } };
  const { nodes, links } = mapWindow(map, draft, today, true);
  expect(nodes).toHaveLength(10);
  expect(links.filter(l => l.source === 'draft').map(l => [l.target, l.kind]).sort())
    .toEqual([['4', 'conflict'], ['5', 'replaces']]);
});

it('says the cap on screen', () => {
  expect(mapCountLabel({ shown: 200, total: 240, cap: 200, truncated: true })).toBe('Showing 200 of 240 decisions');
  expect(mapCountLabel(map.map)).toBe('9 decisions');
});

it('renders the map with area boxes, a toggle, and a node per decision', () => {
  const html = renderToStaticMarkup(createElement(DecisionEffects, { scope: 'all', map, onScope: () => {}, effects: null }));
  expect(html.match(/data-node="/g)).toHaveLength(9);
  for (const date of ['3 Dec 2025', '22 May 2026', '10 Feb 2026', '11 Feb 2026']) {
    expect(html).toContain('Decision · ' + date + '</span>');
    expect(html).toContain('title="' + date + ': Decision ');
  }
  expect(html).toContain('replaced 22 May 2026</span>');
  expect(html).toContain('1 Dec 2026 (today)');
  expect(html).not.toMatch(/(20\d{2}) \1/);
  expect(html.match(/data-edge="/g)).toHaveLength(5);
  expect(html.match(/class="de-area"/g)).toHaveLength(5);
  expect(html).toContain('aria-pressed="true">All decisions');
});

it('reads the map through either adapter, falling back to the base API for an older sdk-js', async () => {
  const get = vi.fn(async () => map);
  await createSDKAdapter({ decisions: {}, _api: { get } }).getDecisionMap({ limit: 50 });
  expect(get).toHaveBeenCalledWith('/memory/decisions/effects/map?limit=50', {});
  const getDecisionMap = vi.fn(async () => map);
  await createSDKAdapter({ decisions: { getDecisionMap } }).getDecisionMap();
  expect(getDecisionMap).toHaveBeenCalled();
  const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => map, headers: new Headers() }));
  await createFetchAdapter({ apiUrl: 'http://x', getToken: () => 't', getTeamId: () => 'ws', fetchFn }).getDecisionMap();
  expect(String(fetchFn.mock.calls[0][0])).toBe('http://x/memory/decisions/effects/map');
});

// Polish round 3: the map fills the width, cards cut at a word, the legend has a key for each link it can draw.
import { clipLabel, nodeSize } from '../src/components/effects/EffectsCanvas.jsx';
import { effectsLayout } from '../src/components/effects/mapLayout.js';
import { mapLegendKeys } from '../src/components/effects/EffectsLegend.jsx';

it('packs the areas side by side in rows, not one column, with every node and link placed', () => {
  const { nodes, links } = mapWindow(map, null, today, true);
  const graph = effectsLayout(nodes, links, nodeSize, { groups: true });
  const { width, height } = graph.graph();
  expect(width).toBeGreaterThan(height);
  const boxes = graph.areas();
  expect(boxes.map(b => b.label).sort()).toEqual(['enrolment', 'protocol', 'quality', 'safety', 'site-management']);
  expect(new Set(boxes.map(b => Math.round(b.y))).size).toBeLessThan(boxes.length);
  for (const n of nodes) {
    const p = graph.node(n.id);
    const box = boxes.find(b => b.label === n.area);
    expect(Math.abs(p.x - box.x) + p.width / 2).toBeLessThanOrEqual(box.width / 2);
    expect(Math.abs(p.y - box.y) + p.height / 2).toBeLessThanOrEqual(box.height / 2);
  }
  links.forEach((l, i) => expect(graph.edge(l.source, l.target, String(i)).points.length).toBeGreaterThan(1));
});

it('cuts a long card label at a word boundary with an ellipsis, short ones untouched', () => {
  const text = 'Deviation logging procedure version 1.1, effective 2026-06-01: all protocol deviations are logged within 2 working days of the site becoming aware';
  const cut = clipLabel(text);
  expect(cut.endsWith('…')).toBe(true);
  expect(text.startsWith(cut.slice(0, -1))).toBe(true);
  expect(text[cut.length - 1]).toBe(' ');
  expect(clipLabel('Short rule')).toBe('Short rule');
});

it('has a legend key for each link kind the map holds and none for notes', () => {
  const keys = mapLegendKeys(map, null);
  expect(keys).toEqual(['decision', 'retired', 'replaces', 'depends']);
  const scoped = { ...map, data: { ...map.data, edges: [...map.data.edges, { id: 'f', source: '4', target: '7', type: 'scoped' }] } };
  expect(mapLegendKeys(scoped, null)).toContain('scoped');
  const html = renderToStaticMarkup(createElement(DecisionEffects, { scope: 'all', map, onScope: () => {} }));
  expect(html).toContain('data-key="replaces"');
  expect(html).not.toContain('data-key="note"');
});

it('draws a draft inside the area of the rule it would replace, its links between the same two cards apart', () => {
  const draft = { focus: 'd', today, phase: 'draft', replaces: ['5'], conflicts: [], review: [{ id: '4', via: '5', hop: 1, state: 'preview' }],
    data: { nodes: [{ id: 'd', label: 'Draft', type: 'decision', hop: 0, validFrom: today }], edges: [] } };
  const { nodes, links } = mapWindow(map, draft, today, true);
  expect(nodes.find(n => n.id === 'd').area).toBe('protocol');
  const graph = effectsLayout(nodes, links, nodeSize, { groups: true });
  const between = links.map((l, i) => [l, graph.edge(l.source, l.target, String(i))]).filter(([l]) => [l.source, l.target].sort().join() === '4,5');
  expect(between).toHaveLength(2);
  const [[, one], [, two]] = between;
  // Lines carry no words here, so two of them need only be told apart, not hold a label between them.
  expect(Math.hypot(one.x - two.x, one.y - two.y)).toBeGreaterThanOrEqual(10);
});

it('a date before the first decision leaves an empty drawing, not an endless one', () => {
  for (const groups of [true, false]) {
    const graph = effectsLayout([], [], nodeSize, { focus: 'gone', groups });
    expect(graph.order()).toEqual([]);
    expect(graph.graph()).toEqual({ width: 1, height: 1 });
  }
});
