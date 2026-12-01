/**
 * GRAPH-REFRESH-NOT-FULL-1: a background refresh that gets the SDK's kept body (its 304 path returns the same
 * object) does no work, a background failure never runs the 2000-item list fallback, and a reconnect inside one
 * refresh tick of the last load does not refetch.
 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDom } from './helpers/dom.js';
import { useGraphData, GRAPH_FRESH_MS } from '../src/hooks/useGraphData.js';

let uninstall;
let root;
let latest;
let renders = 0;

function Harness({ adapter, refreshSignal }) {
  latest = useGraphData(adapter, { refreshSignal });
  renders += 1;
  return null;
}
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function render(adapter, refreshSignal) {
  await act(async () => { root.render(createElement(Harness, { adapter, refreshSignal })); });
  await flush();
}
const apiNode = (id) => ({ item_id: id, label: id, memory_type: 'semantic', category: 'memory' });

beforeEach(() => {
  uninstall = installDom();
  root = createRoot(document.getElementById('root'));
  renders = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  act(() => root.unmount());
  uninstall();
  vi.restoreAllMocks();
});

describe('useGraphData with a conditional full-graph read', () => {
  it('a background refresh that gets the same response object re-renders nothing', async () => {
    const body = { nodes: [apiNode('a')], edges: [] };
    const adapter = { getFullGraph: vi.fn().mockResolvedValue(body), listMemories: vi.fn() };
    await render(adapter, 0);
    const nodes = latest.nodes;
    const before = renders;
    await render(adapter, 1); // one render for the new prop itself
    expect(adapter.getFullGraph).toHaveBeenCalledTimes(2);
    expect(latest.nodes).toBe(nodes);
    expect(renders - before).toBeLessThanOrEqual(2);
  });

  it('a changed body after an unchanged one still shows (never stale)', async () => {
    const v1 = { nodes: [apiNode('a')], edges: [] };
    const v2 = { nodes: [apiNode('a'), apiNode('new')], edges: [] };
    const adapter = { getFullGraph: vi.fn().mockResolvedValueOnce(v1).mockResolvedValueOnce(v1).mockResolvedValueOnce(v2), listMemories: vi.fn() };
    await render(adapter, 0);
    await render(adapter, 1);
    await render(adapter, 2);
    expect(latest.nodes.map((n) => n.id)).toEqual(['a', 'new']);
  });

  it('a background failure keeps the graph and does not run the list fallback; a first load failure does', async () => {
    const fail = Object.assign(new Error('API 503'), { status: 503 });
    const adapter = {
      getFullGraph: vi.fn().mockResolvedValueOnce({ nodes: [apiNode('a')], edges: [] }).mockRejectedValue(fail),
      listMemories: vi.fn().mockResolvedValue({ items: [] }),
    };
    await render(adapter, 0);
    await render(adapter, 1);
    expect(adapter.listMemories).not.toHaveBeenCalled();
    expect(latest.nodes.map((n) => n.id)).toEqual(['a']);

    act(() => root.unmount());
    root = createRoot(document.getElementById('root'));
    const cold = { getFullGraph: vi.fn().mockRejectedValue(fail), listMemories: vi.fn().mockResolvedValue({ items: [] }), getEdgesBulk: vi.fn() };
    await render(cold, 0);
    expect(cold.listMemories).toHaveBeenCalledTimes(1);
  });

  it('refreshIfStale refetches only when the last load is older than one tick', async () => {
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const adapter = { getFullGraph: vi.fn().mockResolvedValue({ nodes: [apiNode('a')], edges: [] }), listMemories: vi.fn() };
    await render(adapter, 0);
    expect(adapter.getFullGraph).toHaveBeenCalledTimes(1);

    now += 5000;
    let ran;
    await act(async () => { ran = latest.refreshIfStale(); });
    await flush();
    expect(ran).toBe(false);
    expect(adapter.getFullGraph).toHaveBeenCalledTimes(1);

    now += GRAPH_FRESH_MS;
    await act(async () => { ran = latest.refreshIfStale(); });
    await flush();
    expect(ran).toBe(true);
    expect(adapter.getFullGraph).toHaveBeenCalledTimes(2);
    expect(latest.loading).toBe(false);
  });
});
