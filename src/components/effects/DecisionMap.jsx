// =============================================================================
// The all-decisions map (UX-EFFECTS-ALL-DECISIONS-VIEW-1)
// =============================================================================
// Every decision of the workspace on one map, grouped by area, with the links between them, a date bar along the
// bottom that shows the workspace as of any day, and a draft highlighted among all the others. Clicking a decision
// focuses it (the one-decision view). Reads nothing: the host passes the map and the draft's preview.

import { useEffect, useMemo, useRef, useState } from 'react';
import EffectsCanvas, { formatDate, nameOf } from './EffectsCanvas';
import EffectsList from './EffectsList';
import { CommitBar, RulesSlider } from './EffectControls';
import EffectsLegend, { mapLegendKeys } from './EffectsLegend';
import { mapCountLabel, mapEffects, mapWindow, visibleReview } from './focusGraph';
import { unsettledConflicts, useCommit, usePanel, useThemeStyle } from './useEffectsState';
import { Button, EffectsHeading, HostSlot } from './ui';
import './effects.css';

const REPLAY_STEP_MS = 900;
// The first paint fits the map to the canvas, at most this scale, so a map of 3 decisions is not blown up.
const MAX_FIT = 1.2;

// =============================================================================
// 1. Small parts
// =============================================================================

export function ScopeToggle({ scope, onScope }) {
  return <div className="de-scope" role="group" aria-label="Decisions shown">
    <Button type="button" variant={scope === 'all' ? 'default' : 'outline'} aria-pressed={scope === 'all'} onClick={() => onScope('all')}>All decisions</Button>
    <Button type="button" variant={scope === 'one' ? 'default' : 'outline'} aria-pressed={scope === 'one'} onClick={() => onScope('one')}>One decision</Button>
  </div>;
}

/** Graph / List (WEB-REFINE-EFFECTS-1): two views of the same nodes and links; the graph stays mounted while hidden. */
export function DisplayToggle({ display, onDisplay }) {
  if (!onDisplay) return null;
  return <div className="de-scope de-display" role="group" aria-label="Show as">
    <Button type="button" size="sm" variant={display === 'graph' ? 'default' : 'outline'} aria-pressed={display === 'graph'} onClick={() => onDisplay('graph')}>Graph</Button>
    <Button type="button" size="sm" variant={display === 'list' ? 'default' : 'outline'} aria-pressed={display === 'list'} onClick={() => onDisplay('list')}>List</Button>
  </div>;
}

/** The canvas, kept mounted (zoom and pan survive) and hidden while the list shows the same rows. */
export function GraphOrList({ display = 'graph', canvas, list }) {
  return <>
    <div className="de-graph-pane" hidden={display === 'list'}>{canvas}</div>
    {display === 'list' && <div className="de-list-pane">{list}</div>}
  </>;
}

function plural(n, word) {
  return n + ' ' + word + (n === 1 ? '' : 's');
}

/** The result card: what the map shows on the chosen date, in words (never colour alone). */
function ResultCard({ nodes, links, date, today, review }) {
  const replaced = nodes.filter(n => n.retiredAt && n.retiredAt <= date).length;
  const kinds = new Map();
  for (const link of links) kinds.set(link.label, (kinds.get(link.label) || 0) + 1);
  return <section className="de-result" aria-label="Map summary">
    <h3>{date === today ? 'Today' : 'On ' + formatDate(date) + ' ' + date.slice(0, 4)}</h3>
    <p data-count="decisions"><b>{nodes.length - replaced}</b> in force · <b>{replaced}</b> replaced</p>
    <p data-count="links"><b>{links.length}</b> {links.length === 1 ? 'link' : 'links'}
      {kinds.size > 0 && ': ' + [...kinds].map(([label, n]) => n + ' ' + (label === 'conflict' && n > 1 ? 'conflicts' : label)).join(', ')}</p>
    {date === today && review.length > 0 && <p><b>{review.length}</b> need review</p>}
  </section>;
}

// =============================================================================
// 2. Date and replay
// =============================================================================

function useMapDate(map) {
  const today = map.today;
  const dates = useMemo(() => [...new Set(map.data.nodes.map(n => n.validFrom).filter(Boolean))].sort(), [map]);
  const first = dates[0] && dates[0] < today ? dates[0] : today;
  const [date, setDate] = useState(today);
  const [playing, setPlaying] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!playing) return undefined;
    const next = dates.find(d => d > date) || (date < today ? today : null);
    if (!next) { setPlaying(false); return undefined; }
    timer.current = setTimeout(() => setDate(next), REPLAY_STEP_MS);
    return () => clearTimeout(timer.current);
  }, [playing, date, dates, today]);
  function replay() {
    setDate(first);
    setPlaying(true);
  }
  function choose(value) {
    setPlaying(false);
    setDate(value);
  }
  return { today, first, date, choose, replay, playing, stop: () => setPlaying(false) };
}

// =============================================================================
// 3. The map
// =============================================================================

