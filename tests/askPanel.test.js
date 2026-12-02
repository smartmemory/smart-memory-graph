/**
 * DIST-LITE-9 — AskPanel, AskResult, the ask lifecycle, and the adapter method.
 *
 * Contract: smart-memory-docs/docs/features/DIST-LITE-9/ask-contract.json
 *
 * The package's vitest environment is `node` and neither jsdom nor
 * @testing-library/react is a dependency, so interaction is exercised where the logic
 * actually lives — the reducer, the selection payload builders, and `runAsk` against a
 * fake adapter — while rendering is asserted through `react-dom/server`. The one thing
 * this cannot cover is a real browser click; the viewer wiring is the backstop for that.
 */

import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';

import AskPanel from '../src/components/AskPanel.jsx';
import AskResult from '../src/components/AskResult.jsx';
import {
  ASK_ANSWERED,
  ASK_ERROR,
  ASK_LOADING,
  EVIDENCE_FIELDS,
  INITIAL_ASK_STATE,
  askReducer,
  evidenceSelection,
  normalizeAskResponse,
  normalizeInitialAnswer,
  relatedLists,
  relationEdgeId,
  RELATION_FIELDS,
  relationSelection,
  runAsk,
} from '../src/core/askState.js';
import { createFetchAdapter } from '../src/adapters/fetchAdapter.js';
import { createSDKAdapter } from '../src/adapters/sdkAdapter.js';

const ASK_RESPONSE = {
  answer: 'No — Zed does not believe Yara stole the amulet.',
  reasoning: 'Zed trusts Yara and distrusts Xavier, who made the accusation.',
  evidence: [
    { item_id: 'mem_amulet', content: 'Zed says he does not believe Yara took the amulet.' },
  ],
  relations: [
    { source: 'Zed', type: 'distrusts', target: 'Xavier', source_id: 'ent_zed', target_id: 'ent_xavier' },
    { source: 'Zed', type: 'trusts', target: 'Yara', source_id: 'ent_zed', target_id: 'ent_yara' },
  ],
};

function fakeAdapter(overrides = {}) {
  return { ask: vi.fn().mockResolvedValue(ASK_RESPONSE), ...overrides };
}

describe('AskResult rendering', () => {
  it('renders the answer, every evidence row, and every relation row', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result: ASK_RESPONSE, onSelect: () => {} }));

    expect(html).toContain('No — Zed does not believe Yara stole the amulet.');
    expect(html).toContain('Zed says he does not believe Yara took the amulet.');
    expect(html).toContain('mem_amulet');
    expect(html).toContain('distrusts');
    expect(html).toContain('trusts');
    expect(html).toContain('Xavier');
  });

  it('makes each row addressable by the id a host would focus', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result: ASK_RESPONSE, onSelect: () => {} }));

    expect(html).toContain('data-item-id="mem_amulet"');
    expect(html).toContain('data-edge-id="ent_zed-&gt;ent_xavier:distrusts"');
  });

  it('disables rows when the host passed no onSelect', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result: ASK_RESPONSE }));
    expect(html).toContain('disabled=""');
  });

  it('says so when nothing grounded the answer, rather than showing empty lists', () => {
    const html = renderToStaticMarkup(
      createElement(AskResult, { result: { answer: 'I have nothing on that.', reasoning: '', evidence: [], relations: [] } })
    );
    expect(html).toContain('No stored memories matched this question');
  });

  it('renders nothing at all for a null result', () => {
    expect(renderToStaticMarkup(createElement(AskResult, { result: null }))).toBe('');
  });
});

