// Real Chromium, public GraphExplorer entry and offline adapter fixtures.
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';
import './fixtures/deadline.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const captures = process.env.DECISION_EFFECTS_SCREENSHOTS;
let browser, context, page, bundle, siteDir, siteUrl;
let errors;
before(async () => {
  bundle = await build({
    entryPoints: [path.join(import.meta.dirname, 'fixtures/decisionEffectsHost.jsx')],
    bundle: true, write: false, outdir: 'out', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
  });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined });
  // A local document has a storage origin, which the normal (flag-off) explorer uses.
  siteDir = await mkdtemp(path.join(tmpdir(), 'decision-effects-browser-'));
  const entry = path.join(siteDir, 'index.html');
  await writeFile(entry, '<!doctype html><html lang="en"><head><title>Decision effects</title><style>body{margin:24px;background:#f1f4f3}#root{max-width:1500px;margin:auto}</style></head><body><main id="root"></main></body></html>');
  siteUrl = pathToFileURL(entry).href;
  if (captures) await mkdir(captures, { recursive: true });
});
after(async () => {
  try { await browser?.close(); }
  finally { if (siteDir) await rm(siteDir, { recursive: true, force: true }); }
});
beforeEach(async () => {
  errors = [];
  context = await browser.newContext({ viewport: { width: 1540, height: 1000 }, offline: true, reducedMotion: 'reduce' });
  page = await context.newPage();
  page.setDefaultTimeout(3500);
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', route => {
    if (route.request().url() === siteUrl) return route.continue();
    errors.push('Unexpected request: ' + route.request().url());
    return route.abort();
  });
  await page.goto(siteUrl);
  for (const file of bundle.outputFiles) {
    if (file.path.endsWith('.js')) await page.addScriptTag({ content: file.text });
    else if (file.path.endsWith('.css')) await page.addStyleTag({ content: file.text });
  }
});
afterEach(async () => { await context?.close(); assert.deepEqual(errors, []); });

const node = id => page.locator('[data-node="' + id + '"]');
const edge = kind => page.locator('[data-edge="' + kind + '"]');
const button = name => page.getByRole('button', { name, exact: true });
const bar = () => page.getByLabel('Commit bar', { exact: true });
const aside = () => page.getByRole('complementary');
async function show(name) {
  await page.evaluate(n => window.loadCase(n), name);
  await page.locator('.de-view').waitFor();
}
async function shot(name, element = page.locator('.de-view')) {
  if (captures) await element.screenshot({ path: path.join(captures, name + '.png'), animations: 'disabled' });
}
async function date(value) {
  const slider = page.getByRole('slider');
  await slider.focus();
  // Use the native range-input setter and event used by a browser drag.
  await slider.evaluate((el, iso) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, String(Date.parse(iso + 'T00:00:00Z') / 86400000));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  assert.equal(await slider.getAttribute('aria-valuetext'), value);
}
async function openConflict() { await edge('conflict').getByRole('button').first().click(); }
async function readCommit() { return page.evaluate(() => window.lastCommit); }

test('flag is off by default and opt-in without inputs displays unavailable', async () => {
  await page.evaluate(() => window.loadCase('off'));
  await page.locator('#root > *').first().waitFor({ state: 'attached' });
  assert.equal(await page.getByRole('region', { name: 'Decision effects' }).count(), 0);
  await page.evaluate(() => window.loadCase('missing'));
  await page.getByText('Decision effects unavailable.', { exact: true }).waitFor();
});

test('A · ghost, directed retire arrow, strike and proposed/retiring tags', async () => {
  await show('email');
  assert.match(await node('A').getByRole('button').innerText(), /Draft: Move email to the US vendor to cut cost/);
  assert.match(await node('A').getByRole('button').innerText(), /proposed/);
  assert.equal(await node('A').locator('button').evaluate(el => getComputedStyle(el).borderStyle), 'dashed');
  assert.equal(await edge('replaces').getAttribute('data-source'), 'A');
  assert.equal(await edge('replaces').getAttribute('data-target'), 'vendor');
  assert.ok(await edge('replaces').locator('path').getAttribute('marker-end'));
  assert.match(await node('vendor').getByRole('button').innerText(), /retiring/);
  assert.equal(await node('vendor').locator('strong').evaluate(el => getComputedStyle(el).textDecorationLine), 'line-through');
  await shot('01-ghost');
  await shot('02-retiring-rule', node('vendor'));
});

