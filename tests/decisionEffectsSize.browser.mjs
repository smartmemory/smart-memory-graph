// The Effects graph at a real size, 1920x1080 with 40 and 80 decisions (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1).
// Every check is geometry of the rendered page: text height, lines walked against boxes, framing, folds, Tab order.
// EFFECTS_SIZE_SHOTS=<dir> saves a picture of every set.
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import forty from './fixtures/effects-forty.json' with { type: 'json' };
import { measureEffects } from './fixtures/effectsGeometry.js';
import './fixtures/deadline.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const shots = process.env.EFFECTS_SIZE_SHOTS;
// The page around the view, as the web app lays it out: the canvas comes out about 1475 by 723.
const html = `<!doctype html><html lang="en"><head><title>Effects at size</title><style>
  html{font-size:14px}body{margin:0;background:#f5f7fa;font-family:Inter,system-ui,sans-serif}
  #root{box-sizing:border-box;height:100vh;padding:102px 24px 71px 88px}
  @media(max-width:650px){#root{height:auto;padding:12px}}</style></head><body><main id="root"></main></body></html>`;
const hop1 = ['d02', 'd03', 'd04', 'd05', 'd06', 'd37'];
const hop2 = forty.nodes.filter(n => n.hop === 2).map(n => n.id);
let browser, page, bundle, errors;

// =============================================================================
// 1. Page
// =============================================================================

