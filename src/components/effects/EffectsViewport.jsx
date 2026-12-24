// =============================================================================
// The window onto the drawing (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1)
// =============================================================================
// It opens at a size that can be read, with the chosen decision and its first neighbours in view, and says on which
// side there is more. Fit shows everything. The view is a scale and the point of the drawing at the canvas centre.

import { Button } from './ui';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

const READABLE = 1;
const LARGEST = 4;
const MARGIN = 14;
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const edges = b => ({ left: b.x - b.width / 2, top: b.y - b.height / 2, right: b.x + b.width / 2, bottom: b.y + b.height / 2 + (b.foot || 0) });

// =============================================================================
// 1. Views
// =============================================================================

function fitView(graph, size, maxFit) {
  const { width, height } = graph.graph();
  return { scale: Math.min(size.width / width, size.height / height, maxFit), x: width / 2, y: height / 2 };
}

/** Centre for one axis: all of it when it fits, else what must be seen, never past the end of the drawing. */
function centre(whole, seen, [from, to], main) {
  if (whole <= seen) return whole / 2;
  const middle = to - from <= seen ? (from + to) / 2 : main;
  return clamp(middle, seen / 2, whole - seen / 2);
}

/** Never smaller than readable: the chosen decision with its first neighbours, or the top left of a map. */
function startView(graph, size, maxFit, { focus, near }) {
  const fitted = fitView(graph, size, maxFit);
  if (fitted.scale >= READABLE) return fitted;
  const { width, height } = graph.graph();
  const must = [focus, ...near].map(id => id != null && graph.node(id)).filter(Boolean).map(edges);
  const box = must.length ? { x: [Math.min(...must.map(b => b.left)) - 24, Math.max(...must.map(b => b.right)) + 24],
    y: [Math.min(...must.map(b => b.top)) - MARGIN, Math.max(...must.map(b => b.bottom)) + MARGIN] } : { x: [0, 0], y: [0, 0] };
  const main = graph.node(focus) || { x: 0, y: 0 };
  return { scale: READABLE, x: centre(width, size.width / READABLE, box.x, main.x), y: centre(height, size.height / READABLE, box.y, main.y) };
}

const frame = (view, size) => ({ left: view.x - size.width / 2 / view.scale, right: view.x + size.width / 2 / view.scale,
  top: view.y - size.height / 2 / view.scale, bottom: view.y + size.height / 2 / view.scale });

/** How many decisions lie outside on each side. */
function outside(graph, view, size, weigh) {
  const seen = frame(view, size);
  const count = { left: 0, right: 0, above: 0, below: 0 };
  for (const id of graph.order()) {
    const { x, y } = graph.node(id);
    if (x > seen.right) count.right += weigh(id);
    else if (x < seen.left) count.left += weigh(id);
    else if (y > seen.bottom) count.below += weigh(id);
    else if (y < seen.top) count.above += weigh(id);
  }
  return count;
}

/** The box that stays put when the drawing changes: the chosen one while it is in view, else the one acted on. */
function anchorOf(before, graph, focus, acted) {
  const seen = frame(before.view, before.size);
  const inView = id => { const b = before.graph.node(id); return b && b.x > seen.left && b.x < seen.right && b.y > seen.top && b.y < seen.bottom; };
  const both = id => id != null && before.graph.node(id) && graph.node(id);
  if (both(focus) && inView(focus)) return focus;
  if (both(acted) && inView(acted)) return acted;
  const far = id => { const b = before.graph.node(id); return Math.hypot(b.x - before.view.x, b.y - before.view.y); };
  return before.graph.order().filter(both).sort((a, b) => far(a) - far(b))[0];
}

// =============================================================================
// 2. Camera
// =============================================================================

/** ``camera`` is null until the reader moves: then the start view follows every change of the drawing. */
function useCamera(graph, maxFit, open, fold) {
  const [size, setSize] = useState({ width: 1475, height: 720 });
  const [camera, setCamera] = useState(null);
  const start = useMemo(() => startView(graph, size, maxFit, open), [graph, size, maxFit, open]);
  const view = camera || start;
  const drawn = useRef(null);
  useLayoutEffect(() => {
    const before = drawn.current;
    drawn.current = { graph, view, size, fold };
    if (!before || before.graph === graph || (!camera && before.fold === fold)) return;
    const id = anchorOf(before, graph, open.focus, fold?.id);
    if (id == null) return;
    const [a, b] = [edges(before.graph.node(id)), edges(graph.node(id))];
    setCamera({ scale: before.view.scale, x: before.view.x + b.left - a.left, y: before.view.y + b.top - a.top });
  });
  const zoomAt = useCallback((factor, x = 0, y = 0) => setCamera(() => {
    const { view: now } = drawn.current;
    const scale = clamp(now.scale * factor, Math.min(now.scale, 0.1), Math.max(now.scale, LARGEST));
    const shift = 1 / now.scale - 1 / scale;
    return { scale, x: now.x + x * shift, y: now.y + y * shift };
  }), []);
  const pan = useCallback((x, y) => setCamera(current => {
    const now = current || drawn.current.view;
    return { ...now, x: now.x - x / now.scale, y: now.y - y / now.scale };
  }), []);
  return { size, setSize, view, moved: !!camera, zoomAt, pan, fit: () => setCamera(fitView(graph, size, maxFit)), restart: () => setCamera(null) };
}

