import { useRef, useEffect, useCallback, useState, useMemo } from 'react';
import cytoscape from 'cytoscape';
import cola from 'cytoscape-cola';
import coseBilkent from 'cytoscape-cose-bilkent';
import dagre from 'cytoscape-dagre';
import { getCytoscapeStyles } from './cytoscapeStyles';
import { resolveMode, readColorToken, MODE_SCRATCH_KEY } from '../core/themeColors';
import { applyGraphMerge } from './graphMerge';
import { containerHasArea } from './containerGate';
import {
  createCountRelayout,
  countRelayoutRequest,
  shouldScheduleAfterAdd,
  revealRelayoutRequest,
} from './countRelayout';
import { runCheckedLayout } from './checkedLayout';
import { ANNOTATION_PRECEDENCE, CHANNEL_LOCKED_KINDS } from '../core/graphColors';

export { containerHasArea };

export function removeIdsFromSelection(selectedIds, removedIds) {
  const removed = new Set(removedIds);
  const next = new Set();
  selectedIds.forEach((id) => {
    if (!removed.has(id)) next.add(id);
  });
  return next;
}

// Register layout extensions once
let registered = false;
if (!registered) {
  cytoscape.use(cola);
  cytoscape.use(coseBilkent);
  cytoscape.use(dagre);
  registered = true;
}

/**
 * Layout config for the streaming/unfurling phase.
 * Runs cola force simulation continuously so newly arrived nodes drift
 * to their settled position while the stream is active.
 * Called directly via cy.layout(STREAMING_LAYOUT).run() — NOT via runLayout(),
 * which uses a layoutDefaults map and firstLayoutRef that would clobber this config.
 */
export const STREAMING_LAYOUT = {
  name: 'cola',
  animate: true,
  animationDuration: 150,
  refresh: 2,
  maxSimulationTime: 1200,
  ungrabifyWhileSimulating: false,
  fit: false,
  padding: 20,
  nodeSpacing: () => 12,
  edgeLength: 110,
  randomize: false,
  avoidOverlap: true,
};

/**
 * Get the elements that should define the fit bounds: visible AND not dimmed.
 * Falls back to all visible if everything is dimmed (avoids fitting to empty set).
 */
export function getFitElements(cy) {
  const active = cy.elements(':visible').not('.dimmed');
  return active.length > 0 ? active : cy.elements(':visible');
}

/**
 * What the container ResizeObserver does for one notification. A hidden-to-visible flip
 * (area, not width alone: a container that gains height only is the same bug) re-runs the
 * layout that was deferred while hidden, or the default instant layout when none was.
 */
export function planContainerResize({ hadArea, hasArea, hasPendingLayout, nodeCount, autoFit }) {
  if (nodeCount === 0) return 'none';
  if (!hadArea && hasArea) return hasPendingLayout ? 'run-pending-layout' : 'relayout';
  if (hasArea && autoFit) return 'fit';
  return 'none';
}

/** Padding proportional to the viewport's smaller dimension (3%, clamped 12–48px). */
export function getFitPadding(cy) {
  return Math.round(Math.max(12, Math.min(48, Math.min(cy.width(), cy.height()) * 0.03)));
}

/**
 * The theme handed to the style builder: the host's `mode` prop (an explicit `theme.mode` wins),
 * plus, in light mode only, the host's `--ring` token as the selection border. No mode and no
 * theme gives `null`-equivalent dark output, identical to before.
 */
export function effectiveTheme(theme, mode, container) {
  const resolved = resolveMode(theme?.mode ?? mode);
  if (resolved !== 'light') return { ...(theme || {}), mode: resolved };
  const ring = readColorToken(container, '--ring') || undefined;
  if (!ring && !warnedNoRing) {
    warnedNoRing = true;
    console.warn('[smart-memory-graph] light mode but --ring is not defined on the graph container: the selection border falls back to #0f172a. Load the design-system tokens on the host.');
  }
  return { ...(theme || {}), mode: resolved, ring };
}
let warnedNoRing = false;
/** Test hook: the no-ring warning is once per page. */
export function _resetNoRingWarn() { warnedNoRing = false; }

/**
 * The hover state of the canvas: the node under the pointer wears its ring and what is not next to it fades.
 *
 * It ends by the node's own `mouseout`, and by the pointer leaving the canvas (a panel slides in under it, too): then
 * cytoscape emits `mouseout` for the graph and not for the node. Outside, nothing starts a hover: cytoscape goes on
 * reporting the nodes that lie under a panel, because it compares coordinates only. It also keeps the last node, so
 * coming back onto that one brings no `mouseover`; the first `mousemove` on it starts the hover again.
 */
