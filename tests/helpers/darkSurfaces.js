/**
 * Reads what a component would paint in Dark, without mounting it, so branches that are hard to reach (an error, a menu,
 * a replay pill) are measured like the rest. The JSX is compiled to plain calls and walked from the outside in: each
 * element adds its `dark:` colours, opacity and hover state to what it inherits, and every text or icon found is
 * reported with the colour under it. A colour class that is not in the tables throws; nothing is skipped silently.
 */
import { transformSync } from 'esbuild';
import { parseAst } from 'vite';
import { contrast, over, rgb } from './contrast.js';

// Tailwind's default palette, only the shades the package uses in Dark.
const PALETTE = {
  white: '#ffffff', 'slate-100': '#f1f5f9', 'slate-200': '#e2e8f0', 'slate-300': '#cbd5e1', 'slate-400': '#94a3b8',
  'slate-500': '#64748b', 'slate-600': '#475569', 'slate-700': '#334155', 'slate-800': '#1e293b', 'slate-900': '#0f172a',
  'red-200': '#fecaca', 'red-300': '#fca5a5', 'red-400': '#f87171', 'red-500': '#ef4444', 'red-600': '#dc2626',
  'red-700': '#b91c1c', 'red-900': '#7f1d1d', 'red-950': '#450a0a',
  'amber-100': '#fef3c7', 'amber-200': '#fde68a', 'amber-300': '#fcd34d', 'amber-400': '#fbbf24', 'amber-600': '#d97706',
  'amber-700': '#b45309', 'amber-900': '#78350f', 'yellow-300': '#fde047', 'yellow-400': '#facc15', 'yellow-500': '#eab308',
  'yellow-600': '#ca8a04', 'green-300': '#86efac', 'green-400': '#4ade80', 'green-500': '#22c55e', 'green-600': '#16a34a',
  'green-700': '#15803d', 'emerald-400': '#34d399', 'cyan-200': '#a5f3fc', 'cyan-300': '#67e8f9', 'cyan-400': '#22d3ee',
  'cyan-600': '#0891b2', 'cyan-800': '#155e75', 'cyan-900': '#164e63', 'blue-200': '#bfdbfe', 'blue-300': '#93c5fd',
  'blue-400': '#60a5fa', 'blue-500': '#3b82f6', 'blue-600': '#2563eb', 'blue-900': '#1e3a8a', 'indigo-200': '#c7d2fe',
  'indigo-300': '#a5b4fc', 'indigo-400': '#818cf8', 'indigo-900': '#312e81', 'purple-200': '#e9d5ff',
  'purple-300': '#d8b4fe', 'purple-400': '#c084fc', 'purple-500': '#a855f7', 'purple-600': '#9333ea', 'purple-900': '#581c87',
};
// The dark values of the design-system tokens (tokens.cjs DARK), for classes without a `dark:` partner.
const TOKENS = {
  foreground: '#f8fafc', 'muted-foreground': '#94a3b8', card: '#111727', background: '#040613', muted: '#1f2937', accent: '#1f2937',
};
export const CANVAS = rgb(PALETTE['slate-900']);
export const PANEL = rgb(PALETTE['slate-800']);

const NOT_A_COLOUR = /^(\[\d|xs$|sm$|base$|lg$|\dxl$|left$|center$|right$|ellipsis$|transparent$)/;

function colour(value, where) {
  const [name, alpha] = value.split('/');
  const hex = PALETTE[name] ?? TOKENS[name];
  if (!hex) throw new Error(`${where}: colour "${value}" is not in the tables of darkSurfaces.js`);
  return { rgb: rgb(hex), alpha: alpha ? Number(alpha) / 100 : 1 };
}

/** The colours one class string gives in Dark: a `dark:` class beats the plain one; hover is kept apart. */
function classColours(text, where) {
  const found = {};
  for (const token of text.split(/\s+/)) {
    const m = /^((?:[a-z-]+:)*)(text|bg|opacity)-(.+)$/.exec(token);
    if (!m) continue;
    const variants = m[1].split(':').filter(Boolean);
    if (variants.some((v) => v !== 'dark' && v !== 'hover')) continue; // disabled, focus, placeholder, sm
    const key = `${variants.includes('hover') ? 'hover:' : ''}${m[2]}`;
    const rank = variants.includes('dark') ? 2 : 1;
    if ((found[key]?.rank ?? 0) > rank) continue;
    if (m[2] === 'opacity') found[key] = { rank, value: Number(m[3]) / 100 };
    else if (m[3].startsWith('[color:var(--sm-hue')) found[key] = { rank, value: 'data-hue' };
    else if (!NOT_A_COLOUR.test(m[3])) found[key] = { rank, name: m[3] };
  }
  // Looked up only now: a light class that a dark one replaces needs no entry in the table.
  return Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v.name ? colour(v.name, where) : v.value]));
}

const WRAPPERS = { ParenthesizedExpression: 'expression', ChainExpression: 'expression' };
const bare = (n) => (n && WRAPPERS[n.type] ? bare(n[WRAPPERS[n.type]]) : n);
const isElement = (n) => n?.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'h';

