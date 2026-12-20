import { describe, expect, it, vi } from 'vitest';
import { applyNoteHydration, hydrateStreamedNote, needsNoteHydration } from '../src/core/noteHydration';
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
});
