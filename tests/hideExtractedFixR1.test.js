/**
 * UX-GRAPH-HIDE-EXTRACTED-BY-DEFAULT-1 fix r1, through the real explorer (jsdom + real Cytoscape,
 * same harness as hopBackNoFlash.test.js):
 *   M1 a hidden entity stays shown while it matches the refined search,
 *   M2 bridge candidate work is bounded (budget, deterministic, cut reported),
 *   M3 bridge links are display only: hops, neighbours and Path use stored links,
 *   L1 the count line is read from what is drawn (cascade filter included).
 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDom } from './helpers/dom.js';
import { computeBridges, BRIDGE_LIMITS } from '../src/core/bridgeLinks.js';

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
// a and b meet only through Postgres (x); c mentions only Redis (y), which nobody else mentions.
const DATA = {
  nodes: [mem('a'), mem('b'), mem('c', 'episodic'), ent('x', 'Postgres'), ent('y', 'Redis')],
  edges: [link('a', 'x'), link('b', 'x'), link('c', 'y')],
};

let cleanupDom, host, reactRoot, findPath;
const cy = () => globalThis.__fixCy;
const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const adapter = () => ({
  getFullGraph: vi.fn(async () => ({ nodes: [], edges: [] })),
  getNeighbors: vi.fn(async () => ({ neighbors: [] })),
  findPath: (...args) => findPath(...args),
});
async function render(data = DATA) {
  await act(async () => { reactRoot.render(createElement(GraphExplorer, { adapter: adapter(), data })); });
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
// Types into the real SearchBar through its own onChange (its debounce, its matching, the explorer's
// handleSearch). jsdom does not route a synthetic 'input' event to this input's React handler.
async function type(text) {
  const input = host.querySelector('input[placeholder^="Search nodes"]');
  const propsKey = Object.keys(input).find((k) => k.startsWith('__reactProps'));
  await act(async () => { input[propsKey].onChange({ target: { value: text } }); });
  await wait(260); // past the 200 ms debounce
}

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
  host = document.createElement('div');
  document.body.appendChild(host);
  reactRoot = createRoot(host);
});
afterEach(async () => {
  await act(async () => reactRoot.unmount());
  vi.restoreAllMocks();
  cleanupDom();
});

describe('M1: refining a search keeps a still-matching hidden entity shown', () => {
  it('Postg, then Postgr, then Postgre: Postgres stays drawn; clearing hides it again', async () => {
    await render();
    expect(drawnIds()).toEqual(['a', 'b', 'c']);
    await type('Postg');
    expect(drawnIds()).toContain('x');
    await type('Postgr');
    expect(drawnIds()).toContain('x');
    await type('Postgre');
    expect(drawnIds()).toContain('x');
    await type('Redi');
    expect(drawnIds()).not.toContain('x');
    expect(drawnIds()).toContain('y');
    await type('');
    expect(drawnIds()).toEqual(['a', 'b', 'c']);
  });
});

describe('M3: bridge links are display only', () => {
  it('draws the a-b bridge but Explore Hops walks a -> Postgres -> b (two hops, not one)', async () => {
    await render();
    expect(bridgeIds()).toHaveLength(1);
    await tap('a');
    await click(btn('Explore Hops'));
    expect(host.textContent).toMatch(/hop \d+ of 2/);
    await click(btn('Next hop'));
    expect(host.textContent).toContain('hop 1 of 2');
    // hop 1 is Postgres alone; b is not lit until hop 2
    expect(Number(cy().getElementById('b').style('opacity'))).toBeLessThan(0.5);
    expect(Number(cy().getElementById('x').style('opacity'))).toBeGreaterThan(0.5);
  });

  it('a selected memory does not mark the bridged memory as a neighbour', async () => {
    await render();
    await tap('a');
    expect(cy().getElementById('b').hasClass('neighbor')).toBe(false);
  });

  it('Path a -> b through Postgres reveals Postgres and lights the stored links, not a bridge', async () => {
    findPath = vi.fn(async () => ({ path: [{ id: 'a' }, { id: 'x' }, { id: 'b' }] }));
    // Plain notes: a selected decision opens its chain block, which owns the highlight.
    await render({ ...DATA, nodes: [mem('a', 'episodic'), mem('b', 'episodic'), ...DATA.nodes.slice(2)] });
    await act(async () => { host.querySelector('[data-testid="graph-path-button"]').click(); });
    await tap('a');
    await tap('b');
    await wait(60);
    expect(drawnIds()).toContain('x');
    expect(cy().getElementById('a-x').hasClass('highlighted')).toBe(true);
    expect(cy().getElementById('b-x').hasClass('highlighted')).toBe(true);
    expect(cy().edges('.bridge.highlighted')).toHaveLength(0);
    // With Postgres shown, a and b are joined by stored links, so the bridge is gone.
    expect(bridgeIds()).toHaveLength(0);
  });
});

describe('L1: the count line reads what is drawn', () => {
  it('default: 3 shown, 2 hidden, 1 link (the bridge)', async () => {
    await render();
    expect(countLine()).toBe('3 shown, 2 hidden | 1 links');
  });

  it('with the cascade filter on, the loose memory c is not drawn and is counted hidden', async () => {
    localStorage.setItem('graph:cascadeEdgeFilter', 'true');
    await render();
    expect(drawnIds()).toEqual(['a', 'b']);
    expect(countLine()).toBe('2 shown, 3 hidden | 1 links');
  });
});

describe('M2: candidate work is bounded, deterministic, and the cut is reported', () => {
  const dense = () => {
    const nodes = [];
    const edges = [];
    const pad = (i) => String(i).padStart(4, '0');
    for (let i = 0; i < 1000; i += 1) nodes.push({ id: `m${pad(i)}`, category: 'memory', type: 'episodic' });
    for (let k = 0; k < 2000; k += 1) {
      nodes.push({ id: `e${pad(k)}`, category: 'entity', type: 'Concept', label: `E${k}` });
      for (let j = 0; j < 40; j += 1) edges.push({ source: `m${pad((k * 7 + j * 31) % 1000)}`, target: `e${pad(k)}`, type: 'MENTIONS' });
    }
    return { nodes, edges, shown: new Set(nodes.filter((n) => n.category === 'memory').map((n) => n.id)) };
  };

  it('3,000 nodes, 80,000 links: work stops at the budget, output is capped and stable', () => {
    const { nodes, edges, shown } = dense();
    const t0 = performance.now();
    const first = computeBridges(nodes, edges, shown);
    const ms = performance.now() - t0;
    console.info(`bridge builder, 1000 memories + 2000 entities + 80000 links: ${ms.toFixed(0)} ms, work ${first.work}`);
    expect(first.work).toBeLessThanOrEqual(BRIDGE_LIMITS.MAX_PAIR_WORK);
    expect(first.cut).toBe('work');
    expect(first.links.length).toBeLessThanOrEqual(BRIDGE_LIMITS.MAX_TOTAL);
    const again = computeBridges(nodes, edges, shown);
    expect(again.links.map((l) => l.id)).toEqual(first.links.map((l) => l.id));
  });

  it('the most specific shared things are worked first', () => {
    const nodes = [{ id: 'a', category: 'memory' }, { id: 'b', category: 'memory' }, { id: 'c', category: 'memory' },
      { id: 'rare', category: 'entity', label: 'Rare' }, { id: 'common', category: 'entity', label: 'Common' }];
    const edges = [['a', 'rare'], ['b', 'rare'], ['a', 'common'], ['b', 'common'], ['c', 'common']]
      .map(([s, t]) => ({ source: s, target: t, type: 'M' }));
    // Budget fits the rare entity's one pair but not the common one's three.
    const out = computeBridges(nodes, edges, new Set(['a', 'b', 'c']), { limits: { MAX_PAIR_WORK: 2 } });
    expect(out.cut).toBe('work');
    expect(out.links.map((l) => [l.source, l.target, l.via])).toEqual([['a', 'b', ['Rare']]]);
  });

  it('reports a total cut when more bridges qualify than MAX_TOTAL', () => {
    const nodes = [{ id: 'x', category: 'entity', label: 'X' }];
    const edges = [];
    for (let i = 0; i < 6; i += 1) { nodes.push({ id: `m${i}`, category: 'memory' }); edges.push({ source: `m${i}`, target: 'x', type: 'M' }); }
    const out = computeBridges(nodes, edges, new Set(nodes.slice(1).map((n) => n.id)), { limits: { MAX_TOTAL: 2 } });
    expect(out.links).toHaveLength(2);
    expect(out.cut).toBe('total');
  });
});
