import { useState, useCallback, useMemo, useRef } from 'react';

// Type-filter state per family (UI-REFRESH-1). `null` shows every type. `{ hidden }` shows every
// type except the ones the user turned off, so a type that first appears after a toggle (a
// refresh brings the first decision node) is visible. `{ only }` is set by "deselect all" and
// shows only what the user picks afterwards, so a later type stays hidden there.
// The old shape snapshotted "the active types" at the first toggle, which silently hid every
// type that arrived later.
function resolveActiveTypes(state, available) {
  if (state === null) return new Set(available);
  if (state.only) return new Set(available.filter((type) => state.only.has(type)));
  return new Set(available.filter((t) => !state.hidden.has(t)));
}

// Would `type` be on under `state`, whether or not it is in the available list yet? A type a fetch has
// just brought in is in no `available` list until the next render, but the user's choice already
// decides it (all on / only these / all but these).
export function isTypeActive(state, type) {
  return resolveActiveTypes(state, [type]).has(type);
}

// Switch types ON without touching any other choice: `null` (all on) stays, `{ hidden }` drops them,
// `{ only }` gains them.
function enableTypesState(state, types) {
  if (state === null || types.length === 0) return state;
  const key = state.only ? 'only' : 'hidden';
  const next = new Set(state[key]);
  for (const type of types) {
    if (state.only) next.add(type);
    else next.delete(type);
  }
  return { [key]: next };
}

function toggleTypeState(state, type) {
  if (state === null) return { hidden: new Set([type]) };
  const key = state.only ? 'only' : 'hidden';
  const next = new Set(state[key]);
  if (next.has(type)) next.delete(type);
  else next.add(type);
  return { [key]: next };
}

// Legacy explicit-set shape: an iterable of exactly the active types, or null for all.
function fromActiveSet(active) {
  return active == null ? null : { only: new Set(active) };
}

// UI-GRAPH-FILTER-PERSIST-1: the left bar's type choices survive a refresh. One localStorage key per
// workspace, `{ v: 1, memory, entity, relation }`; a family is absent (all), `{ hidden: [...] }`
// (all except these) or `{ none: true }` (nothing). Saving the unchecked set means a type that
// first appears after the save shows checked. A specific-set choice (the in-memory `{ only }`
// shape) is saved as "these are off" for the same reason; only "none" stays closed to newcomers.
const FILTER_STORAGE_VERSION = 1;
const FAMILIES = ['memory', 'entity', 'relation'];

export function filterStorageKey(persistKey) {
  return `graph:filters:${persistKey || 'default'}`;
}

function warnFilters(msg, err) {
  console.warn(`[graph] filter persistence: ${msg}; using defaults`, err || '');
}

function parseFamily(v) {
  if (v == null) return null;
  if (v.none === true) return { only: new Set() };
  if (Array.isArray(v.hidden) && v.hidden.every((t) => typeof t === 'string')) return { hidden: new Set(v.hidden) };
  throw new Error('bad family shape');
}

export function loadFilterStates(persistKey) {
  const defaults = { memory: null, entity: null, relation: null };
  let raw;
  try {
    raw = localStorage.getItem(filterStorageKey(persistKey));
  } catch (err) {
    warnFilters('storage unavailable for read', err);
    return defaults;
  }
  if (raw == null) return defaults;
  try {
    const obj = JSON.parse(raw);
    if (!obj || obj.v !== FILTER_STORAGE_VERSION) throw new Error(`unsupported version ${obj && obj.v}`);
    return { memory: parseFamily(obj.memory), entity: parseFamily(obj.entity), relation: parseFamily(obj.relation) };
  } catch (err) {
    warnFilters('saved value is corrupt', err);
    return defaults;
  }
}

function serializeFamily(state, available) {
  if (state === null) return undefined;
  if (!state.only) return { hidden: Array.from(state.hidden).sort() };
  if (state.only.size === 0) return { none: true };
  return { hidden: available.filter((t) => !state.only.has(t)).sort() };
}

