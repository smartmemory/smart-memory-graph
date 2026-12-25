/**
 * BUG-GRAPH-HOVER-LINKS-DO-NOT-FADE-1: with the pointer on a node, links away from it fade like the nodes they join.
 * The rule for them stood before the base rule of all links, which set the opacity back to 0.6.
 */
import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';
import { getCytoscapeStyles } from '../src/internal/cytoscapeStyles.js';

function opacityOf(mode, { classes, selected } = {}) {
  const cy = cytoscape({
    headless: true, styleEnabled: true, style: getCytoscapeStyles({ mode }),
    elements: [
      { data: { id: 'a', type: 'person' } }, { data: { id: 'b', type: 'concept' } },
      { data: { id: 'e', source: 'a', target: 'b', type: 'BROKE' }, classes, selected },
    ],
  });
  return Number(cy.getElementById('e').style('opacity'));
}

describe.each(['dark', 'light'])('hover in %s', (mode) => {
  it('a link away from the pointer fades', () => {
    expect(opacityOf(mode, { classes: 'hover-dimmed' })).toBe(0.1);
  });

  it('a link at rest does not', () => {
    expect(opacityOf(mode)).toBe(0.6);
  });

  it('a selected link and a link on a found path stay as strong as without the hover', () => {
    expect(opacityOf(mode, { classes: 'hover-dimmed', selected: true })).toBe(opacityOf(mode, { selected: true }));
    expect(opacityOf(mode, { classes: 'hover-dimmed highlighted' })).toBe(opacityOf(mode, { classes: 'highlighted' }));
  });
});
