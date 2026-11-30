/**
 * WEB-GRAPH-EFFECTS-IN-PANEL-1: the decision panel draws a host action next to Show ripple, only when given one.
 */
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DecisionDetailBlock from '../src/components/DecisionDetailBlock.jsx';

const node = { id: 'd1', type: 'decision', category: 'memory', status: 'active', content: 'Use Postgres' };
const adapter = { getDecisionEffects: async () => ({}) };

describe('decision panel host action', () => {
  it('draws the host action, called with the decision id, in the ripple row', () => {
    const seen = [];
    const html = renderToStaticMarkup(createElement(DecisionDetailBlock, {
      node, adapter, rippleCanvas: {},
      renderDecisionAction: id => { seen.push(id); return createElement('button', { type: 'button' }, 'Show effects'); },
    }));
    expect(seen).toEqual(['d1']);
    const row = html.match(/<div class="sm-decision-actions">(.*?)<\/section>/s)?.[1] || '';
    expect(row).toContain('Show ripple');
    expect(row).toMatch(/data-testid="decision-host-action"><button type="button">Show effects<\/button>/);
    expect(row.indexOf('Show ripple')).toBeLessThan(row.indexOf('Show effects'));
  });

  it('draws nothing extra without the prop', () => {
    const html = renderToStaticMarkup(createElement(DecisionDetailBlock, { node, adapter, rippleCanvas: {} }));
    expect(html).toContain('Show ripple');
    expect(html).not.toContain('decision-host-action');
  });

  it('draws the host action even when the ripple is unavailable', () => {
    const html = renderToStaticMarkup(createElement(DecisionDetailBlock, {
      node, renderDecisionAction: () => createElement('button', { type: 'button' }, 'Show effects'),
    }));
    expect(html).not.toContain('Show ripple');
    expect(html).toContain('Show effects');
  });
});
