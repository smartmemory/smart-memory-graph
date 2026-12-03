/**
 * DEMO-FRI-POLISH-1: presentation mode and the demo polish in the graph package.
 * - The answer's "Relations used" list sits closed behind one line for everyone; presentation mode reads the labels as words.
 * - The decision date under an answer says it is the decision's own date ("Decision in effect since").
 * - Presentation mode: no Delete Node footer, and "Find conflicts" drawn plain, not red. Off = unchanged.
 */
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';

import AskResult, { plainLabel } from '../src/components/AskResult.jsx';
import DetailPanel from '../src/components/DetailPanel.jsx';
import DecisionDetailBlock from '../src/components/DecisionDetailBlock.jsx';

const RESULT = {
  answer: 'The Team plan launches on 15 September 2026.',
  evidence: [{ item_id: 'n1', content: 'Launch moves to 15 September', memory_type: 'decision' }],
  relations: [
    { source: 'n1', target: 'n2', type: 'CONSOLIDATED_FROM' },
    { source: 'n1', target: 'n3', type: 'related-to' },
  ],
};

describe('AskResult relations used', () => {
  it('is a closed disclosure with a count, and keeps every row', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result: RESULT }));
    expect(html).toMatch(/<details[^>]*data-testid="ask-relations"/);
    expect(html).not.toMatch(/<details[^>]*\bopen\b[^>]*data-testid="ask-relations"/);
    expect(html).toContain('Relations used (2)');
    expect(html).toContain('CONSOLIDATED_FROM');
  });

  it('reads the labels as plain words in presentation mode', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result: RESULT, presentation: true }));
    expect(html).toContain('consolidated from');
    expect(html).toContain('related to');
    expect(html).not.toContain('CONSOLIDATED_FROM');
  });

  it('plainLabel lowercases and spaces internal labels', () => {
    expect(plainLabel('SUPERSEDED_BY')).toBe('superseded by');
    expect(plainLabel('depends-on')).toBe('depends on');
    expect(plainLabel(undefined)).toBe('');
  });

  it('labels the decision date as the decision\'s own', () => {
    const src = readFileSync(new URL('../src/components/AskResult.jsx', import.meta.url), 'utf8');
    expect(src).toContain('Decision in effect since');
  });
});

describe('presentation mode in the node panel', () => {
  const node = { id: 'n1', label: 'n1', type: 'semantic', category: 'memory', content: 'x' };

  it('shows the Delete Node footer only with presentation off', () => {
    const off = renderToStaticMarkup(createElement(DetailPanel, { node, edges: [], onClose() {}, onDelete() {} }));
    const on = renderToStaticMarkup(createElement(DetailPanel, { node, edges: [], onClose() {}, onDelete() {}, presentation: true }));
    expect(off).toContain('Delete Node');
    expect(on).not.toContain('Delete Node');
  });

  it('draws Find conflicts red only with presentation off', () => {
    const dec = { id: 'd1', type: 'decision', category: 'memory', status: 'active', content: 'Use Postgres' };
    const adapter = { findDecisionConflicts: async () => ({}), getDecisionProvenance: async () => ({}) };
    const findBtn = (html) => html.match(/<button[^>]*>Find conflicts<\/button>/)?.[0] ?? '';
    const off = findBtn(renderToStaticMarkup(createElement(DecisionDetailBlock, { node: dec, adapter })));
    const on = findBtn(renderToStaticMarkup(createElement(DecisionDetailBlock, { node: dec, adapter, quietTools: true })));
    expect(off).toContain('bg-red-600/20');
    expect(on).not.toBe('');
    expect(on).not.toContain('red-');
  });
});
