import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  DIMENSIONS, DIM, CONTINUOUS, DISCRETE, makePoint, makeBasis, interpolate,
  combine, componentOf, sameComponent, constructibility,
} from '../src/model/space.js';
import { FAMILIES } from '../src/model/families.js';
import { projectOntoFamily } from '../src/model/project.js';
import { scoreAt } from '../src/model/recipe.js';
import { BERRIES, DISHES } from '../src/model/fruit.js';

const DAIRY = { vegan: false, glutenFree: false };

const at = (o) => makePoint(o);

// --- Affine machinery --------------------------------------------------------

test('interpolation is affine on every continuous dimension', () => {
  const a = at({ butter: 40, sugar: 20, buttermilk: 0 });
  const b = at({ butter: 80, sugar: 60, buttermilk: 100 });
  const { point } = combine([a, b], [0.25, 0.75]);
  assert.equal(point.butter, 70);
  assert.equal(point.sugar, 50);
  assert.equal(point.buttermilk, 75);
});

test('a basis of any size works — the arithmetic does not assume three', () => {
  const pts = [
    { key: 'a', point: at({ butter: 0 }) },
    { key: 'b', point: at({ butter: 30 }) },
    { key: 'c', point: at({ butter: 60 }) },
    { key: 'd', point: at({ butter: 90 }) },
  ];
  for (const n of [2, 3, 4]) {
    const basis = makeBasis({ key: 'k', label: 'k', points: pts.slice(0, n) });
    assert.equal(basis.dimension, n - 1);
    const even = Object.fromEntries(basis.keys.map((k) => [k, 1]));
    const r = interpolate(basis, even);
    const expected = pts.slice(0, n).reduce((s, p) => s + p.point.butter, 0) / n;
    assert.ok(Math.abs(r.point.butter - expected) < 1e-9);
  }
});

test('weights are normalised, and a zero basis does not divide by zero', () => {
  const basis = makeBasis({
    key: 'k', label: 'k',
    points: [{ key: 'a', point: at({ butter: 10 }) }, { key: 'b', point: at({ butter: 20 }) }],
  });
  assert.equal(interpolate(basis, { a: 2, b: 2 }).point.butter, 15);
  assert.equal(interpolate(basis, { a: 0, b: 0 }).point.butter, 15);
  const sum = Object.values(interpolate(basis, { a: 3, b: 1 }).coords).reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(sum - 1) < 1e-12);
});

// --- Discrete dimensions -----------------------------------------------------

test('discrete dimensions take a plurality, never an average', () => {
  const cold = at({ fatState: 'cold' });
  const melted = at({ fatState: 'melted' });
  assert.equal(combine([cold, melted], [0.7, 0.3]).point.fatState, 'cold');
  assert.equal(combine([cold, melted], [0.3, 0.7]).point.fatState, 'melted');
  // and it is one of the declared values, never something interpolated
  for (const w of [[0.5, 0.5], [0.9, 0.1], [0.1, 0.9]]) {
    assert.ok(DIM.fatState.values.includes(combine([cold, melted], w).point.fatState));
  }
});

test('REGRESSION: a zero-weight point does not vote on discrete dimensions', () => {
  // The pure endpoints of a cross-technique line were reporting a discontinuity
  // they were not part of — a pure crumble flagged for mixing with a batter
  // cobbler that carried weight 0.
  const cold = at({ fatState: 'cold' });
  const melted = at({ fatState: 'melted' });
  assert.equal(combine([cold, melted], [1, 0]).discreteNotes.length, 0);
  assert.equal(combine([cold, melted], [0, 1]).discreteNotes.length, 0);
  assert.equal(combine([cold, melted], [0.5, 0.5]).discreteNotes.length, 1);
});

test('a switchable dimension is a choice, not a wall', () => {
  // Both cold and melted fat are ordinary; there is simply no intermediate. A
  // blend across it is legal and says which side it picked.
  assert.equal(DIM.fatState.switchable, true);
  const r = combine([at({ fatState: 'cold' }), at({ fatState: 'melted' })], [0.5, 0.5]);
  assert.equal(constructibility(r.point, r.discreteNotes).ok, true);
  assert.equal(r.discreteNotes[0].dimension, 'fatState');
});

