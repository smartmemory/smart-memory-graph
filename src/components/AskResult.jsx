import { Fragment } from 'react';
import { citableRecords, citationParts, citationTooltip } from '../core/askCitations';
import {
  answerRepeatsDecision,
  evidenceSelection,
  relatedLists,
  relationSelection,
  relationEdgeId,
} from '../core/askState';

/**
 * Presentational half of the Ask panel (DIST-LITE-9).
 *
 * Pure: it renders one ask result and reports clicks. All state lives in AskPanel, which
 * is what lets this be rendered and asserted without a DOM in tests.
 *
 * @param {Object} props
 * @param {{answer: string, reasoning: string, evidence: Array, relations: Array, decision: ?Object, lanes_failed: Array, answer_lead: ?string, related_decisions: Array, related_notes: Array, answer_notice: ?string}} props.result
 * @param {function(string, Object): void} [props.onSelect] - Called with
 *   `(itemId, {kind:'evidence', item})` for an evidence row and
 *   `(edgeId, {kind:'relation', relation, sourceId, targetId})` for a relation row.
 *   A relation whose server payload carries no node ids is rendered but not clickable —
 *   a label pair cannot address a graph element.
 * @param {boolean} [props.presentation=false] - Presentation mode (DEMO-FRI-POLISH-1): relation labels read as plain
 *   words ("consolidated from", not CONSOLIDATED_FROM). The relations list is collapsed for everyone.
 */
