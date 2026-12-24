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

for (const [name, direct, second] of [['one', hop1, hop2], ['one-80', [...hop1, ...hop1.map(id => id + 'b')], [...hop2, ...hop2.map(id => id + 'b')]]]) {
  test(`${name}: the chosen decision, all it reaches first and second are readable, and the first are all in view`, async t => {
    const seen = await show(name);
    t.diagnostic(JSON.stringify({ canvas: seen.canvas, scale: seen.scale, wide: seen.wide, whole: seen.whole.length, lines: seen.lines,
      smallest: Math.min(...seen.boxes.map(b => b.textPx)) }));
    readable(seen, ['d01', ...direct, ...second]);
    for (const id of ['d01', ...direct]) assert.ok(seen.whole.includes(id), id + ' is inside the opening view');
    assert.ok(seen.wide >= 0.8, 'boxes span ' + Math.round(seen.wide * 100) + '% of the canvas');
    clean(seen, name);
  });
}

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

test('a fold says how many and on what, opens in place, and folds again', async () => {
  const before = await show('one');
  const at = seen => seen.boxes.find(b => b.id === 'd01');
  assert.equal(before.boxes.length, 18);
  assert.ok(before.folds.length > 0);
  const hidden = before.folds.map(f => Number(f.id.match(/(\d+) more depends? on this/)[1])).reduce((a, b) => a + b, 0);
  assert.equal(hidden, 22);
  let kept = 0;
  for (let i = 0; i < before.folds.length; i++) {
    const words = before.folds[i].id.slice('fold: '.length);
    const fold = page.locator('.de-pill').nth(i);
    await fold.focus(); // brings one that stands outside the view into it, as Tab does
    const from = await measure();
    await fold.click();
    const open = await measure();
    assert.ok(open.boxes.length > 18, words);
    if (from.whole.includes('d01')) {
      kept++;
      assert.ok(Math.abs(at(open).left - at(from).left) < 1.5 && Math.abs(at(open).top - at(from).top) < 1.5, words + ': the chosen decision moved');
    }
    clean(open, words);
    await page.locator('.de-pill[aria-expanded=true]').click();
    assert.equal((await measure()).boxes.length, 18);
  }
  assert.ok(kept >= 4, kept + ' folds opened with the chosen decision in view');
});

test('one decision with everything open: no line through a box', async () => {
  for (const name of ['one', 'one-80']) {
    await show(name);
    await button('Open all folds').click();
    const seen = await measure();
    assert.equal(seen.boxes.length, name === 'one' ? 40 : 79);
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
  assert.match(seen.labels.map(l => l.id).join(' '), /A change here reaches these 6 first.*then these 11/);
  const [chosen, ...rest] = ['d01', 'd02', 'd08'].map(id => seen.boxes.find(b => b.id === id));
  rest.reduce((from, to) => { assert.ok(to.left > from.right, 'left to right'); return to; }, chosen);
});

test('Tab walks the boxes and folds in reading order and shows each one; Enter opens', async () => {
  const seen = await show('one');
  await page.locator('[data-node] button').first().focus();
  await page.keyboard.press('Shift+Tab');
  const walked = [];
  for (let i = 0; i < seen.boxes.length + seen.folds.length; i++) {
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

test('80 decisions open in under 1.5 seconds', async t => {
  for (const name of ['one-80', 'all-80']) {
    await show(name);
    const ms = await page.evaluate(() => window.opened);
    t.diagnostic(name + ' ' + Math.round(ms) + ' ms');
    assert.ok(ms < 1500, name + ' took ' + ms);
  }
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