function useCanvas(element, { setSize, zoomAt, pan }, onSize) {
  useLayoutEffect(() => {
    const svg = element.current;
    function measure() {
      const { width, height } = svg.getBoundingClientRect();
      if (!width || !height) return;
      setSize(old => (old.width === width && old.height === height ? old : { width, height }));
      onSize({ width, height, family: getComputedStyle(svg).fontFamily });
    }
    function wheel(event) {
      event.preventDefault();
      const box = svg.getBoundingClientRect();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1);
      zoomAt(Math.exp(clamp(-pixels * .002, -2, 2)), event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
    }
    /** Tab to a box out of view brings it in; the browser's own scrolling of the frame is undone. */
    function focus(event) {
      for (const el of [svg, svg.parentElement, svg.parentElement.parentElement]) { el.scrollLeft = 0; el.scrollTop = 0; }
      if (!event.target.matches(':focus-visible')) return;
      const box = event.target.getBoundingClientRect();
      const canvas = svg.getBoundingClientRect();
      const move = (from, to, low, high) => (from < low + MARGIN ? low + MARGIN - from : to > high - MARGIN ? Math.max(high - MARGIN - to, low + MARGIN - from) : 0);
      const [x, y] = [move(box.left, box.right, canvas.left, canvas.right), move(box.top, box.bottom, canvas.top, canvas.bottom)];
      if (x || y) pan(x, y);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    svg.addEventListener('wheel', wheel, { passive: false });
    svg.addEventListener('focusin', focus);
    return () => { observer.disconnect(); svg.removeEventListener('wheel', wheel); svg.removeEventListener('focusin', focus); };
  }, [element, setSize, zoomAt, pan, onSize]);
}

function useDrag(pan) {
  const drag = useRef(null);
  return {
    onPointerDown(event) {
      if (event.button !== 0 || !event.isPrimary || event.target.closest('button')) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    },
    onPointerMove(event) {
      if (drag.current?.id !== event.pointerId) return;
      pan(event.clientX - drag.current.x, event.clientY - drag.current.y);
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    },
    onLostPointerCapture() { drag.current = null; },
  };
}

// =============================================================================
// 3. The canvas
// =============================================================================

const SIDES = [['left', n => '← ' + n + ' more to the left', [.8, 0]], ['right', n => n + ' more to the right →', [-.8, 0]],
  ['above', n => '↑ ' + n + ' more above', [0, .8]], ['below', n => '↓ ' + n + ' more below', [0, -.8]]];

/** Where the drawing goes on, as buttons that move there. */
function MoreHints({ graph, view, size, pan, weigh }) {
  const count = outside(graph, view, size, weigh);
  return SIDES.filter(([side]) => count[side]).map(([side, words, [x, y]]) =>
    <button key={side} type="button" className="de-more" data-side={side} onClick={() => pan(x * size.width, y * size.height)}>{words(count[side])}</button>);
}

/** ``maxFit``: the largest scale the start view and Fit may use, so a small map is not blown up. ``open`` names the
 *  boxes to open on, ``fold`` is the last fold acted on, ``onSize`` hears the canvas size and font,
 *  ``weigh`` says how many decisions a box stands for. */
export default function EffectsViewport({ loading, graph, children, maxFit = 1, open, fold, onSize, weigh = () => 1 }) {
  const element = useRef(null);
  const camera = useCamera(graph, maxFit, open, fold);
  const { size, view, pan, zoomAt } = camera;
  useCanvas(element, camera, onSize);
  const drag = useDrag(pan);
  const { left, top } = frame(view, size);
  return <div className="de-scroll" role="region" aria-label="Scrollable decision graph">
    <div className="de-zoom" role="group" aria-label="Graph zoom">
      <Button variant="outline" size="sm" aria-label="Zoom in" onClick={() => zoomAt(1.25)}>+</Button>
      <Button variant="outline" size="sm" aria-label="Zoom out" onClick={() => zoomAt(1 / 1.25)}>−</Button>
      <Button variant="outline" size="sm" onClick={camera.fit}>Fit</Button>
      {camera.moved && <Button variant="outline" size="sm" onClick={camera.restart}>Start view</Button>}
    </div>
    <div className="de-stage">
      <svg aria-busy={loading} ref={element} className="de-canvas" role="group" aria-label="Decision graph"
        viewBox={[left, top, size.width / view.scale, size.height / view.scale].join(' ')} {...drag}>{children}</svg>
    </div>
    <MoreHints graph={graph} view={view} size={size} pan={pan} weigh={weigh} />
  </div>;
}