before(async () => {
  bundle = await build({ entryPoints: [path.join(import.meta.dirname, 'fixtures/decisionEffectsSizeHost.jsx')], bundle: true, write: false,
    outdir: 'out', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent' });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined });
  if (shots) await mkdir(shots, { recursive: true });
});
after(() => browser?.close());
beforeEach(async () => {
  errors = [];
  page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(4000);
  page.on('pageerror', err => errors.push(err.message));
  await page.setContent(html);
  for (const file of bundle.outputFiles) {
    if (file.path.endsWith('.js')) await page.addScriptTag({ content: file.text });
    else await page.addStyleTag({ content: file.text });
  }
});
afterEach(async () => { await page?.close(); assert.deepEqual(errors, []); });

const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
async function show(name) {
  await page.evaluate(n => window.show(n), name);
  await page.locator('.de-canvas').waitFor({ state: 'attached' });
  await settle();
  if (shots) await page.screenshot({ path: path.join(shots, name + '.png') });
  return page.evaluate(measureEffects);
}
const measure = async () => { await settle(); return page.evaluate(measureEffects); };
const button = name => page.getByRole('button', { name });

// =============================================================================
// 2. Checks
// =============================================================================

/** F1: at least 12 px, and the words are all there or end in an ellipsis with the whole text on hover. */
function readable(seen, ids) {
  for (const id of ids) {
    const box = seen.boxes.find(b => b.id === id);
    assert.ok(box, id + ' is drawn');
    assert.ok(box.textPx >= 11.99, `${id}: text is ${box.textPx.toFixed(1)} px`);
    assert.equal(box.cut, false, id + ': words cut off without a sign');
    const label = forty.nodes.find(n => n.id === id.replace(/b$/, ''))?.label;
    if (label) assert.ok(box.words === label || (box.words.endsWith('…') && box.full.includes(label)), id + ': ' + box.words);
  }
}

/** F2: no line through a box or fold it does not join, nothing printed on top of anything else. */
function clean(seen, name) {
  assert.deepEqual({ through: seen.through, overlaps: seen.overlaps }, { through: [], overlaps: [] }, name);
}

// =============================================================================
// 3. The frozen lines
// =============================================================================

/** M1: every card the drawing opens with is in view at once, groups included, each group with its count and names. */
function opening(seen, most) {
  assert.ok(seen.boxes.length <= most, seen.boxes.length + ' cards');
  assert.equal(seen.whole.length, seen.boxes.length, 'every card is in view');
  // Twelve rules at once and a group on nearly each: the groups start past the edge, and the page says so.
  if (seen.groups.length <= 6) assert.equal(seen.wholeGroups, seen.groups.length, 'every group is in view');
  else assert.ok(seen.hints.some(h => /\d+ more to the right/.test(h)), 'says where the groups are');
  for (const group of seen.groups) {
    assert.match(group.says, /\d+ more|on \d+ more/);
    assert.ok(group.says.split('\n').length >= 2, 'names in ' + group.says);
    assert.ok(group.textPx >= 11.99 && !group.cut, group.says);
  }
}

for (const [name, direct, folded] of [['one', hop1, 33], ['one-80', [...hop1, ...hop1.map(id => id + 'b')], 67]]) {
  test(`${name}: opens on the chosen decision and all it reaches first, readable and in view, the rest in groups`, async t => {
    const seen = await show(name);
    t.diagnostic(JSON.stringify({ canvas: seen.canvas, scale: seen.scale, wide: seen.wide, cards: seen.boxes.length, groups: seen.groups.length, lines: seen.lines,
      smallest: Math.min(...seen.boxes.map(b => b.textPx)) }));
    readable(seen, ['d01', ...direct]);
    opening(seen, 14);
    assert.equal(seen.groups.reduce((sum, g) => sum + Number(g.says.match(/(\d+) more/)[1]), 0), folded);
    assert.ok(seen.wide >= 0.8, 'boxes span ' + Math.round(seen.wide * 100) + '% of the canvas');
    clean(seen, name);
  });

  test(`${name}: with the groups opened, all it reaches second is readable too`, async () => {
    await show(name);
    for (let i = 0; i < 40 && await page.locator('.de-group').count(); i++) await page.locator('.de-group').first().press('Enter');
    readable(await measure(), name === 'one' ? hop2 : [...hop2, ...hop2.map(id => id + 'b')]);
  });
}

test('the preview of a draft opens on the draft, the rule it touches and the first step, readable and in view, the rest in groups', async t => {
  const seen = await show('withdraw');
  t.diagnostic(JSON.stringify({ scale: seen.scale, wide: seen.wide, cards: seen.boxes.length, groups: seen.groups.length, smallest: Math.min(...seen.boxes.map(b => b.textPx)) }));
  opening(seen, 14);
  assert.equal(seen.boxes.length, 8);
  readable(seen, seen.boxes.map(b => b.id));
  assert.ok(seen.wide >= 0.8);
  clean(seen, 'withdraw');
  await button('Open all groups').click();
  clean(await measure(), 'withdraw all open');
});

for (const name of ['all', 'all-80', 'all-areas']) {
  test(`${name}: opens readable, says where there is more, and Fit shows everything`, async t => {
    const seen = await show(name);
    t.diagnostic(JSON.stringify({ scale: seen.scale, wide: seen.wide, whole: seen.whole.length, of: seen.boxes.length }));
    readable(seen, seen.whole);
    assert.ok(seen.whole.length >= 8, seen.whole.length + ' boxes in view');
    clean(seen, name);
    const outside = seen.boxes.length - seen.whole.length;
    if (outside) assert.match(await page.locator('.de-more').allInnerTexts().then(all => all.join(' ')), /\d+ more/);
    await button('Fit').click();
    const fitted = await measure();
    assert.equal(fitted.whole.length, fitted.boxes.length);
    clean(fitted, name + ' fitted');
  });
}

test('every set, small ones and drafts included: no line through a box, no words on words', async () => {
  for (const name of await page.evaluate(() => window.caseNames)) {
    const seen = await show(name);
    clean(seen, name);
    for (const box of seen.boxes) assert.equal(box.cut, false, name + ' ' + box.id + ': words cut off without a sign');
  }
});

test('a group says how many and beside what, opens in place, and folds again', async () => {
  const before = await show('one');
  const at = seen => seen.boxes.find(b => b.id === 'd01');
  for (let i = 0; i < before.groups.length; i++) {
    const { id, says } = before.groups[i];
    await page.locator(`[data-fold="${id}"] button`).click();
    const open = await measure();
    assert.ok(open.boxes.length > before.boxes.length, says);
    assert.ok(Math.abs(at(open).left - at(before).left) < 1.5 && Math.abs(at(open).top - at(before).top) < 1.5, says + ': the chosen decision moved');
    clean(open, says);
    if (shots) await page.screenshot({ path: path.join(shots, 'one-group-' + i + '.png') });
    const again = page.locator('.de-pill[aria-expanded=true]');
    await again.focus();
    await again.click();
    const folded = await measure();
    assert.deepEqual([folded.boxes.length, folded.groups.length], [before.boxes.length, before.groups.length]);
  }
});

test('one decision with everything open: no line through a box', async () => {
  for (const name of ['one', 'one-80']) {
    await show(name);
    await button('Open all groups').click();
    const seen = await measure();
    assert.equal(seen.boxes.length, name === 'one' ? 40 : 80);
    clean(seen, name + ' all open');
    if (shots) await page.screenshot({ path: path.join(shots, name + '-open.png') });
    await button('Fit').click();
    assert.equal((await measure()).whole.length, seen.boxes.length);
    if (shots) await page.screenshot({ path: path.join(shots, name + '-open-fit.png') });
  }
});

test('the chosen decision and the way a change travels are said on the page', async () => {
  const seen = await show('one');
  assert.match(await page.locator('[data-node=d01] button').innerText(), /chosen decision/i);
  assert.match(seen.labels.map(l => l.id).join(' '), /A change here reaches these 6 first.*then 33 more, in groups/);
  const [chosen, ...rest] = ['d01', 'd02'].map(id => seen.boxes.find(b => b.id === id));
  rest.reduce((from, to) => { assert.ok(to.left > from.right, 'left to right'); return to; }, chosen);
});

test('Tab walks the boxes and groups in reading order and shows each one; Enter opens', async () => {
  const seen = await show('one');
  await page.locator('[data-node] button').first().focus();
  await page.keyboard.press('Shift+Tab');
  const walked = [];
  for (let i = 0; i < seen.boxes.length + seen.groups.length; i++) {
    await page.keyboard.press('Tab');
    await settle();
    walked.push(await page.evaluate(() => {
      const el = document.activeElement;
      const r = el.getBoundingClientRect();
      const c = document.querySelector('.de-canvas').getBoundingClientRect();
      return { id: el.closest('[data-node]')?.dataset.node || 'fold', shown: r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1 };
    }));
  }
  assert.equal(walked[0].id, 'd01');
  assert.deepEqual(walked.filter(w => w.id !== 'fold').map(w => w.id).sort(), seen.boxes.map(b => b.id).sort());
  assert.deepEqual(walked.filter(w => !w.shown), []);
  // Reading order: column by column from the left, each from the top.
  const order = walked.filter(w => w.id !== 'fold').map(w => seen.boxes.find(b => b.id === w.id));
  order.slice(1).forEach((b, i) => assert.ok(b.left > order[i].left + 1 || (Math.abs(b.left - order[i].left) <= 1 && b.top > order[i].top), order[i].id + ' then ' + b.id));
  await page.locator('[data-node=d02] button').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('complementary').waitFor();
});

test('a draft on a date before the rule it replaces: Graph and List both show the earlier decisions', async () => {
  for (const display of ['Graph', 'List']) {
    await show('withdraw');
    await show('late-rule');
    await page.getByRole('button', { name: display, exact: true }).click();
    await page.getByRole('slider').focus();
    await page.keyboard.press('ArrowLeft');
    await page.locator('[data-node=draft]').first().waitFor({ state: 'detached' });
    const shown = display === 'Graph' ? '.de-graph-pane' : '.de-list-pane';
    assert.equal(await page.locator(shown + ' [data-node]').count(), 12, display);
    assert.match(await page.locator('.de-frame-heading').innerText(), /3 more not shown/);
    if (display === 'Graph') clean(await measure(), 'late-rule the day before');
    await page.getByRole('button', { name: 'Open all groups' }).click();
    assert.equal(await page.locator(shown + ' [data-node]').count(), 15, display);
  }
});

test('a group with suggested links says so on its card and in its name, nothing cut', async () => {
  const seen = await show('suggested');
  const noted = seen.groups.filter(g => /suggested/.test(g.says));
  assert.ok(noted.length, 'a group holds suggestions');
  for (const group of noted) {
    const [label, note] = group.says.split('\n');
    assert.match(label, /may depend on it/);
    assert.match(note, /^(\d+ confirmed, \d+ suggested|suggested, not confirmed)$/);
    assert.equal(group.cut, false, group.says);
    assert.ok((await page.locator(`[data-fold="${group.id}"] button`).getAttribute('aria-label')).includes('may depend on it (' + note + ')'));
  }
  const heading = seen.labels.find(l => /then \d+ more and \d+ suggested$/.test(l.id));
  assert.ok(heading, 'the heading over the groups gives both counts');
  assert.ok(heading.right <= Math.max(...seen.groups.map(g => g.right)), 'the heading is no wider than its groups');
  clean(seen, 'suggested');
});

test('80 decisions open in under 1.5 seconds, painted at the measured size', async t => {
  for (const name of ['one-80', 'all-80']) {
    const seen = await show(name);
    const folded = seen.groups.reduce((sum, g) => sum + Number(g.says.match(/(\d+) more/)[1]), 0);
    assert.equal(new Set(seen.boxes.map(b => b.id)).size + folded, 80, name);
    const ms = await page.evaluate(() => window.opened);
    t.diagnostic(name + ' ' + Math.round(ms) + ' ms');
    assert.ok(ms < 1500, name + ' took ' + ms);
  }
});

test('500 decisions with two parents each are drawn', async t => {
  await page.evaluate(() => window.show('all-500'));
  assert.equal(await page.locator('[data-node]').count(), 500);
  t.diagnostic('all-500 painted after ' + Math.round(await page.evaluate(() => window.opened)) + ' ms');
});

test('phone 390: the graph has no line through a box and its words stay readable', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.show('one-8'));
  await page.getByRole('button', { name: 'Graph', exact: true }).click();
  const seen = await measure();
  if (shots) await page.screenshot({ path: path.join(shots, 'phone-one-8.png'), fullPage: true });
  clean(seen, 'phone');
  readable(seen, ['d01']);
});

