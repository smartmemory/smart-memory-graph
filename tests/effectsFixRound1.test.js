// The three findings of the review before live (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1, fix round 1).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import DecisionEffects from '../src/components/effects/DecisionEffects.jsx';
import { focusWindow, graphLinks } from '../src/components/effects/focusGraph.js';
import { foldLabel, foldNote, groupsTitle, unfold } from '../src/components/effects/folds.js';
import { layeredLayout } from '../src/components/effects/layeredLayout.js';

const { picked } = vi.hoisted(() => ({ picked: { date: null } }));
// The slider needs a page; the view reads the date it chose from here.
vi.mock('../src/components/effects/useRulesHistory.js', async original => {
  const { default: real } = await original();
  return { default: (data, effects, ...rest) => {
    const history = real(data, effects, ...rest);
    return picked.date ? { ...history, view: { ...history.view, date: picked.date } } : history;
  } };
});

const today = '2026-12-24';
const node = (id, hop, validFrom = today, more = {}) => ({ id, label: 'Decision ' + id, type: 'decision', hop, validFrom, ...more });
const depends = (source, target, more = {}) => ({ id: source + '>' + target, source, target, type: 'depends_on', ...more });
const numbered = (n, make) => Array.from({ length: n }, (_, i) => make(i));

/** What the view draws and groups, by the same calls as useDrawing. */
function drawing({ data, effects }, date = today, opened = new Set()) {
  const base = focusWindow(data, effects, date, false, []);
  const shown = base.nodes.map(n => n.id);
  const links = graphLinks(data, effects, [...base.nodes, ...base.hidden], date === effects.today, [], {});
  const home = shown.includes(effects.focus) ? effects.focus : shown[0];
  return { shown, hidden: base.hidden.map(n => n.id), ...unfold(shown, base.hidden.map(n => n.id), links, home, opened) };
}

// =============================================================================
// 1. M1: a date that leaves no card of the opening view
// =============================================================================

describe('a draft looked at on an earlier date', () => {
  const draftOf = (count, hop) => {
    const data = { nodes: [node('draft', 0), node('rule', 1), ...numbered(count, i => node('old' + i, hop, '2026-12-23'))],
      edges: numbered(count, i => depends('old' + i, 'rule')) };
    const effects = { data, focus: 'draft', today, phase: 'draft', policy: 'save', freshness: { kind: 'computed' }, replaces: ['rule'], conflicts: [],
      review: numbered(count, i => ({ id: 'old' + i, via: 'rule', hop, state: 'preview', freshness: { kind: 'computed' } })), drops: [], overflow: [], whyPaths: {} };
    return { data, effects };
  };
  const render = (input, display, date) => {
    picked.date = date;
    try { return renderToStaticMarkup(createElement(DecisionEffects, { ...input, display, onDisplay() {} })); } finally { picked.date = null; }
  };

  it.each([1, 14, 15, 40])('keeps cards on the page with %i earlier decisions two steps out', count => {
    const input = draftOf(count, 2);
    const seen = drawing(input, '2026-12-23');
    expect(seen.shown.length).toBeGreaterThan(0);
    expect(seen.shown.length + seen.hidden.length).toBe(count);
    expect(seen.closed.every(fold => seen.drawn.has(fold.anchor))).toBe(true);
    expect(seen.closed.reduce((sum, fold) => sum + fold.ids.length, 0)).toBe(seen.hidden.length);
    for (const display of ['graph', 'list']) {
      expect(render(input, display, today)).toContain('data-node="draft"');
      expect(render(input, display, '2026-12-23')).toContain('data-node="old0"');
    }
  });

  it('shows the plain empty state when no decision is that old', () => {
    for (const display of ['graph', 'list']) expect(render(draftOf(15, 2), display, '2026-12-22')).toContain('No rules in force on this date.');
  });

  it('hangs what the server left out on a card that is drawn when the chosen decision is not', () => {
    const input = draftOf(15, 2);
    input.effects.overflow = [{ date: '2026-12-23', hop: 3, branchId: 'x', count: 4 }];
    expect(render(input, 'graph', '2026-12-23')).toContain('+4 more at hop 3');
  });
});

// =============================================================================
// 2. M2: a busy map does not hold the page
// =============================================================================