function MapSidebar({ proposal, draft, commit, review, onScope, summary, legend, labels, onSelect }) {
  return <div className="de-sidebar">
    <HostSlot>{typeof proposal === 'function' ? proposal({ today: summary.date === summary.today }) : proposal}</HostSlot>
    {draft && summary.date === summary.today && <CommitBar effects={draft} unsettled={commit.unsettled} review={review}
      busy={commit.busy} onCancel={commit.cancel} onConflict={() => onScope?.('one')}
      onSave={commit.onSave} drops={commit.drops} dropChoices={commit.dropChoices} onReplaceAnyway={commit.replaceAnyway}
      labels={labels} onSelect={onSelect} />}
    {commit.error && <p role="alert">{commit.error}</p>}
    <ResultCard {...summary} review={review} />
    <EffectsLegend keys={legend} />
  </div>;
}

function useMapCommit(draft, actions, today, panels) {
  const live = Boolean(draft && today && draft.phase === 'draft');
  const policyKnown = draft?.policy === 'save' || draft?.policy === 'propose';
  const empty = { focus: null, conflicts: [], drops: [], phase: 'standing' };
  const state = useCommit(draft || empty, actions, live, policyKnown, panels.panel, panels.closePanel);
  const labels = new Map((draft?.data.nodes || []).map(n => [n.id, n.label]));
  return {
    ...state,
    unsettled: unsettledConflicts(draft || empty, state.choices, state.dropChoices),
    drops: (draft?.drops || []).map(d => ({ ...d, label: nameOf({ label: labels.get(d.id) }) })),
    onSave: live && policyKnown && actions.onCommit ? () => state.commit(state.choices) : undefined,
  };
}

export default function DecisionMap({ map, draft, actions = {}, className = '', theme, mode, proposal, toggle, onScope, heading, display = 'graph', onDisplay }) {
  const { applyTheme, style } = useThemeStyle(theme, mode);
  const time = useMapDate(map);
  const [showRetired, setShowRetired] = useState(true);
  const panels = usePanel();
  const today = time.date === time.today;
  const commit = useMapCommit(draft, actions, today, panels);
  const { nodes, links } = useMemo(() => mapWindow(map, draft, time.date, showRetired, commit.choices),
    [map, draft, time.date, showRetired, commit.choices]);
  const effects = mapEffects(map, today ? draft : null);
  const review = today ? visibleReview(effects) : [];
  const decisions = nodes.filter(n => !draft || n.id !== draft.focus);
  // Names for the draft summary: the map's decisions, then the draft's own preview (WEB-REFINE-EFFECTS-1).
  const labels = useMemo(() => new Map([...map.data.nodes, ...(draft?.data?.nodes || [])].map(n => [n.id, n.label])), [map, draft]);
  function select(id) {
    if (draft && id === draft.focus) onScope?.('one');
    else actions.onFocusDecision?.(id);
  }
  return <section ref={applyTheme} style={style} className={'de-view de-map ' + className} aria-label="All decisions">
    <header className="de-header"><EffectsHeading heading={heading}>
      All decisions · {mapCountLabel(map.map, map.data.nodes.length)}{draft && today ? ' · with your draft' : ''}</EffectsHeading>
      <div className="de-header-tools">{toggle}</div></header>
    <MapSidebar proposal={proposal} draft={draft} commit={commit} review={review} onScope={onScope}
      summary={{ nodes: decisions, links, date: time.date, today: time.today }} legend={mapLegendKeys(map, draft)}
      labels={labels} onSelect={select} />
    <div className="de-frame">
      <div className="de-frame-heading"><span data-map-count={decisions.length} data-map-links={links.length}>
        {plural(decisions.length, 'decision')} · {plural(links.length, 'link')}{map.map?.truncated ? ' · ' + mapCountLabel(map.map) : ''}</span>
        <span>Click a decision to see its effects.</span>
        {!today && <strong>Review and draft marks are shown for today only.</strong>}
        <DisplayToggle display={display} onDisplay={onDisplay} /></div>
      <GraphOrList display={display} canvas={<EffectsCanvas nodes={nodes} dateNodes={map.data.nodes} links={links} effects={effects} date={time.date} path={[]} choices={commit.choices}
        extras={[]} groups maxFit={MAX_FIT} onSelect={select} onConflict={() => onScope?.('one')} onSuggestion={() => {}}
        empty="No decisions were made yet on this date." />}
        list={<EffectsList nodes={nodes} dateNodes={map.data.nodes} links={links} effects={effects} date={time.date}
          choices={commit.choices} onSelect={select} empty="No decisions were made yet on this date." />} />
    </div>
    <RulesSlider first={time.first} loadingRange={false} today={time.today} drawnDate={time.date} pending={false}
      date={time.date} showRetired={showRetired} marks={map.data.nodes} retiredLabel="Show replaced" onDate={time.choose} onRetired={setShowRetired}
      extra={<Button type="button" variant="outline" onClick={time.playing ? time.stop : time.replay}>{time.playing ? 'Stop' : 'Replay'}</Button>} />
  </section>;
}
