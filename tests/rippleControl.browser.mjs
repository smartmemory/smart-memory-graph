// Drive the normal decision panel through the fetch adapter and Chromium's real canvas.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';
import './fixtures/deadline.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const focus = 'schedule';
const previous = 'old';
const decision = id => ({ id, memory_type: 'decision', label: id, status: 'active' });
const effectsPath = '/memory/decisions/' + focus + '/effects';
const noteText = 'Visits follow the weekly schedule';
const graph = { nodes: [focus, previous, 'review', 'conflict', 'unrelated'].map(decision),
  edges: [{ source: focus, target: previous, type: 'SUPERSEDES' }] };
const data = { nodes: [{ id: focus, hop: 0 }, { id: previous, hop: 5, retirement: 'replaced' }, { id: 'away', hop: 1 },
  { id: 'review', hop: 2 }, { id: 'conflict', hop: 1 }],
  edges: [{ id: 'snap-edge', source: focus, target: previous, type: 'supersedes' }] };
const style = 'main,[data-graph-explorer]{height:720px}.cytoscape-container{width:720px;height:460px}.relative{position:relative}';

test('show, replay and clear a selected decision ripple from the keyboard', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  let reads = 0, noteReads = 0, reply;
  const replies = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<main></main>' });
    if (url.pathname === '/memory/graph/full') return route.fulfill({ json: graph });
    // Selecting a memory node that came without its text reads that text once.
    if (url.pathname === '/memory/' + focus) {
      noteReads++;
      return route.fulfill({ json: { id: focus, memory_type: 'decision', content: noteText } });
    }
    if (url.pathname !== effectsPath) return refuse(route, errors);
    reads++;
    reply = replies[reads] = options => route.fulfill(options);
  });
  const respond = async (count, response) => {
    await until(() => reads >= count);
    await replies[count](response);
  };
  await mount(page);
  await page.getByText(noteText, { exact: true }).first().waitFor();
  const group = page.getByRole('group', { name: 'Decision ripple' });
  const show = group.getByRole('button', { name: 'Show ripple' });
  await show.focus();
  await page.keyboard.press('Enter');
  await group.getByRole('button', { name: 'Loading ripple…', disabled: true }).waitFor();
  await until(() => !!reply);
  assert.equal(await group.locator('.sm-ripple-spinner').count(), 1);
  await reply({ json: { focus, data, conflicts: [{ id: 'conflict' }], review: [{ id: 'review', state: 'flagged' }] } });
  await group.getByText('+1 off screen').waitFor();
  await page.locator('.sm-ripple-ring').waitFor();
  await page.waitForFunction(() => window.cy.getElementById('old').hasClass('ripple-replaced'));
  assert.equal(await page.evaluate(() => window.cy.edges('.ripple-replaced').length), 1);
  assert.equal(await page.evaluate(() => window.cy.getElementById('unrelated').style('opacity')), '0.22');
  await checkColors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await group.getByRole('button', { name: 'Replay' }).press('Space');
  await page.waitForFunction(() => !document.querySelector('.sm-ripple-ring') && !window.cy.$('.ripple-flash').length);
  assert.equal(await page.evaluate(() => window.cy.nodes('.ripple-replaced').length), 1);
  await group.getByRole('button', { name: 'Clear' }).press('Enter');
  assert.equal(await page.evaluate(() => window.cy.$('.ripple-muted, .ripple-replaced').length), 0);
  assert.equal(reads, 1);
  await checkRetryAndEmpty(group, respond);
  await checkPendingClear(group, respond, () => reads);
  assert.equal(noteReads, 1);
  assert.deepEqual(errors, []);
});

// An assertion inside a route handler throws outside the test and kills the file, so an unexpected request is
// refused and recorded here, and the test itself asserts that there was none.
function refuse(route, errors) {
  errors.push('Unexpected request: ' + route.request().url());
  return route.abort();
}

// A host theme switch updates the in-flight or settled highlights in place.
async function checkColors(page) {
  const read = () => page.evaluate(() => ['conflict', 'review'].map(id => window.cy.$id(id).style('border-color')));
  const light = await read();
  assert.notEqual(light[0], light[1]);
  await page.evaluate(() => window.setGraphMode('dark'));
  await page.waitForFunction(before => window.cy.$id('review').style('border-color') !== before, light[1]);
  const dark = await read();
  assert.notEqual(dark[0], light[0]);
  assert.notEqual(dark[0], dark[1]);
}

