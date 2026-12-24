// BUG-GRAPH-REPLAY-END-NOT-REACHED-1: the slider, the clock and what is drawn agree on the end of the run, whatever its
// length, when the slider is moved there and when the run is played through.
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let deliver;
vi.mock('@smartmemory/sdk-js/progress', () => ({
  subscribeProgress: vi.fn((opts) => { deliver = opts.onEvent; return { close() {} }; }),
}));

import ReplayScrubBar from '../src/components/ReplayScrubBar.jsx';
import { useReplayClock } from '../src/hooks/useReplayClock.js';
import { installDom } from './helpers/dom.js';

const START = 1766600000.123457;
let cleanupDom, root, clock, options, drawn;
function Harness() { clock = useReplayClock(options); return createElement(ReplayScrubBar, { clock }); }
const slider = () => document.querySelector('input[type="range"]');
const button = (name) => document.querySelector(`button[aria-label="${name}"]`);
const label = () => document.querySelector('[data-testid="replay-scrub-bar"] span').textContent;
async function settle(ms) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
async function click(name) { await act(async () => { button(name).click(); }); }
// jsdom clamps a range to min and max but does not round to `step`; a browser does, never above max.
function asBrowser(value) {
  const { min, max, step } = slider();
  const clamped = Math.min(Math.max(Number(value), Number(min)), Number(max));
  if (step === 'any') return clamped;
  const size = Number(step) || 1;
  const steps = Math.min(Math.round((clamped - min) / size), Math.floor((max - min) / size + 1e-9));
  return Number(min) + Number((steps * size).toFixed(9));
}
async function moveTo(value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(slider(), String(asBrowser(value)));
    slider().dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}
async function send(offsets, firstSeq = 0) {
  await act(async () => {
    offsets.forEach((offset, i) => deliver({
      run_id: 'run_1', seq: firstSeq + i, ts: START + offset, kind: 'graph.node', payload: {},
    }));
  });
}
async function open(offsets, extra = {}) {
  options = { runId: 'run_1', baseUrl: 'https://api.test', ...extra };
  await act(async () => { root.render(createElement(Harness)); });
  await act(async () => {
    clock.subscribeReset(() => { drawn = []; });
    clock.subscribe((e) => drawn.push(e.seq));
  });
  await send(offsets);
}

beforeEach(async () => {
  cleanupDom = installDom();
  // Loaded after the DOM: react-dom decides at import whether the browser has `input` events.
  const { createRoot } = await import('react-dom/client');
  vi.useFakeTimers();
  root = createRoot(document.getElementById('root'));
  drawn = [];
});
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); vi.restoreAllMocks(); cleanupDom(); });

const RUNS = [
  ['of 4.63 s', [0, 1, 4.61, 4.62, 4.63]],
  ['whose last events share one moment', [0, 4.63, 4.63, 4.63]],
  ['shorter than one step', [0, 0.01, 0.02]],
  ['whose length is a multiple of the step', [0, 2, 4.6]],
  ['of half an hour', [0, 600, 1801.987654]],
];

describe.each(RUNS)('a run %s', (_name, offsets) => {
  const all = offsets.map((_, i) => i);

  it('is all drawn with the slider at its end', async () => {
    await open(offsets);
    await moveTo(slider().max);
    expect(clock.now).toBe(clock.lastTs);
    expect(drawn).toEqual(all);
    expect(slider().value).toBe(slider().max);
  });

  it('plays to its last event and stops there', async () => {
    await open(offsets, { maxGapSec: 1 });
    await click('Play');
    await settle(8000);
    expect(drawn).toEqual(all);
    expect(clock.now).toBe(clock.lastTs);
    expect(clock.paused).toBe(true);
    expect(slider().value).toBe(slider().max);
    const [elapsed, total] = label().split(' / ');
    expect(elapsed).toBe(total);
  });
});

it('the arrow keys move 0.05 s, reach the end and stop at both ends', async () => {
  await open([0, 0.1, 0.12]);
  const press = (key) => act(async () => {
    slider().dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
  await press('ArrowLeft');
  expect(clock.now).toBe(clock.firstTs);
  await press('ArrowRight');
  expect(clock.now).toBeCloseTo(START + 0.05, 5);
  await press('ArrowUp');
  await press('ArrowRight');
  await press('ArrowRight');
  expect(clock.now).toBe(clock.lastTs);
  expect(drawn).toEqual([0, 1, 2]);
  await press('ArrowDown');
  expect(clock.now).toBeCloseTo(START + 0.07, 5);
  expect(drawn).toEqual([0]);
});

it('a run of a single moment draws everything and stops', async () => {
  await open([0, 0, 0]);
  expect(slider().disabled).toBe(true);
  await click('Play');
  await settle(100);
  expect(drawn).toEqual([0, 1, 2]);
  expect(clock.now).toBe(clock.lastTs);
  expect(button('Play')).not.toBeNull();
});

it('Play at the end starts again from the beginning', async () => {
  await open([0, 1, 2]);
  await moveTo(slider().max);
  await click('Play');
  expect(drawn).toEqual([0]);
  await settle(2500);
  expect(drawn).toEqual([0, 1, 2]);
  expect(clock.paused).toBe(true);
});

it('stays where the slider is put after the run has stopped at its end', async () => {
  await open([0, 1, 2]);
  await click('Play');
  await settle(2500);
  await moveTo(1.5);
  await settle(2000);
  expect(clock.now).toBeCloseTo(START + 1.5, 3);
  expect(drawn).toEqual([0, 1]);
});

it('goes on by itself when a running run sends more after the stop, unless the person paused', async () => {
  await open([0, 1], { autoplay: true });
  await settle(3000);
  expect(clock.paused).toBe(true);
  await send([1, 2], 2); // one event of the same moment, one later
  await settle(1500);
  expect(drawn).toEqual([0, 1, 2, 3]);
  expect(clock.paused).toBe(true);
  await act(async () => { clock.pause(); });
  await send([3], 4);
  await settle(3000);
  expect(drawn).toEqual([0, 1, 2, 3]);
});

it.each([['back', [1.5], [0, 1]], ['back and to the end again', [1.5, 2], [0, 1, 2]]])(
  'stays paused when more arrives after the person moved the slider %s', async (_name, moves, shown) => {
    await open([0, 1, 2]);
    await click('Play');
    await settle(2500);
    for (const place of moves) await moveTo(place);
    await send([3], 3);
    await settle(2000);
    expect(clock.paused).toBe(true);
    expect(button('Play')).not.toBeNull();
    expect(clock.now).toBeCloseTo(START + moves.at(-1), 3);
    expect(drawn).toEqual(shown);
    await click('Play');
    await settle(3000);
    expect(drawn).toEqual([0, 1, 2, 3]);
  },
);

it('following a run keeps the clock running at its end', async () => {
  await open([0, 1], { autoplay: true, follow: true });
  await settle(3000);
  expect(clock.paused).toBe(false);
  await send([9], 2);
  expect(drawn).toEqual([0, 1, 2]);
});
