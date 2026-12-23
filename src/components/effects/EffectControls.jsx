import { useRef, useState } from 'react';
import { Button, Checkbox, Input } from './ui';
import { cardDateFormatter, clipLabel, formatDate, FreshnessChip, nodeState, reviewLabel } from './EffectsCanvas';

const dayMs = 86400000;
const day = date => Date.parse(date + 'T00:00:00Z') / dayMs;

function monthTicks(first, today) {
  const start = new Date(first + 'T00:00:00Z');
  const end = new Date(today + 'T00:00:00Z');
  const months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth() + 1;
  const stride = Math.ceil(months / 12);
  const tick = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + (start.getUTCDate() > 1 ? 1 : 0), 1));
  const ticks = [];
  while (tick <= end) {
    const label = tick.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC', ...(months > 12 && { year: '2-digit' }) });
    ticks.push({ label, position: 100 * (tick - start) / Math.max(dayMs, end - start) });
    tick.setUTCMonth(tick.getUTCMonth() + stride);
  }
  return ticks;
}

// UX-EFFECTS-ALL-DECISIONS-VIEW-1: one mark per decision on the date bar, at the day it was made.
function DecisionMarks({ marks, first, today, date }) {
  const span = Math.max(1, day(today) - day(first));
  return <div className="de-marks" aria-label="Decisions by date">{marks.filter(m => m.validFrom).map(m =>
    <span key={m.id} title={formatDate(m.validFrom) + ' ' + m.validFrom.slice(0, 4) + ': ' + m.label}
      data-after={m.validFrom > date || undefined}
      style={{ left: Math.min(100, Math.max(0, (day(m.validFrom) - day(first)) / span * 100)) + '%' }} />)}</div>;
}

export function RulesSlider({ first, loadingRange, today, drawnDate, pending, date, showRetired, onDate, onRetired, extra, retiredLabel = 'Show retired', marks }) {
  const drag = useRef(null);
  function finishDrag() {
    const value = drag.current?.date;
    drag.current = null;
    if (value) onDate(value);
  }
  return <div className="de-time">
    <div className="de-date-label">Rules in force on<strong>{formatDate(drawnDate)} {drawnDate.slice(0, 4)}{drawnDate === today && ' (today)'}</strong>
      {pending && <span role="status">Loading {formatDate(date)} {date.slice(0, 4)}…</span>}</div>
    <div className="de-date-track">
      <input type="range" disabled={loadingRange} min={day(first)} max={day(today)} value={day(date)}
        aria-label="Rules in force on" aria-valuetext={date}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {};
        }}
        onLostPointerCapture={finishDrag}
        onChange={e => {
          const value = new Date(e.target.valueAsNumber * dayMs).toISOString().slice(0, 10);
          if (drag.current) drag.current.date = value;
          onDate(value, Boolean(drag.current));
        }} />
      {marks && <DecisionMarks marks={marks} first={first} today={today} date={date} />}
      <div className="de-months" aria-hidden="true">{monthTicks(first, today).map(tick =>
        <span key={tick.position} style={{ left: tick.position + '%' }}>{tick.label}</span>)}</div>
    </div>
    {extra}
    <Button variant="outline" onClick={() => onDate(today)} disabled={date === today}>Today</Button>
    <label><Checkbox checked={showRetired} onChange={e => onRetired(e.target.checked)} /> {retiredLabel}</label>
  </div>;
}

// BUG-WEB-EFFECTS-REPLACE-BUTTON-CAN-ONLY-FAIL-1: the commit retires one rule at most and never replaces beside a
// scoped keep (core decisions/effects.py commit), so "Replace" is not offered where the save could only be refused.
const NO_REPLACE = {
  draft: 'This draft already replaces a rule, so make a second draft for this one, or keep both with a scope (then no rule is retired).',
  choice: 'You already chose to replace another rule and one draft can replace only one, so make a second draft for this one or take that choice back (a scope here cannot be saved beside that Replace).',
  scoped: 'You chose to keep another rule with a scope and that save cannot also replace a rule, so keep this one with a scope too or take that choice back.',
};

/** Why `Replace the old rule` cannot be saved for this clash, or null when it can. `ids` are the other clashes whose
 *  answer blocks it, so the card can take those answers back. */