test('A · exactly three ripple links, with the frozen parents, hop labels and double borders', async () => {
  await show('email');
  const paths = await edge('ripple').evaluateAll(es => es.map(e => [e.dataset.source, e.dataset.target, e.textContent]));
  assert.deepEqual(paths.map(p => p.slice(0, 2)), [['vendor', 'support'], ['vendor', 'growth'], ['support', 'exports']]);
  for (const [, id, title] of paths) {
    assert.match(title, /^.+ triggers review of .+$/, 'the line says both rules by name on hover');
    assert.match(await node(id).getByRole('button').innerText(), /^Would need review · /);
    assert.equal(await node(id).locator('button').evaluate(el => getComputedStyle(el).borderStyle), 'double');
  }
  await shot('04-ripple', page.locator('.de-frame'));
});

test('A · open conflict, both texts, reason, guarded save, scoped commit and standing marks', async () => {
  await show('email');
  assert.equal(await edge('conflict').count(), 1);
  assert.equal(await edge('conflict').getAttribute('data-target'), 'eu');
  assert.match(await bar().innerText(), /1 conflict · 1 replaced · 3 to review/);
  assert.equal(await button('Save decision').isDisabled(), true);
  await shot('06-commit-bar', bar());
  await openConflict();
  assert.match(await aside().innerText(), /Move email to the US vendor to cut cost/);
  assert.match(await aside().innerText(), /Customer data stays in the EU region/);
  assert.match(await aside().innerText(), /store and process customer email addresses outside the EU/);
  assert.equal(await button('Keep both with a scope').isDisabled(), true);
  await page.getByLabel('Scope', { exact: true }).fill('Marketing email only');
  await shot('03-conflict-card', aside());
  await button('Keep both with a scope').click();
  assert.equal(await readCommit(), null);
  await button('Save decision').click();
  assert.deepEqual(await readCommit(), { focus: 'A', answers: { eu: { choice: 'scoped', scope: 'Marketing email only' } } });
  assert.equal(await edge('settled').getByRole('button').innerText(), 'scoped');
  assert.equal(await node('A').locator('[data-ghost]').count(), 0);
  assert.equal(await node('eu').locator('[data-retired]').count(), 0);
  assert.deepEqual(await page.locator('.de-review-list button').allTextContents(), [
    'Support may export tickets for analysis', 'Email templates are owned by the growth team', 'Ticket exports are anonymised before sharing',
  ]);
});

test('A · replace retires on 24 Nov and Cancel drops the ghost and all preview marks', async () => {
  await show('email');
  await openConflict();
  await button('Replace the old rule').click();
  assert.equal(await readCommit(), null);
  await button('Save decision').click();
  assert.equal((await readCommit()).answers.eu.choice, 'replace');
  for (const id of ['vendor', 'eu']) assert.match(await node(id).getByRole('button').innerText(), /replaced 24 Nov/);
  assert.equal(await page.locator('.de-review-list li').count(), 3);
  assert.equal(await node('A').locator('[data-ghost]').count(), 0);
  await show('email');
  await openConflict();
  await aside().getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.equal(await node('A').count(), 0);
  for (const kind of ['replaces', 'conflict', 'ripple']) assert.equal(await edge(kind).count(), 0);
});

test('multiple conflicts require every choice', async () => {
  await show('multi');
  await openConflict();
  await button('Replace the old rule').click();
  assert.equal(await button('Save decision').isDisabled(), true);
  assert.equal(await edge('conflict').count(), 1);
  assert.equal(await edge('pending').count(), 1);
  assert.equal(await readCommit(), null);
});

test('B · safe Friday draft depends on Thursday and flags neither of its dependents', async () => {
  await show('friday');
  assert.match(await bar().innerText(), /0 conflicts · 0 replaced · 0 to review/);
  assert.match(await bar().innerText(), /Checked against 2 rules/);
  assert.match(await bar().innerText(), /Safe to save/);
  assert.equal(await button('Save decision').isEnabled(), true);
  assert.equal(await page.locator('[data-source="B"][data-target="release"]').count(), 1);
  assert.equal(await edge('ripple').count(), 0);
  assert.equal(await page.locator('[data-review]').count(), 0);
});

test('a dropped requirement keeps Save off until Replace anyway, which commits a replace', async () => {
  await show('drop');
  const text = await bar().innerText();
  assert.match(text, /Replaces .+\. Drops: stop dosing when ALT is above 5 times ULN/);
  assert.match(text, /drops a requirement of the rule it replaces/);
  assert.equal(await button('Save decision').isEnabled(), false);
  await bar().getByRole('button', { name: 'Replace anyway', exact: true }).click();
  assert.equal(await readCommit(), null);
  assert.equal(await button('Save decision').isEnabled(), true);
  await button('Save decision').click();
  assert.deepEqual((await readCommit()).answers, { pilot: { choice: 'replace' } });
});