// UX-GRAPH-HIDE-EXTRACTED-BY-DEFAULT-1: extracted details (entity nodes) are hidden until the user
// switches them on. The switch is one browser-wide choice (`graph:showExtracted`, '1' or '0'), so it
// holds across workspaces, a page return and a reload. Absent = the host's default (`hidden` unless
// the host passes `extractedDefault: 'shown'`). The per-workspace entity type picks above still
// decide WHICH entity types show while the switch is on.
export const SHOW_EXTRACTED_KEY = 'graph:showExtracted';

export function loadShowExtracted(extractedDefault = 'hidden') {
  const fallback = extractedDefault === 'shown';
  let raw;
  try {
    raw = localStorage.getItem(SHOW_EXTRACTED_KEY);
  } catch (err) {
    warnFilters('storage unavailable for show-extracted read', err);
    return fallback;
  }
  if (raw === '1') return true;
  if (raw === '0') return false;
  if (raw != null) warnFilters(`show-extracted value ${JSON.stringify(raw)} is not '1' or '0'`);
  return fallback;
}

function saveShowExtracted(on) {
  try { localStorage.setItem(SHOW_EXTRACTED_KEY, on ? '1' : '0'); }
  catch (err) { warnFilters('storage unavailable for show-extracted write', err); }
}

function saveFilterStates(persistKey, states, available) {
  const body = { v: FILTER_STORAGE_VERSION };
  let any = false;
  for (const f of FAMILIES) {
    const ser = serializeFamily(states[f], available[f]);
    if (ser !== undefined) { body[f] = ser; any = true; }
  }
  try {
    const key = filterStorageKey(persistKey);
    if (any) localStorage.setItem(key, JSON.stringify(body));
    else localStorage.removeItem(key);
  } catch (err) {
    warnFilters('storage unavailable for write', err);
  }
}

/**
 * Filter state for graph nodes and edges.
 * Refactored: operates on GraphNode[] instead of Cytoscape elements.
 *
 * @param {GraphNode[]} nodes - Array of graph nodes
 * @param {GraphEdge[]} edges - Array of graph edges
 * @param {string} [persistKey] - Scope for the saved type choices (the workspace id); omitted = one default key
 * @param {{ extractedDefault?: 'hidden'|'shown' }} [options] - extracted details before the user picks
 */