/** Lines that run through a card they do not join, and cards that lie on one another: plain geometry of the layout. */
function faults(graph, nodes, links) {
  const boxes = nodes.map(n => ({ id: n.id, ...graph.node(n.id) }))
    .map(b => ({ id: b.id, left: b.x - b.width / 2 + 1, right: b.x + b.width / 2 - 1, top: b.y - b.height / 2 + 1, bottom: b.y + b.height / 2 - 1 }));
  const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const found = [];
  boxes.forEach((a, i) => { for (const b of boxes.slice(i + 1)) if (meet(a, b)) found.push(a.id + ' on ' + b.id); });
  links.forEach((link, i) => graph.edge(link.source, link.target, i).points.forEach((p, k, points) => {
    if (!k) return;
    const q = points[k - 1];
    const line = { left: Math.min(p.x, q.x), right: Math.max(p.x, q.x), top: Math.min(p.y, q.y), bottom: Math.max(p.y, q.y) };
    for (const box of boxes) if (box.id !== link.source && box.id !== link.target && meet(line, box)) found.push(i + ' through ' + box.id);
  }));
  return found;
}

describe('a map where every dependant has two parents', () => {
  it.each([[100, 61], [250, 80]])('lays out 2 x %i cards in time, no line through a card', (count, height) => {
    const nodes = numbered(2 * count, i => ({ id: String(i), area: 'A' }));
    const links = numbered(count, i => [count + i, count + ((i + 71) % count)].map(to => ({ source: String(to), target: String(i), kind: 'depends_on', words: 0 }))).flat();
    const start = performance.now();
    const graph = layeredLayout(nodes, links, () => ({ width: 232, height }));
    const ms = performance.now() - start;
    expect(faults(graph, nodes, links)).toEqual([]);
    expect(ms).toBeLessThan(1500);
  }, 20000);
});

// =============================================================================
// 3. M3: a group says what is confirmed and what is only suggested
// =============================================================================

describe('a closed group', () => {
  /** n0, n1 depending on it, and two steps out ``sure`` confirmed and ``maybe`` suggested dependants of n1. */
  const setOf = (sure, maybe, suggestedLinks = 'dashed') => {
    const data = { nodes: [node('n0', 0), node('n1', 1), ...numbered(sure, i => node('s' + i, 2)), ...numbered(maybe, i => node('m' + i, 2))],
      edges: [depends('n1', 'n0'), ...numbered(sure, i => depends('s' + i, 'n1')), ...numbered(maybe, i => depends('m' + i, 'n1', { suggested: true }))] };
    return { data, effects: { data, focus: 'n0', today, phase: 'standing', policy: 'propose', freshness: { kind: 'computed' }, replaces: [], conflicts: [],
      review: [], overflow: [], whyPaths: {}, suggestedLinks } };
  };
  const says = input => drawing(input).closed.map(fold => [fold.anchor, foldLabel(fold), foldNote(fold)]);

  it('never counts a suggestion as a confirmed dependant', () => {
    expect(says(setOf(13, 0))).toEqual([['n1', '13 more depend on it', '']]);
    expect(says(setOf(0, 13))).toEqual([['n1', '13 more may depend on it', 'suggested, not confirmed']]);
    expect(says(setOf(10, 3))).toEqual([['n1', '13 more may depend on it', '10 confirmed, 3 suggested']]);
  });

  it('takes suggestions as real when the workspace says so', () => {
    expect(says(setOf(0, 13, 'treat_as_real'))).toEqual([['n1', '13 more depend on it', '']]);
  });

  it('counts what stands behind a suggestion as suggested, and a second confirmed way as confirmed', () => {
    const input = setOf(0, 13);
    input.data.nodes.push(node('far', 3));
    input.data.edges.push(depends('far', 'm0'));
    expect(says(input)).toEqual([['n1', '14 more may depend on it', 'suggested, not confirmed']]);
    input.data.edges.push(depends('m1', 'n0'));
    expect(says(input)).toEqual([['n0', '1 more depends on it', ''], ['n1', '13 more may depend on it', 'suggested, not confirmed']]);
  });

  it('says it on the card, in the name of the button and over the column', () => {
    const html = renderToStaticMarkup(createElement(DecisionEffects, { ...setOf(10, 3), display: 'graph', onDisplay() {} }));
    expect(html).toContain('aria-label="13 more may depend on it (10 confirmed, 3 suggested): Decision n1.');
    expect(html).toContain('data-note="true">10 confirmed, 3 suggested</span>');
    expect(html).toContain('then 10 more and 3 suggested, in groups');
    expect([groupsTitle(2, 33), groupsTitle(2, 13, 13), groupsTitle(-2, 4)]).toEqual(['then 33 more, in groups', '13 suggested, in groups', '4 more behind, in groups']);
  });
});