test('a dropped requirement also listed as a conflict is settled by Replace anyway alone', async () => {
  await show('drop-conflict');
  const text = await bar().innerText();
  assert.match(text, /1 conflict · 1 replaced/);
  assert.match(text, /drops a requirement of the rule it replaces/);
  assert.equal(await button('Resolve conflict').count(), 0);
  assert.equal(await button('Save decision').isEnabled(), false);
  await bar().getByRole('button', { name: 'Replace anyway', exact: true }).click();
  assert.match(await bar().innerText(), /0 conflicts · 1 replaced/);
  assert.equal(await button('Save decision').isEnabled(), true);
  await button('Save decision').click();
  assert.deepEqual((await readCommit()).answers, { pilot: { choice: 'replace' } });
});

test('a drop conflict next to a judged conflict: Resolve conflict opens the judged one, both settle', async () => {
  await show('drop-conflict-two');
  assert.match(await bar().innerText(), /2 conflicts · 1 replaced/);
  await button('Resolve conflict').click();
  assert.match(await aside().innerText(), /outside the EU/);
  await aside().getByRole('button', { name: 'Replace the old rule', exact: true }).click();
  assert.match(await bar().innerText(), /1 conflict · 1 replaced/);
  assert.equal(await button('Resolve conflict').count(), 0);
  assert.equal(await button('Save decision').isEnabled(), false);
  await bar().getByRole('button', { name: 'Replace anyway', exact: true }).click();
  await button('Save decision').click();
  assert.deepEqual((await readCommit()).answers, { eu: { choice: 'replace' }, vendor: { choice: 'replace' } });
});

test('Cancel on a dropped requirement changes nothing', async () => {
  await show('drop');
  await bar().getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.equal(await readCommit(), null);
  assert.equal(await node('C').count(), 0);
  for (const kind of ['replaces', 'ripple']) assert.equal(await edge(kind).count(), 0);
});

test('a known drop on a partial check shows its card; only Replace anyway waits for saving', async () => {
  await show('drop-partial');
  const text = await bar().innerText();
  assert.match(text, /Replaces .+\. Drops: stop dosing when ALT is above 5 times ULN/);
  assert.match(text, /Partial check: checked the 100 closest related rules, 2 related rules not checked/);
  assert.equal(await bar().getByRole('button', { name: 'Replace anyway', exact: true }).count(), 0);
  assert.equal(await bar().getByRole('button', { name: 'Cancel', exact: true }).isEnabled(), true);
  assert.equal(await button('Save decision').isEnabled(), false);
});

test('unchecked and partial previews explain their coverage', async () => {
  for (const [name, message, saves] of [
    ['empty', /No rules in force to check against/, true],
    ['norelated', /No related rule found among the rules in force/, true],
    ['failed', /Could not check for conflicts\. Try again/, false],
    ['unfinished', /Could not finish checking \(10 rules checked\)/, false],
    ['partial', /Partial check: checked the 100 closest related rules, 2 related rules not checked\. This workspace saves only after a full check/, false],
    ['partial-allowed', /checked the 100 closest related rules, at least 7 related rules not checked\. This workspace allows saving after a partial check/, true],
    ['partial-cut', /Partial check: checked the 100 closest related rules, the search could not read past them, so more related rules may be unchecked\. This workspace allows saving after a partial check/, true],
    ['legacy', /Could not check for conflicts/, false],
  ]) {
    await show(name);
    const text = await bar().innerText();
    assert.match(text, message, name);
    if (name.startsWith('partial')) assert.match(text, /0 conflicts among 100 checked/, name);
    else if (!saves) assert.doesNotMatch(text, /0 conflicts/i, name);
    if (name !== 'norelated') assert.doesNotMatch(text, /Safe to save/i, name);
    assert.equal(await button('Save decision').isEnabled(), saves, name);
  }
});

test('C · only the pilot billing decision needs review, plus human-review policy readback', async () => {
  await show('pilots');
  assert.match(await bar().innerText(), /0 conflicts · 1 replaced · 1 to review/);
  assert.equal(await edge('replaces').getAttribute('data-target'), 'pilot');
  assert.equal(await edge('ripple').getAttribute('data-target'), 'billing');
  assert.match(await node('billing').getByRole('button').innerText(), /Would need review/);
  await show('propose');
  await button('Send for review').click();
  assert.match(await node('C').getByRole('button').innerText(), /held/);
  assert.equal(await node('pilot').locator('[data-retired]').count(), 0);
});