describe('AskResult related lists (DEMO-1204-ASK-RELATED-LISTS-1)', () => {
  const ANSWER =
    'No decision is recorded on this. Related decisions: "Deviation logging, v1.1" [dec_ca6e932d60f9]; ' +
    '"Pause new screening at site 03." [dec_ced77a8a5a71]. Related notes: "Visit schedule, protocol section" ' +
    '[203b04f3-1111-2222-3333-444455556666].';
  const RELATED = {
    answer: ANSWER,
    reasoning: '',
    evidence: [
      { item_id: '203b04f3-1111-2222-3333-444455556666', content: 'Visit schedule, protocol section: weeks 2, 4.' },
      { item_id: 'dec_ca6e932d60f9', content: 'Deviation logging, v1.1: the clock starts at first knowledge.' },
      { item_id: '9f1c2d3e-aaaa-bbbb-cccc-ddddeeeeffff', content: '' },
    ],
    relations: [],
    decision: null,
    lanes_failed: [],
    answer_lead: 'No decision is recorded on this.',
    related_decisions: [
      { id: 'dec_ca6e932d60f9', text: 'Deviation logging, v1.1' },
      { id: 'dec_ced77a8a5a71', text: 'Pause new screening at site 03.' },
    ],
    related_notes: [{ id: '203b04f3-1111-2222-3333-444455556666', text: 'Visit schedule, protocol section' }],
  };
  const answerArea = (html) => html.split('<h4 class="sm-ask-section-title">Evidence</h4>')[0];

  it('shows the lead sentence, then each list one item per line, with no ids as text', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result: normalizeAskResponse(RELATED), onSelect: () => {} }));
    const area = answerArea(html);

    expect(area).toContain('<p class="sm-ask-answer" data-testid="ask-answer">No decision is recorded on this.</p>');
    expect(area).not.toContain('Related decisions:');
    expect(area.match(/data-testid="ask-related-decision-row"/g)).toHaveLength(2);
    expect(area.match(/data-testid="ask-related-note-row"/g)).toHaveLength(1);
    expect(area.indexOf('Related decisions')).toBeLessThan(area.indexOf('Related notes'));
    expect(area.indexOf('Deviation logging, v1.1')).toBeLessThan(area.indexOf('Pause new screening'));
    // Ids address the rows (data-item-id) but are never visible text, in the COMPLETE result (Evidence included).
    const visible = html.replace(/<[^>]*>/g, ' ');
    expect(html).toContain('<h4 class="sm-ask-section-title">Evidence</h4>');
    expect(html.match(/data-testid="ask-evidence-row"/g)).toHaveLength(3);
    expect(visible).not.toMatch(/dec_|[0-9a-f]{8}-[0-9a-f]{4}-|sm-ask-row-id/);
    expect(html).not.toContain('sm-ask-row-id');
    expect(visible).toContain('Visit schedule, protocol section: weeks 2, 4.');
    expect(visible).toContain('Untitled record');
    expect(area).toContain('data-item-id="dec_ca6e932d60f9"');
    expect(html).toContain('data-item-id="9f1c2d3e-aaaa-bbbb-cccc-ddddeeeeffff"');
  });

  it('shows the answer notice (a waiting suggested rule) below the lists, so nothing in the answer is lost', () => {
    const notice = 'A suggested rule is waiting for confirmation: Weekend visits need sponsor sign-off.';
    const result = normalizeAskResponse({ ...RELATED, answer: `${ANSWER}\n\n${notice}`, answer_notice: notice });
    expect(relatedLists(result).notice).toBe(notice);
    const html = renderToStaticMarkup(createElement(AskResult, { result }));
    expect(html).toContain(`data-testid="ask-answer-notice">${notice}</p>`);
    expect(html.indexOf('Related notes')).toBeLessThan(html.indexOf('ask-answer-notice'));
    expect(html.indexOf('ask-answer-notice')).toBeLessThan(html.indexOf('>Evidence<'));
    // No notice sent: none shown.
    expect(renderToStaticMarkup(createElement(AskResult, { result: normalizeAskResponse(RELATED) }))).not.toContain('ask-answer-notice');
  });

  it('opens the record when a related row is selected', () => {
    const onSelect = vi.fn();
    const tree = AskResult({ result: normalizeAskResponse(RELATED), onSelect });
    const find = (node, testId) => {
      if (!node || typeof node !== 'object') return null;
      if (Array.isArray(node)) return node.map((n) => find(n, testId)).find(Boolean) || null;
      if (node.props?.['data-testid'] === testId) return node;
      if (typeof node.type === 'function') return find(node.type(node.props), testId);
      return find(node.props?.children, testId);
    };
    const row = find(tree, 'ask-related-decision-row');
    row.props.onClick();
    expect(onSelect).toHaveBeenCalledWith('dec_ca6e932d60f9', expect.objectContaining({ kind: 'evidence' }));
  });

  it('hides an empty list and its heading', () => {
    const html = renderToStaticMarkup(
      createElement(AskResult, { result: normalizeAskResponse({ ...RELATED, related_notes: [] }) })
    );
    expect(html).toContain('ask-related-decisions');
    expect(html).not.toContain('Related notes');
  });

  it('falls back to the plain answer when the server sends no lists (Lite, older servers)', () => {
    const { answer_lead, related_decisions, related_notes, ...old } = RELATED;
    const result = normalizeAskResponse(old);
    expect(relatedLists(result)).toBeNull();
    const html = renderToStaticMarkup(createElement(AskResult, { result }));
    expect(html).toContain('data-testid="ask-answer">No decision is recorded on this. Related decisions:');
    expect(html).not.toContain('ask-related-');
    // BUG-WEB-ASK-RAW-IDS-1: the older-server view shows no id either. Each citation is its record's title (the
    // record with no text at all keeps its id only in data-item-id), and evidence rows have no id column.
    const visible = html.replace(/<[^>]*>/g, ' ');
    expect(visible).not.toMatch(/dec_|[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(html).not.toContain('sm-ask-row-id');
    expect(html).toContain('data-item-id="dec_ca6e932d60f9"');
    // dec_ced77a8a5a71 is in no list on an older server: it names no record this reply carries, so it is shown as a
    // neutral "source" marker with its id kept in data-item-id, never erased (fix r1, review M1).
    expect(html.match(/data-testid="ask-citation"/g)).toHaveLength(2);
    expect(html).toContain('data-testid="ask-citation-unresolved" data-item-id="dec_ced77a8a5a71"');
    expect(visible).toContain('Visit schedule, protocol section');
  });

  it('drops related rows with no id or no text and keeps the plain answer when none are left', () => {
    const result = normalizeAskResponse({ ...RELATED, related_decisions: [{ id: '', text: 'x' }, { id: 'd' }, 'x'], related_notes: null });
    expect(result.related_decisions).toEqual([]);
    expect(result.related_notes).toEqual([]);
    expect(relatedLists(result)).toBeNull();
  });
});