export function replaceBlock(effects, choices, id) {
  if ((effects.replaces || []).some(other => other !== id)) return { reason: 'draft', ids: [] };
  const others = (effects.conflicts || []).filter(c => c.id !== id && choices[c.id]);
  for (const [reason, answers] of [['choice', ['replace']], ['scoped', ['scoped', 'keep_both_scoped']]]) {
    const ids = others.filter(c => answers.includes(choices[c.id].choice)).map(c => c.id);
    if (ids.length) return { reason, ids };
  }
  return null;
}

export function ConflictCard({ focus, partner, conflict, proposed, choice, noReplace, onTakeBack, onResolve, onCancel, busy }) {
  const [scope, setScope] = useState(choice?.scope || '');
  return <section className="de-detail de-conflict-card" aria-label="Conflict details">
    <h3>Conflict</h3>
    <div className="de-pair">
      <strong><small>{proposed ? 'Proposed today' : 'Selected decision'}</small>{focus.label}</strong>
      <strong><small>{partner.validFrom ? 'In force since ' + formatDate(partner.validFrom) + ' ' + partner.validFrom.slice(0, 4)
        : 'In-force date unavailable'}</small>{partner.label}</strong>
    </div>
    <p><b>Why they clash:</b> {conflict.why}</p><FreshnessChip result={conflict.freshness} />
    {onResolve && <fieldset className="de-choices" disabled={busy}>
      {noReplace ? <div><p data-testid="no-replace">{NO_REPLACE[noReplace.reason]}</p>
        {!!noReplace.ids.length && <Button variant="outline" onClick={() => onTakeBack(noReplace.ids)}>Take back that choice</Button>}</div>
        : <div><Button variant="outline" onClick={() => onResolve({ choice: 'replace' })}>Replace the old rule</Button>
          <p>When the new decision takes effect, the old rule is retired.</p></div>}
      <div><Button variant="outline" disabled={!scope.trim()} onClick={() => onResolve({ choice: 'scoped', scope: scope.trim() })}>Keep both with a scope</Button>
        <p>Both rules stay in force. The new decision applies only within the scope you enter.</p>
        <label>Scope <Input value={scope} placeholder="Where does the new decision apply?"
          onChange={e => setScope(e.target.value)} /></label></div>
      <div><Button variant="ghost" onClick={onCancel} disabled={!onCancel}>Cancel</Button>
        <p>Discard this proposal and return to the standing decision.</p></div>
    </fieldset>}
    {!onResolve && choice && <p>{choice.choice === 'scoped' || choice.choice === 'keep_both_scoped' ? 'Scoped: ' + choice.scope : 'Replaced'}</p>}
  </section>;
}

function statusPill(node, state, cardDate) {
  if (node.retiredAt && state.fading) return (node.retirement === 'retracted' ? 'Retracted ' : 'Replaced ') + cardDate(node.retiredAt);
  if (state.partner) return 'In conflict with the proposal';
  if (state.review) return reviewLabel(state.review.state);
  return 'In force';
}

function RelatedLinks({ items, onSelect }) {
  return <ul className="de-related">{items.map(({ id, label }) => <li key={id}>
    <button type="button" data-select={id} onClick={() => onSelect?.(id)} disabled={!onSelect}>{label}</button></li>)}</ul>;
}