test('D · history, exact effective date, show retired and suppression of present-day marks', async () => {
  await show('refunds');
  assert.equal(await node('manager').count(), 0);
  await page.getByRole('checkbox', { name: 'Show retired' }).check();
  assert.match(await node('manager').getByRole('button').innerText(), /replaced 6 May/);
  await page.getByRole('checkbox').uncheck();
  await date('2026-04-14');
  assert.equal(await node('refund').count(), 0);
  assert.equal(await node('manager').count(), 1);
  assert.equal(await node('manager').locator('[data-retired]').count(), 0);
  await date('2026-05-06');
  assert.match(await node('manager').getByRole('button').innerText(), /replaced 6 May/);
  assert.equal(await node('refund').count(), 1);
  await shot('08-rules-in-force');
  await show('email');
  await date('2026-04-14');
  assert.equal(await node('A').count(), 0);
  assert.equal(await edge('conflict').count() + await edge('ripple').count(), 0);
  assert.match(await page.locator('.de-frame-heading').innerText(), /marks are shown for today only/);
  await show('pilots');
  // The host timeline begins in January, even if every rule in this focus is newer.
  await date('2026-04-14');
  assert.equal(await node('pilot').count(), 0);
});

test('E · Why numbers the five nodes, highlights the directed path, dims the rest and clears', async () => {
  await show('standing');
  await node('exports').getByRole('button').click();
  await button('Why?').click();
  for (const [i, id] of ['legal', 'eu', 'vendor', 'support', 'exports'].entries()) {
    assert.equal((await node(id).locator('.de-step').innerText()).trim(), String(i + 1));
  }
  assert.deepEqual(await edge('why').evaluateAll(es => es.map(e => [e.dataset.source, e.dataset.target]).sort()),
    [['eu', 'vendor'], ['legal', 'eu'], ['support', 'exports'], ['vendor', 'support']]);
  assert.equal(await node('growth').getAttribute('data-dimmed'), 'true');
  await shot('09-why-path');
  await button('Clear path').click();
  await node('eu').getByRole('button').click();
  await button('Why?').click();
  assert.equal(await edge('why').count(), 1);
  assert.equal(await edge('why').getAttribute('data-source'), 'legal');
});

test('F · wording is separate, uncompiled check is unknown, computed and stale remain distinct', async () => {
  await show('stale');
  assert.match(await node('eu').getByRole('button').innerText(), /check \?/);
  assert.doesNotMatch(await node('eu').getByRole('button').innerText(), /check ok/);
  await shot('05-unchecked-rule', node('eu'));
  await button('1 possibly related').click();
  assert.match(await aside().innerText(), /Meeting note mentioning EU/);
  assert.equal(await node('mention').count(), 0);
  assert.match(await bar().innerText(), /1 conflict · 1 replaced · 3 to review/);
  await shot('07-possibly-related', aside());
  await page.keyboard.press('Escape');
  assert.equal(await aside().count(), 0);
  assert.match(await page.locator('.de-header').innerText(), /computed now/);
  assert.match(await node('support').getByRole('button').innerText(), /Checking/);
  assert.match(await node('support').getByRole('button').innerText(), /◷ stale/);
  await node('support').getByRole('button').click();
  assert.equal(await aside().locator('time').getAttribute('datetime'), '2026-11-20T03:00:00Z');
  assert.match(await aside().innerText(), /◷ stale · checked/);
  await shot('13-freshness', aside());
});

test('F · 47 decisions open as a few readable cards, the rest in groups that add up, and open to all 47', async () => {
  await show('crowded');
  const drawn = await page.locator('[data-node]').count();
  assert.ok(drawn >= 5 && drawn <= 14, drawn + ' cards');
  const counts = await page.locator('.de-group strong').allInnerTexts();
  assert.equal(counts.reduce((sum, text) => sum + Number(text.match(/\d+/)[0]), 0), 47 - drawn);
  assert.match(await page.locator('.de-frame-heading').innerText(), new RegExp((47 - drawn) + ' more not shown'));
  await shot('14-focus-frame-and-stub');
  await button('Open all groups').click();
  assert.equal(await page.locator('[data-node]').count(), 47);
});

test('F · what the server left out is a button whose list refocuses on each branch', async () => {
  await show('cut');
  assert.match(await page.locator('.de-frame-heading').innerText(), /7 more not shown/);
  await button('7 more, one step away').click();
  assert.equal(await aside().getByRole('listitem').count(), 7);
  for (let i = 2; i <= 8; i++) {
    await button('Rule not loaded ' + (i - 1)).click();
    assert.equal(await page.locator('output').innerText(), 'Refocus requested: term-' + i);
  }
});

test('workspace switch clears choices, open scope input and view settings on an identical snapshot', async () => {
  await show('multi');
  await page.getByRole('checkbox').check();
  await openConflict();
  await button('Replace the old rule').click();
  await openConflict();
  await page.getByLabel('Scope', { exact: true }).fill('First workspace only');
  await page.evaluate(() => window.updateHost('multi', 'second'));
  assert.equal(await aside().count(), 0);
  assert.equal(await page.getByRole('checkbox').isChecked(), false);
  assert.equal(await edge('conflict').count(), 2);
  await edge('conflict').last().getByRole('button').click();
  assert.equal(await page.getByLabel('Scope', { exact: true }).inputValue(), '');
  assert.equal(await button('Keep both with a scope').isDisabled(), true);
  assert.equal(await readCommit(), null);
});