export function bindHover(cy, { onHover, onHoverOut }) {
  let inside = true;
  let resume = false;
  const start = (evt) => {
    if (!inside) return;
    const node = evt.target;
    resume = false;
    cy.batch(() => {
      // Dim visible non-neighbors (skip already-hidden .dimmed elements)
      cy.elements(':visible').not(node.closedNeighborhood()).not('.dimmed').addClass('hover-dimmed');
      // Reveal labels on this node's connected edges
      node.connectedEdges(':visible').addClass('hover-edge-visible');
      node.addClass('hovered');
    });
    onHover?.(node.data(), evt.renderedPosition || evt.position);
  };
  const clear = () => cy.batch(() => { cy.elements().removeClass('hover-dimmed hover-edge-visible hovered'); });

  cy.on('mouseover', 'node', start);
  cy.on('mousemove', 'node', (evt) => { if (resume) start(evt); });
  cy.on('mouseout', 'node', () => { clear(); onHoverOut?.(); });
  // Bridge links carry their label ("Both mention ...") only while hovered.
  cy.on('mouseover', 'edge.bridge', (evt) => { if (inside) evt.target.addClass('hover-edge-visible'); });
  cy.on('mouseout', 'edge.bridge', (evt) => { evt.target.removeClass('hover-edge-visible'); });
  // The canvas itself is left or entered.
  cy.on('mouseover', (evt) => { if (evt.target === cy) { inside = true; resume = true; } });
  cy.on('mouseout', (evt) => {
    if (evt.target !== cy) return;
    inside = false;
    const hadNode = cy.nodes('.hovered').length > 0;
    if (hadNode || cy.edges('.hover-edge-visible').length > 0) clear();
    if (hadNode) onHoverOut?.();
  });
}

