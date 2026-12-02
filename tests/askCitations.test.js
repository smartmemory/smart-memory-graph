/**
 * BUG-WEB-ASK-RAW-IDS-1: a person sees a cited record's title, never its raw id, in the Ask answer and its evidence.
 *
 * REAL_REPLY is the reply `POST /memory/ask` gave for "When does the app launch?" on a throwaway copy of the team
 * decisions story workspace (2026-12-02), trimmed to the fields AskResult reads.
 */

import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';

import AskResult from '../src/components/AskResult.jsx';
import { answerRepeatsDecision, normalizeAskResponse } from '../src/core/askState.js';
import { citableRecords, citationLabel, citationParts, withoutCitations } from '../src/core/askCitations.js';

const DECISION = 'Launch moves to 15 September 2026: the app opens to everyone in the city on Tuesday 15 September, four weeks later than planned.';
const NOTE_ID = '24d92391-96d5-5aa8-85fc-a6af034a4769';
const REAL_REPLY = {
  answer: 'The app launches on Tuesday 15 September 2026 for everyone in the city【dec_3808040e409f】.',
  reasoning:
    'The current decision records that “Launch moves to 15 September 2026: the app opens to everyone in the city on ' +
    'Tuesday 15 September”【dec_3808040e409f】, and the launch‑week plan also notes the launch is Tuesday 15 ' +
    'September【24d92391‑96d5‑5aa8‑85fc‑a6af034a4769】.',
  evidence: [
    { item_id: 'dec_3808040e409f', content: DECISION, memory_type: 'decision' },
    { item_id: NOTE_ID, content: 'Launch week plan\n\nLaunch is Tuesday 15 September. From Thursday the 10th, only urgent fixes go out.' },
    { item_id: 'c8f19da2-f32b-556e-b379-4629f406bbc6', content: 'Launch checklist started\n\nThe launch checklist is up.' },
  ],
  relations: [],
  used_evidence_ids: ['dec_3808040e409f'],
  decision: { decision_id: 'dec_3808040e409f', content: DECISION, status: 'active', effective_at: '2026-07-13T00:00:00Z', replaced: [], reason: 'Search missed its speed budget.' },
  lanes_failed: [],
};
const RAW_ID = /dec_|mem_|[0-9a-f]{8}[-‑][0-9a-f]{4}[-‑]|【|】/;
const visibleText = (html) => html.replace(/<[^>]*>/g, '');

function records(evidence) {
  return citableRecords({ evidence: evidence.map(([item_id, content]) => ({ item_id, content })) });
}

