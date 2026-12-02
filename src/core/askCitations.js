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
/** Hyphens models write inside ids (U+2010..U+2015, minus, small and fullwidth hyphen-minus, soft hyphen). Each is one
 * UTF-16 unit, so mapping them to `-` keeps every position. */
const ID_HYPHENS = /[‐-―−﹘﹣－­]/g;
/** A machine record id: a typed id (`dec_...`, `mem_...`, `fact::...`), a UUID, or a long hex run. Never a word. */
const MACHINE_ID = /^(?:(?:dec|mem|fact|note|ent|item)(?:_|::?)[A-Za-z0-9_:.-]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,})$/i;
/** The same ids where they stand bare in prose (not glued to a longer word). */
const BARE_MACHINE_ID =
  /(?<![A-Za-z0-9_-])(?:(?:dec|mem|fact|note|ent|item)(?:_|::?)[A-Za-z0-9_:-]*[A-Za-z0-9]|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![A-Za-z0-9_-])/gi;
/** Shortest id prefix read as a citation, as the server's matcher reads it (core `ask.MIN_ID_PREFIX`). */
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
 * `text` as parts: `{text}` for plain text and `{cite: [{item_id, content, label}], bare}` for a citation. A citation
 * names one or more known records; `bare` is true when it is shown in the flow of the sentence with no brackets: the
 * id stood bare in the prose, or the words just before the citation already are the record's title (server text such
 * as `It replaced: We deploy on Netlify. [dec_...]`), in which case those words become the citation, not a repeat.
 * A bracket of machine ids none of which is known (an id the model invented) is dropped; any other bracket stays as
 * text.
 * @param {string} text
 * @param {Map<string, {item_id: string, content: string}>} records - from citableRecords
 * @returns {Array<{text: string} | {cite: Array<{item_id: string, content: string, label: string}>, bare: boolean}>}
 */
export function citationParts(text, records) {
  if (typeof text !== 'string' || text === '') return [];
  const lookup = buildLookup(records);
  const hits = [...bracketHits(text, lookup), ...bareHits(text, lookup)].sort((a, b) => a.start - b.start);
  const parts = [];
  let at = 0;
  for (const hit of hits) {
    if (hit.start < at) continue;
    let before = text.slice(at, hit.start);
    if (hit.cite.length === 0) before = before.replace(/[ \t]+$/, '');
    const named = !hit.bare && hit.cite.length === 1 ? namedBefore(before, hit.cite[0].label, text.slice(hit.end)) : null;
    if (named) {
      if (named.before) parts.push({ text: named.before });
      parts.push({ cite: [{ ...hit.cite[0], label: named.label }], bare: true });
      if (named.tail) parts.push({ text: named.tail });
    } else {
      if (before) parts.push({ text: before });
      if (hit.cite.length > 0) parts.push({ cite: hit.cite, bare: hit.bare });
    }
    at = hit.end;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return mergeText(parts);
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

// Step 1: index the records by their normalized id, so case and hyphen variants of an id still find it.
function buildLookup(records) {
  const byId = new Map();
  for (const record of records ? records.values() : []) byId.set(normalizeId(record.item_id), record);
  return byId;
}

// Step 2: one token to its record: the exact id (case and hyphens aside), else the only id it is a long prefix of.
function resolve(token, lookup) {
  const key = normalizeId(token.trim());
  if (!key) return null;
  if (lookup.has(key)) return lookup.get(key);
  if (key.length < MIN_ID_PREFIX) return null;
  const matches = [...lookup.keys()].filter((id) => id.startsWith(key));
  return matches.length === 1 ? lookup.get(matches[0]) : null;
}

function citeOf(record) {
  return { item_id: record.item_id, content: record.content, label: citationLabel(record.content) };
}

// Step 3: a bracket is a citation when every name in it is a known record or a machine id; known ones are shown.
function bracketHits(text, lookup) {
  const hits = [];
  for (const match of text.matchAll(BRACKETED)) {
    const tokens = match[1].split(/[,;]|\s+and\s+/).map((t) => t.trim()).filter(Boolean);
    if (tokens.length === 0) continue;
    const records = tokens.map((t) => resolve(t, lookup));
    const isCitation = tokens.every((t, i) => records[i] || MACHINE_ID.test(normalizeId(t)));
    if (!isCitation) continue;
    const seen = new Set();
    const cite = records.filter((r) => r && !seen.has(r.item_id) && seen.add(r.item_id)).map(citeOf);
    hits.push({ start: match.index, end: match.index + match[0].length, cite, bare: false });
  }
  return hits;
}

// Step 4: a machine id standing bare in the prose: shown as its record when known, dropped when not.
function bareHits(text, lookup) {
  const normalized = text.replace(ID_HYPHENS, '-');
  const hits = [];
  for (const match of normalized.matchAll(BARE_MACHINE_ID)) {
    const record = resolve(match[0], lookup);
    hits.push({ start: match.index, end: match.index + match[0].length, cite: record ? [citeOf(record)] : [], bare: true });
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

function mergeText(parts) {
  const out = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if ('text' in part && last && 'text' in last) last.text += part.text;
    else out.push(part);
  }
  return out;
}
