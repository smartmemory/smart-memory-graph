// =============================================================================
// What a card says and how big it is (BUG-WEB-EFFECTS-VIEW-UNREADABLE-AT-SIZE-1)
// =============================================================================
// A card is as high as its words. The layout needs that height before anything is drawn, so the words are measured on
// a canvas in the page's own font; without a page (server render, unit tests) their width is estimated.

import { COLUMN } from './layeredLayout';

const PAD = { x: 12, y: 8 };
const BORDER = 4;                 // the widest border a card can have (needs review)
const INNER = COLUMN - 2 * PAD.x - 2 * BORDER;
const TITLE = { weight: 600, size: 14, line: 18, lines: 4 };
const SMALL = { weight: 600, size: 12, line: 16 };
const TAG = { pad: 12, gap: 3, line: 18 };
const NAME = { weight: 500, size: 12, line: 17 };
const NOTE = { width: 200, lines: 2 };
/** A button hung under a card: its height and the gap above the next thing. */
export const FOOT = 26;
const LABEL_CHARS = 96;

// =============================================================================
// 1. Words
// =============================================================================

/** A text cut at a word boundary with an ellipsis, never mid-word. The full text stays in the hover title and the
 *  detail panel; stored data is untouched. */
export function clipLabel(text, max = LABEL_CHARS) {
  const value = String(text || '').trim();
  if (value.length <= max) return value;
  const space = value.slice(0, max + 1).lastIndexOf(' ');
  const cut = space >= max * 0.6 ? space : max;
  return value.slice(0, cut).replace(/[\s,;:.\-\u2013\u2014(]+$/, '') + '\u2026';
}

let context;
/** ``(text, style) => width`` in the font family ``family``. */
export function textMeasurer(family) {
  context ??= (typeof document !== 'undefined' && family && document.createElement('canvas').getContext('2d')) || undefined;
  const known = new Map();
  return (text, { weight, size }) => {
    const key = weight + ' ' + size + ' ' + text;
    if (!known.has(key)) {
      if (context && family) context.font = `${weight} ${size}px ${family}`;
      // Two pixels of slack a word: the page rounds its glyphs a little differently.
      known.set(key, context && family ? context.measureText(text).width + 0.4 : text.length * size * 0.56);
    }
    return known.get(key);
  };
}

/** How many lines ``text`` takes, filled word by word. */
function linesOf(text, style, width, measure) {
  const space = measure(' ', style);
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/)) {
    const wide = measure(word, style);
    if (used && used + space + wide > width) { lines++; used = 0; }
    lines += Math.max(0, Math.ceil(wide / width) - 1);
    used += (used ? space : 0) + (wide > width ? wide % width : wide);
  }
  return lines;
}

/** The whole text when it fits in ``max`` lines, else as many words as fit with an ellipsis. */
function fit(text, style, width, max, measure) {
  const value = String(text || '').trim();
  const lines = linesOf(value, style, width, measure);
  if (lines <= max) return { text: value, lines };
  let [low, high] = [1, value.length];
  while (low < high) {
    const half = Math.ceil((low + high) / 2);
    if (linesOf(clipLabel(value, half), style, width, measure) <= max) low = half;
    else high = half - 1;
  }
  return { text: clipLabel(value, low), lines: max };
}

/** The words printed on a line. The usual kinds print none: the legend names them, and the line's title says them;
 *  a group says its own words. */
export function wordsOf(link) {
  if (link.suggestion || link.partner) return link.label || 'ⓘ';
  if (link.kind === 'why') return link.label === 'derived' ? 'derived' : '';
  return ['depends_on', 'comes_from', 'ripple', 'fold'].includes(link.kind) ? '' : link.label || '';
}

/** Width of those words with the room around them, 0 for none. */
export function wordsWidth(link, measure = textMeasurer()) {
  const words = wordsOf(link);
  return words && Math.ceil(measure(words, SMALL)) + (link.suggestion || link.partner ? 20 : 10);
}

// =============================================================================
// 2. Marks
// =============================================================================

export function areaTitle(area) {
  return area.replace(/[-_]+/g, ' ').replace(/^./, c => c.toUpperCase());
}

/** What a card is: its area when no box names it (WEB-REFINE-EFFECTS-1), else its kind. */
export function cardKind(node, boxed = false) {
  if (node.type === 'note') return 'Source note';
  if (node.type === 'entity') return 'Subject';
  return node.area && !boxed ? areaTitle(node.area) : 'Decision';
}

