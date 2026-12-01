/**
 * GRAPH-REFRESH-NOT-FULL-1 (loading-cover class). Once a graph is on screen no fetch may draw the loading cover over
 * it, whoever starts it and whatever the age of the last load: refresh(), a reconnect past the 30 s freshness gate,
 * a host signal, an adapter swap, a return to the tab, the explorer's Refresh button, a dropped progress stream.
 * Every read here is slow (held open until the test releases it), so a cover would be visible while it runs.
 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDom } from './helpers/dom.js';
import { useGraphData, GRAPH_FRESH_MS } from '../src/hooks/useGraphData.js';

vi.mock('cytoscape', async (importOriginal) => {
  const mod = await importOriginal();
  const real = mod.default;
  const wrapped = (...args) => {
    const cy = real(...args);
    cy.layout = () => ({ one() {}, run() {}, stop() {} });
    return cy;
  };
  Object.assign(wrapped, real);
  return { ...mod, default: wrapped };
});
import GraphExplorer from '../src/components/GraphExplorer.jsx';

const COVER = 'Loading knowledge graph...';
const apiNode = (id) => ({ item_id: id, label: id, memory_type: 'semantic', category: 'memory' });
const body = (...ids) => ({ nodes: ids.map(apiNode), edges: [] });
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

/** An adapter whose every getFullGraph stays open until release(i, body) is called: the slow, throttled read. */
function slowAdapter() {
  const pending = [];
  const adapter = {
    getFullGraph: vi.fn(() => new Promise((resolve, reject) => pending.push({ resolve, reject }))),
    listMemories: vi.fn(async () => ({ items: [] })),
    getEdgesBulk: vi.fn(async () => ({ edges: [] })),
    getNeighbors: vi.fn(async () => ({ neighbors: [] })),
  };
  const release = async (i, value) => { await act(async () => { pending[i].resolve(value); }); await flush(); };
  const fail = async (i, err) => { await act(async () => { pending[i].reject(err); }); await flush(); };
  return { adapter, pending, release, fail };
}

let cleanupDom, root, host;
beforeEach(() => {
  cleanupDom = installDom();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanupDom();
});

describe('useGraphData: the cover is only for a load with nothing to show', () => {
  let latest;
  const loadingSeen = [];
  function Harness({ adapter, refreshSignal, active }) {
    latest = useGraphData(adapter, { refreshSignal, active });
    loadingSeen.push(latest.loading);
    return null;
  }
  const render = async (props) => { await act(async () => { root.render(createElement(Harness, { active: true, ...props })); }); await flush(); };

  beforeEach(() => { loadingSeen.length = 0; latest = null; });

  it('first load covers; then every trigger reads in the background over the kept graph', async () => {
    const slow = slowAdapter();
    await render({ adapter: slow.adapter, refreshSignal: 0 });
    expect(latest.loading).toBe(true); // control: nothing on screen yet, the cover is right
    await slow.release(0, body('a'));
    expect(latest.loading).toBe(false);
    const shown = latest.nodes;
    expect(shown.map((n) => n.id)).toEqual(['a']);

    const triggers = [
      ['refresh() (onGraphCleared, controller, time-travel back to live)', async () => { await act(async () => { latest.refresh(); }); }],
      ['reconnect past the 30 s gate', async () => {
        const now = Date.now();
        vi.spyOn(Date, 'now').mockReturnValue(now + GRAPH_FRESH_MS + 1000);
        await act(async () => { expect(latest.refreshIfStale()).toBe(true); });
        Date.now.mockRestore();
      }],
      ['host signal (30 s tick, focus)', async () => { await render({ adapter: slow.adapter, refreshSignal: 1 }); }],
      ['tab away and back', async () => {
        await render({ adapter: slow.adapter, refreshSignal: 1, active: false });
        await render({ adapter: slow.adapter, refreshSignal: 1, active: true });
      }],
    ];
    let i = 1;
    for (const [name, fire] of triggers) {
      const seenBefore = loadingSeen.length;
      await fire();
      await flush();
      expect(slow.pending.length, name).toBe(i + 1); // the read started and is still open (slow)
      expect(latest.loading, name).toBe(false);
      expect(latest.nodes, name).toBe(shown); // kept, same arrays, while the read is in flight
      await slow.release(i, body('a'));
      expect(loadingSeen.slice(seenBefore), name).not.toContain(true);
      expect(latest.nodes, name).toBe(shown); // unchanged body: same arrays
      i += 1;
    }
  });

  it('an adapter swap over a shown graph swaps data in place, no cover', async () => {
    const first = slowAdapter();
    await render({ adapter: first.adapter, refreshSignal: 0 });
    await first.release(0, body('a'));
    const second = slowAdapter();
    const seenBefore = loadingSeen.length;
    await render({ adapter: second.adapter, refreshSignal: 0 });
    expect(second.pending.length).toBe(1);
    expect(latest.loading).toBe(false);
    expect(latest.nodes.map((n) => n.id)).toEqual(['a']);
    await second.release(0, body('a', 'b'));
    expect(loadingSeen.slice(seenBefore)).not.toContain(true);
    expect(latest.nodes.map((n) => n.id)).toEqual(['a', 'b']);
  });

  it('a failing refresh() over a shown graph keeps it and never covers', async () => {
    const slow = slowAdapter();
    await render({ adapter: slow.adapter, refreshSignal: 0 });
    await slow.release(0, body('a'));
    const seenBefore = loadingSeen.length;
    await act(async () => { latest.refresh(); });
    await slow.fail(1, Object.assign(new Error('Failed to fetch'), { status: undefined }));
    expect(loadingSeen.slice(seenBefore)).not.toContain(true);
    expect(latest.nodes.map((n) => n.id)).toEqual(['a']);
  });
});

