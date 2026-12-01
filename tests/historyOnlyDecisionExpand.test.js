/**
 * BUG-WEB-CONSOLE-ERRORS-2-4-1: the graph never asks GET /memory/{id}/neighbors for a decision the ordinary read hides
 * (superseded, retracted, archived, retired): that read answers 404 by design (service test_supersede_chain_neighbors.py).
 * Harness: the real GraphExplorer on real cytoscape, as in graphHopsIsolateFixes.test.js.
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

let cleanupDom, host, reactRoot, findPath, lastAdapter;
let neighborRows = {}; // getNeighbors(id) answers neighborRows[id]; reset before each test
const cy = () => globalThis.__fixCy;
const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const adapter = () => ({
  getFullGraph: vi.fn(async () => ({ nodes: [], edges: [] })),
  getNeighbors: vi.fn(async () => ({ neighbors: [] })),
  findPath: (...args) => findPath(...args),
});
async function render(data) {
  const ad = adapter();
  lastAdapter = ad;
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



const decision = (id, status) => ({ id, label: `Decision ${id}`, type: 'decision', category: 'memory', origin: 'api:test', status });
const note = (id) => ({ id, label: `Note ${id}`, type: 'episodic', category: 'memory', origin: 'api:test' });
const link = (s, t, type) => ({ id: `${s}-${t}`, source: s, target: t, type });
// The chain row GET /memory/{successor}/neighbors sends for the decision it replaced (service links.py).
const chainRow = (id) => ({
  item_id: id, content: `Decision ${id}`, memory_type: 'decision', node_category: 'memory', entity_name: null,
  link_type: 'SUPERSEDES', direction: 'outgoing', link_class: 'chain', status: 'superseded', inherited: false,
});
const asked = () => lastAdapter.getNeighbors.mock.calls.map(([id]) => id);
const note404 = () => [...host.querySelectorAll('p')].some((p) => /no longer current/.test(p.textContent));

describe('BUG-WEB-CONSOLE-ERRORS-2-4-1: no neighbour read for a decision only its history reads', () => {
  it('a loaded replaced decision: Expand is disabled with the reason shown, and nothing is requested', async () => {
    await render({ nodes: [decision('new', 'active'), decision('old', 'superseded')], edges: [link('new', 'old', 'SUPERSEDES')] });
    await tap('old');
    const expand = btn('Expand Neighbors');
    expect(expand.disabled).toBe(true);
    expect(expand.title).toMatch(/no longer current/);
    expect(note404()).toBe(true);
    await click(expand);
    expect(asked()).toEqual([]);
  });

  it('a replaced decision reached through Expand keeps its status: its own Expand is disabled', async () => {
    neighborRows = { new: [chainRow('old')] };
    await render({ nodes: [decision('new', 'active')], edges: [] });
    await tap('new');
    await click(btn('Expand Neighbors'));
    expect(cy().getElementById('old').data('status')).toBe('superseded');
    await tap('old');
    expect(btn('Expand Neighbors').disabled).toBe(true);
    await click(btn('Expand Neighbors'));
    expect(asked()).toEqual(['new']);
  });

  it('a retracted decision is treated the same way', async () => {
    await render({ nodes: [decision('gone', 'retracted'), note('n')], edges: [link('n', 'gone', 'RELATED_TO')] });
    await tap('gone');
    expect(btn('Expand Neighbors').disabled).toBe(true);
  });

  it('positive control: a current decision still expands through the ordinary read', async () => {
    neighborRows = { new: [chainRow('old')] };
    await render({ nodes: [decision('new', 'active')], edges: [] });
    await tap('new');
    expect(btn('Expand Neighbors').disabled).toBe(false);
    expect(note404()).toBe(false);
    await click(btn('Expand Neighbors'));
    expect(asked()).toEqual(['new']);
  });

  it('Explore Hops past the loaded graph never fetches a replaced decision on its frontier', async () => {
    neighborRows = { new: [], old: [chainRow('older')] };
    await render({ nodes: [decision('new', 'active'), decision('old', 'superseded')], edges: [link('new', 'old', 'SUPERSEDES')] });
    await tap('new');
    await click(btn('Explore Hops'));
    await click(btn('Next hop'));
    await wait(200);
    const next = btn('Next hop');
    if (next && !next.disabled) await click(next);
    expect(asked()).not.toContain('old');
  });
});