export function reviewLabel(state) {
  if (state === 'preview') return 'Would need review';
  if (state === 'checking') return 'Checking';
  return 'Needs review';
}

export function formatDate(date) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00Z'));
}

// Use one calendar context for both ends of a replacement, even during replay.
export function cardDateFormatter(nodes, today) {
  const year = today.slice(0, 4);
  const crossYear = nodes.some(n => n.validFrom?.slice(0, 4) !== year || (n.retiredAt && n.retiredAt.slice(0, 4) !== year));
  return crossYear ? date => formatDate(date) + ' ' + date.slice(0, 4) : formatDate;
}

/** ``inMeta``: the review mark is said on the card's first line instead of as a tag (reviewMeta). */
export function nodeState(node, effects, date, choices, cardDate = formatDate, inMeta = false) {
  const today = date === effects.today;
  const focus = node.id === effects.focus;
  const ghost = focus && effects.phase !== 'standing';
  const held = ghost && effects.phase === 'held';
  const review = today ? effects.review.find(r => r.id === node.id && r.state !== 'reviewed') : undefined;
  const retiring = today && effects.phase === 'draft' && effects.replaces.includes(node.id);
  const retired = node.retiredAt && node.retiredAt <= date;
  const conflict = today && effects.conflicts.some(c => (focus || c.id === node.id) && !choices[c.id] && !c.resolution);
  const tags = [];
  if (ghost) tags.push(held ? 'held' : 'proposed');
  if (retiring) tags.push('retiring');
  if (retired) tags.push((node.retirement || 'replaced') + ' ' + cardDate(node.retiredAt));
  if (conflict) tags.push('× conflict');
  if (today && node.viaSuggested && (effects.suggestedLinks ?? 'dashed') === 'dashed') tags.push('via suggested link');
  if (review && !inMeta) tags.push(reviewMeta(review));
  if ((node.ruleKind || node.check) && today) tags.push('check ' + ({ compiled: 'ok', unchecked: '?', stale: 'stale' })[node.check || 'unchecked']);
  const partner = conflict && !focus;
  return { ghost, held, partner, chosen: focus && !ghost, fading: !!(retiring || retired), review, tags };
}

export const reviewMeta = review => reviewLabel(review.state).toLowerCase();

/** A rule by its own name. An id is never shown in place of a name that is not there. */
export const nameOf = node => String(node?.label || '').trim() || 'Unnamed rule';

// =============================================================================
// 3. Size
// =============================================================================

function tagRows(tags, measure) {
  let rows = tags.length ? 1 : 0;
  let used = 0;
  for (const tag of tags) {
    const wide = Math.min(INNER, measure(tag, SMALL) + TAG.pad);
    if (used && used + TAG.gap + wide > INNER) { rows++; used = 0; }
    used += (used ? TAG.gap : 0) + wide;
  }
  return rows;
}

/** The words of a card as they are drawn and the size that holds them. */
export function cardFace(node, label, tags = [], measure = textMeasurer()) {
  if (node.type === 'note') {
    const title = fit(label, { ...SMALL, weight: 500 }, NOTE.width - 2 * PAD.x - 4, NOTE.lines, measure);
    return { title: title.text, clipped: title.text !== String(label || '').trim(), width: NOTE.width, height: title.lines * SMALL.line + 14 };
  }
  const title = fit(label, TITLE, INNER, TITLE.lines, measure);
  const rows = tagRows(tags, measure);
  const height = SMALL.line + 3 + title.lines * TITLE.line + (rows ? 4 + rows * (TAG.line + TAG.gap) : 0) + 2 * PAD.y + 2 * BORDER;
  return { title: title.text, clipped: title.text !== String(label || '').trim(), width: COLUMN, height };
}

/** A group: its count on the first line, what is only suggested (``note``) under it, then each name on its own line. */
export function groupFace(label, names, measure = textMeasurer(), note = '') {
  const lines = [note, ...names].filter(Boolean).map(name => fit(name, NAME, INNER, 1, measure).text);
  return { label, lines, noted: !!note, clipped: true, width: COLUMN, height: TITLE.line + 3 + lines.length * NAME.line + 2 * PAD.y + 2 };
}

export const nodeSize = node => cardFace(node, node.label);
