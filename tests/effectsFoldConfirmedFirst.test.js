// BUG-GRAPH-FOLD-CONFIRMED-FIRST-1: a hidden decision that any confirmed path reaches, up or down, is grouped as
// confirmed. It is "suggested" only when every path to it needs a link nobody confirmed (dashed).
import { describe, expect, it } from 'vitest';
import { foldLabel, foldNote, foldsOf, unfold } from '../src/components/effects/folds.js';

const dep = (source, target, dashed = false) => ({ source, target, dashed, kind: 'depends_on' });
const said = (shown, hidden, links) => [...foldsOf(shown, hidden, links, shown[0])]
  .map(([anchor, fold]) => [anchor, foldLabel(fold), foldNote(fold)]);

/** A seeded generator, so a failing graph can be made again. */
function random(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Small graphs with cycles, loose decisions and every kind of link. */
function generated(seed) {
  const next = random(seed);
  const pick = list => list[Math.floor(next() * list.length)];
  const ids = Array.from({ length: 4 + Math.floor(next() * 30) }, (_, i) => 'n' + i);
  const shown = ids.slice(0, 1 + Math.floor(next() * 3));
  const links = Array.from({ length: Math.floor(next() * ids.length * 2) }, () => ({
    source: pick(ids), target: pick(ids), dashed: next() < 0.35, kind: pick(['depends_on', 'depends_on', 'ripple', 'comes_from']),
  }));
  return { shown, hidden: ids.slice(shown.length), links, next };
}

const shuffled = (list, next) => list.map(item => [next(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);

/** Everything some path of ``links`` ties to a drawn box, in any direction. */
function tied(shown, links) {
  const seen = new Set(shown);
  for (let grew = true; grew;) {
    grew = false;
    for (const { source, target } of links) {
      if (seen.has(source) === seen.has(target)) continue;
      seen.add(source).add(target);
      grew = true;
    }
  }
  return seen;
}

const groups = folds => Object.fromEntries([...folds].map(([anchor, f]) => [anchor,
  { way: f.way, ids: [...f.ids].sort(), next: [...f.next].sort(), suggested: [...f.suggested].sort() }]));

describe('a confirmed path wins over a suggested one', () => {
  it('keeps the confirmed group above B when A has only a suggestion below it', () => {
    const links = [dep('B', 'X'), dep('X', 'A', true)];
    expect(said(['A', 'B'], ['X'], links)).toEqual([['B', 'It depends on 1 more', '']]);
    expect(said(['A', 'B'], ['X'], [...links].reverse())).toEqual([['B', 'It depends on 1 more', '']]);
  });

  it('counts the decisions behind that one as confirmed too', () => {
    const links = [dep('B', 'X'), dep('X', 'Y'), dep('X', 'A', true), dep('Y', 'A', true)];
    expect(said(['A', 'B'], ['X', 'Y'], links)).toEqual([['B', 'It depends on 2 more', '']]);
  });

  it('counts a confirmed path that turns as confirmed', () => {
    // B -> up to P -> down to X is confirmed throughout; A only suggests that X depends on it.
    const links = [dep('B', 'P'), dep('X', 'P'), dep('X', 'A', true)];
    expect(said(['A', 'B'], ['P', 'X'], links)).toEqual([['B', '2 more around it', '']]);
  });

  it('over generated graphs: suggested only without a confirmed path, nothing lost or twice, link order free', () => {
    for (let seed = 1; seed <= 600; seed++) {
      const { shown, hidden, links, next } = generated(seed);
      const folds = foldsOf(shown, hidden, links, shown[0]);
      const all = [...folds.values()].flatMap(f => f.ids);
      expect([...all].sort(), 'seed ' + seed).toEqual([...hidden].sort());
      const sure = tied(shown, links.filter(l => !l.dashed));
      const any = tied(shown, links);
      const want = hidden.filter(id => any.has(id) && !sure.has(id)).sort();
      expect([...folds.values()].flatMap(f => f.suggested).sort(), 'seed ' + seed).toEqual(want);
      for (let i = 0; i < 3; i++) {
        expect(groups(foldsOf(shown, hidden, shuffled(links, next), shown[0])), 'seed ' + seed).toEqual(groups(folds));
      }
      const opened = new Set(shown.filter(() => next() < 0.7));
      const seen = unfold(shown, hidden, links, shown[0], opened);
      const left = seen.closed.flatMap(f => f.ids);
      expect(new Set(left).size, 'seed ' + seed).toBe(left.length);
      expect(left.length + seen.drawn.size, 'seed ' + seed).toBe(shown.length + hidden.length);
    }
  });
});