describe('GraphExplorer: no cover over the kept canvas', () => {
  function installCanvasStub() {
    const ctx = new Proxy(function () {}, {
      get: (_t, prop) => {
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
  const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

  beforeEach(() => {
    window.location.hash = '';
    installCanvasStub();
    window.HTMLElement.prototype.attachEvent = () => {};
    window.HTMLElement.prototype.detachEvent = () => {};
    vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(() => fn(Date.now()), 0));
    vi.stubGlobal('cancelAnimationFrame', (id) => clearTimeout(id));
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
    vi.stubGlobal('getComputedStyle', window.getComputedStyle.bind(window));
  });

  it('the Refresh button and a dropped progress stream past the 30 s gate never draw the cover', async () => {
    // The progress stream is dropped (proxy failure) on every attempt: each retry calls onReconnect.
    const streamFetch = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    vi.stubGlobal('fetch', streamFetch);
    window.fetch = streamFetch;
    const slow = slowAdapter();
    await act(async () => { root.render(createElement(GraphExplorer, { adapter: slow.adapter, sseBaseUrl: 'https://api.test' })); });
    await wait(10);
    expect(host.textContent).toContain(COVER); // control: first load, nothing to show
    await slow.release(0, body('a', 'b'));
    await wait(30);
    expect(host.textContent).not.toContain(COVER);

    // The explorer's Refresh button while a slow read runs.
    const refreshBtn = host.querySelector('button[aria-label="Refresh graph"]');
    expect(refreshBtn).toBeTruthy();
    await act(async () => { refreshBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
    await wait(10);
    const afterButton = slow.pending.length;
    expect(afterButton).toBeGreaterThanOrEqual(2);
    expect(host.textContent).not.toContain(COVER);
    for (let i = 1; i < afterButton; i += 1) await slow.release(i, body('a', 'b'));

    // Last load older than the freshness gate: the stream's next retry (1, 2, 4 s ...) refetches, in the background.
    const now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now + GRAPH_FRESH_MS + 5000);
    const deadline = 8000;
    let waited = 0;
    while (slow.pending.length === afterButton && waited < deadline) { await wait(250); waited += 250; }
    expect(streamFetch).toHaveBeenCalled();
    expect(slow.pending.length).toBeGreaterThan(afterButton); // the reconnect read started and is held open
    expect(host.textContent).not.toContain(COVER);
    for (let i = afterButton; i < slow.pending.length; i += 1) await slow.release(i, body('a', 'b'));
    expect(host.textContent).not.toContain(COVER);
  }, 15000);
});