test('components exclude switchable dimensions', () => {
  // Including them made the corpus look like five unreachable islands when it is
  // one region with choices in it. A dimension available at every composition
  // cannot disconnect anything.
  const a = at({ fatState: 'cold', assembly: 'on-top' });
  const b = at({ fatState: 'melted', assembly: 'under-fruit' });
  assert.equal(componentOf(a), componentOf(b));
  assert.ok(sameComponent([a, b]));
});

// --- The gap, which is what actually separates the families ------------------

test('the liquid gap is declared in the data, not asserted in prose', () => {
  const gap = DIM.buttermilk.gaps[0];
  assert.ok(gap.from >= 72 && gap.to <= 96, `gap ${gap.from}-${gap.to}`);
  assert.ok(gap.why.length > 10);
});

test('a blend landing in the gap is unconstructible; either side is fine', () => {
  const inGap = constructibility(at({ buttermilk: 88 }), []);
  assert.equal(inGap.ok, false);
  assert.equal(inGap.problems[0].kind, 'gap');
  assert.equal(inGap.problems[0].dimension, 'buttermilk');

  assert.equal(constructibility(at({ buttermilk: 80 }), []).ok, true, 'dough cluster');
  assert.equal(constructibility(at({ buttermilk: 96 }), []).ok, true, 'batter cluster');
});

test('THE FAMILIES ARE SEPARATED BY THE GAP, and the gap alone', () => {
  // The load-bearing claim of the whole two-triangle design, now computed rather
  // than argued. Interpolating the cobbler vertex to the batter vertex must be
  // blocked somewhere in the middle and legal at both ends.
  const cobbler = FAMILIES.rubbed.basis.points.find((p) => p.key === 'cobbler');
  const batter = FAMILIES.poured.basis.points.find((p) => p.key === 'batter');
  const line = makeBasis({ key: 'x', label: 'x', points: [cobbler, batter] });

  assert.equal(interpolate(line, { cobbler: 1, batter: 0 }).constructible.ok, true);
  assert.equal(interpolate(line, { cobbler: 0, batter: 1 }).constructible.ok, true);

  const blocked = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    if (!interpolate(line, { cobbler: 1 - t, batter: t }).constructible.ok) blocked.push(t);
  }
  assert.ok(blocked.length > 2, 'the gap must actually block a stretch');
  assert.ok(blocked.length < 20, `blocked ${blocked.length}/41 — the gap should be narrow`);
});

test('the rubbed family is constructible everywhere; the poured one nearly is', () => {
  // The rubbed triangle tops out at liquid 80, below the gap, so every point in
  // it is makeable.
  //
  // The poured triangle is not quite clean, and the sliver is a real prediction
  // rather than a bounds error. Its sonker vertex sits at 96, only two above the
  // gap, so a blend that is mostly sonker with a little pudding cake — which
  // pulls liquid down without bringing much egg with it — lands around 92: a
  // thin, nearly egg-free batter that is too slack to drop and too stiff to
  // pour. Defining the gap narrower to make this pass would be fitting the
  // constraint to the answer, so it is measured and bounded instead.
  const share = (family) => {
    const [a, b, c] = family.keys;
    let bad = 0;
    let total = 0;
    for (let i = 0; i <= 24; i++) {
      for (let j = 0; i + j <= 24; j++) {
        const r = interpolate(family.basis, { [a]: i / 24, [b]: j / 24, [c]: (24 - i - j) / 24 });
        total++;
        if (!r.constructible.ok) bad++;
      }
    }
    return bad / total;
  };

  for (const family of Object.values(FAMILIES)) {
    assert.equal(family.basis.spansDiscontinuity, false, `${family.key} spans a wall`);
  }
  assert.equal(share(FAMILIES.rubbed), 0, 'the rubbed triangle is entirely makeable');
  const poured = share(FAMILIES.poured);
  assert.ok(poured > 0, 'the poured sliver is a real prediction and should not vanish silently');
  assert.ok(poured < 0.09, `the poured sliver grew to ${(poured * 100).toFixed(1)}% of the triangle`);
});

// --- Dimensions the fixed field lists could not hold -------------------------

