/**
 * BUG-GRAPH-HOPS-ISOLATE-FIXES-1: Explore Hops honours the relation filter; the count line follows isolate.
 * Frozen notes: smart-memory-ops/units/BUG-GRAPH-HOPS-ISOLATE-FIXES-1/real-use-notes-frozen.md
 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDom } from './helpers/dom.js';

vi.mock('cytoscape', async (importOriginal) => {
  const mod = await importOriginal();
  const real = mod.default;
  const wrapped = (...args) => {
    const cy = real(...args);
    globalThis.__fixCy = cy;
    cy.layout = () => ({ one() {}, run() {}, stop() {} });
    return cy;
  };
  Object.assign(wrapped, real);
  return { ...mod, default: wrapped };
});

import GraphExplorer from '../src/components/GraphExplorer.jsx';
import { planSteppedHops } from '../src/core/hopReplayPlan.js';

function installCanvasStub() {
  const ctx = new Proxy(function () {}, {
    get: (_t, prop) => {
      if (prop === 'globalAlpha') return 1;
      if (typeof prop === 'symbol') return undefined;
      if (prop === 'canvas') return document.createElement('canvas');
      if (/PixelRatio$/.test(prop)) return 1;
      if (prop === 'measureText') return () => ({ width: 0 });
      return ctx;
    },
    set: () => true,
    apply: () => ctx,
  });
  vi.spyOn(window.HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx);
}

const mem = (id, type = 'decision') => ({ id, label: `Note ${id}`, type, category: 'memory', origin: 'api:test' });
const ent = (id, label) => ({ id, label, type: 'Technology', category: 'entity', origin: 'api:test' });
const link = (s, t, type = 'MENTIONS') => ({ id: `${s}-${t}`, source: s, target: t, type });
const HOPS = {
  nodes: [mem('a', 'episodic'), mem('b', 'episodic'), ent('x', 'Postgres')],
  edges: [link('a', 'b', 'RELATED_TO'), link('a', 'x'), link('b', 'x')],
};
const COUNT = {
  nodes: [mem('a', 'episodic'), mem('b', 'episodic'), ent('x', 'Postgres')],
  edges: [link('a', 'x'), link('b', 'x')],
};

let cleanupDom, host, reactRoot, findPath;
let neighborRows = {}; // getNeighbors(id) answers neighborRows[id]; reset before each test
const cy = () => globalThis.__fixCy;
const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const adapter = () => ({
  getFullGraph: vi.fn(async () => ({ nodes: [], edges: [] })),
  getNeighbors: vi.fn(async () => ({ neighbors: [] })),
  findPath: (...args) => findPath(...args),
});
async function render(data = DATA) {
  const ad = adapter();
  if (Object.keys(neighborRows).length) ad.getNeighbors = vi.fn(async (id) => ({ neighbors: neighborRows[id] || [] }));
  await act(async () => { reactRoot.render(createElement(GraphExplorer, { adapter: ad, data })); });
  await wait(40);
}
const tap = async (id) => { await act(async () => { cy().getElementById(id).emit('tap'); }); await wait(40); };
const click = async (el) => {
  await act(async () => { el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
  await wait(400);
};
const btn = (text) => [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const drawnIds = () => cy().nodes().filter((n) => !n.hasClass('dimmed')).map((n) => n.id()).sort();
const countLine = () => [...host.querySelector('[data-testid="graph-view-counts"]').children].map((el) => el.textContent.trim()).join(' | ');
const bridgeIds = () => cy().edges('.bridge').map((e) => e.id());
beforeEach(() => {
  cleanupDom = installDom();
  window.location.hash = '';
  installCanvasStub();
  window.HTMLElement.prototype.attachEvent = () => {};
  window.HTMLElement.prototype.detachEvent = () => {};
  vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(() => fn(Date.now()), 0));
  vi.stubGlobal('cancelAnimationFrame', (id) => clearTimeout(id));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal('getComputedStyle', window.getComputedStyle.bind(window));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  findPath = vi.fn(async () => ({ path: [] }));
  neighborRows = {};
  host = document.createElement('div');
  document.body.appendChild(host);
  reactRoot = createRoot(host);
});
afterEach(async () => {
  await act(async () => reactRoot.unmount());
  vi.restoreAllMocks();
  cleanupDom();
});


describe('hops honour the relation filter', () => {
  it('MENTIONS unchecked, cascade off: Explore Hops from a never offers Postgres', async () => {
    localStorage.setItem('graph:cascadeEdgeFilter', 'false');
    await render(HOPS);
    const box = [...host.querySelectorAll('label')].find((l) => l.textContent.includes('MENTIONS')).querySelector('input');
    await act(async () => { box.click(); });
    await wait(60);
    await tap('a');
    await click(btn('Explore Hops'));
    expect(host.textContent).toContain('hop 0 of 1');
    await click(btn('Next hop'));
    expect(Number(cy().getElementById('b').style('opacity'))).toBeGreaterThan(0.5);
    expect(cy().getElementById('x').hasClass('dimmed')).toBe(true);
    expect(drawnIds()).not.toContain('x');
  });
});

describe('the count line follows isolate', () => {
  it('isolate a: 1 shown, 2 hidden, 0 links; Show all restores it', async () => {
    await render(COUNT);
    expect(countLine()).toBe('2 shown, 1 hidden | 1 links');
    await tap('a');
    await click(btn('Isolate'));
    await wait(60);
    expect(countLine()).toBe('1 shown, 2 hidden | 0 links');
    await click(btn('Show all'));
    await wait(60);
    expect(countLine()).toBe('2 shown, 1 hidden | 1 links');
  });
});

// BUG-GRAPH-HOPS-ISOLATE-FIXES-1 post-land F1. Class: relation eligibility enforced on adjacency but
// bypassed by forced traversal inputs (ids a fetch put into a hop). One row per member of the class.
const row = (id, type, extra = {}) => ({
  item_id: id, memory_type: 'Technology', node_category: 'entity', entity_name: `Name ${id}`,
  link_type: type, direction: 'outgoing', ...extra,
});
const mentionsBox = () => [...host.querySelectorAll('label')].find((l) => l.textContent.includes('MENTIONS')).querySelector('input');
const stepText = () => host.querySelector('[aria-label="Explore hops"]').textContent;
const untick = async () => { await act(async () => { mentionsBox().click(); }); await wait(500); };

const CLASS_ROWS = [
  ['Expand Neighbors result over MENTIONS, unchecked afterwards', async () => {
    neighborRows = { a: [row('x', 'MENTIONS')] };
    await render(HOPS);
    await tap('a');
    await click(btn('Expand Neighbors'));
    await untick();
    expect(Number(cy().getElementById('x').style('opacity'))).toBeLessThan(0.5);
    expect(stepText()).toContain('hop 1 of 1');
    expect(stepText()).toContain('+1 node');
    expect(Number(cy().getElementById('b').style('opacity'))).toBeGreaterThan(0.5);
  }],
  ['fetched continuation over MENTIONS, unchecked after stepping into it', async () => {
    neighborRows = { b: [row('y', 'MENTIONS')] };
    await render({ nodes: [mem('a', 'episodic'), mem('b', 'episodic')], edges: [link('a', 'b', 'RELATED_TO')] });
    await tap('a');
    await click(btn('Explore Hops'));
    await click(btn('Next hop'));
    await wait(200);
    await click(btn('Next hop'));
    expect(stepText()).toContain('hop 2 of 2');
    await untick();
    expect(Number(cy().getElementById('y').style('opacity'))).toBeLessThan(0.5);
    expect(stepText()).toContain('hop 1 of 1');
  }],
  ['Expand Neighbors result over an allowed relation stays in hop 1 when MENTIONS is unchecked', async () => {
    neighborRows = { a: [row('x', 'MENTIONS'), row('z', 'RELATED_TO')] };
    await render(HOPS);
    await tap('a');
    await click(btn('Expand Neighbors'));
    await untick();
    expect(Number(cy().getElementById('z').style('opacity'))).toBeGreaterThan(0.5);
    expect(Number(cy().getElementById('x').style('opacity'))).toBeLessThan(0.5);
  }],
];

describe('forced hop ids honour the relation filter (class, via the hook)', () => {
  beforeEach(() => localStorage.setItem('graph:cascadeEdgeFilter', 'false'));
  it.each(CLASS_ROWS)('%s', async (_name, run) => { await run(); });
});

describe('planSteppedHops: a forced id needs an allowed link to the hop before', () => {
  const adj = (...pairs) => {
    const m = new Map();
    for (const [s, t] of pairs) {
      m.set(s, [...(m.get(s) || []), { id: t }]);
      m.set(t, [...(m.get(t) || []), { id: s }]);
    }
    return m;
  };
  const rows = [
    ['forced id with no allowed link to the seed is left out', { forced: [[], ['x']], adjacency: adj(['a', 'b']) }, [['b']]],
    ['forced id with an allowed link is kept, listed before the loaded neighbours', { forced: [[], ['x']], adjacency: adj(['a', 'b'], ['a', 'x']) }, [['x', 'b']]],
    ['forced id of hop 2 needs a link to hop 1, not to the seed', { forced: [[], [], ['y']], adjacency: adj(['a', 'b'], ['a', 'y']) }, [['b', 'y']]],
    ['forced id of hop 2 with no link to hop 1 is left out', { forced: [[], [], ['y']], adjacency: adj(['a', 'b']) }, [['b']]],
    ['forced ids stay exempt from the per-hop cap', { forced: [[], ['x', 'z']], adjacency: adj(['a', 'x'], ['a', 'z'], ['a', 'b']), maxPerHop: 1 }, [['x', 'z', 'b']]],
  ];
  it.each(rows)('%s', (_name, input, expected) => {
    expect(planSteppedHops({ seedId: 'a', ...input }).hopNodeSets).toEqual(expected);
  });
});
