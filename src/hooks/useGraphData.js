import { useState, useEffect, useCallback, useRef } from 'react';
import { normalizeAPIResponse } from '../core/normalize';
import { coalesceGraphData } from '../core/coalesce';
import { MEMORY_TYPE_SET } from '../core/graphColors';
import { useRefreshScheduler } from './useRefreshScheduler';

/**
 * Fetch and manage graph data via adapter.
 * Refactored: accepts adapter parameter, returns GraphNode/GraphEdge instead of Cytoscape elements.
 *
 * @param {GraphAPIAdapter} adapter
 * @param {Object} [options]
 * @param {*} [options.refreshSignal] - Any value. When it changes after mount, the graph is
 *   refetched in the background: no loading state, a failure keeps the current graph and logs a
 *   warning, and unchanged data keeps the same arrays. Hosts bump it on focus, on an interval
 *   and after their own writes so data written by another client shows up (UI-REFRESH-1).
 *   Every signal goes through the shared refresh scheduler (src/core/refreshScheduler.js,
 *   UI-REFRESH-FU-2): a signal during a fetch gives one trailing fetch when it settles, and no
 *   background fetch starts while the tab is hidden, it runs once when the tab is visible again.
 * GRAPH-REFRESH-NOT-FULL-1: the SDK answers an unchanged graph from its ETag cache with the SAME response object,
 * so a background refresh that gets the object it already processed stops there (no normalize, no coalesce, no
 * publish). A background refresh never runs the list fallback: a failure keeps the current graph. `refreshIfStale`
 * starts a background refresh only when the last successful load is older than `maxAgeMs` (the reconnect path).
 * GRAPH-REFRESH-NOT-FULL-1 (loading-cover class): `loading` means "nothing to show yet". Once a graph has been
 * published, no fetch sets it again, whoever starts it (refresh(), a stream reconnect, an `online`/visibility
 * resume, a 401 retry, `onGraphCleared`, an adapter change, the Refresh button): the new data swaps in place. Only the
 * first load of this hook, with nothing on screen, draws the cover. A failed read over a shown graph keeps it (no list
 * fallback, no error state), as a background one always did.
 * @returns {{ nodes, edges, loading, error, stats, refresh, refreshIfStale, incrementStats }}
 */
/** A reconnect within this long of the last successful load does not refetch (one host refresh tick, 30 s). */
export const GRAPH_FRESH_MS = 30000;

/** Shown on the canvas while the graph on screen came from the list fallback or a partial link read. */
export const DEGRADED_LINKS = 'Some links could not be loaded.';
export const DEGRADED_REFRESH = 'The graph could not be refreshed.';