export default function AskResult({ result, onSelect, presentation = false }) {
  if (!result) return null;
  const { answer, reasoning, evidence, relations } = result;
  const decision = result.decision || null;
  const lanesFailed = Array.isArray(result.lanes_failed) ? result.lanes_failed : [];
  const selectable = typeof onSelect === 'function';
  const related = relatedLists(result);
  // BUG-WEB-ASK-RAW-IDS-1: the records the answer text may cite, so each citation shows a title, never an id.
  const records = citableRecords(result);

  return (
    <div className="sm-ask-result" data-testid="ask-result">
      {lanesFailed.length > 0 ? (
        <p className="sm-ask-partial" data-testid="ask-partial">
          This answer may be incomplete: part of the search failed, so something relevant could be missing.
        </p>
      ) : null}

      {decision ? <CurrentDecision decision={decision} onSelect={onSelect} /> : null}

      {related ? (
        <>
          <p className="sm-ask-answer" data-testid="ask-answer"><CitedText text={related.lead} records={records} onSelect={onSelect} /></p>
          <RelatedList title="Related decisions" kind="decision" rows={related.decisions} onSelect={onSelect} />
          <RelatedList title="Related notes" kind="note" rows={related.notes} onSelect={onSelect} />
          {related.notice ? (
            <p className="sm-ask-answer sm-ask-answer-notice" data-testid="ask-answer-notice"><CitedText text={related.notice} records={records} onSelect={onSelect} /></p>
          ) : null}
        </>
      ) : answerRepeatsDecision(answer, decision) ? null : (
        <p className="sm-ask-answer" data-testid="ask-answer"><CitedText text={answer} records={records} onSelect={onSelect} /></p>
      )}

      {reasoning ? (
        <details className="sm-ask-reasoning">
          <summary>Why</summary>
          <p data-testid="ask-reasoning"><CitedText text={reasoning} records={records} onSelect={onSelect} /></p>
        </details>
      ) : null}

      {evidence.length > 0 ? (
        <section className="sm-ask-section">
          <h4 className="sm-ask-section-title">Evidence</h4>
          <ul className="sm-ask-list">
            {evidence.map((item) => (
              <li key={item.item_id}>
                <button
                  type="button"
                  className="sm-ask-row"
                  data-testid="ask-evidence-row"
                  data-item-id={item.item_id}
                  disabled={!selectable}
                  title={selectable ? 'Focus this memory in the graph' : undefined}
                  onClick={() => {
                    const payload = evidenceSelection(item);
                    if (payload) onSelect(payload[0], payload[1]);
                  }}
                >
                  {/* BUG-WEB-ASK-RAW-IDS-1 (after DEMO-1204-ASK-RELATED-LISTS-1 r1): a row shows the record's text,
                      never its id; the id stays in data-item-id and the selection. */}
                  <span className="sm-ask-row-content">{item.content || 'Untitled record'}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* DEMO-FRI-POLISH-1: the graph relations behind the answer are a technical detail, so they sit closed behind
          one line; opening it shows the same rows as before. */}
      {relations.length > 0 ? (
        <details className="sm-ask-section sm-ask-relations" data-testid="ask-relations">
          <summary className="sm-ask-section-title sm-ask-relations-summary">Relations used ({relations.length})</summary>
          <ul className="sm-ask-list">
            {relations.map((relation) => {
              const edgeId = relationEdgeId(relation);
              return (
                <li key={edgeId || `${relation.source}-${relation.type}-${relation.target}`}>
                  <button
                    type="button"
                    className="sm-ask-row sm-ask-relation"
                    data-testid="ask-relation-row"
                    data-edge-id={edgeId || undefined}
                    disabled={!selectable || !edgeId}
                    title={
                      selectable && !edgeId
                        ? 'This relation came back without node ids, so it cannot be focused'
                        : undefined
                    }
                    onClick={() => {
                      const payload = relationSelection(relation);
                      if (payload) onSelect(payload[0], payload[1]);
                    }}
                  >
                    <span className="sm-ask-relation-source">{relation.source}</span>
                    <span className="sm-ask-relation-type">{presentation ? plainLabel(relation.type) : relation.type}</span>
                    <span className="sm-ask-relation-target">{relation.target}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}

      {evidence.length === 0 && relations.length === 0 ? (
        <p className="sm-ask-empty" data-testid="ask-no-evidence">
          No stored memories matched this question, so the answer above is not grounded in
          anything from this workspace.
        </p>
      ) : null}
    </div>
  );
}

// BUG-WEB-ASK-RAW-IDS-1: answer text with each citation shown as the cited record's short title. A title opens its
// record the way an evidence row does; the id is only in data-item-id and the selection, never in the text.
function CitedText({ text, records, onSelect }) {
  const selectable = typeof onSelect === 'function';
  const parts = citationParts(text, records);
  return parts.map((part, index) => {
    if ('text' in part) return <Fragment key={index}>{part.text}</Fragment>;
    const previous = parts[index - 1];
    const space = !part.bare && previous && 'text' in previous && !/\s$/.test(previous.text) ? ' ' : '';
    return (
      <Fragment key={index}>
        {space}
        {part.bare ? null : '('}
        {part.cite.map((cite, i) => (
          <Fragment key={cite.item_id}>
            {i > 0 ? '; ' : null}
            {cite.unresolved ? (
              // Fix r1 (review M1): a server id naming no record this answer carries is never erased and never shown
              // raw: a neutral marker keeps the provenance, the id only in its tooltip and data-item-id.
              <span
                className="sm-ask-citation-unresolved"
                data-testid="ask-citation-unresolved"
                data-item-id={cite.item_id}
                title={`A source not listed with this answer (${cite.item_id})`}
              >
                {cite.label}
              </span>
            ) : (
              <button
                type="button"
                className="sm-ask-citation"
                data-testid="ask-citation"
                data-item-id={cite.item_id}
                disabled={!selectable}
                title={citationTooltip(cite.content, cite.label) || undefined}
                onClick={() => {
                  const payload = evidenceSelection({ item_id: cite.item_id, content: cite.content });
                  if (payload) onSelect(payload[0], payload[1]);
                }}
              >
                {cite.label}
              </button>
            )}
          </Fragment>
        ))}
        {part.bare ? null : ')'}
      </Fragment>
    );
  });
}

// An internal relation label as plain words (presentation mode): CONSOLIDATED_FROM -> "consolidated from".
export function plainLabel(label) {
  return String(label ?? '').replace(/[_-]+/g, ' ').trim().toLowerCase();
}

// DEMO-FRI-POLISH-1: the label says the date is the decision's own ("Decision in effect since"), so it is not read as
// the date the decision is about (a launch date, a cutover).
// The date a decision took effect, as the day in the recorded (UTC) timestamp: the same text every time, whoever
// looks and wherever they are. Anything that is not an ISO date is shown as sent.
function effectiveDay(effectiveAt) {
  const match = /^\d{4}-\d{2}-\d{2}/.exec(effectiveAt);
  return match ? match[0] : effectiveAt;
}

// The current decision (SAME-ANSWER-U5): the rule as written, what it replaced and why. Selecting it focuses the
// decision the way selecting an evidence row focuses a memory.
function CurrentDecision({ decision, onSelect }) {
  const selectable = typeof onSelect === 'function';
  return (
    <section className="sm-ask-section sm-ask-decision" data-testid="ask-decision">
      <h4 className="sm-ask-section-title">Current decision</h4>
      <button
        type="button"
        className="sm-ask-row sm-ask-decision-row"
        data-testid="ask-decision-row"
        data-item-id={decision.decision_id}
        disabled={!selectable}
        title={selectable ? 'Focus this decision in the graph' : undefined}
        onClick={() => {
          const payload = evidenceSelection({ item_id: decision.decision_id, content: decision.content });
          if (payload) onSelect(payload[0], payload[1]);
        }}
      >
        <span className="sm-ask-row-content">{decision.content}</span>
      </button>
      {decision.replaced.map((row, i) => (
        <p key={`${row.decision_id}-${i}`} className="sm-ask-decision-line" data-testid="ask-decision-replaced">
          <span className="sm-ask-decision-label">Replaced</span> {row.content}
        </p>
      ))}
      {decision.reason ? (
        <p className="sm-ask-decision-line" data-testid="ask-decision-reason">
          <span className="sm-ask-decision-label">Why</span> {decision.reason}
        </p>
      ) : null}
      {decision.effective_at ? (
        <p className="sm-ask-decision-line" data-testid="ask-decision-date">
          <span className="sm-ask-decision-label">Decision in effect since</span> {effectiveDay(decision.effective_at)}
        </p>
      ) : null}
    </section>
  );
}

// DEMO-1204-ASK-RELATED-LISTS-1: the related decisions or notes of a no-decision answer, one per line, each opening its
// record the way an evidence row does. The record's id addresses the row and is never shown as text. An empty list
// renders nothing (no empty heading).
function RelatedList({ title, kind, rows, onSelect }) {
  if (rows.length === 0) return null;
  const selectable = typeof onSelect === 'function';
  return (
    <section className="sm-ask-section sm-ask-related" data-testid={`ask-related-${kind}s`}>
      <h4 className="sm-ask-section-title">{title}</h4>
      <ul className="sm-ask-list">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              className="sm-ask-row"
              data-testid={`ask-related-${kind}-row`}
              data-item-id={row.id}
              disabled={!selectable}
              title={selectable ? `Open this ${kind}` : undefined}
              onClick={() => {
                const payload = evidenceSelection({ item_id: row.id, content: row.text });
                if (payload) onSelect(payload[0], payload[1]);
              }}
            >
              <span className="sm-ask-row-content sm-ask-related-text">{row.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
