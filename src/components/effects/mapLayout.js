// The layout both scopes draw with: one decision around the chosen one, all decisions by area.

import { layeredLayout } from './layeredLayout';
import { wordsWidth } from './cards';

// A map of at most SMALL_MAP decisions names the area on each card instead of a box around it (WEB-REFINE-EFFECTS-1).
export const SMALL_MAP = 6;

/** Whether the areas are drawn as titled boxes. */
export const isBoxed = (nodes, groups) => groups && nodes.length > SMALL_MAP && nodes.some(n => n.area);

export function effectsLayout(nodes, links, sizeOf, { focus = null, groups = false, room, measure } = {}) {
  const boxed = isBoxed(nodes, groups);
  const chosen = !groups && nodes.some(n => n.id === focus) ? focus : null;
  return layeredLayout(nodes.map(n => ({ ...n, area: boxed ? n.area : undefined })),
    links.map(link => ({ ...link, words: wordsWidth(link, measure) })), sizeOf, { focus: chosen, room });
}