test('unknown policy offers conflict inspection without write actions', async () => {
  await show('unknown-policy');
  assert.equal(await button('Save decision').count() + await button('Send for review').count(), 0);
  await openConflict();
  assert.match(await aside().innerText(), /Customer data stays in the EU/);
  assert.equal(await button('Replace the old rule').count() + await button('Keep both with a scope').count(), 0);
  assert.equal(await readCommit(), null);
});

test('stored stale conflict has a persistent cue on a computed graph', async () => {
  await show('stale');
  assert.match(await page.locator('.de-header').innerText(), /computed now/);
  assert.match(await edge('conflict').getByRole('button').innerText(), /conflict.*◷ stale/);
});

test('outstanding read becomes unavailable when loading ends without inputs', async () => {
  await page.evaluate(() => window.loadCase('missing'));
  await page.evaluate(() => window.updateHost('missing', 'first', true));
  assert.match(await page.getByRole('status').innerText(), /Loading decision effects/);
  await page.evaluate(() => window.updateHost('missing', 'first', false));
  assert.match(await page.getByRole('status').innerText(), /unavailable/);
});

test('rejected direct save shows a pending link and retries the preserved scope', async () => {
  await show('reject');
  await openConflict();
  await page.getByLabel('Scope', { exact: true }).fill('Billing only');
  await button('Keep both with a scope').click();
  assert.equal(await readCommit(), null);
  await button('Save decision').click();
  assert.equal(await page.getByRole('alert').innerText(), 'Write rejected');
  assert.equal(await edge('settled').count(), 0);
  await edge('pending').getByRole('button', { name: 'pending: scoped' }).click();
  assert.equal(await page.getByLabel('Scope', { exact: true }).inputValue(), 'Billing only');
  await button('Close detail').click();
  await button('Save decision').click();
  assert.equal(await edge('settled').getByRole('button').innerText(), 'scoped');
  assert.equal((await readCommit()).answers.eu.scope, 'Billing only');
});

test('standing dependencies render suggested dashed and confirmed solid by default', async () => {
  await show('standing-marks');
  const stroke = source => page.locator(`[data-edge="depends_on"][data-source="${source}"][data-target="vendor"] path`)
    .evaluate(el => getComputedStyle(el).strokeDasharray);
  assert.notEqual(await stroke('growth'), 'none');
  assert.equal(await stroke('support'), 'none');
});

for (const mode of ['dashed', 'treat_as_real', 'suggest_only']) {
  test('A10 pilot preview through the adapter: ' + mode, async () => {
    await show(mode);
    const only = mode === 'suggest_only';
    const dashed = mode === 'dashed';
    assert.equal(await edge('replaces').getAttribute('data-target'), 'pilot');
    assert.match(await bar().innerText(), new RegExp('0 conflicts · 1 replaced · ' + (only ? 0 : 2) + ' to review'));
    assert.equal(await page.locator('[data-review]').count(), only ? 0 : 2);
    assert.equal(await edge('depends_on').count(), only ? 0 : 2);
    assert.equal(await edge('ripple').count(), 0);
    if (only) return;
    for (const [id, target, hop] of [['billing', 'pilot', 1], ['reminder', 'billing', 2]]) {
      const link = page.locator(`[data-edge="depends_on"][data-source="${id}"][data-target="${target}"]`);
      assert.equal(await link.locator('path').evaluate(el => getComputedStyle(el).strokeDasharray !== 'none'), dashed);
      assert.equal((await link.getByRole('button').innerText()).includes('suggested'), dashed);
      assert.equal(await node(id).getByRole('button').getAttribute('data-review'), String(hop));
      assert.equal((await node(id).getByRole('button').innerText()).includes('via suggested link'), dashed);
      await link.getByRole('button').click();
      assert.match(await aside().innerText(), /Suggested by decision dependencies/);
      const previous = await page.evaluate(() => window.lastLink);
      await button('Confirm').click();
      assert.deepEqual(await page.evaluate(() => window.lastLink), previous);
      await button('Save link change').click();
      assert.deepEqual(await page.evaluate(() => window.lastLink), ['confirm', id, target]);
      await button('Close detail').click();
    }
  });
}

test('H2 standing billing lists one suggestion with host-controlled actions', async () => {
  for (const name of ['billing-list', 'readonly']) {
    await show(name);
    await node('billing').getByRole('button').click();
    const rows = aside().getByLabel('Suggested links').getByRole('listitem');
    assert.equal(await rows.count(), 1);
    assert.match(await rows.innerText(), /Pilots get a 30-day free period/);
    assert.match(await rows.innerText(), /Billing begins when the free period ends/);
    for (const action of ['Confirm', 'Remove']) {
      assert.equal(await button(action).count(), name === 'readonly' ? 0 : 1);
      if (name === 'readonly') continue;
      const previous = await page.evaluate(() => window.lastLink);
      await button(action).click();
      assert.deepEqual(await page.evaluate(() => window.lastLink), previous);
      await button('Save link change').click();
      assert.deepEqual(await page.evaluate(() => window.lastLink), [action.toLowerCase(), 'billing', 'pilot']);
    }
  }
});

