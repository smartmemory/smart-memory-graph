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
