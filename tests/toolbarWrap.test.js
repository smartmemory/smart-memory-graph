/**
 * BUG-GRAPH-TOOLBAR-CLIP-1: the toolbar must wrap instead of clipping its last control.
 * A fixed `h-12` + non-wrapping flex row cut "Conflicts" to "Conf..." at 1340 px. The
 * mechanism asserted here: wrapping flex row, minimum (not fixed) height, no overflow hiding.
 * The rendered result at 1024/1340/1600 px is checked by the unit's browser screenshots.
 */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import Toolbar from '../src/components/Toolbar.jsx';

function rootClasses() {
  const html = renderToStaticMarkup(createElement(Toolbar, {
    stats: { nodes: 1, edges: 0 },
    onToggleContradictionOverlay: () => {},
    onToggleOriginLegend: () => {},
    onShowExtractedChange: () => {},
  }));
  const m = html.match(/data-testid="graph-toolbar" class="([^"]*)"/);
  expect(m).not.toBeNull();
  return m[1].split(/\s+/);
}

describe('graph toolbar wrap', () => {
  it('wraps its controls onto more rows instead of clipping', () => {
    expect(rootClasses()).toContain('flex-wrap');
  });
  it('has a minimum height, never a fixed one (a fixed height cuts a wrapped second row)', () => {
    const c = rootClasses();
    expect(c).not.toContain('h-12');
    expect(c).toContain('min-h-[3rem]');
  });
  it('does not hide overflow', () => {
    const c = rootClasses();
    expect(c.some((x) => /^overflow-(hidden|x-hidden|clip)$/.test(x))).toBe(false);
  });
});