// Read painted CSS colours as sRGB bytes, including color-mix() used by tinted surfaces.
async function paint(element, property) {
  return element.first().evaluate((el, name) => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = getComputedStyle(el)[name];
    ctx.fillRect(0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
  }, property);
}

function contrast(a, b, minimum, label) {
  const luminance = rgb => rgb.reduce((sum, byte, i) => {
    const s = byte / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  }, 0);
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  const ratio = (high + 0.05) / (low + 0.05);
  assert.ok(ratio >= minimum, label + ' contrast ' + ratio.toFixed(2));
}

async function checkNodeColours(mode) {
  const view = page.locator('.de-view');
  assert.equal(await view.evaluate(el => getComputedStyle(el).colorScheme), mode);
  const bg = await paint(view, 'backgroundColor');
  assert.deepEqual(bg, mode === 'dark' ? [4, 6, 19] : [255, 255, 255]);
  const card = await paint(aside(), 'backgroundColor');
  const partner = await paint(node('eu').locator('button'), 'backgroundColor');
  assert.deepEqual(card, mode === 'dark' ? [17, 23, 39] : [255, 255, 255]);
  assert.notDeepEqual(partner, card);
  contrast(await paint(node('eu').locator('strong'), 'color'), partner, 4.5, 'Node label');
  contrast(await paint(aside(), 'color'), card, 4.5, 'Conflict panel');
  const ghost = node('A').locator('button');
  const ghostBg = await paint(ghost, 'backgroundColor');
  assert.notDeepEqual(ghostBg, card);
  const teal = await paint(ghost, 'borderTopColor');
  const red = await paint(aside().locator('.de-pair strong'), 'borderLeftColor');
  const warning = await paint(node('support').locator('button'), 'borderTopColor');
  const neutral = await paint(view.locator('.de-meta'), 'color');
  assert.equal(new Set([teal, red, warning, neutral].map(String)).size, 4);
  // Compare semantic colours to the design-system defaults, independently of the stylesheet.
  const expected = mode === 'dark'
    ? [[110, 237, 220], [248, 113, 113], [250, 204, 21]]
    : [[14, 124, 109], [185, 28, 28], [180, 83, 9]];
  for (const [index, actual] of [teal, red, warning].entries()) {
    assert.ok(actual.every((v, i) => Math.abs(v - expected[index][i]) <= 1), 'Semantic colour ' + actual);
  }
  contrast(teal, ghostBg, 3, 'Ghost border');
  contrast(await paint(ghost, 'color'), ghostBg, 4.5, 'Ghost label');
  contrast(red, card, 4.5, 'Conflict button');
  assert.deepEqual(await paint(edge('conflict').locator('button'), 'color'), red);
  const review = node('support').locator('button');
  const reviewBg = await paint(review, 'backgroundColor');
  contrast(warning, reviewBg, 3, 'Review border');
  contrast(await paint(review.locator('.de-meta'), 'color'), reviewBg, 4.5, 'Review metadata');
  return { teal, red, warning, neutral };
}

async function checkEdge(kind, colour) {
  const line = edge(kind).locator('path').first();
  assert.deepEqual(await paint(line, 'stroke'), colour, kind);
  const marker = await line.getAttribute('marker-end');
  const markerPath = page.locator('[id="' + marker.slice(5, -1) + '"] path');
  assert.deepEqual(await paint(markerPath, 'fill'), colour, kind + ' arrow');
  contrast(colour, await paint(page.locator('.de-frame'), 'backgroundColor'), 3, kind);
}

for (const mode of ['dark', 'light']) {
  test('effects theme rendering and contrast in ' + mode, async () => {
    const load = name => page.evaluate(([name, mode]) =>
      window.loadCase(name, mode === 'dark' ? {} : { mode }), [name, mode]);
    await load('email');
    await openConflict();
    const { teal, red, warning, neutral } = await checkNodeColours(mode);
    await checkEdge('replaces', teal);
    await checkEdge('conflict', red);
    await checkEdge('ripple', warning);
    await checkEdge('comes_from', neutral);
    await shot('effects-theme-' + mode);
    await button('Replace the old rule').click();
    assert.equal(await readCommit(), null);
    await button('Save decision').click();
    await checkEdge('settled', neutral);
    await load('multi');
    await openConflict();
    await button('Replace the old rule').click();
    await checkEdge('pending', neutral);
    await load('refunds');
    await page.getByRole('checkbox', { name: 'Show retired' }).check();
    await checkEdge('supersedes', neutral);
    await load('standing');
    await node('exports').getByRole('button').click();
    await button('Why?').click();
    await checkEdge('why', teal);
    await load('dashed');
    await checkEdge('depends_on', neutral);
    assert.notEqual(await edge('depends_on').locator('path').first().evaluate(el => getComputedStyle(el).strokeDasharray), 'none');
  });
}