describe('citationParts', () => {
  const recs = records([
    ['dec_3808040e409f', DECISION],
    [NOTE_ID, 'Launch week plan\n\nLaunch is Tuesday 15 September.'],
  ]);

  it('turns a lenticular citation into the record title, keeping the id as the click target', () => {
    const parts = citationParts(REAL_REPLY.answer, recs);
    expect(parts).toEqual([
      { text: 'The app launches on Tuesday 15 September 2026 for everyone in the city' },
      { cite: [{ item_id: 'dec_3808040e409f', content: DECISION, label: 'Launch moves to 15 September 2026' }], bare: false },
      { text: '.' },
    ]);
  });

  it('reads ASCII and fullwidth brackets, lists, upper case and Unicode hyphens inside an id', () => {
    const parts = citationParts(`A [dec_3808040e409f, ${NOTE_ID.toUpperCase()}] B ［${NOTE_ID.replace(/-/g, '‑')}］.`, recs);
    expect(parts[1].cite.map((c) => c.item_id)).toEqual(['dec_3808040e409f', NOTE_ID]);
    expect(parts[3].cite.map((c) => c.label)).toEqual(['Launch week plan']);
  });

  it('reads a long unique id prefix as the server does, and not a short one', () => {
    expect(citationParts('x [24d92391].', recs)[1].cite[0].item_id).toBe(NOTE_ID);
    expect(citationParts('x [24d9].', recs)).toEqual([{ text: 'x [24d9].' }]);
  });

  it('never erases an unresolved server id: it becomes a source marker keeping the id (fix r1, review M1)', () => {
    const unresolved = (id) => ({ item_id: id, content: '', label: 'source', unresolved: true });
    expect(citationParts('Done [dec_ffffffffffff].', recs)).toEqual([{ text: 'Done ' }, { cite: [unresolved('dec_ffffffffffff')], bare: false }, { text: '.' }]);
    expect(citationParts('Done【9f1c2d3e-aaaa-bbbb-cccc-ddddeeeeffff】.', recs)[1]).toEqual({ cite: [unresolved('9f1c2d3e-aaaa-bbbb-cccc-ddddeeeeffff')], bare: false });
    // review probe: a cited decision missing from the local lists (not necessarily invented) keeps its provenance.
    expect(citationParts('Launch is Tuesday [dec_ced77a8a5a71].', recs)[1]).toEqual({ cite: [unresolved('dec_ced77a8a5a71')], bare: false });
    // A list keeps every name: the known one as its title, the unknown one as a marker.
    expect(citationParts('x [dec_3808040e409f, dec_ffffffffffff].', recs)[1].cite.map((c) => c.label)).toEqual(['Launch moves to 15 September 2026', 'source']);
  });

  it('reads back-to-back bracketed citations as one list (live reply, fix r1 re-run)', () => {
    const live = 'The app launches on Tuesday 15 September 2026. 【dec_3808040e409f】【24d92391-96d5-5aa8-85fc-a6af034a4769】';
    const parts = citationParts(live, recs);
    expect(parts).toEqual([
      { text: 'The app launches on Tuesday 15 September 2026. ' },
      { cite: [expect.objectContaining({ label: 'Launch moves to 15 September 2026' }), expect.objectContaining({ label: 'Launch week plan' })], bare: false },
    ]);
    expect(citationParts('x [dec_3808040e409f] [dec_3808040e409f].', recs)[1].cite).toHaveLength(1);
  });

  it('reads a bare id in parentheses as its record (live reasoning)', () => {
    const parts = citationParts('The current decision (dec_3808040e409f) supersedes the plan.', recs);
    expect(parts.map((p) => ('text' in p ? p.text : `<${p.cite[0].label}>`)).join('')).toBe('The current decision (<Launch moves to 15 September 2026>) supersedes the plan.');
  });

  it('leaves brackets that are not citations as text', () => {
    for (const text of ['A footnote [1].', 'As written [sic].', 'Load test [LOAD-02] failed.']) {
      expect(citationParts(text, recs)).toEqual([{ text }]);
    }
    // A bracket that is not only citations stays, but a machine id inside it is still shown as its record.
    const mixed = citationParts('Mixed [dec_3808040e409f, see notes].', recs);
    expect(mixed.map((p) => ('text' in p ? p.text : p.cite[0].label))).toEqual(['Mixed [', 'Launch moves to 15 September 2026', ', see notes].']);
  });

  it('shows a bare known id in prose as its record, and an unknown bare server id as a marker', () => {
    const parts = citationParts('Per dec_3808040e409f the date moved; see dec_aaaaaaaaaaaa too.', recs);
    expect(parts[1]).toEqual({ cite: [expect.objectContaining({ item_id: 'dec_3808040e409f' })], bare: true });
    expect(parts[3]).toEqual({ cite: [expect.objectContaining({ item_id: 'dec_aaaaaaaaaaaa', unresolved: true })], bare: true });
    expect(parts.filter((p) => 'text' in p).map((p) => p.text).join('')).toBe('Per  the date moved; see  too.');
  });

  it('never deletes ordinary text that only looks like an id (review M1 probes)', () => {
    for (const text of ['The setting is mem_limit and the field is item_count.', 'x [mem_limit] [24d9] [item_count].',
      'Per dec_3808040e409f.5 no.', 'Build deadbeef shipped in 2026.', 'See dec_ffffffffffff-b and dec_fff.']) {
      expect(citationParts(text, recs)).toEqual([{ text }]);
    }
  });

  it('keeps the prose punctuation next to a bare citation (review M1 probe)', () => {
    const parts = citationParts('Per dec_3808040e409f—the launch moved.', recs);
    expect(parts).toEqual([
      { text: 'Per ' },
      { cite: [expect.objectContaining({ item_id: 'dec_3808040e409f', label: 'Launch moves to 15 September 2026' })], bare: true },
      { text: '—the launch moved.' },
    ]);
  });

  it('resolves bare citations core accepts: a unique hex prefix and a custom id with Unicode hyphens (review M2)', () => {
    const prefix = citationParts('Per 24d92391 the launch moved.', recs);
    expect(prefix[1]).toEqual({ cite: [expect.objectContaining({ item_id: NOTE_ID, label: 'Launch week plan' })], bare: true });
    expect(prefix.map((p) => ('text' in p ? p.text : '<>')).join('')).toBe('Per <> the launch moved.');
    const ct = records([['CT-Q-0587', 'Pause new screening at site 03.'], ['CT-Q-0587-B', 'Other query.']]);
    const custom = citationParts('Per CT‑Q‑0587 the site is paused.', ct);
    expect(custom[1]).toEqual({ cite: [expect.objectContaining({ item_id: 'CT-Q-0587' })], bare: true });
    expect(custom.map((p) => ('text' in p ? p.text : '<>')).join('')).toBe('Per <> the site is paused.');
    // Whole ids only: the longer CT-Q-0587-B is its own record, never CT-Q-0587 plus "-B"; upper case reads too.
    expect(citationParts('See CT-Q-0587-B.', ct)[1].cite[0].item_id).toBe('CT-Q-0587-B');
    expect(citationParts('DEC_3808040E409F moved it.', recs)[0].cite[0].item_id).toBe('dec_3808040e409f');
  });

  it('a bare prefix two records share, or one under 8 characters, names nothing and stays as written', () => {
    const two = records([[NOTE_ID, 'A'], ['24d92391-aaaa-5aa8-85fc-a6af034a4769', 'B']]);
    expect(citationParts('Per 24d92391 x.', two)).toEqual([{ text: 'Per 24d92391 x.' }]);
    expect(citationParts('Per 24d92391-96d5 x.', two)[1].cite[0].item_id).toBe(NOTE_ID);
    expect(citationParts('Per 24d9239 x.', recs)).toEqual([{ text: 'Per 24d9239 x.' }]);
  });

  it('keeps prose words and human record numbers that are not machine ids', () => {
    const text = 'Query CT-Q-0587 closed; the decision stands.';
    expect(citationParts(text, recs)).toEqual([{ text }]);
  });

  it('makes the words before a citation the link when they already are the record title (no repeat)', () => {
    const recs2 = records([['dec_ae8db752503d', 'We deploy the Acme site on Netlify.'], ['dec_ca6e932d60f9', 'Deviation logging, v1.1: the clock starts.']]);
    const parts = citationParts('It replaced: We deploy the Acme site on Netlify. [dec_ae8db752503d]. Reason: cost.', recs2);
    expect(parts).toEqual([
      { text: 'It replaced: ' },
      { cite: [expect.objectContaining({ item_id: 'dec_ae8db752503d', label: 'We deploy the Acme site on Netlify' })], bare: true },
      { text: '. Reason: cost.' },
    ]);
    const quoted = citationParts('Related decisions: "Deviation logging, v1.1" [dec_ca6e932d60f9]; more.', recs2);
    expect(quoted.map((p) => ('text' in p ? p.text : `<${p.cite[0].label}>`)).join('')).toBe('Related decisions: "<Deviation logging, v1.1>"; more.');
    // Only whole words: "on Netlify" inside a longer word, or a different title, keeps the parenthetical.
    expect(citationParts('XWe deploy the Acme site on Netlify [dec_ae8db752503d].', recs2)[1].bare).toBe(false);
  });

  it('withoutCitations gives the prose alone', () => {
    expect(withoutCitations(REAL_REPLY.answer, recs)).toBe('The app launches on Tuesday 15 September 2026 for everyone in the city.');
  });
});