describe('AskPanel initial render', () => {
  it('renders a question box and a disabled submit before anything is typed', () => {
    const html = renderToStaticMarkup(createElement(AskPanel, { adapter: fakeAdapter() }));

    expect(html).toContain('data-testid="ask-panel"');
    expect(html).toContain('data-testid="ask-input"');
    expect(html).toContain('Ask');
    expect(html).toContain('disabled=""');
  });

  it('mounts with only an adapter prop', () => {
    expect(() => renderToStaticMarkup(createElement(AskPanel, { adapter: fakeAdapter() }))).not.toThrow();
  });
});

// WEB-SEARCH-PERSIST-FU-1: a host-saved answer is checked like a live one before it renders.
// One row per shape: valid, each malformed field, and non-object payloads.
describe('AskPanel initialAnswer', () => {
  const rows = [
    { name: 'valid saved answer', initialAnswer: { question: 'Did Yara take it?', result: ASK_RESPONSE }, answered: true },
    { name: 'partial result, answer only (review H2 row 3)', initialAnswer: { question: 'q', result: { answer: 'partial' } }, answered: true },
    { name: 'numeric question', initialAnswer: { question: 42, result: ASK_RESPONSE }, answered: false },
    { name: 'empty question', initialAnswer: { question: '', result: ASK_RESPONSE }, answered: false },
    { name: 'whitespace question', initialAnswer: { question: '   ', result: ASK_RESPONSE }, answered: false },
    { name: 'result with no answer text', initialAnswer: { question: 'q', result: { evidence: [] } }, answered: false },
    { name: 'result is an array', initialAnswer: { question: 'q', result: ['a'] }, answered: false },
    { name: 'result is a string', initialAnswer: { question: 'q', result: 'answer' }, answered: false },
    { name: 'initialAnswer is an array', initialAnswer: ['q', ASK_RESPONSE], answered: false },
    { name: 'evidence content is an object', initialAnswer: { question: 'q', result: { answer: 'a', evidence: [{ item_id: 'm1', content: { x: 1 } }] } }, answered: true },
    { name: 'relation endpoints are objects', initialAnswer: { question: 'q', result: { answer: 'a', relations: [{ type: 'knows', source: {}, target: [] }] } }, answered: true },
  ];

  it.each(rows)('$name', ({ initialAnswer, answered }) => {
    const adapter = fakeAdapter();
    let html;
    expect(() => {
      html = renderToStaticMarkup(createElement(AskPanel, { adapter, initialAnswer }));
    }).not.toThrow();
    expect(html.includes('data-testid="ask-result"')).toBe(answered);
    if (answered) expect(html).toContain(`value="${initialAnswer.question}"`);
    else expect(html).toContain('value=""');
    expect(adapter.ask).not.toHaveBeenCalled();
  });

  it('hands the normalized answer to the view, the same shape a live answer has', () => {
    expect(normalizeInitialAnswer({ question: 'q', result: { answer: 'partial' } })).toEqual({
      question: 'q',
      result: {
        answer: 'partial',
        reasoning: '',
        evidence: [],
        relations: [],
        decision: null,
        lanes_failed: [],
        answer_lead: null,
        related_decisions: [],
        related_notes: [],
        answer_notice: null,
      },
    });
  });
});