/** Column headings that are on the canvas and lie under a button, and the jargon a reader must not meet. */
const faults = () => page.evaluate(() => {
  const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const view = document.querySelector('.de-view');
  const canvas = view.querySelector('.de-canvas').getBoundingClientRect();
  const buttons = [...view.querySelectorAll('.de-zoom button, .de-more')];
  const titles = [...view.querySelectorAll('.de-column-title')].filter(t => meet(t.getBoundingClientRect(), canvas));
  const covered = titles.flatMap(t => buttons.filter(b => meet(t.getBoundingClientRect(), b.getBoundingClientRect()))
    .map(b => t.textContent + ' under ' + b.textContent));
  const said = [view.innerText, view.textContent, ...[...view.querySelectorAll('[title], [aria-label]')].map(el => el.title + ' ' + el.getAttribute('aria-label'))].join('\n');
  return { covered, jargon: said.match(/\bR\d+\b|\bhop \d+|\bd\d\d\b/g) || [], titles: titles.length };
});

test('at every size: no heading under a button, and no rule tag, hop count or id on screen', async () => {
  let headings = 0;
  for (const [width, height] of [[1920, 1080], [1200, 800], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const name of await page.evaluate(() => window.caseNames)) {
      await page.evaluate(n => window.show(n), name);
      if (width < 650) await page.getByRole('button', { name: 'Graph', exact: true }).click();
      await page.locator('.de-canvas').waitFor({ state: 'attached' });
      await settle();
      const found = await faults();
      headings += found.titles;
      assert.deepEqual([found.covered, found.jargon], [[], []], name + ' at ' + width);
    }
  }
  assert.ok(headings > 0, 'headings were measured');
});
