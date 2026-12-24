// WEB-REFINE-EFFECTS-1 (PRODUCT-UX-1 refinements, Phase 1 "Effects"): Graph / List for both scopes, the small-map
// dependency layout with the area named on each card, and the draft summary naming what it replaces and sends to review.
// Ground truth is the study's three-decision example (docs PRODUCT-UX-1/refinements/effects-*.png): Launch 17 Dec
// depends on Access 15 Dec and on Launch 13 Dec; a draft "Pause exports" replaces Access 15 Dec and sends Launch 17 Dec
// to review. Asserts the mechanism: the rows, links and buttons drawn.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import DecisionEffects from '../src/components/effects/DecisionEffects.jsx';
import EffectsList, { listRows } from '../src/components/effects/EffectsList.jsx';
import { CommitBar } from '../src/components/effects/EffectControls.jsx';
import { mapEffects, mapWindow, graphLinks, focusWindow } from '../src/components/effects/focusGraph.js';
import { effectsLayout, SMALL_MAP } from '../src/components/effects/mapLayout.js';
import EffectsCanvas, { nodeSize } from '../src/components/effects/EffectsCanvas.jsx';

const today = '2026-12-17';
const node = (id, label, validFrom, area, extra = {}) => ({ id, label, type: 'decision', hop: 0, validFrom, area, ...extra });
const nodes = [
  node('launch', 'Keep the pilot launch on 19 January and invite the first ten teams in two groups.', '2026-12-17', 'launch'),
  node('access', 'Keep exports available to workspace owners during the pilot.', '2026-12-15', 'access'),
  node('weekly', 'Use a weekly review to group launch feedback by team.', '2026-12-13', 'launch'),
];
const edges = [
  { id: 'e1', source: 'launch', target: 'access', type: 'depends_on' },
  { id: 'e2', source: 'launch', target: 'weekly', type: 'depends_on' },
];
const map = { data: { nodes, edges }, focus: 'workspace', today, phase: 'standing', review: [], freshness: { kind: 'computed' },
  map: { shown: 3, total: 3, cap: 200, truncated: false } };
const draft = { focus: 'draft', today, phase: 'draft', policy: 'save', replaces: ['access'], conflicts: [], drops: [],
  review: [{ id: 'launch', via: 'access', hop: 1, state: 'preview', freshness: { kind: 'computed' } }],
  conflict_check: { state: 'checked', checked: 3, omitted: 0 },
  data: { nodes: [node('draft', 'Pause workspace exports for the pilot.', today), ...nodes], edges } };

describe('the list is the same nodes and directed links as the graph', () => {
  it('lists every visible decision once with its outgoing links named and its incoming links counted', () => {
    const window = mapWindow(map, null, today, true);
    const rows = listRows(window.nodes, window.links);
    expect(rows.map(r => r.node.id).sort()).toEqual(['access', 'launch', 'weekly']);
    const launch = rows.find(r => r.node.id === 'launch');
    expect(launch.outgoing.map(l => [l.label, l.other.id])).toEqual([['depends on', 'access'], ['depends on', 'weekly']]);
    expect(rows.find(r => r.node.id === 'access').incoming.map(l => [l.label, l.other.id])).toEqual([['depends on', 'launch']]);
    // Parity: every link drawn on the graph appears once as outgoing and once as incoming.
    expect(rows.reduce((n, r) => n + r.outgoing.length, 0)).toBe(window.links.length);
    expect(rows.reduce((n, r) => n + r.incoming.length, 0)).toBe(window.links.length);
  });

  it('follows the date: a decision made later is in neither view', () => {
    const window = mapWindow(map, null, '2026-12-14', true);
    expect(listRows(window.nodes, window.links).map(r => r.node.id)).toEqual(['weekly']);
  });

  it('renders the rows as buttons that select the decision, area and date first', () => {
    const window = mapWindow(map, null, today, true);
    const html = renderToStaticMarkup(createElement(EffectsList, { nodes: window.nodes, links: window.links, effects: mapEffects(map, null),
      date: today, choices: {}, onSelect: () => {} }));
    expect(html).toContain('Launch · 17 Dec');
    expect(html).toContain('data-select="launch"');
    expect(html).toContain('Depends on');
    expect(html).toContain('1 decision depends on this');
  });

  it('keeps an unknown link kind under its own label', () => {
    const rows = listRows(nodes, [{ source: 'launch', target: 'access', kind: 'mystery', label: 'mystery link' }]);
    expect(rows.find(r => r.node.id === 'launch').outgoing[0].label).toBe('mystery link');
  });

  it('the one-decision view lists the same links its graph draws, review marks included', () => {
    const effects = { ...draft };
    const { nodes: shown } = focusWindow(draft.data, effects, today, true, []);
    const links = graphLinks(draft.data, effects, shown, true, [], {});
    const rows = listRows(shown, links);
    expect(rows.find(r => r.node.id === 'draft').outgoing.map(l => [l.label, l.other.id])).toContainEqual(['replaces', 'access']);
    expect(rows.find(r => r.node.id === 'access').outgoing.map(l => [l.label, l.other.id])).toContainEqual(['triggers review of', 'launch']);
  });
});