// normalizeAskResponse is the one path for live and saved answers: rows whose rendered
// fields are not text are dropped or blanked, never handed to the view.
describe('normalizeAskResponse row shapes', () => {
  const rows = [
    { name: 'documented shape is kept as is', raw: ASK_RESPONSE, evidence: ASK_RESPONSE.evidence, relations: ASK_RESPONSE.relations },
    { name: 'evidence id is an object', raw: { answer: 'a', evidence: [{ item_id: { id: 'm' }, content: 'c' }] }, evidence: [], relations: [] },
    { name: 'evidence entry is a string', raw: { answer: 'a', evidence: ['m1'] }, evidence: [], relations: [] },
    { name: 'evidence content is an object', raw: { answer: 'a', evidence: [{ item_id: 'm1', content: { x: 1 } }] }, evidence: [{ item_id: 'm1', content: '' }], relations: [] },
    { name: 'relation type is an object', raw: { answer: 'a', relations: [{ type: { t: 1 }, source: 'A', target: 'B' }] }, evidence: [], relations: [] },
    { name: 'relation endpoints are objects', raw: { answer: 'a', relations: [{ type: 'knows', source: {}, target: 'B' }] }, evidence: [], relations: [{ type: 'knows', source: '', target: 'B' }] },
    { name: 'body is an array', raw: [{ answer: 'a' }], evidence: [], relations: [] },
  ];

  it.each(rows)('$name', ({ raw, evidence, relations }) => {
    const normalized = normalizeAskResponse(raw);
    expect(normalized.evidence).toEqual(evidence);
    expect(normalized.relations).toEqual(relations);
  });
});

