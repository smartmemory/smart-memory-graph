/**
 * BUG-GRAPH-DARK-SMALL-TEXT-FAINT-1: in Dark every text of the package's panels has 4.5:1 on the background it stands on,
 * and every icon 3:1, at rest and under the pointer. Disabled controls and placeholders are outside (WCAG 1.4.3).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CANVAS, PANEL, darkTexts } from './helpers/darkSurfaces.js';
import { contrast, hsl, over, rgb } from './helpers/contrast.js';
import * as graphColors from '../src/core/graphColors.js';
import { DECISION_STATUSES } from '../src/core/decisionStyles.js';

const SRC = path.resolve(import.meta.dirname, '../src');
const read = (file) => fs.readFileSync(path.join(SRC, file), 'utf8');

// Files whose outermost element has no background of its own, by the panel they are drawn in; the rest lie on the canvas.
const IN_PANEL = new Set(['DecisionDetailBlock.jsx', 'WikipediaOverlay.jsx', 'RippleControl.jsx', 'SearchBar.jsx']);
const files = fs.readdirSync(path.join(SRC, 'components')).filter((f) => f.endsWith('.jsx'));
const textsOf = (f) => darkTexts(read(`components/${f}`), IN_PANEL.has(f) ? PANEL : CANVAS, f);

describe('texts and icons of every component in Dark', () => {
  it.each(files)('%s', (file) => {
    const faint = textsOf(file).filter((t) => !t.dataHue && t.ratio < (t.kind === 'icon' ? 3 : 4.5))
      .map((t) => `${t.ratio.toFixed(2)} ${t.kind} "${t.label}"${t.hover ? ' (hover)' : ''}: ${t.classes}`);
    expect([...new Set(faint)]).toEqual([]);
  });

  it('finds the texts it is meant to measure', () => {
    const labels = (f) => textsOf(f).filter((t) => t.kind === 'text').map((t) => t.label);
    expect(labels('Toolbar.jsx')).toEqual(expect.arrayContaining(['Graph Viewer', 'Show extracted details', 'Fit']));
    expect(labels('FilterPanel.jsx')).toEqual(expect.arrayContaining(['All', 'None', 'Filters', 'Entity Types']));
    expect(labels('DetailPanel.jsx')).toEqual(expect.arrayContaining(['Node Details', 'Metadata', 'Delete this node?']));
    expect(labels('OperationsBar.jsx')).toContain('Waiting for events...');
    expect(labels('GraphExplorer.jsx')).toContain('Failed to load graph');
  });

  it('measures a faint text as faint', () => {
    const [bad] = darkTexts('const A = () => <div className="dark:bg-slate-800"><i className="dark:text-slate-500">x</i></div>;', CANVAS, 'probe');
    expect(bad.ratio).toBeCloseTo(3.07, 1);
  });
});

describe('words drawn in the colour of their data', () => {
  const hues = { ...graphColors.MEMORY_COLORS, ...graphColors.ENTITY_COLORS, ...graphColors.SPECIAL_COLORS };
  for (const [k, v] of Object.entries(DECISION_STATUSES)) hues[`decision ${k}`] = v.color;

  // The badge is that colour at 0x22 (the stronger of the two tints) on the panel; the tooltip is the plain panel.
  it.each(Object.entries(hues))('%s %s', (_name, hue) => {
    const text = rgb(graphColors.textOnDark(hue));
    expect(contrast(text, over(rgb(hue), PANEL, 0x22 / 255))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(text, PANEL)).toBeGreaterThanOrEqual(4.5);
  });
  it('leaves a colour that already reads as it is, and anything that is no hex', () => {
    expect(graphColors.textOnDark('#a3e635')).toBe('#a3e635');
    expect(graphColors.textOnDark('red')).toBe('red');
    expect(graphColors.textOnDark(undefined)).toBe(undefined);
  });
  it.each([['DetailPanel.jsx', 2], ['NodeTooltip.jsx', 1], ['DecisionDetailBlock.jsx', 1]])('%s uses it at %i place(s)', (file, n) => {
    const src = read(`components/${file}`);
    expect(src.match(/'--sm-hue-dark': textOnDark\(/g) ?? []).toHaveLength(n);
    expect(src.match(/text-\[color:var\(--sm-hue\)\] dark:text-\[color:var\(--sm-hue-dark\)\]/g) ?? []).toHaveLength(n);
    // An inline `color` would beat the dark class.
    expect(src).not.toMatch(/[{,]\s*color(?:\s*}|\s*:\s*status\.color)/);
  });
});

describe('panels styled without Tailwind, on a host without the design tokens', () => {
  const fallbacks = (file) => [...read(file).matchAll(/tokenColor\('([a-z-]+)', '(#[0-9a-f]{6})'\)/g)].map((m) => ({ token: m[1], hex: rgb(m[2]) }));
  it('RunLogPanel: every text colour on the log background', () => {
    const texts = fallbacks('components/RunLogPanel.jsx').filter((c) => !['background', 'muted'].includes(c.token));
    expect(texts.length).toBeGreaterThan(10);
    for (const t of texts) expect(contrast(t.hex, CANVAS), t.token).toBeGreaterThanOrEqual(4.5);
  });
  it('ReplayScrubBar: the chosen speed and the other buttons', () => {
    const all = fallbacks('components/ReplayScrubBar.jsx');
    const of = (token) => all.find((c) => c.token === token).hex;
    expect(contrast(of('primary-foreground'), of('primary'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(of('foreground'), of('muted'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(of('foreground'), of('card'))).toBeGreaterThanOrEqual(4.5);
  });
  it('Ask panel: every text colour on the panel, or on the background its own rule sets', () => {
    const triplet = (body, property) => new RegExp(`(?:^|[;{ ])${property}: hsl\\(var\\(--[a-z-]+, ([^)]+)\\)\\)`).exec(body)?.[1];
    const rules = [...read('graph.css').matchAll(/(\.sm-ask[^{]*)\{([^}]*)\}/g)].map(([, name, body]) => ({
      name: name.trim(), color: triplet(body, 'color'), background: triplet(body, 'background'),
    }));
    const panel = rules.find((r) => r.name === '.sm-ask-panel').background;
    const texts = rules.filter((r) => r.color && !r.name.includes(':disabled'));
    expect(texts.length).toBeGreaterThan(12);
    const faint = texts.map((r) => [r.name, contrast(hsl(r.color), hsl(r.background ?? panel))]).filter(([, c]) => c < 4.5);
    expect(faint).toEqual([]);
  });
});

it('a citation takes the accent made for text, not the button fill, unless the page is light', () => {
  // On the kit's dark page (#040613) the fill of Studio (#9333ea) and of www (#2563eb) is under 4.5:1; `--ring` is the text one.
  expect(contrast(rgb('#9333ea'), rgb('#040613'))).toBeLessThan(4.5);
  expect(read('graph.css')).toMatch(/\.sm-ask-citation:not\(:disabled\):not\(:where\(\.light, \.light \*, \.theme-ocean-light, \.theme-ocean-light \*\)\) \{ color: hsl\(var\(--ring, /);
});

it('Effects: the small words of a replaced row stay readable under the opacity of the row', () => {
  const card = rgb('#111727');
  const row = /\.de-list-row\[data-retired\] \{ opacity: (\.\d+); --de-muted: light-dark\(([^;]*)\); \}/.exec(read('components/effects/effects.css'));
  expect(row, 'the retired row sets its own muted colour').not.toBeNull();
  expect(contrast(over(rgb('#94a3b8'), card, Number(row[1])), card), 'the plain muted colour').toBeLessThan(4.5);
  expect(row[2]).toMatch(/, var\(--de-ink\)$/);
  expect(contrast(over(rgb('#f8fafc'), card, Number(row[1])), card)).toBeGreaterThanOrEqual(4.5);
});
