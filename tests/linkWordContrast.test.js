/**
 * BUG-GRAPH-DARK-LINK-WORDS-FAINT-1: the words on the links read on the canvas, 4.5:1, in Dark and in Light.
 *
 * The words are drawn on a canvas, so no page style tells their colour. Cytoscape paints the outline and then the word,
 * both at the opacity of the link, so the colour seen is worked out here from the style a real (headless) Cytoscape
 * resolved for each link. A link that is faded on purpose, or has no word, is outside.
 */
import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';
import { getCytoscapeStyles } from '../src/internal/cytoscapeStyles.js';
import { contrast, over, rgb } from './helpers/contrast.js';

// What the canvas stands on: dark:bg-slate-900 and the kit's dark page; white, Studio's page and the light ocean theme.
const CANVASES = { dark: ['#0f172a', '#040613'], light: ['#ffffff', '#f8f7f4', '#f5f8fa'] };
const LINKS = {
  plain: { type: 'WROTE_ABOUT' },
  selected: { type: 'WROTE_ABOUT', selected: true },
  'under the pointer': { type: 'WROTE_ABOUT', classes: 'hover-edge-visible' },
  'on a found path': { type: 'WROTE_ABOUT', classes: 'highlighted' },
  'in a ripple, replaced': { type: 'WROTE_ABOUT', classes: 'ripple-replaced' },
  'in a ripple, affected': { type: 'WROTE_ABOUT', classes: 'ripple-affected' },
  supersedes: { type: 'SUPERSEDES' },
  'conflicts with': { type: 'CONFLICTS_WITH' },
  'bridge under the pointer': { type: 'BRIDGE', bridgeLabel: 'Both mention Ada', classes: 'bridge hover-edge-visible' },
};

function draw(mode, { classes, selected, ...data }) {
  const cy = cytoscape({
    headless: true, styleEnabled: true, style: getCytoscapeStyles({ mode }),
    elements: [
      { data: { id: 'a', type: 'person', label: 'Ada' } }, { data: { id: 'b', type: 'concept', label: 'Engine' } },
      { data: { id: 'e', source: 'a', target: 'b', ...data }, classes, selected },
    ],
  });
  return cy.getElementById('e');
}

const channels = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number);

function wordRatio(link, canvas) {
  const opacity = link.effectiveOpacity() * Number(link.style('text-opacity'));
  const outline = over(channels(link.style('text-outline-color')), rgb(canvas), opacity * Number(link.style('text-outline-opacity')));
  return contrast(over(channels(link.style('color')), outline, opacity), rgb(canvas));
}

describe.each(Object.keys(CANVASES))('words on the links in %s', (mode) => {
  it.each(Object.entries(LINKS))('%s', (_name, spec) => {
    const link = draw(mode, spec);
    expect(link.style('label'), 'the link has a word to read').toBeTruthy();
    for (const canvas of CANVASES[mode]) expect(wordRatio(link, canvas), canvas).toBeGreaterThanOrEqual(4.5);
  });

  it('the lines keep their colour, width and opacity', () => {
    const link = draw(mode, LINKS.plain);
    const line = mode === 'light' ? '#94a3b8' : '#475569';
    expect(channels(link.style('line-color'))).toEqual(rgb(line));
    expect(channels(link.style('target-arrow-color'))).toEqual(rgb(line));
    expect(link.style('width')).toBe('1.5px');
    expect(Number(link.style('opacity'))).toBe(0.6);
  });
});

it('counts the opacity of the link: the old word in Dark measures as faint', () => {
  const link = draw('dark', LINKS.plain);
  link.style('color', '#475569');
  expect(wordRatio(link, '#0f172a')).toBeCloseTo(1.61, 2);
});

it('a host that gives its own link colour keeps it for the words', () => {
  const styles = getCytoscapeStyles({ mode: 'dark', palette: { edge: '#123456' } });
  for (const selector of ['edge', 'edge:selected', 'edge.hover-edge-visible']) {
    expect(styles.find((s) => s.selector === selector).style.color, selector).toBe('#123456');
  }
});
