import { describe, expect, it, vi } from 'vitest';
import { applyNoteHydration, createHydrationGuard, hydrateStreamedNote, needsNoteHydration } from '../src/core/noteHydration';
import { eventToGraphNode } from '../src/core/eventTransform';

// BUG-PROGRESS-STREAM-NOTE-TEXT-AFTER-DELETE-1 r2 (review L1): a streamed note carries no text; selection reads it by id.
const streamed = eventToGraphNode({ memory_id: 'note_1', item_id: 'note_1', memory_type: 'semantic', content_length: 42 });

describe('streamed note hydration', () => {
  it('a progress event gives a memory node with no content', () => {
    expect(streamed).toMatchObject({ id: 'note_1', category: 'memory', content: '' });
    expect(needsNoteHydration(streamed, { getMemory: () => {} })).toBe(true);
  });

  it('reads the text through the adapter by id', async () => {
    const getMemory = vi.fn(async () => ({ item_id: 'note_1', content: 'Hello from the scoped read' }));
    const result = await hydrateStreamedNote({ getMemory }, streamed);
    expect(getMemory).toHaveBeenCalledWith('note_1');
    expect(applyNoteHydration(streamed, 'note_1', result).content).toBe('Hello from the scoped read');
  });

  it('a deleted note (404) shows as gone, never with text', async () => {
    const err = Object.assign(new Error('Not found'), { status: 404 });
    const result = await hydrateStreamedNote({ getMemory: async () => { throw err; } }, streamed);
    expect(result).toEqual({ gone: true });
    expect(applyNoteHydration(streamed, 'note_1', result)).toMatchObject({ gone: true, content: '' });
  });

  it('a failed read warns and keeps the node as it was', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await hydrateStreamedNote({ getMemory: async () => { throw Object.assign(new Error('x'), { status: 500 }); } }, streamed);
    expect(result).toEqual({ error: true });
    expect(warn).toHaveBeenCalledOnce();
    expect(applyNoteHydration(streamed, 'note_1', result)).toMatchObject({ content: '', hydrationFailed: true });
    warn.mockRestore();
  });

  it('never reads for a node that has content, an entity, or a different selection', async () => {
    const getMemory = vi.fn();
    expect(needsNoteHydration({ ...streamed, content: 'x' }, { getMemory })).toBe(false);
    expect(needsNoteHydration({ ...streamed, category: 'entity' }, { getMemory })).toBe(false);
    expect(applyNoteHydration({ id: 'other' }, 'note_1', { content: 'x' })).toEqual({ id: 'other' });
  });

  it('selectNode wires the hydration', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/hooks/useGraphInteraction.js', import.meta.url), 'utf8');
    expect(src).toMatch(/hydrateStreamedNote\(adapter, nodeData\)/);
  });

  it('the hook creates one guard, begins a read per selection, checks it, and invalidates on adapter change', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/hooks/useGraphInteraction.js', import.meta.url), 'utf8');
    expect(src).toMatch(/createHydrationGuard\(\)/);
    expect(src).toMatch(/hydrationGuard\.current\.begin\(\)/);
    expect(src).toMatch(/hydrationGuard\.current\.isCurrent\(hydrationToken\)/);
    expect(src).toMatch(/\[adapter\]\);/);
    expect(src).toMatch(/hydrationGuard\.current\.invalidate\(\)/);
  });
});

// The hook's selection flow, step for step (begin a token, read, apply only while current), with held responses.
function selection(guard, adapter, node, shown) {
  const token = guard.begin();
  return hydrateStreamedNote(adapter, node).then((result) => {
    if (!guard.isCurrent(token)) return;
    shown.node = applyNoteHydration(shown.node, node.id, result);
  });
}
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

describe('hydration request generation (review r2 M2)', () => {
  it('a newer 404 is never overwritten by an older success', async () => {
    const guard = createHydrationGuard();
    const first = deferred();
    const second = deferred();
    const answers = [first, second];
    const adapter = { getMemory: () => answers.shift().promise };
    const shown = { node: { ...streamed } };
    const a = selection(guard, adapter, streamed, shown);
    const b = selection(guard, adapter, streamed, shown);
    second.reject(Object.assign(new Error('Not found'), { status: 404 }));
    await b;
    expect(shown.node).toMatchObject({ content: '', gone: true });
    first.resolve({ item: { content: 'previously read text' } });
    await a;
    expect(shown.node).toMatchObject({ content: '', gone: true });
  });

  it('an old adapter response is dropped after an adapter change (invalidate)', async () => {
    const guard = createHydrationGuard();
    const held = deferred();
    const shown = { node: { ...streamed } };
    const a = selection(guard, { getMemory: () => held.promise }, streamed, shown);
    guard.invalidate();
    held.resolve({ item: { content: 'text from the old context' } });
    await a;
    expect(shown.node.content).toBe('');
  });

  it('control: the latest read with no newer one still applies', async () => {
    const guard = createHydrationGuard();
    const shown = { node: { ...streamed } };
    await selection(guard, { getMemory: async () => ({ item: { content: 'hello' } }) }, streamed, shown);
    expect(shown.node).toMatchObject({ content: 'hello', gone: false });
  });
});