// WEB-SEARCH-PERSIST-FU-1 class guard: a saved or live answer is plain JSON, and an object such
// as {"toString":null} throws in any template literal (relationEdgeId) or as a React child. Every
// field AskResult renders, keys on or interpolates gets one row per malformed shape the brief
// names. `{"toString":null}` comes from JSON.parse, as it would from sessionStorage.
describe('normalizeAskResponse field class guard', () => {
  const NO_TO_STRING = JSON.parse('{"toString":null}');
  const ev = (item) => ({ answer: 'a', evidence: [{ item_id: 'm1', content: 'c', ...item }] });
  const rel = (row) => ({ answer: 'a', relations: [{ type: 'knows', source: 'A', target: 'B', source_id: 'a', target_id: 'b', ...row }] });
  const LABELS_ONLY = { type: 'knows', source: 'A', target: 'B' };
  const rows = [
    { name: 'evidence item_id {"toString":null}', raw: ev({ item_id: NO_TO_STRING }), evidence: [], relations: [] },
    { name: 'evidence item_id array', raw: ev({ item_id: ['m1'] }), evidence: [], relations: [] },
    { name: 'evidence item_id nested object', raw: ev({ item_id: { id: { id: 'm1' } } }), evidence: [], relations: [] },
    { name: 'evidence item_id NaN', raw: ev({ item_id: NaN }), evidence: [], relations: [] },
    { name: 'evidence content {"toString":null}', raw: ev({ content: NO_TO_STRING }), evidence: [{ item_id: 'm1', content: '' }], relations: [] },
    { name: 'evidence content array', raw: ev({ content: ['c'] }), evidence: [{ item_id: 'm1', content: '' }], relations: [] },
    { name: 'evidence content nested object', raw: ev({ content: { text: { v: 'c' } } }), evidence: [{ item_id: 'm1', content: '' }], relations: [] },
    { name: 'evidence content NaN', raw: ev({ content: NaN }), evidence: [{ item_id: 'm1', content: '' }], relations: [] },
    { name: 'relation source_id {"toString":null} (review H2 repro)', raw: rel({ source_id: NO_TO_STRING }), evidence: [], relations: [LABELS_ONLY] },
    { name: 'relation source_id array', raw: rel({ source_id: ['a'] }), evidence: [], relations: [LABELS_ONLY] },
    { name: 'relation source_id nested object', raw: rel({ source_id: { id: { id: 'a' } } }), evidence: [], relations: [LABELS_ONLY] },
    { name: 'relation source_id NaN', raw: rel({ source_id: NaN }), evidence: [], relations: [LABELS_ONLY] },
    { name: 'relation target_id {"toString":null}', raw: rel({ target_id: NO_TO_STRING }), evidence: [], relations: [LABELS_ONLY] },
    { name: 'relation target_id array', raw: rel({ target_id: ['b'] }), evidence: [], relations: [LABELS_ONLY] },
    { name: 'relation target_id nested object', raw: rel({ target_id: { id: { id: 'b' } } }), evidence: [], relations: [LABELS_ONLY] },
    { name: 'relation target_id NaN', raw: rel({ target_id: NaN }), evidence: [], relations: [LABELS_ONLY] },
    { name: 'relation type {"toString":null}', raw: rel({ type: NO_TO_STRING }), evidence: [], relations: [] },
    { name: 'relation source {"toString":null}', raw: rel({ source: NO_TO_STRING }), evidence: [], relations: [{ type: 'knows', source: '', target: 'B', source_id: 'a', target_id: 'b' }] },
    { name: 'relation target {"toString":null}', raw: rel({ target: NO_TO_STRING }), evidence: [], relations: [{ type: 'knows', source: 'A', target: '', source_id: 'a', target_id: 'b' }] },
    { name: 'unknown fields are dropped from both rows', raw: { answer: 'a', evidence: [{ item_id: 'm1', content: 'c', extra: NO_TO_STRING }], relations: [{ ...LABELS_ONLY, weight: NO_TO_STRING }] }, evidence: [{ item_id: 'm1', content: 'c' }], relations: [LABELS_ONLY] },
  ];

  it.each(rows)('$name', ({ raw, evidence, relations }) => {
    const normalized = normalizeAskResponse(raw);
    expect(normalized.evidence).toEqual(evidence);
    expect(normalized.relations).toEqual(relations);
    // The same input through the saved-answer path renders, selectable view included.
    expect(() =>
      renderToStaticMarkup(createElement(AskPanel, { adapter: fakeAdapter(), initialAnswer: { question: 'q', result: raw }, onSelect: () => {} })),
    ).not.toThrow();
  });

  it('a relation whose ids were dropped renders its labels and is not selectable', () => {
    const html = renderToStaticMarkup(createElement(AskResult, { result: normalizeAskResponse(rel({ source_id: NO_TO_STRING })), onSelect: () => {} }));
    expect(html).toContain('>A</span>');
    expect(html).toContain('>knows</span>');
    expect(html).not.toContain('data-edge-id');
    expect(html).toMatch(/data-testid="ask-relation-row"[^>]*disabled=""/);
  });

  it('every built row holds only the declared fields', () => {
    const extra = { answer: 'a', evidence: [{ ...ASK_RESPONSE.evidence[0], score: 1, __proto__x: 1 }], relations: ASK_RESPONSE.relations.map((r) => ({ ...r, weight: 2 })) };
    const normalized = normalizeAskResponse(extra);
    for (const row of normalized.evidence) for (const key of Object.keys(row)) expect(EVIDENCE_FIELDS).toContain(key);
    for (const row of normalized.relations) for (const key of Object.keys(row)) expect(RELATION_FIELDS).toContain(key);
    // A built row is a new object, never the input.
    expect(normalized.evidence[0]).not.toBe(extra.evidence[0]);
    expect(normalized.relations[0]).not.toBe(extra.relations[0]);
  });
});