describe('Graph / List toggle', () => {
  it('both scopes draw the toggle; Graph is the default without a window', () => {
    const all = renderToStaticMarkup(createElement(DecisionEffects, { scope: 'all', map, onScope: () => {} }));
    expect(all).toContain('aria-label="Show as"');
    expect(all).toMatch(/aria-pressed="true"[^>]*>Graph/);
    const one = renderToStaticMarkup(createElement(DecisionEffects, { scope: 'one', data: draft.data, effects: { ...draft, phase: 'standing', focus: 'launch' } }));
    expect(one).toContain('aria-label="Show as"');
  });

  it('List keeps the canvas mounted and hidden, so its zoom survives the switch', () => {
    const html = renderToStaticMarkup(createElement(DecisionEffects, { scope: 'all', map, onScope: () => {}, display: 'list' }));
    expect(html).toMatch(/aria-pressed="true"[^>]*>List/);
    expect(html).toContain('class="de-list"');
    expect(html).toMatch(/<div[^>]*hidden=""[^>]*class="de-graph-pane"|<div[^>]*class="de-graph-pane"[^>]*hidden=""/);
    expect(html).toContain('de-canvas');
  });
});

describe('small maps use the dependency layout with the area on each card', () => {
  it('draws no area boxes and names the area on the card', () => {
    const html = renderToStaticMarkup(createElement(DecisionEffects, { scope: 'all', map, onScope: () => {} }));
    expect(html).not.toContain('class="de-area"');
    expect(html).toContain('Launch · 17 Dec');
    expect(html).toContain('Access · 15 Dec');
  });

  it('no link passes behind a card it does not join', () => {
    const window = mapWindow(map, null, today, true);
    const graph = effectsLayout(window.nodes, window.links, nodeSize, { groups: true });
    window.links.forEach((link, i) => {
      const points = graph.edge(link.source, link.target, String(i)).points;
      for (const other of window.nodes.filter(n => n.id !== link.source && n.id !== link.target)) {
        const box = graph.node(other.id);
        for (let k = 1; k < points.length; k++) expect(crosses(points[k - 1], points[k], box), other.id).toBe(false);
      }
    });
  });

  it('a larger map keeps the area boxes', () => {
    const many = Array.from({ length: SMALL_MAP + 1 }, (_, i) => node('n' + i, 'Decision ' + i, '2026-12-01', i % 2 ? 'a' : 'b'));
    const big = { ...map, data: { nodes: many, edges: [] }, map: { shown: many.length, total: many.length, cap: 200, truncated: false } };
    const html = renderToStaticMarkup(createElement(DecisionEffects, { scope: 'all', map: big, onScope: () => {} }));
    expect(html).toContain('class="de-area"');
  });
});

describe('the draft summary names what would change', () => {
  it('names each replacement and each downstream review with its direction, as links to the decision', () => {
    const html = renderToStaticMarkup(createElement(CommitBar, { effects: draft, unsettled: [], review: draft.review,
      onCancel: () => {}, onSelect: () => {}, labels: new Map(draft.data.nodes.map(n => [n.id, n.label])) }));
    expect(html).toContain('0 conflicts · 1 replaced · 1 to review');
    expect(html).toContain('Would replace');
    expect(html).toMatch(/data-select="access"[^>]*>Keep exports available/);
    expect(html).toContain('Would need review');
    expect(html).toMatch(/data-select="launch"[^>]*>Keep the pilot launch/);
    expect(html).toContain('Depends on');
    // Never a claim that something is unaffected.
    expect(html).not.toMatch(/stays in place|unaffected/i);
  });

  it('without labels the counts stand alone and no name is invented', () => {
    const html = renderToStaticMarkup(createElement(CommitBar, { effects: draft, unsettled: [], review: draft.review, onCancel: () => {} }));
    expect(html).toContain('1 replaced');
    expect(html).not.toContain('Would replace');
  });
});

describe('every mark the graph draws on a card is on the list row (WEB-REFINE-EFFECTS-1 r3)', () => {
  const props = effects => {
    const window = mapWindow(map, null, today, true);
    const full = { today, focus: 'launch', phase: 'standing', replaces: [], conflicts: [], review: [], ...effects };
    return { nodes: window.nodes, links: window.links, effects: full, date: today, choices: {}, path: [], extras: [], onSelect() {} };
  };
  const stale = { review: [{ id: 'launch', hop: 1, state: 'checking', freshness: { kind: 'stored', stale: true, checked_as_of: today + 'T00:00:00Z' } }] };

  it('a stale stored review shows "stale" on the list row as it does on the graph card', () => {
    const p = props(stale);
    expect(renderToStaticMarkup(createElement(EffectsCanvas, p))).toContain('◷ stale');
    expect(renderToStaticMarkup(createElement(EffectsList, p))).toContain('◷ stale');
  });

  it('a fresh review shows no stale mark in either view', () => {
    const p = props({ review: [{ ...stale.review[0], freshness: { kind: 'stored', stale: false } }] });
    expect(renderToStaticMarkup(createElement(EffectsCanvas, p))).not.toContain('◷ stale');
    expect(renderToStaticMarkup(createElement(EffectsList, p))).not.toContain('◷ stale');
  });

  it('a conflict partner carries data-conflict on the list row as on the graph card', () => {
    const p = props({ focus: 'launch', conflicts: [{ id: 'access' }] });
    const list = renderToStaticMarkup(createElement(EffectsList, p));
    expect(list).toMatch(/data-node="access"[^>]*data-conflict="true"/);
    expect(renderToStaticMarkup(createElement(EffectsCanvas, p))).toMatch(/de-node"[^>]*data-conflict="true"/);
  });
});

function crosses(a, b, box) {
  const left = box.x - box.width / 2 + 1;
  const right = box.x + box.width / 2 - 1;
  const top = box.y - box.height / 2 + 1;
  const bottom = box.y + box.height / 2 - 1;
  for (let t = 0; t <= 1; t += 0.02) {
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (x > left && x < right && y > top && y < bottom) return true;
  }
  return false;
}
