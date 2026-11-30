/**
 * BUG-GRAPH-HOP-BACK-FLASH-1. Back in a hops view must never draw a node brighter than it was, and the
 * right set must be lit at once. Samples the canvas' drawn opacity every few ms across the click
 * (the same count the real-browser sampler takes: nodes over 0.5). Same real-explorer jsdom
 * harness as exploreHopsErgonomics.test.js.
 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDom } from './helpers/dom.js';
import { HOP_COLORS } from '../src/core/hopReplayPlan.js';

vi.mock('cytoscape', async (importOriginal) => {
  const mod = await importOriginal();
  const real = mod.default;
  const wrapped = (...args) => {
    const cy = real(...args);
    globalThis.__tsCy = cy;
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
      if (prop === 'globalAlpha') return 1; // drawn faded elements multiply by it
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

const mem = (id, type = 'semantic') => ({ id, label: `Node ${id}`, type, category: 'memory', origin: 'api:test' });
const ent = (id, type) => ({ id, label: `Entity ${id}`, type, category: 'entity', origin: 'api:test' });
const link = (s, t) => ({ id: `${s}-${t}`, source: s, target: t, type: 'RELATES_TO' });
// a - b - c - d (a chain of three hops from a), b - p1 (a person), ep alone (an episodic memory)
const CHAIN = {
  nodes: [mem('a'), mem('b'), mem('c'), mem('d'), ent('p1', 'person'), mem('ep', 'episodic')],
  edges: [link('a', 'b'), link('b', 'c'), link('c', 'd'), link('b', 'p1')],
};
const TRIANGLE = { nodes: [mem('a'), mem('b'), mem('c')], edges: [link('a', 'b'), link('b', 'c'), link('c', 'a')] };

let cleanupDom, host, reactRoot, neighborsOf;
const cy = () => globalThis.__tsCy;
const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const SETTLE = 500; // longer than one reveal fade
const adapter = () => ({
  getFullGraph: vi.fn(async () => ({ nodes: [], edges: [] })),
  getNeighbors: vi.fn(async (id) => ({ neighbors: neighborsOf(id) })),
});

async function render(data, props = {}) {
  await act(async () => {
    reactRoot.render(createElement(GraphExplorer, { adapter: adapter(), data, ...props }));
  });
  await wait(30);
}
const tap = async (id) => { await act(async () => { cy().getElementById(id).emit('tap'); }); await wait(30); };
const tapBackground = async () => { await act(async () => { cy().emit('tap'); }); await wait(30); };
const click = async (el) => {
  await act(async () => { el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
  await wait(SETTLE);
};
const btn = (text) => [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const opacity = (id) => Number(cy().getElementById(id).style('opacity'));
// lit = shown at full strength (a reveal fades 0.08 -> 1), dimmed = left at the 0.08 the reveal dims to
const lit = (id) => opacity(id) > 0.5;
const dimmedCount = () => cy().nodes().filter((n) => !lit(n.id())).length;
const panelText = () => host.textContent;
const pressEscape = async () => {
  await act(async () => { document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  await wait(SETTLE);
};

beforeEach(async () => {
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
  neighborsOf = () => [];
  host = document.createElement('div');
  document.body.appendChild(host);
  reactRoot = createRoot(host);
});
afterEach(async () => {
  await act(async () => reactRoot.unmount());
  vi.restoreAllMocks();
  cleanupDom();
});


const nodesLit = () => cy().nodes().filter((n) => lit(n.id())).map((n) => n.id()).sort();
const edgeOp = (id) => Number(cy().getElementById(id).style('opacity'));

/** Click `el` and sample the lit-node list every 8 ms for 450 ms (longer than one fade). */
async function clickSampling(el) {
  const samples = [];
  let timer;
  await act(async () => {
    el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    samples.push(nodesLit()); // the frame the click's handler drew
    timer = setInterval(() => samples.push(nodesLit()), 8);
  });
  await wait(450);
  clearInterval(timer);
  return samples;
}

beforeEach(async () => {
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
  neighborsOf = () => [];
  host = document.createElement('div');
  document.body.appendChild(host);
  reactRoot = createRoot(host);
});
afterEach(async () => {
  await act(async () => reactRoot.unmount());
  vi.restoreAllMocks();
  cleanupDom();
});

async function toHop(n) {
  await render(CHAIN);
  await tap('a');
  await click(btn('Explore Hops'));
  for (let i = 0; i < n; i++) await click(btn('Next hop'));
}

describe('Back in a hops view', () => {
  it('never draws more nodes lit than the set it leaves, and fades only the last step', async () => {
    await toHop(3); // a, b, c + p1, d all lit
    const before = nodesLit();
    expect(before).toEqual(['a', 'b', 'c', 'd', 'p1']);
    const samples = await clickSampling(btn('Back'));
    expect(samples.length).toBeGreaterThan(5);
    for (const s of samples) expect(s.every((id) => before.includes(id))).toBe(true);
    for (const s of samples) expect(s.length).toBeLessThanOrEqual(before.length);
    expect(nodesLit()).toEqual(['a', 'b', 'c', 'p1']);
    expect(panelText()).toContain('hop 2 of 3');
  });

  it('keeps the nodes that stay lit lit through every frame, with no blank canvas', async () => {
    await toHop(2); // a, b, c, p1
    const samples = await clickSampling(btn('Back'));
    for (const s of samples) {
      expect(s).toContain('a');
      expect(s).toContain('b');
    }
    expect(nodesLit()).toEqual(['a', 'b']);
  });

  it('dims the edges of the hidden step and leaves the edges between lit nodes lit', async () => {
    await toHop(2);
    expect(edgeOp('b-c')).toBeGreaterThan(0.5);
    await click(btn('Back'));
    expect(edgeOp('b-c')).toBeLessThan(0.5);
    expect(edgeOp('b-p1')).toBeLessThan(0.5);
    expect(edgeOp('a-b')).toBeGreaterThan(0.5);
  });

  it('Next hop after Back lights the same step again', async () => {
    await toHop(2);
    await click(btn('Back'));
    await click(btn('Next hop'));
    expect(nodesLit()).toEqual(['a', 'b', 'c', 'p1']);
    expect(edgeOp('b-c')).toBeGreaterThan(0.5);
    expect(panelText()).toContain('hop 2 of 3');
  });
});

describe('Explore Hops start', () => {
  it('keeps the seed lit through every frame: the canvas is never blank', async () => {
    await render(CHAIN);
    await tap('a');
    const samples = await clickSampling(btn('Explore Hops'));
    for (const s of samples) expect(s).toContain('a');
    expect(samples[samples.length - 1]).toEqual(['a']);
  });
});