describe('selection payloads', () => {
  it('an evidence row selects the memory item id', () => {
    expect(evidenceSelection(ASK_RESPONSE.evidence[0])).toEqual([
      'mem_amulet',
      { kind: 'evidence', item: ASK_RESPONSE.evidence[0] },
    ]);
  });

  it('a relation row selects the graph edge id and carries both node ids', () => {
    const [id, meta] = relationSelection(ASK_RESPONSE.relations[0]);

    expect(id).toBe('ent_zed->ent_xavier:distrusts');
    expect(meta.kind).toBe('relation');
    expect(meta.sourceId).toBe('ent_zed');
    expect(meta.targetId).toBe('ent_xavier');
  });

  it('the edge id matches the convention normalizeAPIResponse builds', () => {
    const relation = ASK_RESPONSE.relations[1];
    expect(relationEdgeId(relation)).toBe(`${relation.source_id}->${relation.target_id}:${relation.type}`);
  });

  it('a relation with no node ids is not selectable rather than guessing one', () => {
    expect(relationEdgeId({ source: 'Zed', type: 'trusts', target: 'Yara' })).toBeNull();
    expect(relationSelection({ source: 'Zed', type: 'trusts', target: 'Yara' })).toBeNull();
  });
});

describe('ask lifecycle', () => {
  it('submitting clears the previous answer instead of leaving it under a spinner', () => {
    const answered = askReducer(
      askReducer(INITIAL_ASK_STATE, { type: 'submit', question: 'q1' }),
      { type: 'resolve', question: 'q1', result: ASK_RESPONSE }
    );
    expect(answered.status).toBe(ASK_ANSWERED);

    const resubmitted = askReducer(answered, { type: 'submit', question: 'q2' });
    expect(resubmitted.status).toBe(ASK_LOADING);
    expect(resubmitted.result).toBeNull();
  });

  it('a slow reply to an abandoned question is ignored', () => {
    const inFlight = askReducer(INITIAL_ASK_STATE, { type: 'submit', question: 'q2' });
    const stale = askReducer(inFlight, { type: 'resolve', question: 'q1', result: ASK_RESPONSE });

    expect(stale).toBe(inFlight);
  });

  it('a failure lands as an error, never as an empty answer', () => {
    const inFlight = askReducer(INITIAL_ASK_STATE, { type: 'submit', question: 'q1' });
    const failed = askReducer(inFlight, { type: 'reject', question: 'q1', error: 'provider down' });

    expect(failed.status).toBe(ASK_ERROR);
    expect(failed.error).toBe('provider down');
    expect(failed.result).toBeNull();
  });
});

