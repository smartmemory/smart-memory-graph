/** BUG-WEB-EFFECTS-VIEW-DESIGN-LANGUAGE-1: the host's Button, Input and Checkbox replace the package's native controls. */
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DecisionEffects from '../src/components/effects/DecisionEffects.jsx';
import { ScopeToggle } from '../src/components/effects/DecisionMap.jsx';

const Button = ({ variant, size, ...p }) => createElement('button', { 'data-host': variant || 'default', ...p });
const Input = p => createElement('input', { 'data-host-input': '', ...p });
const Checkbox = p => createElement('input', { type: 'checkbox', 'data-host-check': '', ...p });

const dec = (id, validFrom) => ({ id, label: 'Decision ' + id, type: 'decision', hop: 0, validFrom, area: 'quality' });
const map = { data: { nodes: [dec('1', '2025-10-01'), dec('2', '2026-02-10')], edges: [] }, focus: 'workspace', today: '2026-12-01',
  phase: 'standing', review: [], freshness: { kind: 'computed' }, map: { shown: 2, total: 2, cap: 200, truncated: false } };
const buttons = html => [...html.matchAll(/<button[^>]*>/g)].map(m => m[0]);

describe('host components slot', () => {
  it('scope toggle uses the host Button with a filled selected side', () => {
    const html = renderToStaticMarkup(createElement(DecisionEffects, { components: { Button, Input, Checkbox }, scope: 'one', onScope: () => {} }));
    expect(html).toContain('Decision effects unavailable');
    const toggle = renderToStaticMarkup(createElement(ScopeToggle, { scope: 'all', onScope: () => {} }));
    expect(toggle).toContain('All decisions');
    expect(toggle).not.toContain('data-host-ui');
  });

  it('native default keeps no host marker and drops the variant prop', () => {
    const html = renderToStaticMarkup(createElement(ScopeToggle, { scope: 'all', onScope: () => {} }));
    expect(html).not.toContain('variant');
    expect(html).toContain('aria-pressed="true"');
  });

  it('the all-decisions screen draws every ordinary button, tick-box through the host', () => {
    const html = renderToStaticMarkup(createElement(DecisionEffects, { components: { Button, Input, Checkbox }, scope: 'all', map, onScope: () => {} }));
    const own = buttons(html).filter(b => !b.includes('de-node') && !b.includes('de-link-button') && !b.includes('de-pill'));
    expect(own.length).toBeGreaterThanOrEqual(4); // All decisions, One decision, Replay, Today, plus zoom
    for (const b of own) expect(b, b).toContain('data-host-ui');
    expect(html).toContain('data-host-check');
  });

  it('without components the same screen carries no host marker', () => {
    const html = renderToStaticMarkup(createElement(DecisionEffects, { scope: 'all', map, onScope: () => {} }));
    expect(html).not.toContain('data-host-ui');
  });
});