export function DecisionCard({ node, data, effects, date, choices, onWhy, onSelect }) {
  const cardDate = cardDateFormatter(data.nodes, effects.today ?? date);
  const state = nodeState(node, effects, date, choices, cardDate);
  const savedDecision = node.type === 'decision' && !state.ghost;
  const title = node.label.trim();
  const reason = node.reason?.trim();
  const labels = new Map(data.nodes.filter(n => n.validFrom <= date).map(n => [n.id, n.label.trim()]));
  function related(type, outgoing) {
    const seen = new Set();
    return data.edges.filter(e => !(e.suggested && effects.suggestedLinks === 'suggest_only') && e.type === type && e[outgoing ? 'source' : 'target'] === node.id)
      .map(e => e[outgoing ? 'target' : 'source']).filter(id => labels.get(id) && !seen.has(id) && seen.add(id))
      .map(id => ({ id, label: labels.get(id) }));
  }
  const rejected = (node.rejected || []).map(label => label.trim()).filter(Boolean);
  const lists = [
    ['Replaced', related('supersedes', true)], ['Replaced by', related('supersedes', false)],
    ['Depends on', related('depends_on', true)], ['Depended on by', related('depends_on', false)],
    ['Comes from', related('comes_from', true)],
  ].filter(([, items]) => items.length);
  return <section className="de-detail de-node-detail" aria-label={node.type === 'note' ? 'Source note details' : node.type === 'entity' ? 'Subject details' : 'Decision details'}>
    {title && <h3>{title}</h3>}
    {savedDecision && node.validFrom && <p className="de-decided">Decided {cardDate(node.validFrom)}</p>}
    {savedDecision && <span className="de-status" data-status={state.partner ? 'conflict' : state.review ? 'review' : undefined}>{statusPill(node, state, cardDate)}</span>}
    {reason && <p>{reason}</p>}
    {rejected.length > 0 && <div><h4>Options rejected</h4><ul>{rejected.map((label, index) => <li key={index}>{label}</li>)}</ul></div>}
    {lists.map(([key, items]) => <div key={key}><h4>{key}</h4><RelatedLinks items={items} onSelect={onSelect} /></div>)}
    {state.review && <FreshnessChip result={state.review.freshness} />}
    {onWhy && <Button variant="outline" onClick={onWhy}>Why?</Button>}
  </section>;
}

export function DropCard({ drop, label, chosen, onReplace, onCancel, busy }) {
  return <section className="de-detail de-drop-card" aria-label="Requirement dropped">
    <p><b>Replaces {label}.</b> Drops: {drop.dropped}</p>
    {chosen ? <p>Replacing anyway.</p> : <div className="de-actions">
      {onReplace && <Button variant="destructive" className="de-caution" disabled={busy} onClick={() => onReplace(drop.id)}>Replace anyway</Button>}
      <Button variant="ghost" disabled={busy || !onCancel} onClick={onCancel}>Cancel</Button>
    </div>}
  </section>;
}

export function checkAllowsSave(check) {
  if (!check) return false;
  if (check.state === 'checked') return check.checked > 0 && check.omitted === 0;
  if (check.state === 'nothing_to_check' || check.state === 'no_related_rule') return check.checked === 0 && check.omitted === 0;
  if (check.state === 'partial') return check.save_allowed === true && check.checked > 0;
  return false;
}

const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

function coverageMessage(check, hasReplacements) {
  const checked = check?.checked || 0;
  if (check?.state === 'nothing_to_check' && checkAllowsSave(check)) {
    return hasReplacements ? 'No other rules in force to check against.' : 'No rules in force to check against.';
  }
  if (check?.state === 'no_related_rule' && checkAllowsSave(check)) return 'No related rule found among the rules in force.';
  if (check?.state === 'checked' && checkAllowsSave(check)) return 'Checked against ' + plural(checked, 'rule') + '.';
  if (check?.state === 'partial' && checked > 0 && (check.omitted > 0 || check.omitted_at_least === true)) {
    // A read cut by the search's scan budget may leave nothing over in what it read (omitted 0): the rest is unknown.
    const more = check.omitted > 0
      ? (check.omitted_at_least ? 'at least ' : '') + plural(check.omitted, 'related rule') + ' not checked'
      : 'the search could not read past them, so more related rules may be unchecked';
    return 'Partial check: checked the ' + plural(checked, 'closest related rule') + ', ' + more + '. '
      + (check.save_allowed ? 'This workspace allows saving after a partial check.' : 'This workspace saves only after a full check.');
  }
  if (checked > 0) return 'Could not finish checking (' + plural(checked, 'rule') + ' checked). Try again.';
  return 'Could not check for conflicts. Try again.';
}

