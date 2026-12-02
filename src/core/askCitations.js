/**
 * Citations in an Ask answer, shown to a person (BUG-WEB-ASK-RAW-IDS-1).
 *
 * The server's answer text cites the records it used by id (`[dec_3808040e409f]`, or the lenticular `【...】` and
 * fullwidth `［...］` brackets some models write): the ask contract says so, and SDK, API and MCP readers keep those
 * ids to follow up on a record. A person reads the answer here, so each citation is shown as the cited record's short
 * title, which opens that record the way its evidence row does. The id stays in the click target (`data-item-id` and
 * the selection payload), so no provenance is lost. Nothing in the server reply is rewritten.
 *
 * Pure: `citationParts` splits a text into plain text and citation parts, which AskResult renders.
 */

// 1. Constants

/** A bracketed citation in ASCII, lenticular (U+3010/3011) or fullwidth (U+FF3B/FF3D) brackets. */
const BRACKETED = /[[【［]([^[\]【】［］\n]+)[\]】］]/g;
/** Every character read in place of an id's own `-` (core `ask_citation_variants.ID_HYPHENS`): ASCII, U+2010..U+2015,
 * minus, small em dash, small and fullwidth hyphen-minus, soft hyphen. Each is one UTF-16 unit. */
const ID_HYPHEN_CHARS = '\\-\u2010-\u2015\u2212\uFE58\uFE63\uFF0D\u00AD';
const ID_HYPHENS = new RegExp(`[${ID_HYPHEN_CHARS}]`, 'g');
/** Hyphens that continue an id-like word (core `_WORD_HYPHENS`). Prose dashes (figure, en, em, horizontal bar, small
 * em) are not in it, so `dec_3808040e409f—the` is an id followed by a dash, not one longer word. */
const WORD_HYPHEN_CHARS = '\\-\u2010\u2011\u2212\uFE63\uFF0D\u00AD';
const WORD_HYPHENS = new RegExp(`[${WORD_HYPHEN_CHARS}]`, 'g');
/** Not glued to a longer id-like word on either side (core `_BEFORE` / `_AFTER`). */
const BEFORE = `(?<![A-Za-z0-9_])(?<![A-Za-z0-9_][.${WORD_HYPHEN_CHARS}])`;
const AFTER = `(?![A-Za-z0-9_])(?![.${WORD_HYPHEN_CHARS}][A-Za-z0-9_])`;
/** An id-like token in prose (core `ask._ID_TOKEN`), read on text whose word hyphens are `-`. */
const ID_TOKEN = /[A-Za-z0-9][A-Za-z0-9_.-]*/g;
/** The strict machine-id shapes the server mints: a decision id and a UUID. Only these, when they name no record the
 * answer carries, are shown as an unlisted-source marker; any other unknown word stays as written. */
