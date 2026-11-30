/**
 * UX-GRAPH-HIDE-EXTRACTED-BY-DEFAULT-1: the graph opens with extracted details (entity nodes)
 * hidden; one browser-wide switch brings them back and is remembered; memories joined only
 * through a hidden entity get one lighter bridge link.
 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDom } from './helpers/dom.js';
import { useGraphFilters, SHOW_EXTRACTED_KEY } from '../src/hooks/useGraphFilters.js';
import { computeBridgeLinks, bridgeLabel, bridgeToCyElement, BRIDGE_LIMITS } from '../src/core/bridgeLinks.js';

let uninstall;
let root;
let latest;
let warn;

function Harness({ nodes, edges, wk, opts }) {
  latest = useGraphFilters(nodes, edges, wk, opts);
  return null;
}
const mount = (data, wk, opts) => {
  root = createRoot(document.getElementById('root'));
  act(() => root.render(createElement(Harness, { ...data, wk, opts })));
};
const refresh = (data, wk, opts) => { act(() => root.unmount()); mount(data, wk, opts); };

const n = (id, category, type, label = id) => ({ id, type, category, label });
const edge = (s, t, type) => ({ id: `${s}${t}${type}`, source: s, target: t, type });
const DATA = {
  nodes: [n('d1', 'memory', 'decision'), n('m1', 'memory', 'episodic'), n('m2', 'memory', 'episodic'),
    n('e1', 'entity', 'Concept', 'Postgres'), n('e2', 'entity', 'Product', 'Redis')],
  edges: [edge('d1', 'e1', 'MENTIONS'), edge('m1', 'e1', 'MENTIONS'), edge('m2', 'e2', 'MENTIONS'), edge('d1', 'm2', 'RELATED')],
};
const shown = () => [...latest.visibleNodeIds].sort();

beforeEach(() => {
  uninstall = installDom();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  warn.mockRestore();
  uninstall();
});

describe('extracted details hidden by default', () => {
  it('opens with memories only and counts the hidden entities', () => {
    mount(DATA, 'ws');
    expect(latest.showExtracted).toBe(false);
    expect(shown()).toEqual(['d1', 'm1', 'm2']);
    expect(latest.extractedHiddenCount).toBe(2);
    expect(latest.activeEntityTypes.size).toBe(0);
  });

  it('the switch brings them back and is remembered across a reload and another workspace', () => {
    mount(DATA, 'ws');
    act(() => latest.setShowExtracted(true));
    expect(shown()).toEqual(['d1', 'e1', 'e2', 'm1', 'm2']);
    expect(localStorage.getItem(SHOW_EXTRACTED_KEY)).toBe('1');
    refresh(DATA, 'ws');
    expect(latest.showExtracted).toBe(true);
    refresh(DATA, 'other-ws');
    expect(latest.showExtracted).toBe(true);
    act(() => latest.setShowExtracted(false));
    refresh(DATA, 'ws');
    expect(shown()).toEqual(['d1', 'm1', 'm2']);
  });

  it('Entity types All switches details on, None switches them off', () => {
    mount(DATA, 'ws');
    act(() => latest.selectAllEntityTypes());
    expect(latest.showExtracted).toBe(true);
    expect([...latest.activeEntityTypes].sort()).toEqual(['Concept', 'Product']);
    act(() => latest.deselectAllEntityTypes());
    expect(latest.showExtracted).toBe(false);
    expect(shown()).toEqual(['d1', 'm1', 'm2']);
  });

  it('ticking one entity type with details off shows only that type', () => {
    mount(DATA, 'ws');
    act(() => latest.toggleEntityType('Product'));
    expect(latest.showExtracted).toBe(true);
    expect(shown()).toEqual(['d1', 'e2', 'm1', 'm2']);
  });

  it('a search hit on a hidden entity reveals it until the next search', () => {
    mount(DATA, 'ws');
    act(() => latest.revealNodes('search', ['e1']));
    expect(shown()).toContain('e1');
    act(() => latest.revealNodes('search', []));
    expect(shown()).not.toContain('e1');
  });

  it('a host can default to shown; a stored choice still wins', () => {
    mount(DATA, 'ws', { extractedDefault: 'shown' });
    expect(latest.showExtracted).toBe(true);
    act(() => latest.setShowExtracted(false));
    refresh(DATA, 'ws', { extractedDefault: 'shown' });
    expect(latest.showExtracted).toBe(false);
  });

  it('a bad stored value warns and falls back to the default', () => {
    localStorage.setItem(SHOW_EXTRACTED_KEY, 'yes');
    mount(DATA, 'ws');
    expect(latest.showExtracted).toBe(false);
    expect(warn).toHaveBeenCalled();
  });
});

describe('bridge links', () => {
  const shownIds = new Set(['d1', 'm1', 'm2']);

  it('joins two memories that share only a hidden entity, labelled by it', () => {
    const out = computeBridgeLinks(DATA.nodes, DATA.edges, shownIds);
    expect(out).toHaveLength(1);
    expect([out[0].source, out[0].target].sort()).toEqual(['d1', 'm1']);
    expect(out[0].via).toEqual(['Postgres']);
    expect(bridgeLabel(out[0].via)).toBe('Both mention Postgres');
    const el = bridgeToCyElement(out[0]);
    expect(el.classes).toBe('bridge');
    expect(el.data.bridge).toBe(true);
  });

  it('adds no bridge where a shown direct link exists, nor when nothing is hidden', () => {
    const edges = [...DATA.edges, edge('d1', 'm1', 'RELATED')];
    expect(computeBridgeLinks(DATA.nodes, edges, shownIds)).toHaveLength(0);
    expect(computeBridgeLinks(DATA.nodes, DATA.edges, new Set(DATA.nodes.map((x) => x.id)))).toHaveLength(0);
  });

  it('skips entities shared by more than MAX_SHARERS memories and keeps PER_NODE per memory', () => {
    const mems = Array.from({ length: BRIDGE_LIMITS.MAX_SHARERS + 1 }, (_, i) => n(`m${i}`, 'memory', 'episodic'));
    const hub = n('hub', 'entity', 'Concept');
    const edges = mems.map((m) => edge(m.id, 'hub', 'MENTIONS'));
    const ids = new Set(mems.map((m) => m.id));
    expect(computeBridgeLinks([...mems, hub], edges, ids)).toHaveLength(0);
    const few = mems.slice(0, 6);
    const out = computeBridgeLinks([...few, hub], edges.slice(0, 6), new Set(few.map((m) => m.id)));
    const per = new Map();
    for (const b of out) for (const id of [b.source, b.target]) per.set(id, (per.get(id) || 0) + 1);
    expect(Math.max(...per.values())).toBeLessThanOrEqual(BRIDGE_LIMITS.PER_NODE);
  });

  it('ranks pairs sharing more hidden things first', () => {
    const nodes = [n('a', 'memory', 'episodic'), n('b', 'memory', 'episodic'), n('c', 'memory', 'episodic'),
      n('x', 'entity', 'Concept', 'X'), n('y', 'entity', 'Concept', 'Y')];
    const edges = [edge('a', 'x', 'M'), edge('b', 'x', 'M'), edge('a', 'y', 'M'), edge('b', 'y', 'M'), edge('c', 'y', 'M')];
    const out = computeBridgeLinks(nodes, edges, new Set(['a', 'b', 'c']));
    expect([out[0].source, out[0].target]).toEqual(['a', 'b']);
    expect(out[0].shared).toBe(2);
  });
});