test('nuts are a dimension now, because 10 records carry them', () => {
  // The coverage audit found nuts DROPPED from 10 of 59 records, running to 63%
  // of flour weight in Delia's crumble. A fixed field list could not hold them;
  // a space just gains an axis, and every recipe without nuts sits at zero.
  assert.ok(DIM.nuts, 'nuts is a dimension');
  assert.equal(makePoint({}).nuts, 0);
  const { point } = combine([at({ nuts: 0 }), at({ nuts: 63 })], [0.5, 0.5]);
  assert.equal(point.nuts, 31.5);
});

test('every dimension declares a scale, so no basis can derive its own', () => {
  // Per-basis scales made residuals from different bases incomparable, and they
  // were being compared. The scale lives on the dimension so that cannot recur.
  for (const d of CONTINUOUS) {
    assert.ok(d.scale > 0, `${d.key} has no scale`);
  }
  for (const d of DISCRETE) {
    assert.ok(Array.isArray(d.values) && d.values.length > 1, `${d.key} needs values`);
    assert.equal(typeof d.switchable, 'boolean', `${d.key} must say if it is a wall`);
    assert.ok(d.why, `${d.key} must justify itself`);
  }
  assert.equal(DIMENSIONS.length, CONTINUOUS.length + DISCRETE.length);
});

// --- The corpus as points ----------------------------------------------------

test('every surveyed recipe is a usable basis point', () => {
  const anchors = JSON.parse(
    readFileSync(new URL('../data/anchors.json', import.meta.url), 'utf8'),
  ).anchors;
  assert.ok(anchors.length > 30);
  for (const a of anchors) {
    assert.ok(a.point, `${a.id} has no point`);
    for (const d of CONTINUOUS) {
      assert.equal(typeof a.point[d.key], 'number', `${a.id}.${d.key}`);
    }
    for (const d of DISCRETE) {
      assert.ok(d.values.includes(a.point[d.key]), `${a.id}.${d.key} = ${a.point[d.key]}`);
    }
  }
  // Two real recipes can be made into a basis and walked.
  const [x, y] = anchors;
  const line = makeBasis({
    key: 'l', label: 'l',
    points: [{ key: x.id, point: x.point }, { key: y.id, point: y.point }],
  });
  assert.equal(line.dimension, 1);
  assert.ok(interpolate(line, { [x.id]: 0.5, [y.id]: 0.5 }).point.butter >= 0);
});

test('REGRESSION: the melted-fat crisps are reachable', () => {
  // Declaring fat state a WALL put 9 records out of reach, including a 5-star
  // 74-rating apple crisp that ANCHORS the crisp corner and a 415-rating ATK
  // crumble. Anchoring a corner with a recipe the model cannot represent is not
  // a validation.
  const anchors = JSON.parse(
    readFileSync(new URL('../data/anchors.json', import.meta.url), 'utf8'),
  ).anchors;
  const melted = anchors.filter((a) => a.point.fatState === 'melted' && a.point.assembly === 'on-top');
  assert.ok(melted.length >= 5, `only ${melted.length} melted/on-top records`);
  const cold = anchors.find((a) => a.point.fatState === 'cold');
  for (const m of melted) {
    assert.ok(sameComponent([m.point, cold.point]), `${m.id} is unreachable from the cold recipes`);
  }
});

// --- The clustered basis -----------------------------------------------------

test('the unified basis is a tetrahedron over the same space', () => {
  const u = FAMILIES.unified;
  assert.equal(u.keys.length, 4);
  assert.equal(u.basis.dimension, 3, 'four points span a 3-simplex');
  assert.equal(u.basis.spansDiscontinuity, false, 'fat state is switchable, so this is legal');
  for (const k of u.keys) {
    const v = u.vertices[k];
    assert.ok(v.n >= 60, `${k} rests on only ${v.n} recipes`);
    assert.ok(v.inheritedFrom, `${k} must declare where its physical properties came from`);
    assert.equal(v.ingredients.flour + v.ingredients.oats, 100, `${k} basis`);
  }
});

test('every vertex projects onto itself in a 4-point basis', () => {
  // The projection was generalised from a hardcoded three-point solve. If the
  // recursion over facets is wrong, this is where it shows.
  const u = FAMILIES.unified;
  for (const k of u.keys) {
    const fit = projectOntoFamily(u.vertices[k].ingredients, u);
    assert.ok(fit.residual < 1e-9, `${k} residual ${fit.residual}`);
    assert.ok(fit.coords[k] > 0.999, `${k} own weight ${fit.coords[k]}`);
  }
});