export function useGraphFilters(nodes, edges, persistKey, options = {}) {
  const { extractedDefault = 'hidden' } = options;
  const [initial] = useState(() => loadFilterStates(persistKey));
  const [showExtracted, setShowExtractedRaw] = useState(() => loadShowExtracted(extractedDefault));
  // Nodes shown on purpose while extracted details are hidden: search hits ('search', replaced on
  // every search) and nodes the user opened or a path ran through ('pick', kept until reload).
  const [revealed, setRevealed] = useState(() => ({ search: new Set(), pick: new Set() }));
  const [memoryTypeState, setMemoryTypeStateRaw] = useState(initial.memory);
  const [entityTypeState, setEntityTypeStateRaw] = useState(initial.entity);
  const [relationTypeState, setRelationTypeStateRaw] = useState(initial.relation);
  const [loadedKey, setLoadedKey] = useState(persistKey);
  if (loadedKey !== persistKey) {
    // Workspace switched in a mounted explorer: load that workspace's saved choice.
    const next = loadFilterStates(persistKey);
    setLoadedKey(persistKey);
    setMemoryTypeStateRaw(next.memory);
    setEntityTypeStateRaw(next.entity);
    setRelationTypeStateRaw(next.relation);
  }
  const stateRef = useRef({});
  const showExtractedRef = useRef(showExtracted);
  showExtractedRef.current = showExtracted;
  const availableRef = useRef({ memory: [], entity: [], relation: [] });
  const keyRef = useRef(persistKey);
  keyRef.current = persistKey;
  stateRef.current = { memory: memoryTypeState, entity: entityTypeState, relation: relationTypeState };
  const rawSetters = { memory: setMemoryTypeStateRaw, entity: setEntityTypeStateRaw, relation: setRelationTypeStateRaw };
  // Every user change goes through here: compute the next state, set it, save it.
  const applyFamily = useCallback((family, fn) => {
    const next = fn(stateRef.current[family]);
    stateRef.current = { ...stateRef.current, [family]: next };
    rawSetters[family](next);
    saveFilterStates(keyRef.current, stateRef.current, availableRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setMemoryTypeState = useCallback((fn) => applyFamily('memory', fn), [applyFamily]);
  const setEntityTypeState = useCallback((fn) => applyFamily('entity', fn), [applyFamily]);
  const setRelationTypeState = useCallback((fn) => applyFamily('relation', fn), [applyFamily]);

  // Streamed types/nodes (not in the initial arrays)
  const [streamedTypes, setStreamedTypes] = useState({ memory: new Set(), entity: new Set(), relation: new Set() });
  const [streamedNodeMap, setStreamedNodeMap] = useState(new Map());
  // Streamed links by `source->target:type`, so the filter counts include them once (L1).
  const [streamedEdgeMap, setStreamedEdgeMap] = useState(new Map());
  const [cascadeEdgeFilter, setCascadeEdgeFilter] = useState(() => {
    try {
      const stored = localStorage.getItem('graph:cascadeEdgeFilter');
      return stored !== null ? stored === 'true' : false;
    } catch (err) {
      warnFilters('storage unavailable for cascade-edge read', err);
      return false;
    }
  });

  // Register types from streaming elements (accepts GraphNode | GraphEdge)
  const registerStreamedElements = useCallback((els) => {
    if (!els || els.length === 0) return;

    setStreamedTypes((prev) => {
      let changed = false;
      const memory = new Set(prev.memory);
      const entity = new Set(prev.entity);
      const relation = new Set(prev.relation);
      for (const el of els) {
        if ('source' in el) {
          // Edge
          if (!relation.has(el.type)) { relation.add(el.type); changed = true; }
        } else {
          // Node
          if (el.category === 'memory' && !memory.has(el.type)) { memory.add(el.type); changed = true; }
          else if (el.category === 'entity' && !entity.has(el.type)) { entity.add(el.type); changed = true; }
        }
      }
      return changed ? { memory, entity, relation } : prev;
    });

    setStreamedNodeMap((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const el of els) {
        if (!('source' in el) && !next.has(el.id)) {
          next.set(el.id, { type: el.type, category: el.category });
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    setStreamedEdgeMap((prev) => {
      const fresh = els.filter((el) => 'source' in el && !prev.has(`${el.source}->${el.target}:${el.type}`));
      if (!fresh.length) return prev;
      const next = new Map(prev);
      for (const el of fresh) next.set(`${el.source}->${el.target}:${el.type}`, el.type);
      return next;
    });
  }, []);

  // Extract available types from data + streaming
  const availableTypes = useMemo(() => {
    const memoryTypes = new Set(streamedTypes.memory);
    const entityTypes = new Set(streamedTypes.entity);
    const relationTypes = new Set(streamedTypes.relation);

    for (const node of (nodes || [])) {
      if (node.category === 'memory') memoryTypes.add(node.type);
      else if (node.category === 'entity') entityTypes.add(node.type);
    }
    for (const edge of (edges || [])) {
      relationTypes.add(edge.type);
    }

    return {
      memoryTypes: Array.from(memoryTypes).sort(),
      entityTypes: Array.from(entityTypes).sort(),
      relationTypes: Array.from(relationTypes).sort(),
    };
  }, [nodes, edges, streamedTypes]);
  availableRef.current = { memory: availableTypes.memoryTypes, entity: availableTypes.entityTypes, relation: availableTypes.relationTypes };

  const activeMemorySet = useMemo(
    () => resolveActiveTypes(memoryTypeState, availableTypes.memoryTypes),
    [memoryTypeState, availableTypes.memoryTypes],
  );

  const activeEntitySet = useMemo(
    () => (showExtracted ? resolveActiveTypes(entityTypeState, availableTypes.entityTypes) : new Set()),
    [showExtracted, entityTypeState, availableTypes.entityTypes],
  );

  const activeEdgeTypes = useMemo(
    () => resolveActiveTypes(relationTypeState, availableTypes.relationTypes),
    [relationTypeState, availableTypes.relationTypes],
  );

  // Node IDs the type filters and the kept reveals (picks) show, API and streamed nodes alike.
  const shownWithoutSearch = useMemo(() => {
    const ids = new Set();

    for (const node of (nodes || [])) {
      if (node.category === 'memory' && activeMemorySet.has(node.type)) {
        ids.add(node.id);
      } else if (node.category === 'entity' && activeEntitySet.has(node.type)) {
        ids.add(node.id);
      }
    }

    for (const [nodeId, { type, category }] of streamedNodeMap) {
      if (category === 'memory' && activeMemorySet.has(type)) {
        ids.add(nodeId);
      } else if (category === 'entity' && activeEntitySet.has(type)) {
        ids.add(nodeId);
      }
    }

    for (const id of revealed.pick) ids.add(id);

    return ids;
  }, [nodes, activeMemorySet, activeEntitySet, streamedNodeMap, revealed.pick]);

  // What the filters and picks show, plus the CURRENT search's reveals. A search reveal is decided
  // against shownWithoutSearch, never against this set, so a hit stays shown while it matches.
  const visibleNodeIds = useMemo(() => {
    if (revealed.search.size === 0) return shownWithoutSearch;
    const ids = new Set(shownWithoutSearch);
    for (const id of revealed.search) ids.add(id);
    return ids;
  }, [shownWithoutSearch, revealed.search]);

  // Loaded entity nodes the filters keep off the canvas (for the "N hidden" count and the bridges).
  const extractedHiddenCount = useMemo(() => {
    let n = 0;
    const seen = new Set();
    for (const node of (nodes || [])) {
      seen.add(node.id);
      if (node.category === 'entity' && !visibleNodeIds.has(node.id)) n += 1;
    }
    for (const [id, { category }] of streamedNodeMap) {
      if (!seen.has(id) && category === 'entity' && !visibleNodeIds.has(id)) n += 1;
    }
    return n;
  }, [nodes, streamedNodeMap, visibleNodeIds]);

  const setShowExtracted = useCallback((on) => {
    setShowExtractedRaw(!!on);
    saveShowExtracted(!!on);
    if (!on) setRevealed({ search: new Set(), pick: new Set() });
  }, []);

  // channel 'search' replaces the last search's reveals with the current matches; 'pick' adds and
  // stays. Callers pass every match the filters alone would hide (hiddenWithoutSearch), including
  // one an earlier search already revealed.
  const revealNodes = useCallback((channel, ids) => {
    setRevealed((prev) => {
      const list = (ids || []).filter(Boolean);
      if (channel === 'search') {
        if (list.length === prev.search.size && list.every((id) => prev.search.has(id))) return prev;
        return { ...prev, search: new Set(list) };
      }
      if (list.every((id) => prev.pick.has(id))) return prev;
      return { ...prev, pick: new Set([...prev.pick, ...list]) };
    });
  }, []);

  const toggleMemoryType = useCallback((type) => setMemoryTypeState((prev) => toggleTypeState(prev, type)), []);
  // With extracted details off every entity box reads unchecked; ticking one switches details on
  // with only that type, so the click does what it shows.
  const toggleEntityType = useCallback((type) => {
    if (!showExtractedRef.current) {
      setShowExtracted(true);
      setEntityTypeState(() => ({ only: new Set([type]) }));
      return;
    }
    setEntityTypeState((prev) => toggleTypeState(prev, type));
  }, [setShowExtracted]);
  const toggleRelationType = useCallback((type) => setRelationTypeState((prev) => toggleTypeState(prev, type)), []);

  // Expand Neighbors: what a fetch brought in must be visible. Register it (so it counts as a
  // known node) and switch its types on; every other choice the user made stays as it was.
  const revealTypes = useCallback((els) => {
    const typesOf = (pick) => [...new Set(els.filter(pick).map((el) => el.type))];
    registerStreamedElements(els);
    setMemoryTypeState((prev) => enableTypesState(prev, typesOf((el) => !('source' in el) && el.category === 'memory')));
    const entityEls = els.filter((el) => !('source' in el) && el.category === 'entity');
    // Extracted details off: show just what the fetch brought, without switching every entity on.
    if (showExtractedRef.current) setEntityTypeState((prev) => enableTypesState(prev, [...new Set(entityEls.map((el) => el.type))]));
    else revealNodes('pick', entityEls.map((el) => el.id));
    setRelationTypeState((prev) => enableTypesState(prev, typesOf((el) => 'source' in el)));
  }, [registerStreamedElements, revealNodes]);

  const selectAllMemoryTypes = useCallback(() => setMemoryTypeState(() => null), []);
  const deselectAllMemoryTypes = useCallback(() => setMemoryTypeState(() => ({ only: new Set() })), []);
  // Entity "All" is the same as switching extracted details on with every type; "None" switches them off.
  const selectAllEntityTypes = useCallback(() => { setEntityTypeState(() => null); setShowExtracted(true); }, [setShowExtracted]);
  const deselectAllEntityTypes = useCallback(() => setShowExtracted(false), [setShowExtracted]);
  const selectAllRelationTypes = useCallback(() => setRelationTypeState(() => null), []);
  const deselectAllRelationTypes = useCallback(() => setRelationTypeState(() => ({ only: new Set() })), []);
  // Legacy setter: a Set of active relation types (exactly those), or null for all.
  const setActiveRelationTypes = useCallback((active) => setRelationTypeState(() => fromActiveSet(active)), []);

  const restoreTypes = useCallback((types) => {
    // A shared link that shows entity types shows them here too, for this visit only (not saved).
    if (types != null && [...types].some((t) => availableRef.current.entity.includes(t))) setShowExtractedRaw(true);
    setMemoryTypeState(() => fromActiveSet(types));
    setEntityTypeState(() => fromActiveSet(types));
    setRelationTypeState(() => null);
  }, []);

  return {
    showExtracted,
    setShowExtracted,
    extractedHiddenCount,
    revealNodes,
    shownWithoutSearch,
    restoreTypes,
    activeMemoryTypes: activeMemorySet,
    activeEntityTypes: activeEntitySet,
    activeRelationTypes: relationTypeState === null ? null : activeEdgeTypes,
    activeEdgeTypes,
    isRelationTypeActive: (type) => isTypeActive(relationTypeState, type),
    availableTypes,
    visibleNodeIds,
    toggleMemoryType,
    toggleEntityType,
    toggleRelationType,
    setActiveRelationTypes,
    selectAllMemoryTypes,
    deselectAllMemoryTypes,
    selectAllEntityTypes,
    deselectAllEntityTypes,
    selectAllRelationTypes,
    deselectAllRelationTypes,
    registerStreamedElements,
    streamedNodeMap,
    streamedEdgeMap,
    revealTypes,
    cascadeEdgeFilter,
    toggleCascadeEdgeFilter: () =>
      setCascadeEdgeFilter((prev) => {
        const next = !prev;
        try { localStorage.setItem('graph:cascadeEdgeFilter', String(next)); }
        catch (err) { warnFilters('storage unavailable for cascade-edge write', err); }
        return next;
      }),
  };
}