// Load the real explorer in an intercepted local document with storage and a canvas.
async function mount(page, query = '') {
  const { outputFiles } = await build({ entryPoints: [path.join(import.meta.dirname, 'fixtures/rippleHost.jsx')],
    bundle: true, jsx: 'automatic', outdir: 'out', write: false, define: { 'process.env.NODE_ENV': '"production"' } });
  await page.goto('http://ripple.test/' + query);
  await page.addStyleTag({ content: style });
  for (const file of outputFiles) {
    if (file.path.endsWith('.js')) await page.addScriptTag({ content: file.text });
    else await page.addStyleTag({ content: file.text });
  }
  await page.waitForFunction(() => {
    window.cy = document.querySelector('[data-testid="graph-canvas"]')?._cyreg?.cy;
    return window.cy?.getElementById('schedule').length;
  });
  await page.evaluate(() => window.cy.getElementById('schedule').emit('tap'));
}

// Check the recovery path and the exact empty state in the same panel.
async function checkRetryAndEmpty(group, respond) {
  const show = group.getByRole('button', { name: 'Show ripple' });
  await show.click();
  await respond(2, { status: 503, body: 'Unavailable' });
  await group.getByRole('alert').getByText('Could not load this ripple. Try again.').waitFor();
  await show.click();
  await respond(3, { json: { focus, data: { nodes: [{ id: focus, hop: 0 }], edges: [] } } });
  await group.getByText('This decision touches nothing yet').waitFor();
}

// A cleared slow read cannot paint over the next request or hold it back.
async function checkPendingClear(group, respond, readCount) {
  const show = group.getByRole('button', { name: 'Show ripple' });
  const clear = group.getByRole('button', { name: 'Clear' });
  await show.click();
  await until(() => readCount() === 4);
  await clear.click();
  await show.click();
  await until(() => readCount() === 5);
  await respond(5, { json: { focus, data: { nodes: [], edges: [] } } });
  await group.getByText('This decision touches nothing yet').waitFor();
  await respond(4, { json: { focus, data } });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(await group.getByRole('button', { name: 'Replay' }).count(), 0);
  assert.equal(await group.getByText('This decision touches nothing yet').count(), 1);
}

// Wait for the pending intercepted HTTP read without delaying the component.
async function until(predicate) {
  const deadline = Date.now() + 3000;
  while (!predicate() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(predicate(), 'expected an effects request');
}

test('clinical presentation identifies the full active rule and paints three visible decisions', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(5000);
  const weekly = 'Liver function tests are drawn every week from week 1 to week 8 and at week 12';
  const nodes = [
    { ...decision(focus), label: weekly.slice(0, 40), content: weekly },
    { ...decision(previous), label: 'Liver function tests at weeks 2, 4, 8 and 12', status: 'superseded' },
    { ...decision('dose'), label: 'Dose level 2 continues unchanged at 200 mg' },
  ];
  const edges = [...graph.edges, { source: 'dose', target: focus, type: 'DEPENDS_ON' }];
  const errors = [];
  let reads = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<main></main>' });
    if (url.pathname === '/memory/graph/full') return route.fulfill({ json: { nodes, edges } });
    if (url.pathname !== effectsPath) return refuse(route, errors);
    reads++;
    return route.fulfill({ json: { focus, replaces: [previous], data: {
      nodes: nodes.map(({ id }) => ({ id, hop: id === focus ? 0 : 1 })), edges,
    } } });
  });
  await mount(page, '?presentation');
  const content = page.getByText(weekly, { exact: true });
  await content.focus();
  assert.ok(await content.evaluate(el => el === document.activeElement && el.clientHeight >= el.scrollHeight));
  assert.equal(await page.getByTestId('decision-status-badge').innerText(), 'Active');
  const group = page.getByRole('group', { name: 'Decision ripple' });
  for (const name of ['Show ripple', 'Replay']) {
    await group.getByRole('button', { name }).click();
    await page.locator('.sm-ripple-ring').waitFor();
    await page.waitForFunction(() => !document.querySelector('.sm-ripple-ring'));
    const result = await page.evaluate(() => {
      const { cy } = window;
      const lit = cy.nodes('.ripple-focus, .ripple-replaced, .ripple-affected');
      const visible = lit.filter(n => {
        const { x, y } = n.renderedPosition();
        return n.visible() && x >= 0 && y >= 0 && x < cy.width() && y < cy.height();
      });
      const [full, effects] = performance.getEntriesByType('resource').filter(e => e.name.includes('/memory/'));
      return { ids: visible.map(n => n.id()).sort(), fullMs: full.duration, effectsMs: effects.duration,
        settledMs: performance.now() - effects.responseEnd };
    });
    if (name === 'Show ripple') t.diagnostic(JSON.stringify(result));
    assert.deepEqual(result.ids, ['dose', previous, focus]);
    assert.equal(await group.getByRole('status').innerText(), '');
    assert.equal(await group.getByRole('alert').count(), 0);
  }
  assert.equal(reads, 1);
  await group.getByRole('button', { name: 'Clear' }).click();
  await group.getByRole('button', { name: 'Show ripple' }).waitFor();
  assert.equal(await page.evaluate(() => window.cy.nodes('.ripple-focus, .ripple-replaced, .ripple-affected').length), 0);
  assert.deepEqual(errors, []);
});