test('mounted overlay follows host tokens and graph theme precedence without losing the panel', async () => {
  await show('email');
  await openConflict();
  await page.addStyleTag({ content: '#root { --background: 195 50% 96%; --danger: 0 80% 30%; --ring: 220 70% 30% }' });
  await page.evaluate(() => window.updateHost('email', 'first', false, undefined, {
    mode: 'dark', theme: { mode: 'light', palette: { node: 'rgb(213, 232, 231)' } },
  }));
  assert.equal(await page.locator('.de-view').evaluate(el => getComputedStyle(el).colorScheme), 'light');
  assert.deepEqual(await paint(page.locator('.de-view'), 'backgroundColor'), [240, 247, 250]);
  assert.deepEqual(await paint(node('eu').locator('button'), 'borderTopColor'), [138, 15, 15]);
  assert.deepEqual(await paint(aside().locator('.de-pair strong'), 'borderLeftColor'), [138, 15, 15]);
  await date('2026-11-01');
  assert.deepEqual(await paint(node('eu').locator('button'), 'backgroundColor'), [213, 232, 231]);
});

test('R1 conflict fill and border survive a simultaneous review', async () => {
  await show('multi');
  const colours = locator => locator.evaluate(el => {
    const css = getComputedStyle(el);
    return [css.backgroundColor, css.borderTopColor];
  });
  const both = node('growth').getByRole('button');
  assert.match(await both.innerText(), /Would need review/);
  assert.deepEqual(await colours(both), await colours(node('eu').getByRole('button')));
  assert.notDeepEqual(await colours(both), await colours(node('support').getByRole('button')));
});

test('R1 node list spacing stays inside the node detail', async () => {
  await show('cut');
  await button('7 more, one step away').click();
  const list = aside().getByRole('list');
  const spacing = el => [getComputedStyle(el).marginBlockStart, getComputedStyle(el).paddingInlineStart];
  const overflow = await list.evaluate(spacing);
  await show('billing-list');
  await node('billing').getByRole('button').click();
  assert.deepEqual(await page.getByLabel('Suggested links').getByRole('list').evaluate(spacing), overflow);
  await show('email');
  await node('vendor').getByRole('button').click();
  assert.notDeepEqual(await aside().getByRole('list').first().evaluate(spacing), overflow);
});

const weekly = 'dec_2a14b0292f45';
const schedule = 'dec_f3af21529846';
const dose = 'dec_f1c21dfeabdd';
const amendment = 'db338299-af75-4e54-974f-bdd88e7ac4ce';
const historyCases = [
  ['T1', weekly, '2025-12-15', [schedule], [weekly]],
  ['T2', 'dec_ced77a8a5a71', '2026-04-01', ['dec_44068cc92565'], ['dec_ced77a8a5a71']],
  ['T3', 'dec_ca6e932d60f9', '2026-04-01', ['dec_dbe5a7046262'], ['dec_ca6e932d60f9']],
  ['T4', weekly, '2026-02-15', [weekly, dose, amendment], [schedule]],
];

async function dragTo(page, day) {
  await page.$eval('input[type=range]', (el, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, Date.parse(value) / 86400000);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, day);
}

for (const [name, id, day, visible, hidden] of historyCases) {
  test(name + ' reads the selected date and draws the recorded ripple', async t => {
    await show(id);
    if (id === weekly) { await page.waitForFunction(() => Number(document.querySelector('input[type=range]')?.min) === Date.parse('2025-10-01') / 86400000); }
    await dragTo(page, day);
    for (const id of visible) await page.waitForSelector('[data-node="' + id + '"]');
    assert.ok((await page.evaluate(() => window.historyReads)).some(o => o.as_of === day && o.show_retired === false));
    for (const id of hidden) assert.equal(await page.$('[data-node="' + id + '"]'), null);
  });
}