test('a 4-point projection stays on the simplex for absurd input', () => {
  const u = FAMILIES.unified;
  const fit = projectOntoFamily(
    { oats: 500, butter: -80, sugar: 900, buttermilk: 700, egg: 300, nuts: 400, bakingPowder: 50, bakingSoda: 9 },
    u,
  );
  const sum = u.keys.reduce((s, k) => s + fit.coords[k], 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, `weights sum to ${sum}`);
  for (const k of u.keys) assert.ok(fit.coords[k] >= -1e-9);
});

test('the clustered basis is less planar than the hand-picked poured one', () => {
  // The whole reason for clustering. A triangle whose score field is 84% a flat
  // plane is asserting an axis its data cannot support; four vertices drawn from
  // real modes should do better, and if they ever stop doing better that is worth
  // failing over.
  const grid = (f) => {
    const K = f.keys;
    const m = K.length - 1;
    const N = 8;
    const pts = [];
    const walk = (idx, rem, acc) => {
      if (idx === m) {
        const c = {};
        K.forEach((k, i) => { c[k] = (i < m ? acc[i] : rem) / N; });
        pts.push([...acc.map((v) => v / N), scoreAt(c, BERRIES.mixed, DISHES.square20, DAIRY, f)]);
        return;
      }
      for (let v = 0; v <= rem; v++) walk(idx + 1, rem - v, [...acc, v]);
    };
    walk(0, N, []);
    return { pts, m };
  };
  const planar = (f) => {
    const { pts, m } = grid(f);
    const n = pts.length;
    const mean = pts.reduce((s, p) => s + p[m], 0) / n;
    const A = Array.from({ length: m + 1 }, () => new Array(m + 1).fill(0));
    const rhs = new Array(m + 1).fill(0);
    for (const p of pts) {
      const x = [...p.slice(0, m), 1];
      for (let i = 0; i <= m; i++) {
        for (let j = 0; j <= m; j++) A[i][j] += x[i] * x[j];
        rhs[i] += x[i] * p[m];
      }
    }
    const M = A.map((r, i) => [...r, rhs[i]]);
    for (let c = 0; c <= m; c++) {
      let piv = c;
      for (let r = c + 1; r <= m; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      [M[c], M[piv]] = [M[piv], M[c]];
      for (let r = 0; r <= m; r++) {
        if (r === c) continue;
        const fq = M[r][c] / M[c][c];
        for (let cc = c; cc <= m + 1; cc++) M[r][cc] -= fq * M[c][cc];
      }
    }
    const w = M.map((r, i) => r[m + 1] / r[i]);
    let ss = 0;
    let sr = 0;
    for (const p of pts) {
      let fit = w[m];
      for (let i = 0; i < m; i++) fit += w[i] * p[i];
      sr += (p[m] - fit) ** 2;
      ss += (p[m] - mean) ** 2;
    }
    return 1 - sr / ss;
  };
  const unified = planar(FAMILIES.unified);
  const poured = planar(FAMILIES.poured);
  assert.ok(unified < poured, `unified ${unified.toFixed(3)} should beat poured ${poured.toFixed(3)}`);
  assert.ok(unified < 0.6, `unified surface is ${(unified * 100).toFixed(0)}% planar`);
});

test('the clustered recipes are plotted on the basis they produced', () => {
  const anchors = JSON.parse(
    readFileSync(new URL('../data/anchors.json', import.meta.url), 'utf8'),
  ).anchors.filter((a) => a.family === 'unified');
  assert.ok(anchors.length > 300, `only ${anchors.length} on the unified basis`);
  assert.ok(anchors.some((a) => a.id.startsWith('r64k-')), 'the clustered corpus is there');
  assert.ok(anchors.some((a) => a.curated), 'and the curated corpus, for comparison');
  for (const a of anchors.slice(0, 50)) {
    const sum = Object.values(a.coords).reduce((s, v) => s + v, 0);
    assert.ok(Math.abs(sum - 1) < 0.002, `${a.id} coords sum to ${sum}`);
    assert.equal(Object.keys(a.coords).length, 4);
  }
});
