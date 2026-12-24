import { useMemo, useState } from 'react';
import { isDropConflict, unsettledConflicts, useCommit, usePanel, useThemeStyle } from './useEffectsState';
import DecisionMap, { DisplayToggle, GraphOrList, ScopeToggle } from './DecisionMap';
import EffectsList from './EffectsList';
import EffectsCanvas, { FreshnessChip, nameOf } from './EffectsCanvas';
import { checkAllowsSave, CommitBar, ConflictCard, DecisionCard, RulesSlider } from './EffectControls';
import { focusWindow, graphLinks, visibleReview } from './focusGraph';
import { foldLabel, foldNote, reachOf, stepsAway, strongest, unfold } from './folds';
import SuggestedLinkActions from './SuggestedLinkActions';
import EffectsLegend from './EffectsLegend';
import useRulesHistory from './useRulesHistory';
import { Button, EffectsHeading, EffectsUiProvider, HostSlot } from './ui';
import './effects.css';

const NONE = new Set();

/** The buttons hung under the boxes: folding again, what the server left out, what only sounds alike. */
function canvasPills({ unfolded, toggle, stubs, home, byId, effects, today, openPanel }) {
  // Layout IDs must never shadow a caller's node ID.
  const extras = [];
  function pill(label, anchor, onClick, more = {}) {
    let key = 'effects-pill-' + extras.length;
    while (byId.has(key)) key += '_';
    extras.push({ key, label, anchor, onClick, ...more });
  }
  for (const { anchor, count } of unfolded) pill('Fold ' + count + ' again', anchor, () => toggle(anchor), { open: true });
  const branchesByHop = new Map();
  for (const { hop, branchId, count } of stubs) {
    if (!branchesByHop.has(hop)) branchesByHop.set(hop, new Map());
    const branches = branchesByHop.get(hop);
    branches.set(branchId, (branches.get(branchId) || 0) + count);
  }
  for (const [hop, branches] of branchesByHop) {
    const count = Array.from(branches.values()).reduce((sum, n) => sum + n, 0);
    pill([count + ' more', stepsAway(hop)].filter(Boolean).join(', '), home, () => openPanel('overflow', hop), { stub: true });
  }
  const related = effects.possibly_related ?? effects.possiblyRelated ?? [];
  if (today && related.length) {
    pill(related.length + ' possibly related', home, () => openPanel('related'));
  }
  return { extras, branchesByHop, related };
}

function DetailDrawer({ data, effects, actions, model }) {
  const { panel, byId, today, date, opener, closePanel, setPath, choices, busy, draft,
    policyKnown, resolve, takeBack, cancel, focus, branchesByHop, related } = model;
  const selected = byId.get(panel?.id);
  const conflict = effects.conflicts.find(c => c.id === panel?.id);
  const suggestions = panel?.kind === 'link'
    ? data.edges.filter(edge => edge.id === panel.id && edge.suggested && effects.suggestedLinks !== 'suggest_only') :
    today && effects.suggestedLinks === 'suggest_only' && selected
      ? (effects.suggestions || []).filter(link => link.source === selected.id) : [];
  const selectedPath = selected && Object.hasOwn(effects.whyPaths || {}, selected.id) ? effects.whyPaths[selected.id] : null;
  const canShowPath = selectedPath?.length > 1 && selectedPath.length <= 6 &&
    selectedPath.every(id => byId.get(id)?.validFrom <= date);
  if (!panel) return null;
  return <aside className="de-aside" aria-label="Graph detail" ref={el => {
      if (el && !el.contains(document.activeElement) && document.activeElement === opener.current) el.focus();
    }} tabIndex={-1}>
      <Button variant="ghost" size="sm" className="de-close" aria-label="Close detail" onClick={closePanel}>×</Button>
      {panel.kind === 'node' && selected && <DecisionCard node={selected} data={data} effects={effects} date={date}
        choices={choices} onSelect={id => model.setPanel({ kind: 'node', id })} onWhy={canShowPath ? () => { setPath(selectedPath); closePanel(); } : null} />}
      {suggestions.length > 0 && <section className="de-detail" aria-label="Suggested links"><h3>Suggested links</h3>
        <ul>{suggestions.map(({ source, target, reason }) => <li key={JSON.stringify([source, target])}>
          {nameOf(byId.get(source))} → {nameOf(byId.get(target))}
          <p>Suggested by decision dependencies{reason && ' · ' + reason}</p>
          {today && <SuggestedLinkActions source={source} target={target} actions={actions} />}
        </li>)}</ul></section>}
      {panel.kind === 'conflict' && conflict && <ConflictCard key={panel.id} focus={focus} partner={selected || { label: nameOf() }}
        conflict={conflict} proposed={effects.phase === 'draft'} choice={conflict.resolution || choices[conflict.id]} busy={busy}
        noReplace={model.replaceBlock?.(effects, choices, conflict.id)} onTakeBack={takeBack}
        onResolve={!conflict.resolution && !isDropConflict(effects, conflict.id) && draft && policyKnown && checkAllowsSave(effects.conflict_check) && actions.onCommit ? resolve : null} onCancel={cancel} />}
      {panel.kind === 'overflow' && <section className="de-detail"><h3>{['Not shown', stepsAway(panel.id)].filter(Boolean).join(', ')}</h3>
        <ul>{Array.from(branchesByHop.get(panel.id) || [], ([id, count], i) =>
          <li key={id}><button disabled={!actions.onRefocus} onClick={() => actions.onRefocus(id)}>
            {byId.has(id) ? nameOf(byId.get(id)) : 'Rule not loaded ' + (i + 1)}{count > 1 && ' (' + count + ' more)'}</button></li>)}</ul></section>}
      {panel.kind === 'related' && <section className="de-detail"><h3>Possibly related by wording</h3>
        <ul>{related.map(n => <li key={n.id}>{n.label}</li>)}</ul></section>}
    </aside>;

}

