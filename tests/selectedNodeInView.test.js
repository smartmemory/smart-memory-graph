/**
 * BUG-GRAPH-DETAILS-COVER-SELECTED-NODE-1: in a pane where Filters and Node Details leave a strip, the selected node
 * lies in that strip. A wide pane stays as it is.
 *
 * The real GraphExplorer, useCytoscape and cytoscape in jsdom; jsdom has no layout, so the sizes of the canvas and of
 * the details are given here (1280 px window in Studio: canvas 358, details 288, strip 70).
 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDom } from './helpers/dom.js';

vi.mock('cytoscape', async (importOriginal) => {
  const mod = await importOriginal();
  const wrapped = (...args) => { globalThis.__cy = mod.default(...args); return globalThis.__cy; };
  Object.assign(wrapped, mod.default);
  return { ...mod, default: wrapped };
});

import GraphExplorer from '../src/components/GraphExplorer.jsx';

const DETAILS = 288;
const HEIGHT = 500;
const DATA = {
  nodes: ['m1', 'm2'].map((id) => ({ id, label: `Memory ${id}`, type: 'semantic', category: 'memory' })),
  edges: [{ id: 'e', source: 'm1', target: 'm2', type: 'RELATES_TO' }],
};

let canvasWidth, observers, cleanupDom, root;
const cy = () => globalThis.__cy;
const node = (id) => cy().getElementById(id);
const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const rect = (left, width) => ({ left, right: left + width, width, top: 0, bottom: HEIGHT, height: HEIGHT, x: left, y: 0 });
const isCanvas = (el) => el.dataset?.testid === 'graph-canvas';

function installSizes() {
  const proto = window.HTMLElement.prototype;
  // Cytoscape takes the padding off the size; jsdom gives none as '' and the size would be NaN.
  document.head.innerHTML = '<style>* { padding: 0px; padding-left: 0px; padding-right: 0px; padding-top: 0px; padding-bottom: 0px; }</style>';
  proto.getBoundingClientRect = function () {
    if (isCanvas(this)) return rect(224, canvasWidth);
    if (this.className?.includes?.('right-0 top-0 bottom-0 z-30')) return rect(224 + canvasWidth - DETAILS, DETAILS);
    return rect(0, 0);
  };
  Object.defineProperty(proto, 'clientWidth', { configurable: true, get() { return isCanvas(this) ? canvasWidth : 0; } });
  Object.defineProperty(proto, 'clientHeight', { configurable: true, get() { return isCanvas(this) ? HEIGHT : 0; } });
  observers = new Set();
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb) { this.cb = cb; }
    observe(el) { this.el = el; observers.add(this); setTimeout(() => this.fire(), 0); }
    fire() { if (observers.has(this)) this.cb([{ contentRect: isCanvas(this.el) ? rect(0, canvasWidth) : rect(0, 0) }]); }
    unobserve() {}
    disconnect() { observers.delete(this); }
  });
}
function installCanvasStub() {
  const ctx = new Proxy(function () {}, {
    get: (_t, prop) => {
      if (prop === Symbol.toPrimitive) return () => 0; // with a size the renderer really draws, and calculates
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

/** The explorer with m1 and m2 at the given places on the canvas (zoom 1). */
async function open(width, places, props = {}) {
  canvasWidth = width;
  await act(async () => {
    root.render(createElement(GraphExplorer, { data: DATA, readOnlyReason: 'test', ...props }));
  });
  await wait(700);
  await act(async () => {
    cy().stop(true);
    cy().resize();
    cy().viewport({ zoom: 1, pan: { x: 0, y: 0 } });
    Object.entries(places).forEach(([id, position]) => node(id).position(position));
  });
}
async function tap(id) {
  expect(cy().height()).toBe(HEIGHT);
  await act(async () => { node(id).emit('tap'); });
  expect(document.body.textContent).toContain('Node Details');
  await wait(500);
}
const right = (id) => node(id).renderedPosition().x + node(id).renderedOuterWidth() / 2;
const left = (id) => node(id).renderedPosition().x - node(id).renderedOuterWidth() / 2;

