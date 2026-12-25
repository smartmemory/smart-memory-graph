/**
 * BUG-GRAPH-DETAILS-COVER-SELECTED-NODE-1: the hover ends when the pointer leaves the canvas.
 *
 * Cytoscape sends the node's `mouseout` only when the pointer goes to another place of the graph. When it leaves the
 * canvas (or the details slide in under it), the `mouseout` comes for the graph itself. After that the pointer over
 * the details still counts as "in the canvas" for cytoscape (it compares coordinates), so nodes under them get
 * `mouseover` and `mousemove`. The events below are the ones its renderer emits, in its order.
 */
import cytoscape from 'cytoscape';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindHover } from '../src/internal/useCytoscape.js';
import { getCytoscapeStyles } from '../src/internal/cytoscapeStyles.js';

let cy, onHover, onHoverOut;
const HOVER = '.hovered, .hover-dimmed, .hover-edge-visible';
const n = (id) => cy.getElementById(id);
const marked = () => cy.elements(HOVER).map((e) => e.id()).sort();
const leaveCanvas = () => cy.emit('mouseout');
const enterCanvas = () => cy.emit('mouseover');

beforeEach(() => {
  cy = cytoscape({
    headless: true,
    styleEnabled: true,
    style: getCytoscapeStyles({ mode: 'dark' }, null),
    elements: [
      ...['a', 'b', 'far'].map((id) => ({ data: { id, label: id, type: 'semantic', category: 'memory' } })),
      { data: { id: 'ab', source: 'a', target: 'b', type: 'RELATES_TO' } },
      { data: { id: 'bridge', source: 'b', target: 'far', bridgeLabel: 'Both mention x' }, classes: 'bridge' },
    ],
  });
  onHover = vi.fn();
  onHoverOut = vi.fn();
  bindHover(cy, { onHover, onHoverOut });
});
afterEach(() => cy.destroy());

describe('hover and the edge of the canvas', () => {
  it('a hover fades what is not next to the node, and the node\'s own mouseout ends it (as before)', () => {
    n('a').emit('mouseover');
    expect(n('a').hasClass('hovered')).toBe(true);
    expect(n('far').hasClass('hover-dimmed')).toBe(true);
    expect(onHover).toHaveBeenCalledTimes(1);
    n('a').emit('mouseout');
    expect(marked()).toEqual([]);
    expect(onHoverOut).toHaveBeenCalledTimes(1);
  });

  it('leaving the canvas ends the hover, and the selected node wears the colour of the selection', () => {
    n('a').select();
    const selection = n('a').style('border-color');
    n('a').emit('mouseover');
    expect(n('a').style('border-color')).not.toBe(selection);
    leaveCanvas();
    expect(marked()).toEqual([]);
    expect(n('a').style('border-color')).toBe(selection);
    expect(onHoverOut).toHaveBeenCalledTimes(1);
  });

  it('a pointer that moves over the details starts no hover on the nodes under them', () => {
    n('a').emit('mouseover');
    leaveCanvas();
    n('a').emit('mousemove');
    n('b').emit('mousemove');
    n('a').emit('mouseout');
    n('b').emit('mouseover');
    expect(marked()).toEqual([]);
    expect(onHover).toHaveBeenCalledTimes(1);
  });

  it('coming back onto the same node hovers it again, though cytoscape sends no new mouseover', () => {
    n('a').emit('mouseover');
    leaveCanvas();
    enterCanvas();
    expect(marked()).toEqual([]);
    n('a').emit('mousemove');
    expect(n('a').hasClass('hovered')).toBe(true);
    expect(n('far').hasClass('hover-dimmed')).toBe(true);
    n('a').emit('mousemove');
    expect(onHover).toHaveBeenCalledTimes(2);
  });

  it('coming back onto another node hovers that one only', () => {
    n('a').emit('mouseover');
    leaveCanvas();
    enterCanvas();
    n('far').emit('mousemove');
    n('a').emit('mouseout');
    n('far').emit('mouseover');
    expect(cy.nodes('.hovered').map((e) => e.id())).toEqual(['far']);
    expect(n('a').hasClass('hover-dimmed')).toBe(true);
  });

  it('the words of a bridge link go too', () => {
    n('bridge').emit('mouseover');
    expect(marked()).toEqual(['bridge']);
    leaveCanvas();
    expect(marked()).toEqual([]);
  });

  it('leaving without a hover tells the host nothing', () => {
    leaveCanvas();
    expect(onHoverOut).not.toHaveBeenCalled();
  });
});
