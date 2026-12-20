/**
 * Hydrate a streamed note's detail through the authorized read by id
 * (BUG-PROGRESS-STREAM-NOTE-TEXT-AFTER-DELETE-1 r2, review L1).
 *
 * Progress events carry a note's id, type and length only, never its text, so a note that reached the graph
 * through the live stream has no content. On selection the detail panel reads it once with the host adapter's
 * scoped `getMemory(id)`. A deleted note (404 or an empty answer) shows as gone, never with old text.
 */

/** Whether a selected node needs the read: a memory node with no content, and an adapter that can read it. */
export function needsNoteHydration(node, adapter) {
  return !!(node && node.id && !node.content && node.category === 'memory' && typeof adapter?.getMemory === 'function');
}

function statusOf(error) {
  return error?.status ?? error?.statusCode ?? error?.response?.status ?? null;
}

/**
 * Read a selected note's text. Resolves to:
 * - `{ content, label? }` when the read returned the note,
 * - `{ gone: true }` when the note no longer exists (404, or no item in the answer),
 * - `{ error: true }` on any other failure (one console.warn naming the id, never text).
 */
export async function hydrateStreamedNote(adapter, node) {
  if (!needsNoteHydration(node, adapter)) return null;
  try {
    const response = await adapter.getMemory(node.id);
    const item = response?.item ?? response;
    const content = typeof item?.content === 'string' ? item.content : '';
    if (!item || !content) return { gone: true };
    return { content };
  } catch (error) {
    if (statusOf(error) === 404) return { gone: true };
    console.warn(`graph: could not read note ${node.id} for its detail (${statusOf(error) ?? error?.name ?? 'error'})`);
    return { error: true };
  }
}

/**
 * Request generation for hydration reads (review r2 M2). `begin()` starts a read and supersedes every earlier one;
 * `invalidate()` supersedes all pending reads (adapter or scope change, unmount). A result is applied only while
 * `isCurrent(token)`, so an older response can never overwrite a newer one or outlive an adapter change.
 */
export function createHydrationGuard() {
  let generation = 0;
  return {
    begin: () => ++generation,
    invalidate: () => { generation += 1; },
    isCurrent: (token) => token === generation,
  };
}

/** Merge a hydration result into the node currently shown, only if it is still the same node. */
export function applyNoteHydration(current, id, result) {
  if (!current || current.id !== id || !result) return current;
  if (result.content) return { ...current, content: result.content, gone: false };
  if (result.gone) return { ...current, content: '', gone: true };
  return { ...current, hydrationFailed: true };
}