/** Each closed fold as a card of its own beside the box it hangs on. */
function groupCards(closed, all) {
  const byId = new Map(all.nodes.map(n => [n.id, n]));
  return closed.map((fold, i) => {
    const { anchor, ids, way, suggested } = fold;
    let key = 'effects-group-' + i;
    while (byId.has(key)) key += '_';
    const names = strongest(ids.map(id => byId.get(id)), all.links).map(n => String(n.label || '').trim());
    return { key, anchor, way, count: ids.length, suggested: suggested.length, names, label: foldLabel(fold), note: foldNote(fold), of: String(byId.get(anchor).label || '').trim() };
  });
}

/** Which decisions are drawn, which stand in a group beside which box, and how far a change of the chosen one reaches. */
function useDrawing({ data, effects, date, showRetired, path, today, choices }) {
  const [open, setOpen] = useState({ focus: null, ids: NONE });
  const [fold, setFold] = useState(null);
  const base = useMemo(() => focusWindow(data, effects, date, showRetired, path), [data, effects, date, showRetired, path]);
  const all = useMemo(() => {
    const nodes = [...base.nodes, ...base.hidden];
    return { nodes, links: graphLinks(data, effects, nodes, today, path, choices) };
  }, [base, data, effects, today, path, choices]);
  const opened = open.focus === effects.focus ? open.ids : NONE;
  const drawn = useMemo(() => {
    const shown = base.nodes.map(n => n.id);
    // Where everything without a box of its own hangs: a card that is drawn, for the chosen one may not be on this date.
    const home = shown.includes(effects.focus) ? effects.focus : shown[0];
    const { drawn: ids, closed, open: unfolded } = unfold(shown, base.hidden.map(n => n.id), all.links, home, opened);
    return { home, nodes: all.nodes.filter(n => ids.has(n.id)), links: all.links.filter(l => ids.has(l.source) && ids.has(l.target)), groups: groupCards(closed, all), unfolded };
  }, [base, all, opened, effects.focus]);
  const stubs = useMemo(() => (effects.overflow || []).filter(s => s.date === date && s.count > 0), [effects, date]);
  const reach = useMemo(() => (effects.phase === 'standing' && !path.length ? reachOf(effects.focus, all.links) : null), [effects, path, all]);
  function change(id, ids) {
    setOpen({ focus: effects.focus, ids });
    setFold({ id });
  }
  function toggle(anchor) {
    const ids = new Set(opened);
    if (!ids.delete(anchor)) ids.add(anchor);
    change(anchor, ids);
  }
  const allOpen = !drawn.groups.length;
  return { ...drawn, foldable: base.hidden.length > 0, fold, reach, stubs, toggle, allOpen,
    toggleAll: () => change(effects.focus, new Set(allOpen ? [] : all.nodes.map(n => n.id))),
    hidden: all.nodes.length - drawn.nodes.length + stubs.reduce((sum, s) => sum + s.count, 0) };
}

