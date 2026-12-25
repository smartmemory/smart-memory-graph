import { useCallback, useEffect, useRef } from 'react';

const MOVE_MS = 300;

/**
 * Where the view has to go so that a node is not under the details, or null when it stays.
 *
 * Only a narrow pane moves: one where the details take more than half of the canvas. Zoom stays, and so does the
 * height, except when the node is above or below the canvas, or a move of the view is already running (a search hit
 * is being centred) and is replaced by this one: then the node goes to the middle in both directions.
 *
 * @param {Object} cy
 * @param {Object} node - The selected node
 * @param {{ free: number, covered: number }} strip - Width of the canvas left of the details, and under them (px)
 * @returns {{ x: number, y: number } | null} The new pan
 */
export function panIntoFreeStrip(cy, node, { free, covered }) {
  if (free <= 0 || free >= covered || !node.length || !node.visible()) return null;
  const { x, y } = node.renderedPosition();
  const moving = cy.animated();
  if (!moving && x + node.renderedOuterWidth() / 2 <= free) return null;
  const pan = cy.pan();
  const toMiddle = moving || y < 0 || y > cy.height();
  return { x: pan.x + free / 2 - x, y: toMiddle ? pan.y + cy.height() / 2 - y : pan.y };
}

/**
 * Keeps the selected node beside the details in a narrow pane. It looks when the details open, when another node is
 * selected and when the canvas changes size, never while the user moves the graph.
 *
 * @param {Object} options
 * @param {Object} options.cytoscape - useCytoscape return value
 * @param {string|null} options.nodeId - The node the details show, null when they are closed
 * @returns {{ detailsRef: Object, bringIntoView: function(): void }} The ref for the box around the details, and the
 *   same look on demand, for the end of a move of the view
 */
export function useSelectedNodeInView({ cytoscape, nodeId }) {
  const detailsRef = useRef(null);
  const nodeIdRef = useRef(nodeId);
  nodeIdRef.current = nodeId;
  const { cy: cyRef, ready } = cytoscape;

  const bringIntoView = useCallback(() => {
    const cy = cyRef.current;
    const details = detailsRef.current;
    if (!cy || cy.destroyed() || !details || !nodeIdRef.current) return;
    const canvas = cy.container().getBoundingClientRect();
    const box = details.getBoundingClientRect();
    if (!canvas.width || !canvas.height) return;
    const pan = panIntoFreeStrip(cy, cy.getElementById(nodeIdRef.current), {
      free: box.left - canvas.left,
      covered: canvas.right - box.left,
    });
    if (!pan) return;
    cy.stop(true);
    cy.animate({ pan, duration: MOVE_MS });
  }, [cyRef]);

  useEffect(() => {
    const container = cyRef.current?.container();
    if (!ready || !nodeId || !container) return undefined;
    // The first call comes right after `observe`, once the details have their place. The observer of useCytoscape is
    // older, so its fit after a resize has run before this one looks.
    let seen = '';
    const observer = new ResizeObserver(([entry]) => {
      const { width = 0, height = 0 } = entry?.contentRect || {};
      const size = `${width}x${height}`;
      // A hidden canvas has no size; when it comes back with the size it had, the view is left as it was.
      if (!width || !height || size === seen) return;
      seen = size;
      bringIntoView();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [cyRef, ready, nodeId, bringIntoView]);

  return { detailsRef, bringIntoView };
}