const STRICT_ID = /^(?:dec_[0-9a-f]{12}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
/** Shortest hex prefix read as a citation, and shortest id read without brackets (core `ask.MIN_ID_PREFIX`). */
const MIN_ID_PREFIX = 8;
/** Longest short title, in characters. */
const TITLE_MAX = 60;
/** Longest full text carried in a citation's tooltip. */
const TOOLTIP_MAX = 300;

// 2. Public API

/**
 * The records an answer can cite, by id: evidence rows, the current decision and what it replaced, and the related
 * decisions and notes. Each is `{item_id, content}`, the shape `evidenceSelection` takes.
 * @param {Object} result - a normalized ask result (normalizeAskResponse)
 * @returns {Map<string, {item_id: string, content: string}>}
 */
export function citableRecords(result) {
  const records = new Map();
  const add = (id, content) => {
    if (id === undefined || id === null || id === '') return;
    const key = String(id);
    const text = typeof content === 'string' || typeof content === 'number' ? String(content) : '';
    if (!records.has(key) || (!records.get(key).content && text)) records.set(key, { item_id: key, content: text });
  };
  if (!result) return records;
  for (const item of result.evidence || []) add(item.item_id, item.content);
  if (result.decision) {
    add(result.decision.decision_id, result.decision.content);
    for (const row of result.decision.replaced || []) add(row.decision_id, row.content);
  }
  for (const row of [...(result.related_decisions || []), ...(result.related_notes || [])]) add(row.id, row.text);
  return records;
}

/**
 * `text` as parts: `{text}` for plain text and `{cite: [{item_id, content, label, unresolved?}], bare}` for a citation.
 * Only a citation that positively names a known record is replaced, by that record's short title (fix r1, review M1):
 *  - in brackets, each name must be a known id (case and Unicode hyphens aside) or a unique hex prefix of 8+ characters;
 *  - in prose, a known id written whole (8+ characters, any hyphen variant at its own hyphen positions, not glued to a
 *    longer word) or a unique hex prefix of 8+ characters, the same reading core's citation matcher uses (review M2).
 * A citation of the strict server id shape (`dec_` + 12 hex, a UUID) that names no record the answer carries is never
 * erased and never shown raw: it becomes an `unresolved` cite, which the view shows as a neutral "source" marker with
 * the id only in its tooltip and `data-item-id`. Everything else (`mem_limit`, `item_count`, `[1]`, `[LOAD-02]`, the
 * punctuation around a citation) stays exactly as written.
 * `bare` is true when the citation is shown in the flow of the sentence with no brackets: it stood bare in the prose,
 * or the words just before it already are the record's title (server text such as `It replaced: We deploy on Netlify.
 * [dec_...]`), in which case those words become the citation, not a repeat.
 * @param {string} text
 * @param {Map<string, {item_id: string, content: string}>} records - from citableRecords
 * @returns {Array<{text: string} | {cite: Array<{item_id: string, content: string, label: string, unresolved?: boolean}>, bare: boolean}>}
 */
export function citationParts(text, records) {
  if (typeof text !== 'string' || text === '') return [];
  const lookup = buildLookup(records);
  const brackets = bracketHits(text, lookup);
  const bare = bareHits(text, lookup).filter((hit) => !brackets.some((b) => hit.start < b.end && b.start < hit.end));
  const hits = [...brackets, ...bare].sort((x, y) => x.start - y.start);
  const parts = [];
  let at = 0;
  for (const hit of hits) {
    if (hit.start < at) continue;
    const before = text.slice(at, hit.start);
    const single = !hit.bare && hit.cite.length === 1 && !hit.cite[0].unresolved;
    const named = single ? namedBefore(before, hit.cite[0].label, text.slice(hit.end)) : null;
    if (named) {
      if (named.before) parts.push({ text: named.before });
      parts.push({ cite: [{ ...hit.cite[0], label: named.label }], bare: true });
      if (named.tail) parts.push({ text: named.tail });
    } else {
      if (before) parts.push({ text: before });
      parts.push({ cite: hit.cite, bare: hit.bare });
    }
    at = hit.end;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return mergeAdjacentCites(mergeText(parts));
}

/** `text` with its citations taken out (no ids, no titles), for comparing an answer with a record's own text. */
export function withoutCitations(text, records) {
  return citationParts(text, records)
    .filter((part) => 'text' in part)
    .map((part) => part.text)
    .join('')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
}

/**
 * A record's short title: a note's first line, or a decision's text up to its first clause break (`: `, `. `, `; `,
 * a spaced dash), at most TITLE_MAX characters, cut at a word.
 */
export function citationLabel(content) {
  const first = String(content || '').trim().split('\n')[0].trim().replace(/\s+/g, ' ');
  if (!first) return 'Source';
  const brk = first.search(/: |\. |; | [—–] /);
  let title = brk > 0 && brk <= 80 ? first.slice(0, brk) : first.replace(/[.;:]$/, '');
  if (title.length > TITLE_MAX) {
    const space = title.lastIndexOf(' ', TITLE_MAX - 1);
    title = `${title.slice(0, space > 20 ? space : TITLE_MAX - 1)}…`;
  }
  return title;
}

/** The full text shown when a person hovers a citation, trimmed to TOOLTIP_MAX characters; '' when it would only
 * repeat the title on screen (`label`). */
export function citationTooltip(content, label = '') {
  const text = String(content || '').trim().replace(/\s+/g, ' ');
  if (!text || text.replace(/[.;:]$/, '') === label) return '';
  return text.length > TOOLTIP_MAX ? `${text.slice(0, TOOLTIP_MAX - 1)}…` : text;
}

// 3. Helpers

function normalizeId(value) {
  return String(value).replace(ID_HYPHENS, '-').toLowerCase();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Step 1: index the records by their normalized id, so case and hyphen variants of an id still find it. Two records
// whose ids differ only by case or hyphen form share a key that names nothing (null), as in core.
function buildLookup(records) {
  const byId = new Map();
  for (const record of records ? records.values() : []) {
    const key = normalizeId(record.item_id);
    byId.set(key, byId.has(key) && byId.get(key)?.item_id !== record.item_id ? null : record);
  }
  return byId;
}

// Step 2: one name to its record (core `_resolve_citation`): the exact id (case and hyphens aside; outside brackets
// only from MIN_ID_PREFIX characters), else the one id it is a hex prefix of MIN_ID_PREFIX+ characters of. A name two
// records share names nothing.
function resolve(token, lookup, bracketed) {
  const key = normalizeId(token.trim());
  if (!key || (!bracketed && key.length < MIN_ID_PREFIX)) return null;
  if (lookup.has(key)) return lookup.get(key);
  const hex = key.replace(/-/g, '');
  if (hex.length < MIN_ID_PREFIX || !/^[0-9a-f]+$/.test(hex)) return null;
  const matches = [...lookup.keys()].filter((id) => id.startsWith(key));
  return matches.length === 1 ? lookup.get(matches[0]) : null;
}

function citeOf(record) {
  return { item_id: record.item_id, content: record.content, label: citationLabel(record.content) };
}

// A strict server id that names no record this answer carries: kept as provenance, never shown as text.
function unresolvedCite(token) {
  return { item_id: token.trim().replace(ID_HYPHENS, '-'), content: '', label: 'source', unresolved: true };
}

function dedupe(cites) {
  const seen = new Set();
  return cites.filter((cite) => !seen.has(cite.item_id) && seen.add(cite.item_id));
}

// Step 3: a bracket is a citation when every name in it is a known record or a strict server id. Any other bracket
// stays as text (an id inside it is still read by bareHits).
function bracketHits(text, lookup) {
  const hits = [];
  for (const match of text.matchAll(BRACKETED)) {
    const tokens = match[1].split(/[,;]|\s+and\s+/).map((t) => t.trim()).filter(Boolean);
    if (tokens.length === 0) continue;
    const cites = tokens.map((t) => {
      const record = resolve(t, lookup, true);
      if (record) return citeOf(record);
      return STRICT_ID.test(normalizeId(t)) ? unresolvedCite(t) : null;
    });
    if (cites.some((cite) => !cite)) continue;
    hits.push({ start: match.index, end: match.index + match[0].length, cite: dedupe(cites), bare: false });
  }
  return hits;
}

// Step 4: citations standing bare in the prose. (a) Each known id written whole, with any hyphen at its own hyphen
// positions; (b) each id-like token that resolves (a unique hex prefix, `24d92391`). Longest span first, and a span
// overlapping a longer one is dropped, so a shorter id is never read inside a longer one. (c) A token of the strict
// server id shape that names nothing becomes an unresolved cite. Nothing else is touched.
function bareHits(text, lookup) {
  const candidates = [];
  for (const [key, record] of lookup) {
    if (key.length < MIN_ID_PREFIX) continue;
    const pattern = key.split('-').map(escapeRegExp).join(`[${ID_HYPHEN_CHARS}]`);
    for (const m of text.matchAll(new RegExp(`${BEFORE}${pattern}${AFTER}`, 'gi'))) {
      candidates.push({ start: m.index, end: m.index + m[0].length, record });
    }
  }
  const strict = [];
  for (const m of text.replace(WORD_HYPHENS, '-').matchAll(ID_TOKEN)) {
    const token = m[0].replace(/\.+$/, '');
    const span = { start: m.index, end: m.index + token.length };
    const record = resolve(token, lookup, false);
    if (record) candidates.push({ ...span, record });
    else if (STRICT_ID.test(token)) strict.push(span);
  }
  const taken = [];
  const overlaps = (span) => taken.some((t) => span.start < t.end && t.start < span.end);
  for (const c of candidates.sort((x, y) => y.end - y.start - (x.end - x.start) || x.start - y.start)) {
    if (!overlaps(c)) taken.push(c);
  }
  const hits = taken.filter((t) => t.record).map((t) => ({ start: t.start, end: t.end, cite: [citeOf(t.record)], bare: true }));
  for (const span of strict) {
    if (!overlaps(span)) hits.push({ ...span, cite: [unresolvedCite(text.slice(span.start, span.end))], bare: true });
  }
  return hits;
}

// Step 5: the words just before a citation that already are the record's title (closing quote or full stop aside):
// they become the citation. A full stop the text repeats right after the citation is not kept twice.
function namedBefore(before, label, after) {
  const trimmed = before.replace(/\s+$/, '');
  const tail = /[.”"']*$/.exec(trimmed)[0];
  const core = trimmed.slice(0, trimmed.length - tail.length);
  if (!label || label.endsWith('…') || !core.endsWith(label)) return null;
  const start = core.length - label.length;
  if (start > 0 && /[A-Za-z0-9]/.test(core[start - 1])) return null;
  const keptTail = tail.endsWith('.') && after.startsWith('.') ? tail.slice(0, -1) : tail;
  return { before: core.slice(0, start), label: core.slice(start), tail: keptTail };
}

// Step 6: bracketed citations written back to back (`【a】【b】`, `[a] [b]`) read as one list, `(A; B)`, not `(A)(B)`.
function mergeAdjacentCites(parts) {
  const out = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    const gap = last && 'text' in last && /^\s*$/.test(last.text) ? out[out.length - 2] : null;
    const prev = last && 'cite' in last ? last : gap;
    if ('cite' in part && !part.bare && prev && 'cite' in prev && !prev.bare) {
      if (prev === gap) out.pop();
      const ids = new Set(prev.cite.map((c) => c.item_id));
      prev.cite = [...prev.cite, ...part.cite.filter((c) => !ids.has(c.item_id))];
    } else out.push(part);
  }
  return out;
}

function mergeText(parts) {
  const out = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if ('text' in part && last && 'text' in last) last.text += part.text;
    else out.push(part);
  }
  return out;
}