export function useGraphData(adapter, { refreshSignal, active = true } = {}) {
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({ nodes: 0, edges: 0, types: {} });
  // BACKLOG-SCREENS-GRAPH-SILENT-FAIL-1: a message while what is drawn is a fallback or partial read (null when whole).
  const [degraded, setDegraded] = useState(null);
  // Latest-request guard: a slow earlier fetch must not overwrite a newer one.
  const seqRef = useRef(0);
  const lastDataRef = useRef(null);
  // GRAPH-REFRESH-NOT-FULL-1: the last raw full-graph response processed, and when the last load succeeded.
  const lastRawRef = useRef(null);
  const loadedAtRef = useRef(0);
  // Set by the first publish and never cleared: from then on a graph is on screen and no fetch may cover it.
  const shownRef = useRef(false);
  // The only way to start a background fetch: signals become triggers, never direct calls.
  const fetchRef = useRef(null);
  const refreshScheduler = useRefreshScheduler(() => active && fetchRef.current?.({ background: true }));

  const fetchGraph = useCallback(async (options) => {
    if (!adapter) return;
    const background = options?.background === true;
    const end = refreshScheduler.begin(); // reads the server after every signal so far
    const seq = ++seqRef.current;
    const isCurrent = () => seq === seqRef.current;
    if (!background) setError(null);
    if (!background && !shownRef.current) setLoading(true); // the cover is only for a load with nothing to show
    // Same data as last time: keep the existing arrays so the canvas merge does not re-run.
    const publish = (nextNodes, nextEdges, nextStats) => {
      shownRef.current = true;
      const key = JSON.stringify([nextNodes, nextEdges]);
      if (key === lastDataRef.current) return;
      lastDataRef.current = key;
      setNodes(nextNodes);
      setEdges(nextEdges);
      setStats(nextStats);
    };
    let rawForThisFetch = null;
    let degradedNote = null;
    try {
      let graphNodes, graphEdges;
      try {
        const graphData = await adapter.getFullGraph();
        if (background && graphData && graphData === lastRawRef.current) {
          // The SDK's 304 path: the same body as last time, already on screen. A foreground reload (a user
          // action, a cleared canvas) still runs the whole path below.
          if (isCurrent()) {
            loadedAtRef.current = Date.now();
            setError(null);
          }
          return;
        }
        rawForThisFetch = graphData;
        const normalized = normalizeAPIResponse(graphData);
        graphNodes = normalized.nodes;
        graphEdges = normalized.edges;
      } catch (fullGraphErr) {
        // Auth errors: don't bother with fallback — it'll fail too
        const status = fullGraphErr?.status;
        if (status === 401 || status === 403) throw fullGraphErr;
        // A background refresh (interval, focus, reconnect) keeps the current graph on failure: the list
        // fallback is up to 2000 items plus a bulk edge read, a fan-out only a first load that truly failed needs.
        // Same for any read over a shown graph (refresh(), Refresh button): never swap a full graph for the list.
        if (background || shownRef.current) throw fullGraphErr;
        console.warn('[useGraphData] getFullGraph failed, falling back to listMemories:', fullGraphErr?.message || fullGraphErr);
        degradedNote = DEGRADED_LINKS;
        // Fallback: use memory list + edge bulk
        const memoriesRes = await adapter.listMemories(2000);
        const rawMemories = memoriesRes?.items || memoriesRes?.memories || memoriesRes || [];
        const memories = Array.isArray(rawMemories)
          ? rawMemories.filter((m) => {
              const id = m.item_id || m.id || '';
              return !id.startsWith('version_');
            })
          : [];

        if (memories.length === 0) {
          if (isCurrent()) publish([], [], { nodes: 0, edges: 0, types: {} });
          return;
        }

        const nodeIds = memories.map((m) => m.item_id || m.id);
        const linksByNode = {};
        try {
          const edgesRes = await adapter.getEdgesBulk(nodeIds);
          for (const edge of edgesRes?.edges || []) {
            const link = { source_id: edge.source_id, target_id: edge.target_id, link_type: edge.edge_type };
            if (!linksByNode[edge.source_id]) linksByNode[edge.source_id] = [];
            linksByNode[edge.source_id].push(link);
          }
        } catch (bulkErr) {
          console.warn('[useGraphData] getEdgesBulk failed, falling back to individual getLinks:', bulkErr?.message || bulkErr);
          degradedNote = DEGRADED_LINKS;
          const results = await Promise.allSettled(
            memories.slice(0, 100).map((m) => {
              const id = m.item_id || m.id;
              return adapter.getLinks(id).then((links) => ({ id, links }));
            })
          );
          for (const result of results) {
            if (result.status === 'fulfilled') {
              const { id, links } = result.value;
              linksByNode[id] = Array.isArray(links) ? links : links?.links || [];
            }
          }
        }

        // Transform to GraphNode/GraphEdge
        graphNodes = [];
        graphEdges = [];
        const seenEdges = new Set();

        for (const item of memories) {
          const id = item.item_id || item.id;
          const type = item.memory_type || item.type || 'semantic';
          const label = item.label || item.name || item.title || item.properties?.name || item.content?.substring(0, 40) || id.substring(0, 12);
          const category = MEMORY_TYPE_SET.has(type) ? 'memory' : 'entity';
          graphNodes.push({ id, label, type, category, content: item.content || '' });

          const links = linksByNode[id] || [];
          for (const link of links) {
            const sourceId = link.source_id || link.source;
            const targetId = link.target_id || link.target;
            const edgeType = link.link_type || link.relation_type || link.type || 'RELATES_TO';
            const edgeKey = `${sourceId}->${targetId}:${edgeType}`;
            if (!seenEdges.has(edgeKey)) {
              seenEdges.add(edgeKey);
              graphEdges.push({ id: edgeKey, source: sourceId, target: targetId, label: edgeType, type: edgeType });
            }
          }
        }

        // Filter edges to only those with valid endpoints
        const nodeIdSet = new Set(graphNodes.map(n => n.id));
        graphEdges = graphEdges.filter(e => nodeIdSet.has(e.source) && nodeIdSet.has(e.target));
      }

      // Coalesce
      const { nodes: coalescedNodes, edges: coalescedEdges } = coalesceGraphData(graphNodes, graphEdges, {});

      // Calculate stats
      const typeCounts = {};
      for (const node of coalescedNodes) {
        typeCounts[node.type] = (typeCounts[node.type] || 0) + 1;
      }

      if (!isCurrent()) return; // a newer fetch owns the state
      lastRawRef.current = rawForThisFetch;
      loadedAtRef.current = Date.now();
      setError(null); // a background success also clears an earlier failed load
      setDegraded(degradedNote); // a whole read clears the notice; a fallback read sets it
      publish(coalescedNodes, coalescedEdges, { nodes: coalescedNodes.length, edges: coalescedEdges.length, types: typeCounts });
    } catch (err) {
      if (!isCurrent()) return;
      if (background || shownRef.current) {
        console.warn(background ? '[useGraphData] background refresh failed, keeping the current graph:' : '[useGraphData] refresh failed over a shown graph, keeping it:', err?.message || err);
        // A user-started read that failed over a shown graph says so (a background tick stays quiet: the next one retries).
        if (!background) setDegraded((prev) => prev || DEGRADED_REFRESH);
      } else {
        setError(err.message);
      }
    } finally {
      if (isCurrent()) setLoading(false);
      end(); // a signal that arrived meanwhile starts its one trailing fetch now (or on visible)
    }
  }, [adapter, refreshScheduler]);
  fetchRef.current = fetchGraph;

  useEffect(() => {
    fetchGraph();
    return () => { seqRef.current++; };
  }, [fetchGraph]);

  // Background refetch when the host's signal changes (not on mount: the effect above loads).
  const lastActiveRef = useRef(active);
  const lastSignalRef = useRef(refreshSignal);
  useEffect(() => {
    const returning = active && !lastActiveRef.current;
    lastActiveRef.current = active;
    if (!active || (!returning && Object.is(lastSignalRef.current, refreshSignal))) return;
    lastSignalRef.current = refreshSignal;
    refreshScheduler.trigger('signal');
  }, [active, refreshSignal, refreshScheduler]);

  const incrementStats = useCallback((addedNodes, addedEdges) => {
    const nodeArr = Array.isArray(addedNodes) ? addedNodes : [];
    const edgeNum = typeof addedEdges === 'number' ? addedEdges : 0;
    if (nodeArr.length === 0 && edgeNum === 0) return;
    setStats((prev) => {
      const types = { ...prev.types };
      for (const node of nodeArr) {
        const t = node.type || 'semantic';
        types[t] = (types[t] || 0) + 1;
      }
      return { nodes: prev.nodes + nodeArr.length, edges: prev.edges + edgeNum, types };
    });
  }, []);

  // refresh() runs the whole read path (no 304 shortcut, list fallback on failure); over a shown graph it never covers.
  const refresh = useCallback(() => fetchGraph(), [fetchGraph]);

  // Reconnect path: a background refresh only when the last successful load is older than maxAgeMs.
  const refreshIfStale = useCallback((maxAgeMs = GRAPH_FRESH_MS) => {
    const age = Date.now() - loadedAtRef.current;
    if (loadedAtRef.current && age < maxAgeMs) return false;
    refreshScheduler.trigger('stale');
    return true;
  }, [refreshScheduler]);

  return { nodes, edges, loading, error, degraded, stats, refresh, refreshIfStale, incrementStats };
}