export function useCytoscape(containerRef, options = {}) {
  const { theme = null, mode = null, keepView = false } = options;
  const cyRef = useRef(null);
  const [containerReady, setContainerReady] = useState(false);
  const [cyReady, setCyReady] = useState(false);

  // Autofit: when enabled, cy.fit() runs on every container resize
  const [autoFit, setAutoFit] = useState(true);
  const autoFitRef = useRef(true);
  useEffect(() => { autoFitRef.current = autoFit; }, [autoFit]);

  // GRAPH-PKG-RELAYOUT-1: the layout the user last asked for, and the debounced re-layout that
  // runs it again when the node or edge count changes (see countRelayout.js).
  const lastLayoutNameRef = useRef(null);
  const countRelayoutRef = useRef(null);
  if (countRelayoutRef.current === null) {
    countRelayoutRef.current = createCountRelayout({
      getCy: () => cyRef.current,
      run: () => {
        const { layoutName, options } = countRelayoutRequest(lastLayoutNameRef.current, autoFitRef.current);
        runLayoutRef.current?.(layoutName, options);
      },
    });
  }

  const [selectedNodeIds, setSelectedNodeIds] = useState(new Set());
  const [selectionMode, setSelectionModeState] = useState(false);
  const selectionModeRef = useRef(false);

  // Stable ref for event callbacks
  const onNodeClickRef = useRef(null);
  const onNodeDblClickRef = useRef(null);
  const onNodeHoverRef = useRef(null);
  const onNodeHoverOutRef = useRef(null);
  const onBgClickRef = useRef(null);

  // Refs for dimming state — declared early so setElements/mergeElements/addElements can restore.
  const lastFilterArgsRef = useRef(null);
  const isolationRef = useRef(false);
  const isolatedIdsRef = useRef(null);

  const setContainerRef = useCallback((node) => {
    containerRef.current = node;
    setContainerReady(!!node);
  }, [containerRef]);

  // Initialize Cytoscape when container is available
  useEffect(() => {
    if (!containerRef.current) return;
    if (cyRef.current) return;

    const container = containerRef.current;
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    const cy = cytoscape({
      container,
      style: getCytoscapeStyles(effectiveTheme(theme, mode, container), container),
      elements: [],
      layout: { name: 'preset' },
      minZoom: 0.1,
      maxZoom: 5,
      wheelSensitivity: 0.3,
      boxSelectionEnabled: false,
      autounselectify: false,
    });

    cy.on('tap', 'node', (evt) => {
      const node = evt.target;
      if (!node.isNode() || node === cy) return;
      // In selection mode, tap toggles selection only — don't open detail panel.
      if (selectionModeRef.current) return;
      if (onNodeClickRef.current) onNodeClickRef.current(node.data());
    });
    cy.on('dbltap', 'node', (evt) => {
      const node = evt.target;
      if (node !== cy && node.isNode() && onNodeDblClickRef.current) {
        onNodeDblClickRef.current(node.data());
      }
    });
    bindHover(cy, {
      onHover: (data, pos) => onNodeHoverRef.current?.(data, pos),
      onHoverOut: () => onNodeHoverOutRef.current?.(),
    });
    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        cy.elements().unselect();
        cy.elements().removeClass('neighbor');
        onBgClickRef.current?.();
      }
    });

    // Track selected nodes for multi-select delete
    const syncSelection = () => {
      setSelectedNodeIds(new Set(cy.nodes(':selected').map((n) => n.id())));
    };
    cy.on('select unselect', 'node', syncSelection);

    let hadArea = false;
    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      const hasArea = (rect?.width || 0) > 0 && (rect?.height || 0) > 0;
      if (keepView && !hasArea) {
        hadArea = false;
        return;
      }
      cy.resize();
      const action = planContainerResize({
        hadArea,
        hasArea,
        hasPendingLayout: pendingLayoutRef.current !== null,
        nodeCount: cy.nodes().length,
        autoFit: autoFitRef.current,
      });
      if (action === 'run-pending-layout') {
        // runLayout was called while the container was hidden and deferred itself.
        const pending = pendingLayoutRef.current;
        pendingLayoutRef.current = null;
        runLayoutRef.current?.(pending.layoutName, pending.options);
      } else if (!keepView && action === 'relayout') {
        // Container went from hidden (0px) to visible — anything laid out before
        // now has degenerate positions. Re-run the layout the user chose instantly
        // (no entrance animation — that's for first load only).
        const { layoutName, options } = revealRelayoutRequest(lastLayoutNameRef.current);
        runLayoutRef.current?.(layoutName, options);
      } else if (!keepView && action === 'fit') {
        cy.fit(getFitElements(cy), getFitPadding(cy));
      }
      hadArea = hasArea;
    });
    resizeObserver.observe(container);

    cyRef.current = cy;
    setCyReady(true);

    return () => {
      resizeObserver.disconnect();
      countRelayoutRef.current.cancel();
      cy.destroy();
      cyRef.current = null;
      setCyReady(false);
    };
  }, [containerReady, containerRef, keepView]);

  // Restore filter/isolation dimming after element replacement or addition.
  // Reads from refs so it works regardless of declaration order.
  function restoreDimmingState(cy) {
    if (!cy) return;
    if (isolationRef.current && isolatedIdsRef.current) {
      const ids = isolatedIdsRef.current;
      cy.batch(() => {
        cy.nodes().forEach((n) => {
          if (!ids.has(n.id())) n.addClass('dimmed');
        });
        cy.edges().forEach((e) => {
          if (!ids.has(e.source().id()) || !ids.has(e.target().id())) {
            e.addClass('dimmed');
          }
        });
      });
    } else if (lastFilterArgsRef.current) {
      const { visibleNodeIds, visibleEdgeTypes, cascade } = lastFilterArgsRef.current;
      // Inline the filter logic — can't call applyFilter here since it may not be defined yet.
      cy.batch(() => {
        const nodesWithVisibleEdge = new Set();
        cy.edges().forEach((edge) => {
          const srcOk = visibleNodeIds.has(edge.source().id());
          const tgtOk = visibleNodeIds.has(edge.target().id());
          const edgeOk = !visibleEdgeTypes || edge.data('bridge') || visibleEdgeTypes.has(edge.data('type'));
          if (srcOk && tgtOk && edgeOk) {
            edge.removeClass('dimmed');
            nodesWithVisibleEdge.add(edge.source().id());
            nodesWithVisibleEdge.add(edge.target().id());
          } else {
            edge.addClass('dimmed');
          }
        });
        cy.nodes().forEach((node) => {
          if (!visibleNodeIds.has(node.id())) {
            node.addClass('dimmed');
          } else if (!cascade || nodesWithVisibleEdge.has(node.id())) {
            node.removeClass('dimmed');
          } else {
            node.addClass('dimmed');
          }
        });
      });
    }
  }

  const setElements = useCallback((elements) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.elements().remove();
      cy.add(elements);
      restoreDimmingState(cy);
    });
  }, []);

  /**
   * Diff-merge elements into the graph, preserving positions of existing nodes.
   * Returns { isInitial: true } when the graph was empty before (full layout needed).
   * On refresh (graph already populated), positions are restored and no layout is run.
   */
  const mergeElements = useCallback((elements) => {
    const cy = cyRef.current;
    if (!cy) return { isInitial: true };
    const result = applyGraphMerge(cy, elements, { afterMerge: restoreDimmingState });
    if (!keepView && (result.added.length || result.removed.length)) countRelayoutRef.current.schedule();
    return result;
  }, [keepView]);

  const firstLayoutRef = useRef(true);
  const runLayoutRef = useRef(null);
  // A runLayout call made while the container had no area; the ResizeObserver runs it
  // when the container is sized.
  const pendingLayoutRef = useRef(null);

  const runLayout = useCallback((layoutName = 'cose-bilkent', options = {}) => {
    const cy = cyRef.current;
    if (!cy || cy.nodes().length === 0) return;
    if (!containerHasArea(cy)) {
      pendingLayoutRef.current = { layoutName, options };
      return;
    }
    lastLayoutNameRef.current = layoutName;

    const isFirstLayout = firstLayoutRef.current;
    const shouldAnimate = !isFirstLayout;
    firstLayoutRef.current = false;

    const layoutDefaults = {
      'cose-bilkent': {
        name: 'cose-bilkent',
        quality: 'default',
        animate: shouldAnimate,
        animationDuration: 600,
        animationEasing: 'ease-in-out-sine',
        nodeDimensionsIncludeLabels: true,
        fit: true,
        padding: 30,
        idealEdgeLength: 110,
        edgeElasticity: 0.12,
        nodeRepulsion: 10000,
        nestingFactor: 0.05,
        gravity: 1.6,
        gravityRange: 2.4,
        gravityCompound: 1.0,
        gravityRangeCompound: 2.0,
        numIter: 1200,
        tile: false,
        randomize: true,
      },
      dagre: {
        name: 'dagre',
        rankDir: 'TB',
        animate: shouldAnimate,
        animationDuration: 600,
        animationEasing: 'ease-in-out-sine',
        fit: true,
        padding: 30,
        nodeSep: 50,
        rankSep: 80,
      },
      circle: {
        name: 'circle',
        animate: shouldAnimate,
        animationDuration: 600,
        animationEasing: 'ease-in-out-sine',
        fit: true,
        padding: 30,
      },
      concentric: {
        name: 'concentric',
        animate: shouldAnimate,
        animationDuration: 600,
        animationEasing: 'ease-in-out-sine',
        fit: true,
        padding: 30,
        concentric: (node) => node.degree(),
        levelWidth: () => 2,
      },
      grid: {
        name: 'grid',
        animate: shouldAnimate,
        animationDuration: 600,
        animationEasing: 'ease-in-out-sine',
        fit: true,
        padding: 30,
        condense: true,
      },
    };

    const { onComplete, ...layoutOptions } = options;
    const config = {
      ...(layoutDefaults[layoutName] || { name: layoutName }),
      ...layoutOptions,
    };

    if (isFirstLayout) {
      if (layoutOptions.fit !== false) config.fit = true;
      if (Object.prototype.hasOwnProperty.call(config, 'randomize')) {
        config.randomize = true;
      }
    }

    const fitOnStop = () => {
      if (config.fit !== false) {
        cy.resize();
        cy.fit(getFitElements(cy), getFitPadding(cy));
      }
      onComplete?.();
    };
    // A layout is done only when it moved the nodes (checkedLayout.js): one that stops before
    // its first animation frame is re-run, and a hidden document is waited out.
    const run = () => {
      countRelayoutRef.current.markLaidOut();
      // UX-GRAPH-HIDE-EXTRACTED-BY-DEFAULT-1: lay out what the filters show, so hidden nodes (the
      // extracted details, by default) leave no holes. Hidden nodes keep their last position.
      const runConfig = { ...config };
      if (!layoutOptions.eles) {
        const shown = cy.elements().not('.dimmed');
        if (shown.nodes().length > 0 && shown.length < cy.elements().length) runConfig.eles = shown;
      }
      runCheckedLayout(cy, runConfig, { onStop: fitOnStop, label: 'graph' });
    };

    if (isFirstLayout) {
      requestAnimationFrame(() => {
        cy.resize();
        if (!containerHasArea(cy)) {
          // Hidden between the call and the frame: defer, and stay "first".
          pendingLayoutRef.current = { layoutName, options };
          firstLayoutRef.current = true;
          return;
        }
        run();
      });
      return;
    }

    run();
  }, []);
  runLayoutRef.current = runLayout;

  const zoomIn = useCallback(() => {
    const cy = cyRef.current;
    if (cy) cy.zoom({ level: cy.zoom() * 1.3, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  }, []);

  const zoomOut = useCallback(() => {
    const cy = cyRef.current;
    if (cy) cy.zoom({ level: cy.zoom() / 1.3, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  }, []);

  const fitToScreen = useCallback(() => {
    const cy = cyRef.current;
    if (cy) cy.fit(getFitElements(cy), getFitPadding(cy));
  }, []);

  const applyFilter = useCallback((visibleNodeIds, visibleEdgeTypes, cascade = true) => {
    const cy = cyRef.current;
    if (!cy) return;
    lastFilterArgsRef.current = { visibleNodeIds, visibleEdgeTypes, cascade };
    cy.batch(() => {
      const nodesWithVisibleEdge = new Set();
      const targetsOfFilteredEdges = new Set();
      cy.edges().forEach((edge) => {
        const srcTypeOk = visibleNodeIds.has(edge.source().id());
        const tgtTypeOk = visibleNodeIds.has(edge.target().id());
        // A bridge link (bridgeLinks.js) is not a stored relation type: the relation filter does not apply.
        const edgeTypeOk = !visibleEdgeTypes || edge.data('bridge') || visibleEdgeTypes.has(edge.data('type'));
        if (srcTypeOk && tgtTypeOk && edgeTypeOk) {
          edge.removeClass('dimmed');
          nodesWithVisibleEdge.add(edge.source().id());
          nodesWithVisibleEdge.add(edge.target().id());
        } else {
          edge.addClass('dimmed');
          if (srcTypeOk && tgtTypeOk && !edgeTypeOk) {
            targetsOfFilteredEdges.add(edge.target().id());
          }
        }
      });

      cy.nodes().forEach((node) => {
        if (!visibleNodeIds.has(node.id())) {
          node.addClass('dimmed');
          return;
        }
        if (!cascade) {
          node.removeClass('dimmed');
          return;
        }
        const hasVisibleEdge = nodesWithVisibleEdge.has(node.id());
        if (!hasVisibleEdge) {
          node.addClass('dimmed');
        } else {
          node.removeClass('dimmed');
        }
      });
    });
  }, []);

  // Re-apply the last known filters (used after clearing isolation/highlights).
  const reapplyFilters = useCallback(() => {
    const args = lastFilterArgsRef.current;
    if (args) {
      applyFilter(args.visibleNodeIds, args.visibleEdgeTypes, args.cascade);
    }
  }, [applyFilter]);

  const applyAnnotations = useCallback((annotations) => {
    const cy = cyRef.current;
    if (!cy) return;

    cy.batch(() => {
      // 1. Clear all previous annotation classes
      cy.elements().forEach((ele) => {
        const classes = ele.classes();
        classes.forEach((cls) => {
          if (cls.startsWith('anno-')) ele.removeClass(cls);
        });
      });

      if (!annotations || !annotations.activeKinds?.length) return;

      // 2. Resolve precedence per element.
      // Channel assignment is computed per-element based on which kinds are actually
      // present on that element, not globally. A node with only 'confidence' gets
      // fill for confidence, even if diff/ontology_status are globally active.
      const precedence = annotations.precedence || ANNOTATION_PRECEDENCE;
      const availableChannels = ['fill', 'border', 'opacity'];
      const lockedKinds = CHANNEL_LOCKED_KINDS || {};

      const resolveChannels = (annoList) => {
        const assignment = {};
        // Channel-locked kinds first
        for (const anno of annoList) {
          if (lockedKinds[anno.kind]) {
            assignment[anno.kind] = lockedKinds[anno.kind];
          }
        }
        // Competing kinds by precedence (only kinds present on this element)
        const presentKinds = new Set(annoList.map((a) => a.kind));
        let chIdx = 0;
        for (const kind of precedence) {
          if (!presentKinds.has(kind)) continue;
          if (assignment[kind]) continue;
          if (chIdx < availableChannels.length) {
            assignment[kind] = availableChannels[chIdx++];
          }
        }
        return assignment;
      };

      // 3. Apply channel-scoped classes
      const applyToElement = (eleId, annoList) => {
        const ele = cy.getElementById(eleId);
        if (!ele.length) return;
        const assignment = resolveChannels(annoList);
        for (const anno of annoList) {
          const channel = assignment[anno.kind];
          if (!channel) continue;
          ele.addClass(`anno-${channel}-${anno.kind}-${anno.value}`);
        }
      };

      if (annotations.nodes) {
        for (const [nodeId, annoList] of Object.entries(annotations.nodes)) {
          applyToElement(nodeId, annoList);
        }
      }
      if (annotations.edges) {
        for (const [edgeId, annoList] of Object.entries(annotations.edges)) {
          applyToElement(edgeId, annoList);
        }
      }
    });
  }, []);

  const clearAnnotations = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.elements().forEach((ele) => {
        const classes = ele.classes();
        classes.forEach((cls) => {
          if (cls.startsWith('anno-')) ele.removeClass(cls);
        });
      });
    });
  }, []);

  const clearHighlights = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.elements().removeClass('highlighted dimmed neighbor');
    });
    // Restore the correct dimming layer: isolation if active, else filters.
    if (isolationRef.current && isolatedIdsRef.current) {
      const ids = isolatedIdsRef.current;
      cy.batch(() => {
        cy.nodes().forEach((n) => {
          if (!ids.has(n.id())) n.addClass('dimmed');
        });
        cy.edges().forEach((e) => {
          if (!ids.has(e.source().id()) || !ids.has(e.target().id())) {
            e.addClass('dimmed');
          }
        });
      });
    } else {
      reapplyFilters();
    }
  }, [reapplyFilters]);

  const highlightElements = useCallback((nodeIds, edgeIds = []) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.elements().removeClass('highlighted');
      nodeIds.forEach((id) => {
        const node = cy.getElementById(id);
        if (node.length) node.addClass('highlighted');
      });
      edgeIds.forEach((id) => {
        const edge = cy.getElementById(id);
        if (edge.length) edge.addClass('highlighted');
      });
    });
  }, []);

  const addElements = useCallback((newElements, addOptions) => {
    const cy = cyRef.current;
    if (!cy) return 0;
    let addedCount = 0;
    cy.batch(() => {
      for (const el of newElements) {
        const id = el.data?.id;
        if (id && !cy.getElementById(id).length) {
          cy.add(el);
          addedCount++;
        }
      }
      if (addedCount > 0) restoreDimmingState(cy);
    });
    if (shouldScheduleAfterAdd(addedCount, addOptions)) countRelayoutRef.current.schedule();
    return addedCount;
  }, []);

  const selectNode = useCallback((nodeId) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.elements().removeClass('neighbor');
      const node = cy.getElementById(nodeId);
      if (node.length) {
        node.select();
        // Neighbours by real edges only: a bridge link is a display summary (fix r1, M3).
        node.connectedEdges().not('.bridge').connectedNodes().not(node).addClass('neighbor');
      }
    });
  }, []);

  // UX-GRAPH-HIDE-EXTRACTED-BY-DEFAULT-1: replace the drawn bridge links with `elements`
  // (bridgeToCyElement shapes). Diffed by id; a bridge whose end is not in the graph is skipped.
  const setBridgeLinks = useCallback((elements) => {
    const cy = cyRef.current;
    if (!cy) return;
    const wanted = new Map((elements || []).map((el) => [el.data.id, el]));
    cy.batch(() => {
      cy.edges('.bridge').forEach((e) => {
        const def = wanted.get(e.id());
        if (!def) e.remove();
        else {
          e.data(def.data);
          wanted.delete(e.id());
        }
      });
      for (const def of wanted.values()) {
        if (!cy.getElementById(def.data.source).length || !cy.getElementById(def.data.target).length) continue;
        const existing = cy.getElementById(def.data.id);
        if (existing.length) existing.remove();
        cy.add(def);
      }
    });
  }, []);

  const getConnectedEdges = useCallback((nodeId) => {
    const cy = cyRef.current;
    if (!cy) return [];
    const node = cy.getElementById(nodeId);
    if (!node.length) return [];
    return node.connectedEdges().not('.bridge').map((e) => {
      const data = e.data();
      // Enrich with the other node's label so DetailPanel can show names, not UUIDs
      const otherId = data.source === nodeId ? data.target : data.source;
      const otherNode = cy.getElementById(otherId);
      return { ...data, _otherLabel: otherNode.length ? otherNode.data('label') : null };
    });
  }, []);

  const LOD_THRESHOLD = 500;

  const removeClustering = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.nodes().forEach((n) => n.move({ parent: null }));
      cy.nodes('.lod-cluster').remove();
    });
  }, []);

  const applyClustering = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const visibleNodes = cy.nodes(':visible').not(':parent');
    if (visibleNodes.length <= LOD_THRESHOLD) {
      removeClustering();
      return;
    }

    const groups = {};
    visibleNodes.forEach((node) => {
      const type = node.data('type') || 'unknown';
      if (!groups[type]) groups[type] = [];
      groups[type].push(node);
    });

    cy.batch(() => {
      cy.nodes().forEach((n) => {
        if (n.parent().hasClass('lod-cluster')) {
          n.move({ parent: null });
        }
      });
      cy.nodes('.lod-cluster').remove();

      for (const [type, nodes] of Object.entries(groups)) {
        if (nodes.length < 5) continue;

        const clusterId = `__cluster_${type}`;
        cy.add({
          group: 'nodes',
          data: {
            id: clusterId,
            label: `${type} (${nodes.length})`,
            type,
            category: 'cluster',
          },
          classes: 'lod-cluster',
        });

        for (const node of nodes) {
          node.move({ parent: clusterId });
        }
      }
    });
  }, [removeClustering]);

  const setOnNodeClick = useCallback((fn) => { onNodeClickRef.current = fn; }, []);
  const setOnNodeDblClick = useCallback((fn) => { onNodeDblClickRef.current = fn; }, []);
  const setOnNodeHover = useCallback((fn) => { onNodeHoverRef.current = fn; }, []);
  const setOnNodeHoverOut = useCallback((fn) => { onNodeHoverOutRef.current = fn; }, []);
  const setOnBgClick = useCallback((fn) => { onBgClickRef.current = fn; }, []);

  // Toggle pan/select mode. In select mode: box selection enabled, nodes non-grabbable,
  // tap opens box-select instead of detail panel.
  const setSelectionMode = useCallback((enabled) => {
    selectionModeRef.current = enabled;
    setSelectionModeState(enabled);
    const cy = cyRef.current;
    if (!cy) return;
    cy.boxSelectionEnabled(enabled);
    cy.userPanningEnabled(!enabled);
    if (enabled) {
      cy.nodes().ungrabify();
    } else {
      cy.nodes().grabify();
      // Exit selection mode: clear selection, move mode, and isolation
      cy.elements().unselect();
      setSelectedNodeIds(new Set());
      if (moveModeRef.current) {
        moveModeRef.current = false;
        setMoveModeState(false);
      }
      if (isolationRef.current) {
        cy.elements().removeClass('dimmed');
        isolationRef.current = false;
        isolatedIdsRef.current = null;
        setIsolated(false);
        reapplyFilters();
      }
    }
  }, [reapplyFilters]);

  // Select all visible (non-dimmed) nodes
  const selectAll = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().not('.dimmed').select();
  }, []);

  // --- Multi-select actions ---

  // Isolate: dim everything except selected nodes + their connecting edges.
  const [isolated, setIsolated] = useState(false);

  const isolateSelected = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const selected = cy.nodes(':selected');
    if (selected.length === 0) return;

    const selectedIds = new Set(selected.map((n) => n.id()));
    cy.batch(() => {
      // Dim all non-selected nodes
      cy.nodes().forEach((n) => {
        if (!selectedIds.has(n.id())) n.addClass('dimmed');
        else n.removeClass('dimmed');
      });
      // Show edges where both endpoints are selected, dim the rest
      cy.edges().forEach((e) => {
        if (selectedIds.has(e.source().id()) && selectedIds.has(e.target().id())) {
          e.removeClass('dimmed');
        } else {
          e.addClass('dimmed');
        }
      });
    });
    isolationRef.current = true;
    isolatedIdsRef.current = selectedIds;
    setIsolated(true);
    // Fit to the isolated subgraph
    cy.fit(selected, getFitPadding(cy));
  }, []);

  const clearIsolation = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.elements().removeClass('dimmed');
    });
    isolationRef.current = false;
    isolatedIdsRef.current = null;
    setIsolated(false);
    reapplyFilters();
    cy.fit(getFitElements(cy), getFitPadding(cy));
  }, [reapplyFilters]);

  // Move mode: make selected nodes grabbable so they can be dragged as a group.
  // Cytoscape natively moves all :selected nodes when you drag one of them.
  const [moveMode, setMoveModeState] = useState(false);
  const moveModeRef = useRef(false);

  const setMoveMode = useCallback((enabled) => {
    moveModeRef.current = enabled;
    setMoveModeState(enabled);
    const cy = cyRef.current;
    if (!cy) return;
    if (enabled) {
      // Only grabify selected nodes — unselected stay locked
      cy.nodes(':selected').grabify();
      // Disable box selection so drag = move, not select-more
      cy.boxSelectionEnabled(false);
      cy.userPanningEnabled(false);
    } else {
      cy.nodes().ungrabify();
      // Restore selection-mode settings if still in selection mode
      if (selectionModeRef.current) {
        cy.boxSelectionEnabled(true);
        cy.userPanningEnabled(false);
      } else {
        cy.boxSelectionEnabled(false);
        cy.userPanningEnabled(true);
        cy.nodes().grabify();
      }
    }
  }, []);

  // Remove a set of nodes (and their edges) from the graph. Called after backend delete.
  const removeNodes = useCallback((ids) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      ids.forEach((id) => {
        const el = cy.getElementById(id);
        if (el.length) cy.remove(el.closedNeighborhood().filter((e) => e.isEdge()).union(el));
      });
    });
    setSelectedNodeIds((current) => {
      const next = removeIdsFromSelection(current, ids);
      // Bail out (return the same reference) when none of the removed ids
      // were actually selected, so unrelated streamed removals don't churn
      // consumer re-renders.
      return next.size === current.size ? current : next;
    });
  }, []);

  // Re-apply cytoscape styles when the consumer-supplied theme changes.
  // The init effect only runs once (cyRef guard), so without this hook
  // a runtime theme switch (e.g. Obsidian light/dark toggle) would not
  // propagate to the canvas.
  // `mode` (the host's resolved light/dark, UI-LIGHT-MODE-1) rides the same path: styles are
  // rebuilt and applied in place, so a mode change never re-runs a layout or moves a node.
  const themeKey = JSON.stringify([theme || null, mode || null]);
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || !cyReady) return;
    const container = containerRef.current;
    const apply = () => {
      const eff = effectiveTheme(theme, mode, container);
      cy.scratch(MODE_SCRATCH_KEY, resolveMode(eff.mode));
      cy.style().fromJson(getCytoscapeStyles(eff, container)).update();
      return eff.ring;
    };
    const ring = apply();
    // The host flips its `.light`/`.dark` class and passes the new mode in the same commit, so the
    // `--ring` read above can still see the old class. One frame later it cannot: re-apply if the
    // token moved. Cheap, and skipped for dark (ring is a light-mode input only).
    if (ring === undefined || typeof requestAnimationFrame !== 'function') return undefined;
    const raf = requestAnimationFrame(() => {
      if (cyRef.current !== cy || cy.destroyed()) return;
      if (effectiveTheme(theme, mode, container).ring !== ring) apply();
    });
    return () => { if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf); };
  }, [themeKey, cyReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Memoize the return object so that only reactive state changes (ready, autoFit,
  // selectedNodeIds, selectionMode, isolated, moveMode) produce a new identity.
  // Without this, every render creates a new object and downstream effects that
  // depend on `cytoscape` (filters, clustering, annotations) re-fire spuriously.
  return useMemo(() => ({
    cy: cyRef,
    ready: cyReady,
    setContainerRef,
    setElements,
    mergeElements,
    addElements,
    runLayout,
    zoomIn,
    zoomOut,
    fitToScreen,
    applyFilter,
    applyAnnotations,
    clearAnnotations,
    clearHighlights,
    highlightElements,
    selectNode,
    getConnectedEdges,
    setBridgeLinks,
    applyClustering,
    removeClustering,
    setOnNodeClick,
    setOnNodeDblClick,
    setOnNodeHover,
    setOnNodeHoverOut,
    setOnBgClick,
    autoFit,
    setAutoFit,
    selectedNodeIds,
    removeNodes,
    selectAll,
    selectionMode,
    setSelectionMode,
    isolateSelected,
    clearIsolation,
    isolated,
    moveMode,
    setMoveMode,
  }), [cyReady, autoFit, selectedNodeIds, selectionMode, isolated, moveMode]);
}
