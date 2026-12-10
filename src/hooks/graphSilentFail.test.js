/**
 * BACKLOG-SCREENS-GRAPH-SILENT-FAIL-1: a fallback or partial read is shown to the user, never only logged.
 *
 * The package's vitest environment is node with no DOM library, so the two hooks run on a tiny hook
 * driver (mocked 'react') and a real headless Cytoscape canvas. The network is stubbed at the adapter edge only.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---- minimal hook driver -------------------------------------------------------------------
const H = vi.hoisted(() => {
  const d = { slots: [], i: 0, effects: [], dirty: false, render: null };
  const same = (a, b) => a && b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  const api = {
    useState(init) {
      const k = d.i++;
      if (!(k in d.slots)) d.slots[k] = { v: typeof init === 'function' ? init() : init };
      const s = d.slots[k];
      return [s.v, (n) => { const nv = typeof n === 'function' ? n(s.v) : n; if (!Object.is(nv, s.v)) { s.v = nv; d.dirty = true; } }];
    },
    useRef(init) { const k = d.i++; if (!(k in d.slots)) d.slots[k] = { v: { current: init } }; return d.slots[k].v; },
    useMemo(fn, deps) { const k = d.i++; const s = d.slots[k]; if (s && same(s.deps, deps)) return s.v; d.slots[k] = { v: fn(), deps }; return d.slots[k].v; },
    useCallback(fn, deps) { return api.useMemo(() => fn, deps); },
    useEffect(fn, deps) { const k = d.i++; const s = d.slots[k]; if (s && deps && same(s.deps, deps)) return; d.effects.push([k, fn, deps]); },
  };
  return { d, api };
});
vi.mock('react', () => H.api);

import cytoscape from 'cytoscape';
import { useGraphData, DEGRADED_LINKS } from './useGraphData';
import { useMultiHopReplay } from './useMultiHopReplay';

const tick = () => new Promise((r) => setTimeout(r, 0));
function mount(hookFn) {
  const d = H.d;
  d.slots = []; d.effects = []; d.dirty = false;
  const out = { current: null };
  const run = () => {
    for (let guard = 0; guard < 50; guard++) {
      d.i = 0; d.dirty = false;
      out.current = hookFn();
      const effs = d.effects.splice(0);
      for (const [k, fn, deps] of effs) {
        const prev = d.slots[k];
        if (prev?.cleanup) prev.cleanup();
        const cleanup = fn();
        d.slots[k] = { deps, cleanup: typeof cleanup === 'function' ? cleanup : null };
      }
      if (!d.dirty && !effs.length) break;
    }
  };
  d.render = run;
  run();
  return {
    out,
    async settle() { for (let n = 0; n < 8; n++) { await tick(); run(); } },
    rerender: run,
  };
}

// ---- graph viewer: full read fails ---------------------------------------------------------
const items = [{ item_id: 'a', content: 'A' }, { item_id: 'b', content: 'B' }];
function adapter(over = {}) {
  return {
    getFullGraph: vi.fn().mockResolvedValue({ nodes: [{ id: 'a', label: 'A', type: 'semantic' }, { id: 'b', label: 'B', type: 'semantic' }], edges: [] }),
    listMemories: vi.fn().mockResolvedValue({ items }),
    getEdgesBulk: vi.fn().mockResolvedValue({ edges: [{ source_id: 'a', target_id: 'b', edge_type: 'RELATES_TO' }] }),
    getLinks: vi.fn().mockResolvedValue([]),
    ...over,
  };
}

describe('useGraphData notice', () => {
  beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));

  it('N1: full read fails, list fallback draws the graph and the notice says links may be missing; Retry clears it', async () => {
    const ad = adapter({ getFullGraph: vi.fn().mockRejectedValueOnce(Object.assign(new Error('boom'), { status: 500 })) });
    const m = mount(() => useGraphData(ad));
    await m.settle();
    expect(m.out.current.nodes.map((n) => n.id).sort()).toEqual(['a', 'b']);
    expect(m.out.current.degraded).toBe(DEGRADED_LINKS);
    // Retry = refresh(): the full read now works, the notice goes
    ad.getFullGraph.mockResolvedValue({ nodes: [{ id: 'a', label: 'A', type: 'semantic' }], edges: [] });
    await m.out.current.refresh();
    await m.settle();
    expect(m.out.current.degraded).toBeNull();
  });

  it('the bulk edge read failing is also shown', async () => {
    const ad = adapter({
      getFullGraph: vi.fn().mockRejectedValue(new Error('down')),
      getEdgesBulk: vi.fn().mockRejectedValue(new Error('bulk down')),
    });
    const m = mount(() => useGraphData(ad));
    await m.settle();
    expect(m.out.current.nodes.length).toBe(2);
    expect(m.out.current.degraded).toBe(DEGRADED_LINKS);
  });

  it('N3: a whole read shows no notice', async () => {
    const m = mount(() => useGraphData(adapter()));
    await m.settle();
    expect(m.out.current.nodes.length).toBe(2);
    expect(m.out.current.degraded).toBeNull();
  });

  it('a Retry that fails over a shown graph says so and keeps the graph', async () => {
    const ad = adapter();
    const m = mount(() => useGraphData(ad));
    await m.settle();
    ad.getFullGraph.mockRejectedValue(new Error('down'));
    await m.out.current.refresh();
    await m.settle();
    expect(m.out.current.nodes.length).toBe(2);
    expect(m.out.current.degraded).toBeTruthy();
  });
});

// ---- hops: one of three neighbour fetches fails --------------------------------------------
describe('useMultiHopReplay partial neighbour failure', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {} }); // the hook's keyboard listener only
  });

  it('N2: two neighbours kept, the failed one retried on the next check, never "nothing further"', async () => {
    const cy = cytoscape({
      headless: true,
      elements: [
        { data: { id: 'a' } }, { data: { id: 'b' } }, { data: { id: 'c' } }, { data: { id: 'd' } },
        { data: { id: 'ab', source: 'a', target: 'b' } }, { data: { id: 'ac', source: 'a', target: 'c' } }, { data: { id: 'ad', source: 'a', target: 'd' } },
      ],
    });
    let cFails = true;
    const fetchNeighbors = vi.fn(async (id) => {
      if (id === 'c' && cFails) throw new Error('neighbour read failed');
      return [{ item_id: id + '2' }];
    });
    const addNeighbors = vi.fn((id, rows) => rows.map((r) => r.item_id));
    const m = mount(() => useMultiHopReplay({ cytoscape: { cy: { current: cy } }, fetchNeighbors, addNeighbors }));
    m.out.current.startReplay('a', { toHop: 1 });
    await m.settle();
    // the three hop-1 nodes were asked about; c failed
    expect(fetchNeighbors.mock.calls.map((c) => c[0]).sort()).toEqual(['b', 'c', 'd']);
    expect(m.out.current.step.more).toBe('partial');
    expect(m.out.current.step.more).not.toBe('none');
    // the two good ones are kept: Next hop shows them
    m.out.current.nextHop();
    await m.settle();
    expect(addNeighbors.mock.calls.map((c) => c[0]).sort()).toEqual(['b', 'd']);
    // retry asks only for the failed id (hop 2 frontier holds b2, d2 too, which are new nodes: count c calls)
    fetchNeighbors.mockClear();
    cFails = false;
    m.out.current.retryMore?.();
    await m.settle();
    expect(fetchNeighbors.mock.calls.map((c) => c[0])).not.toContain('b');
  });

  it('all three fail: the stepper state is error with a retry, and the ids stay unfetched', async () => {
    const cy = cytoscape({ headless: true, elements: [{ data: { id: 'a' } }, { data: { id: 'b' } }, { data: { id: 'ab', source: 'a', target: 'b' } }] });
    let fail = true;
    const fetchNeighbors = vi.fn(async () => { if (fail) throw new Error('x'); return []; });
    const m = mount(() => useMultiHopReplay({ cytoscape: { cy: { current: cy } }, fetchNeighbors, addNeighbors: () => [] }));
    m.out.current.startReplay('a', { toHop: 1 });
    await m.settle();
    expect(m.out.current.step.more).toBe('error');
    fail = false;
    fetchNeighbors.mockClear();
    m.out.current.retryMore();
    await m.settle();
    expect(fetchNeighbors).toHaveBeenCalledWith('b');
    expect(m.out.current.step.more).toBe('none');
  });
});
