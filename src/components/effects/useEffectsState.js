import { useCallback, useRef, useState } from 'react';
import { effectiveTheme } from '../../internal/useCytoscape';
import { checkAllowsSave } from './EffectControls';

// Shared by the one-decision view and the all-decisions map (UX-EFFECTS-ALL-DECISIONS-VIEW-1).

export function useThemeStyle(theme, mode) {
  const applyTheme = useCallback(container => {
    if (container) container.style.colorScheme = effectiveTheme(theme, mode, container).mode;
  }, [theme, mode]);
  const palette = theme?.palette;
  const style = {
    '--de-node': palette?.node,
    '--de-edge': palette?.edge,
    '--de-label': palette?.label,
    '--de-selection': palette?.selectionBorder,
  };
  return { applyTheme, style };
}

export function usePanel() {
  const [panel, setPanel] = useState(null);
  const opener = useRef(null);
  function openPanel(kind, id) {
    opener.current = document.activeElement;
    setPanel({ kind, id });
  }
  function closePanel() {
    setPanel(null);
    opener.current?.focus();
  }
  return { panel, openPanel, closePanel, opener, setPanel };
}

// A conflict row whose rule is also in `drops` came from the drop check (BUG-EFFECTS-DROPPED-REQ-ALSO-CONFLICT-1): it is
// settled by that drop's Replace anyway (or Cancel), never by a separate conflict choice.
export function isDropConflict(effects, id) {
  return (effects.drops || []).some(d => d.id === id);
}

export function unsettledConflicts(effects, choices, dropChoices) {
  return (effects.conflicts || []).filter(c => isDropConflict(effects, c.id)
    ? !dropChoices[c.id] : !choices[c.id] && !c.resolution);
}

export function useCommit(effects, actions, draft, policyKnown, panel, closePanel) {
  const [choices, setChoices] = useState(() => Object.create(null));
  const [dropChoices, setDropChoices] = useState(() => Object.create(null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const cancel = actions.onCancel && (() => actions.onCancel(effects.focus));
  async function commit(resolutions) {
    if (!actions.onCommit || pending.current || !draft || !policyKnown || !checkAllowsSave(effects.conflict_check)) return;
    const answers = Object.create(null);
    for (const c of effects.conflicts) {
      if (isDropConflict(effects, c.id)) continue; // answered by its drop below
      const answer = c.resolution || resolutions[c.id];
      if (!answer) return;
      answers[c.id] = answer;
    }
    for (const d of effects.drops || []) {
      // A drop is settled only by Replace anyway; Cancel discards the proposal and sends nothing.
      if (!dropChoices[d.id]) return;
      answers[d.id] = { choice: 'replace' };
    }
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await actions.onCommit(effects.focus, answers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this decision.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function resolve(answer) {
    const next = Object.assign(Object.create(null), choices, { [panel.id]: answer });
    setChoices(next);
    closePanel();
  }
  function takeBack(ids) {
    const next = Object.assign(Object.create(null), choices);
    for (const id of ids) delete next[id];
    setChoices(next);
  }
  function replaceAnyway(id) {
    setDropChoices(Object.assign(Object.create(null), dropChoices, { [id]: true }));
  }
  return { choices, dropChoices, busy, error, cancel, resolve, takeBack, commit, replaceAnyway };
}