describe('citationLabel', () => {
  it('uses a note title line, a decision clause, and cuts a long line at a word', () => {
    expect(citationLabel('Launch week plan\n\nLaunch is Tuesday 15 September.')).toBe('Launch week plan');
    expect(citationLabel(DECISION)).toBe('Launch moves to 15 September 2026');
    expect(citationLabel('Pause new screening at site 03.')).toBe('Pause new screening at site 03');
    const long = citationLabel('Every one of the pilot sites keeps its own screening log and sends the weekly count to the sponsor');
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith('…')).toBe(true);
    expect(citationLabel('')).toBe('Source');
  });
});

describe('AskResult with the real reply (BUG-WEB-ASK-RAW-IDS-1)', () => {
  const result = normalizeAskResponse(REAL_REPLY);

  it('shows no raw id anywhere a person reads: answer, reasoning, evidence rows', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result, onSelect: () => {} }));
    expect(visibleText(html)).not.toMatch(RAW_ID);
    expect(html).not.toContain('sm-ask-row-id');
    expect(visibleText(html)).toContain('for everyone in the city (Launch moves to 15 September 2026).');
    expect(visibleText(html)).toContain('Tuesday 15 September (Launch week plan).');
  });

  it('keeps provenance: each citation and evidence row is addressed by its record id', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result, onSelect: () => {} }));
    const cited = [...html.matchAll(/data-testid="ask-citation" data-item-id="([^"]+)"/g)].map((m) => m[1]);
    expect(cited).toEqual(['dec_3808040e409f', 'dec_3808040e409f', NOTE_ID]);
    expect(html.match(/data-testid="ask-evidence-row"/g)).toHaveLength(3);
    expect(html).toContain(`data-item-id="${NOTE_ID}"`);
    expect(html).toContain(`title="${DECISION}"`);
  });

  it('opens the cited record when its title is clicked, the way its evidence row does', () => {
    const onSelect = vi.fn();
    const found = [];
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(walk);
      if (node.props?.['data-testid'] === 'ask-citation') found.push(node);
      if (typeof node.type === 'function') return walk(node.type(node.props));
      walk(node.props?.children);
    };
    walk(AskResult({ result, onSelect }));
    expect(found.length).toBe(3);
    found[2].props.onClick();
    expect(onSelect).toHaveBeenCalledWith(NOTE_ID, { kind: 'evidence', item: { item_id: NOTE_ID, content: REAL_REPLY.evidence[1].content } });
  });

  it('shows an unresolved server id as a neutral "source" marker with the id only in its tooltip (fix r1)', () => {
    const html = renderToStaticMarkup(createElement(AskResult, {
      result: normalizeAskResponse({ ...REAL_REPLY, answer: 'Launch is Tuesday [dec_ced77a8a5a71].', reasoning: '' }),
      onSelect: () => {},
    }));
    expect(html).toContain('Launch is Tuesday (<span class="sm-ask-citation-unresolved" data-testid="ask-citation-unresolved" ' +
      'data-item-id="dec_ced77a8a5a71" title="A source not listed with this answer (dec_ced77a8a5a71)">source</span>).');
    expect(visibleText(html)).not.toMatch(RAW_ID);
  });

  it('the film question "When does the app launch": no raw id text anywhere, each citation a title button', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result, onSelect: () => {} }));
    expect(visibleText(html)).not.toMatch(RAW_ID);
    expect(html).not.toContain('ask-citation-unresolved');
    const buttons = [...html.matchAll(/<button type="button" class="sm-ask-citation"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
    expect(buttons).toEqual(['Launch moves to 15 September 2026', 'Launch moves to 15 September 2026', 'Launch week plan']);
  });

  it('disables citation titles when the host passed no onSelect', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result }));
    expect(html).toMatch(/<button type="button" class="sm-ask-citation" data-testid="ask-citation" data-item-id="dec_3808040e409f" disabled=""/);
  });

  it('a real hosted record-only reasoning shows each decision once, by its title (SAME-ANSWER-U5 capture)', () => {
    const raw = JSON.parse(readFileSync(new URL('./fixtures/same-answer-u5/q2-record-only.json', import.meta.url), 'utf8'));
    const html = renderToStaticMarkup(createElement(AskResult, { result: normalizeAskResponse(raw), onSelect: () => {} }));
    const why = visibleText(html.split('data-testid="ask-reasoning">')[1].split('</p>')[0]);
    expect(why).toBe('Current decision (We deploy the Acme site on Cloudflare Pages). It replaced: We deploy the Acme site on Netlify. ' +
      "Reason: Netlify bandwidth pricing went over Acme's $50 a month budget.".replace("'", '&#x27;'));
    expect(visibleText(html)).not.toMatch(RAW_ID);
  });

  it('a record-only answer cited in lenticular brackets is recognised as the decision text and not shown twice', () => {
    expect(answerRepeatsDecision(`${DECISION}【dec_3808040e409f】`, result.decision)).toBe(true);
    expect(answerRepeatsDecision(`${DECISION} [dec_3808040e409f]`, result.decision)).toBe(true);
    expect(answerRepeatsDecision(REAL_REPLY.answer, result.decision)).toBe(false);
  });
});