test('T5 and T6 show retired rules and restore the original today view', async t => {
    const id = weekly;
    await show(id);
    await page.waitForFunction(() => Number(document.querySelector('input[type=range]')?.min) === Date.parse('2025-10-01') / 86400000);
    const ids = () => page.$$eval('[data-node]', nodes => nodes.map(n => n.dataset.node).sort());
    const initial = await ids();
    assert.ok(initial.includes(weekly) && !initial.includes(schedule));
    await page.click('.de-time input[type=checkbox]');
    await page.waitForSelector('[data-node="' + schedule + '"]');
    await page.click('.de-time input[type=checkbox]');
    await page.waitForFunction(() => !document.querySelector('[data-node="dec_f3af21529846"]'));
    await dragTo(page, '2025-12-15');
    await page.waitForSelector('[data-node="' + schedule + '"]');
    await page.click('.de-time button');
    await page.waitForSelector('[data-node="' + weekly + '"]');
    assert.deepEqual(await ids(), initial);
    assert.deepEqual((await page.evaluate(() => window.historyReads)).slice(-4), [
      { as_of: '2026-11-28', show_retired: true }, { as_of: '2026-11-28', show_retired: false },
      { as_of: '2025-12-15', show_retired: false }, { as_of: '2026-11-28', show_retired: false },
    ]);
    const warnings = [];
    page.on('console', msg => { if (['warning', 'warn'].includes(msg.type())) warnings.push(msg.text()); });
    await dragTo(page, '2025-12-16');
    await page.waitForSelector('[role=alert]');
    assert.deepEqual(await ids(), initial);
    assert.equal(warnings.length, 1);
});

test('held and superseded reads keep the date statement with the drawn rules', async () => {
  await show(weekly);
  await page.waitForSelector('input[type=range]:enabled');
  await page.evaluate(() => {
    window.holdHistory = (options, signal) => {
      if (options.as_of === '2025-12-15') return new Promise(resolve => {
        window.releaseEarlier = resolve;
        window.earlierSignal = signal;
      });
    };
  });
  await dragTo(page, '2025-12-15');
  await page.waitForFunction(() => Boolean(window.releaseEarlier));
  const label = page.locator('.de-date-label strong');
  const canvas = page.locator('.de-canvas');
  const ids = () => page.$$eval('[data-node]', nodes => nodes.map(n => n.dataset.node).sort());
  const original = await ids();
  assert.ok(original.includes(weekly) && !original.includes(schedule));
  assert.equal(await label.innerText(), '28 Nov 2026 (today)');
  assert.equal(await page.locator('.de-date-label [role=status]').innerText(), 'Loading 15 Dec 2025…');
  assert.equal(await canvas.getAttribute('aria-busy'), 'true');
  assert.ok(await canvas.evaluate(el => Number(getComputedStyle(el).opacity) < 1));

  await dragTo(page, '2026-02-15');
  await page.waitForSelector('.de-canvas[aria-busy=false]');
  assert.ok(await page.evaluate(() => window.earlierSignal.aborted));
  const final = await ids();
  assert.ok(final.includes(dose) && !final.includes(schedule));
  await page.evaluate(async () => {
    window.releaseEarlier();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert.deepEqual(await ids(), final);
  assert.equal(await label.innerText(), '15 Feb 2026');
  assert.equal(await page.locator('.de-date-label [role=status], [role=alert]').count(), 0);
});

test('a hung range read times out and the available slider dates still work', async () => {
  await page.clock.install();
  await page.evaluate(() => {
    window.holdHistory = (options, signal) => {
      if (options.show_retired) {
        window.rangeSignal = signal;
        return new Promise(() => {});
      }
    };
  });
  await show(weekly);
  await page.waitForSelector('input[type=range]:disabled');
  await page.clock.fastForward(10001);
  await page.waitForSelector('input[type=range]:enabled');
  assert.ok(await page.evaluate(() => window.rangeSignal.aborted));
  assert.match(await page.locator('[role=alert]').innerText(), /full date range/);
  await dragTo(page, '2026-02-15');
  assert.equal(await page.locator('.de-date-label strong').innerText(), '15 Feb 2026');
});

// WEB-REFINE-EFFECTS-1 fix r2: on a phone the side column is not a short scroll box, so the whole legend is in view
// above the map heading (it was cut at 42dvh under the "N decisions · N links" row).
for (const width of [390, 320]) test(`phone ${width}: the whole legend is visible, nothing scrolls inside the side column`, async () => {
  await page.setViewportSize({ width, height: 844 });
  await show('email');
  const box = await page.evaluate(() => {
    const side = document.querySelector('.de-sidebar');
    const last = [...side.querySelectorAll('.de-legend li')].at(-1).getBoundingClientRect();
    const heading = document.querySelector('.de-frame-heading')?.getBoundingClientRect();
    const s = side.getBoundingClientRect();
    return { inner: side.scrollHeight - side.clientHeight, lastBottom: last.bottom, sideBottom: s.bottom, headingTop: heading?.top };
  });
  assert.equal(box.inner, 0);
  assert.ok(box.lastBottom <= box.sideBottom, JSON.stringify(box));
  if (box.headingTop != null) assert.ok(box.lastBottom <= box.headingTop, JSON.stringify(box));
});
