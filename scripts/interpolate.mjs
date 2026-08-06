#!/usr/bin/env node
/**
 * Interpolate between any recipes in the corpus.
 *
 * This is what the space buys. Before, only six hardcoded vertices were points
 * and only two fixed triangles could be navigated. Now every surveyed recipe is
 * a point, any set of them is a basis, and the arithmetic does not care whether
 * you hand it two (a line), three (a triangle) or more.
 *
 *   node scripts/interpolate.mjs <id-or-vertex> <id-or-vertex> [...] [--steps N]
 *   node scripts/interpolate.mjs --components
 *   node scripts/interpolate.mjs --list [substring]
 *
 * Examples:
 *   node scripts/interpolate.mjs crumble-delia-best-ever crisp-inspired-taste
 *   node scripts/interpolate.mjs crumble batter          # crosses a wall
 */
import { readFileSync } from 'node:fs';
import { FAMILIES } from '../src/model/families.js';
import { makeBasis, interpolate, componentOf, CONTINUOUS, DIM } from '../src/model/space.js';

const anchors = JSON.parse(readFileSync(new URL('../data/anchors.json', import.meta.url), 'utf8')).anchors;
const args = process.argv.slice(2);
const stepArg = args.indexOf('--steps');
const STEPS = stepArg >= 0 ? Number(args[stepArg + 1]) : 8;
const ids = args.filter((a) => !a.startsWith('--') && a !== String(STEPS));

/** Vertices are points too, and are addressable by their short name. */
function resolve(name) {
  for (const f of Object.values(FAMILIES)) {
    const v = f.basis.points.find((p) => p.key === name);
    if (v) return { key: v.key, label: `${v.label} (vertex)`, point: v.point };
  }
  const a = anchors.find((x) => x.id === name)
    ?? anchors.find((x) => x.id.includes(name));
  if (a) return { key: a.id, label: `${a.source} — ${a.title}`, point: a.point, rating: a.rating };
  return null;
}

if (args.includes('--list')) {
  const q = ids[0];
  for (const a of anchors) {
    if (q && !`${a.id} ${a.source} ${a.title}`.toLowerCase().includes(q.toLowerCase())) continue;
    console.log(`  ${a.id.padEnd(34)} ${a.rating ? `${a.rating}★` : '  -'}  ${a.source} — ${a.title.slice(0, 40)}`);
  }
  process.exit(0);
}

if (args.includes('--components')) {
  const groups = {};
  for (const a of anchors) (groups[a.component] ??= []).push(a);
  console.log('Connected components of the corpus — the regions that CAN be interpolated');
  console.log('internally. Derived from the technique coordinates, not declared.\n');
  for (const [c, list] of Object.entries(groups).sort((a, b) => b[1].length - a[1].length)) {
    console.log(`${String(list.length).padStart(3)}  ${c}`);
    if (list.length <= 4) for (const a of list) console.log(`       ${a.id}`);
  }
  process.exit(0);
}

if (ids.length < 2) {
  console.log('Give at least two recipe ids or vertex names. Try --list or --components.');
  process.exit(1);
}

const points = ids.map((n) => {
  const p = resolve(n);
  if (!p) { console.error(`Not found: ${n}`); process.exit(1); }
  return p;
});

const basis = makeBasis({ key: 'custom', label: 'Custom', points });

console.log(`Basis of ${points.length} point(s) — a ${['point', 'line', 'triangle', 'tetrahedron'][basis.dimension] ?? `${basis.dimension}-simplex`}\n`);
for (const p of points) console.log(`  ${p.key.padEnd(30)} ${componentOf(p.point)}`);

if (basis.spansDiscontinuity) {
  console.log('\n  ** This basis SPANS A TECHNIQUE DISCONTINUITY. **');
  console.log('  Its interior is not a set of recipes; it is arithmetic between two');
  console.log('  things that have no intermediate technique. Shown anyway, flagged.');
}

const SHOW = ['oats', 'butter', 'sugar', 'buttermilk', 'egg', 'nuts'];
console.log(`\n${'t'.padEnd(6)}${SHOW.map((k) => DIM[k].label.slice(0, 6).padStart(7)).join('')}   technique / problems`);

// Only the two-point case walks a single parameter; more points walk the path
// from the first vertex to the centroid and out to the last, which is enough to
// show where the trouble is without pretending a line summarises a simplex.
for (let i = 0; i <= STEPS; i++) {
  const t = i / STEPS;
  const coords = {};
  if (points.length === 2) {
    coords[points[0].key] = 1 - t;
    coords[points[1].key] = t;
  } else {
    for (const p of points) coords[p.key] = 1 / points.length;
    coords[points[0].key] = (1 - t) + t / points.length;
    coords[points[points.length - 1].key] = t * (1 - 1 / points.length) + (1 - t) * 0;
  }
  const r = interpolate(basis, coords);
  const cells = SHOW.map((k) => r.point[k].toFixed(0).padStart(7)).join('');
  const probs = r.constructible.problems.map((p) => `${p.kind}:${p.dimension}`).join(' ');
  console.log(`${t.toFixed(2).padEnd(6)}${cells}   ${r.point.fatState}/${r.point.assembly}`
    + (probs ? `  ${probs}` : ''));
}

// Say plainly which stretch is unusable, since that is the question worth asking.
const blocked = [];
for (let i = 0; i <= 40; i++) {
  const t = i / 40;
  const coords = {};
  coords[points[0].key] = 1 - t;
  coords[points[points.length - 1].key] = t;
  if (points.length === 2 && !interpolate(basis, coords).constructible.ok) blocked.push(t);
}
if (points.length === 2) {
  if (!blocked.length) {
    console.log('\nEvery point on this line is constructible.');
  } else {
    console.log(`\nUnconstructible for t in [${blocked[0].toFixed(2)}, ${blocked[blocked.length - 1].toFixed(2)}]`
      + ` — ${((blocked.length / 41) * 100).toFixed(0)}% of the line.`);
    const first = interpolate(basis, { [points[0].key]: 1 - blocked[0], [points[1].key]: blocked[0] });
    for (const p of first.constructible.problems) console.log(`  ${p.kind}: ${p.detail}`);
  }
}