describe('runAsk against a fake adapter', () => {
  it('passes the trimmed question and the limit through', async () => {
    const adapter = fakeAdapter();
    const result = await runAsk(adapter, '  who stole the amulet?  ', { limit: 8 });

    expect(adapter.ask).toHaveBeenCalledWith('who stole the amulet?', { limit: 8 });
    expect(result.answer).toBe(ASK_RESPONSE.answer);
    expect(result.evidence).toHaveLength(1);
    expect(result.relations).toHaveLength(2);
  });

  it('rejects a blank question without calling the adapter', async () => {
    const adapter = fakeAdapter();
    await expect(runAsk(adapter, '   ')).rejects.toThrow(/Enter a question/);
    expect(adapter.ask).not.toHaveBeenCalled();
  });

  it('rejects an adapter that predates ask() instead of silently answering nothing', async () => {
    await expect(runAsk({}, 'anything')).rejects.toThrow(/has no ask\(\) method/);
  });

  it('rejects an answerless 200 rather than rendering a blank answer', async () => {
    const adapter = fakeAdapter({ ask: vi.fn().mockResolvedValue({ evidence: [], relations: [] }) });
    await expect(runAsk(adapter, 'anything')).rejects.toThrow(/no answer/);
  });

  it('propagates a transport failure', async () => {
    const adapter = fakeAdapter({ ask: vi.fn().mockRejectedValue(new Error('API 502: provider down')) });
    await expect(runAsk(adapter, 'anything')).rejects.toThrow(/502/);
  });

  it('drops malformed evidence and relation rows but keeps the good ones', () => {
    const normalized = normalizeAskResponse({
      answer: 'a',
      evidence: [{ item_id: 'ok', content: 'c' }, { content: 'no id' }, null],
      relations: [ASK_RESPONSE.relations[0], { source: 'x' }],
    });

    expect(normalized.evidence).toEqual([{ item_id: 'ok', content: 'c' }]);
    expect(normalized.relations).toEqual([ASK_RESPONSE.relations[0]]);
    expect(normalized.reasoning).toBe('');
  });
});

describe('adapter ask() hits POST /memory/ask', () => {
  it('fetchAdapter posts the contract body', async () => {
    const calls = [];
    const originalFetch = globalThis.fetch;
    const originalDocument = globalThis.document;
    globalThis.document = { cookie: '' };
    globalThis.fetch = (url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(ASK_RESPONSE) });
    };
    try {
      const adapter = createFetchAdapter({
        apiUrl: 'http://localhost:9014',
        getToken: () => null,
        getTeamId: () => null,
      });
      const result = await adapter.ask('who stole it', { limit: 3 });

      expect(calls[0].url).toBe('http://localhost:9014/memory/ask');
      expect(calls[0].opts.method).toBe('POST');
      expect(JSON.parse(calls[0].opts.body)).toEqual({ question: 'who stole it', limit: 3 });
      expect(result).toEqual(ASK_RESPONSE);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.document = originalDocument;
    }
  });

  it('fetchAdapter defaults the limit and omits the default reasoning flag', async () => {
    const calls = [];
    const originalFetch = globalThis.fetch;
    const originalDocument = globalThis.document;
    globalThis.document = { cookie: '' };
    globalThis.fetch = (url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(ASK_RESPONSE) });
    };
    try {
      const adapter = createFetchAdapter({ apiUrl: '', getToken: () => null, getTeamId: () => null });
      await adapter.ask('who stole it');
      expect(JSON.parse(calls[0].opts.body)).toEqual({ question: 'who stole it', limit: 5 });

      await adapter.ask('who stole it', { reasoning: false });
      expect(JSON.parse(calls[1].opts.body).reasoning).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.document = originalDocument;
    }
  });

  it('sdkAdapter delegates to client.memories.ask', async () => {
    const client = { memories: { ask: vi.fn().mockResolvedValue(ASK_RESPONSE) }, auth: { tokenManager: { getAccessToken: () => null } } };
    const adapter = createSDKAdapter(client);

    await adapter.ask('who stole it', { limit: 2 });

    expect(client.memories.ask).toHaveBeenCalledWith('who stole it', { limit: 2, reasoning: true });
  });

  it('sdkAdapter falls back to raw HTTP on an SDK that predates memories.ask', async () => {
    const post = vi.fn().mockResolvedValue(ASK_RESPONSE);
    const client = { memories: {}, http: { post }, auth: { tokenManager: { getAccessToken: () => null } } };
    const adapter = createSDKAdapter(client);

    await adapter.ask('who stole it');

    expect(post).toHaveBeenCalledWith('/memory/ask', { question: 'who stole it', limit: 5 });
  });
});