function children(n) {
  return Object.entries(n).flatMap(([k, v]) => (k === 'type' ? [] : [].concat(v))).filter((v) => v && typeof v.type === 'string');
}
function find(n, test, out = []) {
  if (test(n)) out.push(n);
  else for (const c of children(n)) find(c, test, out);
  return out;
}

/** Every string an expression can give. Names are looked up in the module; an unknown value counts as an empty string. */
function strings(raw, module) {
  const n = bare(raw);
  if (!n) return [''];
  if (n.type === 'Literal') return [String(n.value ?? '')];
  if (n.type === 'ConditionalExpression') return [...strings(n.consequent, module), ...strings(n.alternate, module)];
  if (n.type === 'LogicalExpression') return [...strings(n.left, module), ...strings(n.right, module)];
  if (n.type === 'Identifier') return module.consts.has(n.name) ? strings(module.consts.get(n.name), module) : [''];
  if (n.type === 'MemberExpression' && !n.computed) return module.fields.get(n.property.name) ?? [''];
  if (n.type === 'BinaryExpression') return strings(n.left, module).flatMap((a) => strings(n.right, module).map((b) => a + b));
  if (n.type === 'TemplateLiteral') {
    return n.quasis.reduce((acc, q, i) => {
      const tail = i < n.expressions.length ? strings(n.expressions[i], module) : [''];
      return acc.flatMap((a) => tail.map((t) => a + q.value.cooked + t));
    }, ['']);
  }
  return [''];
}

function readModule(source) {
  const { code } = transformSync(source, { loader: 'jsx', jsx: 'transform', jsxFactory: 'h', jsxFragment: 'F' });
  const ast = parseAst(code);
  const consts = new Map();
  const fields = new Map();
  for (const d of ast.body.filter((s) => s.type === 'VariableDeclaration').flatMap((s) => s.declarations)) {
    consts.set(d.id.name, d.init);
    for (const p of d.init ? find(d.init, (x) => x.type === 'Property' && x.value.type === 'Literal') : []) {
      fields.set(p.key.name, [...(fields.get(p.key.name) ?? []), String(p.value.value)]);
    }
  }
  // An attribute such as `className` of the host comes last and is never one of ours.
  return { ast, consts, fields };
}

const prop = (props, name) => (props?.type === 'ObjectExpression'
  ? props.properties.find((p) => p.type === 'Property' && (p.key.name ?? p.key.value) === name)?.value : undefined);

function paint(state, own, hover) {
  const opacity = (hover && own['hover:opacity']) || own.opacity || 1;
  const bg = (hover && own['hover:bg']) || own.bg;
  const text = (hover && own['hover:text']) || own.text || state.text;
  return {
    bg: bg ? over(bg.rgb, state.bg, bg.alpha * state.opacity) : state.bg,
    text, opacity: state.opacity * opacity,
  };
}

/** All texts and icons of one component file: `[{ kind, label, classes, hover, ratio }]`, `ratio` null for a data colour. */
export function darkTexts(source, base, where) {
  const module = readModule(source);
  const out = [];
  const report = (kind, label, state, classes, hover) => out.push({
    kind, label, classes, hover, dataHue: state.text === 'data-hue',
    ratio: state.text === 'data-hue' ? null
      : contrast(over(state.text.rgb, state.bg, state.text.alpha * state.opacity), state.bg),
  });

  function visitContent(raw, state, classes, hover) {
    const n = bare(raw);
    if (!n || (n.type === 'Literal' && (typeof n.value !== 'string' || !n.value.trim()))) return;
    if (isElement(n)) { visit(n, state, hover); return; }
    if (n.type === 'ConditionalExpression') { for (const b of [n.consequent, n.alternate]) visitContent(b, state, classes, hover); return; }
    if (n.type === 'LogicalExpression') { visitContent(n.right, state, classes, hover); return; }
    if (n.type === 'Identifier' && n.name === 'undefined') return;
    const inner = find(n, isElement);
    if (inner.length) inner.forEach((e) => visit(e, state, hover));
    else report('text', n.type === 'Literal' ? n.value.trim() : `{${n.type}}`, state, classes, hover);
  }

  function visit(n, state, hovered) {
    const [tag, props, ...content] = n.arguments;
    const name = tag.type === 'Literal' ? tag.value : null;
    if (name === 'svg') {
      const cls = strings(prop(props, 'className'), module);
      for (const c of cls) report('icon', 'svg', paint(state, classColours(c, where), false), c, hovered);
      return;
    }
    for (const c of name ? new Set(strings(prop(props, 'className'), module)) : ['']) {
      const own = classColours(c, where);
      const hovers = !hovered && Object.keys(own).some((k) => k.startsWith('hover:'));
      for (const hover of hovers ? [false, true] : [hovered]) {
        const next = paint(state, own, hover);
        content.forEach((child) => visitContent(child, next, c, hover));
      }
    }
  }

  const start = { bg: base, text: { rgb: rgb(TOKENS.foreground), alpha: 1 }, opacity: 1 };
  find(module.ast, isElement).forEach((e) => visit(e, start, false));
  return out;
}