function useEffectsModel(data, effects, actions, history) {
  const { date, retired: showRetired } = history.view;
  const [path, setPath] = useState([]);
  const panels = usePanel();
  const { setPanel, openPanel } = panels;
  const today = date === effects.today;
  const draft = today && effects.phase === 'draft';
  const policyKnown = effects.policy === 'save' || effects.policy === 'propose';
  const state = useCommit(effects, actions, draft, policyKnown, panels.panel, panels.closePanel);
  const { choices } = state;
  const byId = useMemo(() => new Map(data.nodes.map(n => [n.id, n])), [data.nodes]);
  const labels = useMemo(() => new Map(data.nodes.map(n => [n.id, n.label])), [data.nodes]);
  const drawing = useDrawing({ data, effects, date, showRetired, path, today, choices });
  const focus = byId.get(effects.focus);
  const review = today ? visibleReview(effects) : [];
  const unsettled = unsettledConflicts(effects, choices, state.dropChoices);
  const drops = (effects.drops || []).map(d => ({ ...d, label: nameOf(byId.get(d.id)) }));
  function select(value, retired, dragging) {
    history.select(value, retired, dragging);
    setPanel(null);
    setPath([]);
  }
  // One list per drawing: the canvas lays out again when it changes.
  const pills = useMemo(() => canvasPills({ ...drawing, byId, effects, today, openPanel }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [drawing.unfolded, drawing.stubs, drawing.home, byId, effects, today]);
  return { ...panels, ...state, ...pills, ...drawing,
    byId, labels, today, date, path, setPath, focus, draft, policyKnown, review, unsettled, drops, select };
}

function EffectsFrame({ model, data, effects, actions, loading, display, onDisplay }) {
  const { today, hidden, path, links, setPath, nodes, date, choices, extras, openPanel, foldable, groups, toggle, allOpen, toggleAll, reach, fold, panel } = model;
  return <div className="de-frame">
      <div className="de-frame-heading"><span>Decision neighbourhood{hidden > 0 && ` · ${hidden} more not shown`}</span>
        {foldable && <Button variant="outline" size="sm" onClick={toggleAll}>{allOpen ? 'Close all groups' : 'Open all groups'}</Button>}
        {!today && <strong>Review and conflict marks are shown for today only.</strong>}
        {today && effects.sweepWatermark && <span>Conflicts checked for changes since {effects.sweepWatermark} only.</span>}
        <DisplayToggle display={display} onDisplay={onDisplay} />
      </div>
      {!!path.length && <div className="de-banner">Why this decision · {path.length - 1} {path.length === 2 ? 'link' : 'links'}
        {links.filter(link => link.kind === 'why' && link.freshness).map(link =>
          <span key={link.source + ':' + link.target}>Step {path.indexOf(link.target) + 1} <FreshnessChip result={link.freshness} /></span>)}
        <Button variant="outline" size="sm" onClick={() => setPath([])}>Clear path</Button></div>}
      <GraphOrList display={display} canvas={<EffectsCanvas loading={loading} nodes={nodes} links={links} effects={effects} date={date} path={path} choices={choices}
        extras={extras} stacks={groups} onStack={toggle} reach={reach} fold={fold} selected={panel?.kind === 'node' ? panel.id : null} onSuggestion={link => openPanel('link', link.id)} onSelect={id => openPanel('node', id)} onConflict={id => openPanel('conflict', id)} />}
        list={<EffectsList nodes={nodes} links={links} effects={effects} date={date} choices={choices} onSelect={id => openPanel('node', id)} />} />

    <DetailDrawer model={model} data={data} effects={effects} actions={actions} />
  </div>;
}

function Sidebar({ model, effects, actions, proposal }) {
  const { today, review, openPanel, byId, error, draft, unsettled, busy, cancel, policyKnown, commit, choices,
    drops, dropChoices, replaceAnyway } = model;
  return <div className="de-sidebar">
    <HostSlot>{typeof proposal === 'function' ? proposal({ today }) : proposal}</HostSlot>
    {today && effects.phase === 'standing' && !!review.length && <section className="de-review-list"><h3>Needs review</h3>
      <ul>{review.map(r => <li key={r.id}><button onClick={() => openPanel('node', r.id)} disabled={!byId.has(r.id)}>
        {nameOf(byId.get(r.id))}</button></li>)}</ul></section>}
    {error && <p role="alert">{error}</p>}
    {draft && <CommitBar effects={effects} unsettled={unsettled} review={review} busy={busy} onCancel={cancel}
      onConflict={id => openPanel('conflict', id)} onSave={policyKnown && actions.onCommit && (() => commit(choices))}
      drops={drops} dropChoices={dropChoices} onReplaceAnyway={replaceAnyway} labels={model.labels} onSelect={id => openPanel('node', id)} />}
    <EffectsLegend />
  </div>;
}

function OneDecision({ data: initialData, effects: initialEffects, actions = {}, className = '', theme, mode, proposal, toggle, heading, display, onDisplay, replaceBlock }) {
  const { applyTheme, style } = useThemeStyle(theme, mode);
  const history = useRulesHistory(initialData, initialEffects, actions.onReadHistory, actions.onHistoryWarning);
  const { data, effects, selection } = history;
  const model = { ...useEffectsModel(data, effects, actions, history), replaceBlock };
  const { focus, nodes, panel, closePanel, today, select, setPath } = model;
  if (!focus) return <p role="status">Decision effects unavailable: the focus is missing.</p>;
  return <section ref={applyTheme} style={style} className={'de-view ' + className} aria-label="Decision effects" onKeyDown={e => {
    if (e.key === 'Escape') {
      if (panel) closePanel();
      else setPath([]);
    }
  }}>
    <header className="de-header"><EffectsHeading heading={heading}>{(today || nodes.some(n => n.id === focus.id)) && focus.label}</EffectsHeading>
      <div className="de-header-tools">{today && <FreshnessChip result={effects.freshness} />}{toggle}</div></header>
    <Sidebar model={model} effects={effects} actions={actions} proposal={proposal} />
    <EffectsFrame loading={Boolean(history.pending)} model={model} effects={effects} data={data} actions={actions}
      display={display} onDisplay={onDisplay} />
    {history.error && <p role="alert">{history.error}</p>}
    <RulesSlider first={history.first} loadingRange={history.loadingRange} today={effects.today} drawnDate={history.view.date} pending={history.pending} date={selection.date} showRetired={selection.retired}
      onDate={(date, dragging) => select(date, selection.retired, dragging)} onRetired={retired => select(selection.date, retired)} />
  </section>;
}

/** ``scope`` 'all' with a ``map`` draws every decision of the workspace (UX-EFFECTS-ALL-DECISIONS-VIEW-1); 'one' is
 *  the single-decision view. ``onScope`` adds the All decisions / One decision toggle, the way back to All. */
export default function DecisionEffects({ components, ...props }) {
  return <EffectsUiProvider components={components}><EffectsScope {...props} /></EffectsUiProvider>;
}

/** Phones (650px wide or less) start on the list, wider screens on the graph (WEB-REFINE-EFFECTS-1). */
export function defaultDisplay() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'graph';
  return window.matchMedia('(max-width: 650px)').matches ? 'list' : 'graph';
}

function EffectsScope({ scope = 'one', map, onScope, display: shown, onDisplay: setShown, ...props }) {
  // Controlled when the host passes ``display`` (it keeps the choice across a remount); else held here.
  const [own, setOwn] = useState(defaultDisplay);
  const display = shown ?? own;
  const onDisplay = setShown ?? setOwn;
  props = { ...props, display, onDisplay };
  const toggle = onScope ? <ScopeToggle scope={scope} onScope={onScope} /> : null;
  if (scope === 'all' && map) {
    const draft = props.effects && props.effects.phase !== 'standing' ? props.effects : null;
    return <DecisionMap {...props} map={map} draft={draft} onScope={onScope} toggle={toggle} />;
  }
  if (!props.effects) return <p role="status">Decision effects unavailable: no decision chosen.</p>;
  return <OneDecision {...props} toggle={toggle} />;
}