beforeEach(() => {
  cleanupDom = installDom();
  installCanvasStub();
  window.HTMLElement.prototype.attachEvent = () => {};
  window.HTMLElement.prototype.detachEvent = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  installSizes();
  vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(() => fn(performance.now()), 8));
  vi.stubGlobal('cancelAnimationFrame', (id) => clearTimeout(id));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  root = createRoot(document.getElementById('root'));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  cleanupDom();
});

describe('the selected node and the details', () => {
  it('narrow pane: a clicked node under the details comes into the strip, at the same height and zoom', async () => {
    await open(358, { m1: { x: 250, y: 120 }, m2: { x: 300, y: 300 } });
    await tap('m1');
    expect(left('m1')).toBeGreaterThanOrEqual(0);
    expect(right('m1')).toBeLessThanOrEqual(70);
    expect(node('m1').renderedPosition().y).toBeCloseTo(120);
    expect(cy().zoom()).toBe(1);
  });

  it('narrow pane: a node that lies in the strip already leaves the view alone', async () => {
    await open(358, { m1: { x: 40, y: 120 }, m2: { x: 300, y: 300 } });
    await tap('m1');
    expect(cy().pan()).toEqual({ x: 0, y: 0 });
  });

  it('narrow pane: the next node selected with the details open comes into the strip too', async () => {
    await open(358, { m1: { x: 40, y: 120 }, m2: { x: 300, y: 300 } });
    await tap('m1');
    await tap('m2');
    expect(right('m2')).toBeLessThanOrEqual(70);
    expect(left('m2')).toBeGreaterThanOrEqual(0);
  });

  it('wide pane: nothing moves, as before', async () => {
    await open(900, { m1: { x: 800, y: 120 }, m2: { x: 300, y: 300 } });
    await tap('m1');
    expect(cy().pan()).toEqual({ x: 0, y: 0 });
  });

  it('a pane that gets narrow while the details are open brings the node back beside them', async () => {
    await open(900, { m1: { x: 500, y: 120 }, m2: { x: 300, y: 300 } });
    await tap('m1');
    canvasWidth = 358;
    await act(async () => { [...observers].forEach((o) => o.fire()); });
    await wait(500);
    expect(right('m1')).toBeLessThanOrEqual(70);
    expect(left('m1')).toBeGreaterThanOrEqual(0);
  });

  it('the user moves the graph afterwards, and it is hidden and shown again: the view stays where they put it', async () => {
    await open(358, { m1: { x: 250, y: 120 }, m2: { x: 300, y: 300 } });
    await tap('m1');
    await act(async () => { cy().pan({ x: 33, y: 44 }); });
    await act(async () => { [...observers].at(-1).fire(); });
    await wait(400);
    expect(cy().pan()).toEqual({ x: 33, y: 44 });
  });

  it('a search hit is centred in the strip, not under the details, also when it is picked again', async () => {
    await open(358, { m1: { x: 40, y: 120 }, m2: { x: 900, y: 1900 } });
    const pick = async () => {
      const input = document.querySelector('[data-testid="graph-filter-panel"] input[type="text"]');
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      await act(async () => { input.blur(); });
      await wait(300);
      await act(async () => {
        input.focus();
        set.call(input, 'Memory m2');
        // React in jsdom reads a change of a field on keyup (its path for browsers without `input`).
        for (const type of ['input', 'keyup']) input.dispatchEvent(new window.Event(type, { bubbles: true }));
      });
      await wait(400);
      const hit = [...document.querySelectorAll('[data-testid="graph-filter-panel"] button')]
        .find((b) => b.textContent.includes('Memory m2'));
      await act(async () => { hit.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
      await wait(900);
    };
    for (let i = 0; i < 2; i += 1) {
      await pick();
      expect(left('m2')).toBeGreaterThanOrEqual(0);
      expect(right('m2')).toBeLessThanOrEqual(70);
      // cytoscape centres the node together with its label: a few px beside the middle
      expect(Math.abs(node('m2').renderedPosition().y - HEIGHT / 2)).toBeLessThan(20);
      await act(async () => { cy().pan({ x: 0, y: 0 }); });
    }
  });
});