function nextStep(effects, unsettled, review, onSave, canSave, dropsOpen) {
  if (!onSave) return 'Saving is unavailable for this preview.';
  if (!canSave && effects.conflict_check?.state === 'partial') return 'Saving waits for a full check of every related rule.';
  if (!canSave) return 'Saving waits for a complete conflict check. Refresh the preview to check again.';
  if (unsettled.length && dropsOpen) return 'Resolve the conflict with the rule in force, then choose Replace anyway or Cancel for the dropped requirement.';
  if (unsettled.length) return 'Resolve the conflict with the rule in force before saving.';
  if (dropsOpen) return 'This draft drops a requirement of the rule it replaces. Choose Replace anyway or Cancel.';
  if (effects.policy === 'propose') return 'Send the proposal for review to request approval.';
  if (effects.conflicts.length) return 'Save the decision to apply your conflict choices.';
  if (effects.replaces.length && review.length) return 'Saving replaces the old rules and marks the affected decisions for review.';
  if (effects.replaces.length) return 'Saving replaces the rules shown in the preview.';
  if (review.length) return 'Saving marks the affected decisions for review.';
  if (['checked', 'no_related_rule'].includes(effects.conflict_check?.state)) return 'Safe to save. Save this decision to put it in force.';
  return 'Save this decision to put it in force.';
}

/** The decisions the draft would replace and send to review, by name, each a button to that decision
 *  (WEB-REFINE-EFFECTS-1). Only what the preview lists: nothing here says another decision is unaffected. */
function ChangeNames({ effects, review, labels, onSelect }) {
  if (!labels) return null;
  const name = id => labels.get(id) || id;
  const pick = id => <Button variant="link" size="sm" className="de-name" data-select={id} disabled={!onSelect}
    onClick={() => onSelect?.(id)} title={name(id)}>{clipLabel(name(id), 120)}</Button>;
  return <>
    {effects.replaces.length > 0 && <div className="de-names"><small>Would replace</small>
      <ul>{effects.replaces.map(id => <li key={id}>{pick(id)}</li>)}</ul></div>}
    {review.length > 0 && <div className="de-names"><small>Would need review</small>
      <ul>{review.map(r => <li key={r.id}>{pick(r.id)}
        <span className="de-meta">R{r.hop} · depends on {pick(r.via)}</span></li>)}</ul></div>}
  </>;
}

export function CommitBar({ effects, unsettled, review, onConflict, onSave, onCancel, busy, drops = [], dropChoices = {}, onReplaceAnyway, labels, onSelect }) {
  const conflicts = unsettled.length;
  const check = effects.conflict_check;
  const canSave = checkAllowsSave(check);
  const dropsOpen = drops.filter(d => !dropChoices[d.id]).length;
  // A conflict that is also a drop is settled on its drop card (Replace anyway), not by "Resolve conflict".
  const own = unsettled.filter(c => !drops.some(d => d.id === c.id));
  const partial = check?.state === 'partial';
  const summary = !(conflicts || effects.conflicts.length || canSave || (partial && check.checked > 0)) ? 'Conflicts not checked'
    : plural(conflicts, 'conflict') + (partial ? ' among ' + check.checked + ' checked' : '');
  return <footer className="de-commit" aria-label="Commit bar">
    <h3>What would change</h3>
    <strong>{summary} · {effects.replaces.length} replaced · {review.length} to review</strong>
    <ChangeNames effects={effects} review={review} labels={labels} onSelect={onSelect} />
    <p className="de-coverage">{coverageMessage(check, effects.replaces.length > 0)}</p>
    {drops.map(d => <DropCard key={d.id} drop={d} label={d.label} chosen={!!dropChoices[d.id]}
      onReplace={onSave && canSave ? onReplaceAnyway : null} onCancel={onCancel} busy={busy} />)}
    <p>{nextStep(effects, own, review, onSave, canSave, dropsOpen)}</p>
    <div className="de-actions">
      {own.length > 0 && <Button className="de-primary" disabled={busy}
        onClick={() => onConflict(own[0].id)}>Resolve conflict</Button>}
      {onSave && <Button variant={conflicts ? 'outline' : 'default'} className={conflicts ? '' : 'de-primary'} disabled={busy || !!conflicts || !canSave || !!dropsOpen} onClick={onSave}>
        {effects.policy === 'propose' ? 'Send for review' : 'Save decision'}</Button>}
      <Button variant="outline" onClick={onCancel} disabled={busy || !onCancel}>Discard</Button>
    </div>
  </footer>;
}
