/**
 * The recipe space.
 *
 * ---------------------------------------------------------------------------
 * WHAT THIS REPLACES, AND WHY
 *
 * Two triangles were hardcoded as modules: a fixed set of three vertices each,
 * a fixed field list each, and a hand-written argument in a comment for why they
 * had to be separate. That works, but it puts a structural fact — "these two
 * regions are not connected" — in prose rather than in the data, where nothing
 * can check it.
 *
 * Here instead there is ONE space. A recipe is a point in it. A BASIS is any
 * ordered set of points, and interpolation is the affine combination of those
 * points under barycentric weights. Two points give a line, three a triangle,
 * four a tetrahedron; the arithmetic does not care.
 *
 * The families do not disappear — they become named bases. What changes is that
 * the reason they are separate stops being a paragraph and becomes a computation.
 * ---------------------------------------------------------------------------
 *
 * THE TWO THINGS THAT ARE NOT AFFINE, WHICH IS THE WHOLE DESIGN PROBLEM
 *
 * 1. DISCRETE COORDINATES. There is no technique halfway between rubbing cold
 *    butter into flour and melting it into the pan. Fifteen of fifteen sweet
 *    biscuit cobbler toppings that contain butter use it cold; every poured dish
 *    melts it. A number that averages those is a fiction.
 *
 *    So dimensions declare a `kind`. Continuous ones interpolate. Discrete ones
 *    do not, and a basis spanning two different values of a discrete dimension is
 *    reported as spanning a DISCONTINUITY.
 *
 *    The payoff: the families stop being asserted. They are the connected
 *    components of the corpus under "the discrete coordinates agree", and
 *    `componentOf()` computes them.
 *
 * 2. NOT EVERY DISCRETE DIMENSION IS THE SAME KIND OF DISCRETE. Pre-baking the
 *    fruit is a genuine either/or, but BOTH options are available at any
 *    composition — it is a choice the cook makes, not a wall. Fat state is a
 *    wall. Conflating them would either forbid legal blends or permit
 *    impossible ones, so discrete dimensions carry `switchable`.
 *
 *      switchable: true   a choice. Interpolation crosses it; the model picks a
 *                         side and says so. (Produces the visible seam on the
 *                         poured surface — honest, and now explicitly modelled.)
 *      switchable: false  a wall. Interpolation across it yields no makeable
 *                         recipe, and the result is flagged unconstructible.
 *
 * 3. GAPS WITHIN A CONTINUOUS DIMENSION. Liquid is continuous, but the surveyed
 *    values are bimodal — 41-72 and 94-176, nothing between — because a mixture
 *    in the gap is too slack to drop and too stiff to pour. That is not
 *    discreteness; it is a hole in an otherwise continuous axis, and it is
 *    declared as `gaps` so interpolation can warn when it passes through one.
 */

/**
 * Per-dimension reference ranges are used to weight the projection, and must be
 * the same for every basis or residuals from different bases are not comparable.
 * That bug is already documented in project.js; here the scale lives on the
 * dimension itself so it cannot be derived per-basis by accident.
 */
export const DIMENSIONS = [
  // --- composition, per 100 units of dry structure (flour + oats) -----------
  { key: 'flour', kind: 'continuous', scale: 100, group: 'composition', fit: false,
    label: 'Flour' },
  { key: 'oats', kind: 'continuous', scale: 41, group: 'composition', fit: true,
    label: 'Oats' },
  { key: 'butter', kind: 'continuous', scale: 67, group: 'composition', fit: true,
    label: 'Fat' },
  { key: 'sugar', kind: 'continuous', scale: 135, group: 'composition', fit: true,
    label: 'Sugar' },
  { key: 'salt', kind: 'continuous', scale: 2, group: 'composition', fit: false,
    label: 'Salt' },
  {
    key: 'buttermilk', kind: 'continuous', scale: 139, group: 'composition', fit: true,
    label: 'Liquid',
    // See note 3 above. The surveyed dough cluster is 41-72 and the batter
    // cluster 94-176; a mixture between them can be assembled by neither
    // technique. This is the single most consequential fact in the whole model
    // and it now lives in the data rather than in a comment.
    //
    // SCOPED, because a test caught it over-reaching. The clusters were measured
    // on COBBLER doughs, every one of which is egg-free, so the figure is
    // added-liquid and total water are the same thing there. They are not the
    // same thing in an egg batter: King Arthur's pudding cake pours easily at 23
    // parts milk because two eggs bring another 62 parts of water that is itself
    // liquid. Applying an egg-free handling threshold to an egg batter put a
    // published tier-1 recipe inside the unmakeable zone.
    gaps: [{
      from: 82, to: 94,
      why: 'too slack to drop as a mound, too stiff to pour level',
      appliesWhen: (p) => (p.egg ?? 0) < 20,
      scope: 'measured on egg-free cobbler doughs; egg batters pour at the same added-liquid figure',
    }],
  },
  { key: 'egg', kind: 'continuous', scale: 83, group: 'composition', fit: true,
    label: 'Egg' },
  {
    key: 'nuts', kind: 'continuous', scale: 63, group: 'composition', fit: true,
    label: 'Nuts',
    // Added because the coverage audit found nuts DROPPED from 10 of 59 records
    // — and in Delia's crumble they run to 63% of flour weight, which is not a
    // rounding error. A fixed field list made that impossible to represent; a
    // space just gains a dimension, and every recipe without nuts sits at zero.
  },
  { key: 'bakingPowder', kind: 'continuous', scale: 4.8, group: 'composition', fit: false,
    label: 'Baking powder' },
  { key: 'bakingSoda', kind: 'continuous', scale: 1, group: 'composition', fit: false,
    label: 'Bicarbonate' },

  // --- technique, and the reason a single simplex will not do ---------------
  {
    key: 'fatState', kind: 'discrete', switchable: true, group: 'technique',
    label: 'Fat state', values: ['cold', 'melted'],
    // CORRECTED, and the correction came from this file's own machinery.
    //
    // This was first declared a WALL, on the argument that there is no halfway
    // house between rubbing cold fat into flour and melting it into a dish. The
    // no-intermediate part is true. The wall part is not, and treating it as one
    // put 9 surveyed records — including a 5-star, 74-rating apple crisp that
    // ANCHORS the crisp corner, and a 415-rating ATK crumble — in a component no
    // basis could reach.
    //
    // Both endpoints are made, widely. Melted-butter crisps are ordinary; even
    // the biscuit case exists, and vertices.js already noted it as "ATK's savoury
    // drop-biscuit shortcut". A dimension with no intermediate but two live
    // endpoints is a CHOICE, not a wall.
    //
    // What actually separates the two families is the liquid gap below — the
    // empirical hole at 82-94 where neither technique can assemble the mixture.
    // That argument was always the load-bearing one; the fat-state argument was
    // over-stated alongside it.
    why: 'No intermediate exists — fat is cold or it is melted — but both are ordinary, so this is a style choice with real textural consequences rather than a boundary between foods.',
  },
  {
    key: 'assembly', kind: 'discrete', switchable: true, group: 'technique',
    label: 'Assembly', values: ['on-top', 'under-fruit', 'over-prebaked'],
    why: 'A choice rather than a wall: any batter can be poured under the fruit or over it, and the cook decides. Crossing it is legal and produces the step in the poured surface.',
  },
];

export const DIM = Object.fromEntries(DIMENSIONS.map((d) => [d.key, d]));
export const CONTINUOUS = DIMENSIONS.filter((d) => d.kind === 'continuous');
export const DISCRETE = DIMENSIONS.filter((d) => d.kind === 'discrete');
/** The dimensions that discriminate between dishes, for projection. */
export const FIT_DIMS = DIMENSIONS.filter((d) => d.fit);

/** A point with every continuous dimension defaulted to zero. */
export function makePoint(values = {}) {
  const p = {};
  for (const d of CONTINUOUS) p[d.key] = values[d.key] ?? 0;
  for (const d of DISCRETE) p[d.key] = values[d.key] ?? d.values[0];
  return p;
}

/** Combined lift in soda-equivalents. Derived, not stored, so it cannot drift. */
export const SODA_TO_POWDER = 3.5;
export const leaveningOf = (p) => (p.bakingPowder ?? 0) + SODA_TO_POWDER * (p.bakingSoda ?? 0);

/**
 * Do these points share every discrete coordinate?
 *
 * This is what makes a family a family. Two recipes in the same component can be
 * interpolated the whole way; two in different components cannot, whatever their
 * compositions look like.
 */
export function componentOf(point) {
  // ONLY non-switchable dimensions. A switchable one is a choice available at
  // every composition, so it cannot disconnect anything — including it made the
  // corpus look like five unreachable islands when it is one region with choices
  // in it, plus an empirical hole in the liquid axis.
  const walls = DISCRETE.filter((d) => !d.switchable);
  if (!walls.length) return 'single-region';
  return walls.map((d) => `${d.key}=${point[d.key]}`).join('|');
}

export function sameComponent(points) {
  if (!points.length) return true;
  const first = componentOf(points[0]);
  return points.every((p) => componentOf(p) === first);
}

/**
 * Affine combination of points under barycentric weights.
 *
 * Continuous dimensions interpolate. Discrete ones take the value of the
 * heaviest contributing point — a plurality vote, not an average, because the
 * average of "cold" and "melted" does not exist. Where that vote is not
 * unanimous the result says so, and the caller decides whether that is a legal
 * choice or an impossible one.
 */
/** Below this a point is not meaningfully in the blend. */
const WEIGHT_EPS = 1e-9;

export function combine(points, weights) {
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
  const w = total > 0 ? weights.map((x) => Math.max(0, x) / total) : weights.map(() => 1 / weights.length);

  const out = {};
  for (const d of CONTINUOUS) {
    let v = 0;
    for (let i = 0; i < points.length; i++) v += w[i] * (points[i][d.key] ?? 0);
    out[d.key] = v;
  }

  const discreteNotes = [];
  for (const d of DISCRETE) {
    const tally = {};
    for (let i = 0; i < points.length; i++) {
      // A point carrying zero weight is not in the blend and must not vote. The
      // first version tallied every point regardless, so the pure endpoints of a
      // cross-family line reported a discontinuity they were not part of —
      // a pure crumble was flagged for mixing with a batter cobbler at weight 0.
      if (w[i] <= WEIGHT_EPS) continue;
      const val = points[i][d.key] ?? d.values[0];
      tally[val] = (tally[val] ?? 0) + w[i];
    }
    if (!Object.keys(tally).length) { out[d.key] = d.values[0]; continue; }
    const ranked = Object.entries(tally).sort((a, b) => b[1] - a[1]);
    out[d.key] = ranked[0][0];
    if (ranked.length > 1) {
      discreteNotes.push({
        dimension: d.key,
        chosen: ranked[0][0],
        share: ranked[0][1],
        alternatives: ranked.slice(1).map(([v, s]) => ({ value: v, share: s })),
        switchable: d.switchable,
        why: d.why,
      });
    }
  }

  return { point: out, discreteNotes };
}

/**
 * Is this a recipe somebody could actually make?
 *
 * Two ways to fail, and they are different failures:
 *
 *   'discontinuity' — the blend spans a non-switchable discrete dimension. There
 *                     is no technique here at all. This is what used to be
 *                     enforced by keeping the two families in separate files.
 *   'gap'           — a continuous coordinate landed inside a declared hole,
 *                     where the value is reachable on paper but not assemblable.
 */
export function constructibility(point, discreteNotes = []) {
  const problems = [];

  for (const note of discreteNotes) {
    if (!note.switchable) {
      problems.push({
        kind: 'discontinuity',
        dimension: note.dimension,
        detail: `This blend mixes ${DIM[note.dimension].label.toLowerCase()} values that have no intermediate technique. ${note.why}`,
      });
    }
  }

  for (const d of CONTINUOUS) {
    for (const gap of d.gaps ?? []) {
      if (gap.appliesWhen && !gap.appliesWhen(point)) continue;
      const v = point[d.key];
      if (v > gap.from && v < gap.to) {
        problems.push({
          kind: 'gap',
          dimension: d.key,
          detail: `${d.label} is ${v.toFixed(0)}, inside the surveyed gap ${gap.from}-${gap.to}: ${gap.why}.`,
        });
      }
    }
  }

  return { ok: problems.length === 0, problems };
}

/**
 * A BASIS: an ordered set of named points spanning a simplex of any dimension.
 *
 * Two points give a line, three a triangle, four a tetrahedron. Nothing below
 * assumes three, which is the entire point of the exercise — the old code had
 * `[left, top, right]` baked into the chart, the blend and the score.
 */
export function makeBasis({ key, label, points, meta = {} }) {
  const keys = points.map((p) => p.key);
  const spans = !sameComponent(points.map((p) => p.point));
  return {
    key,
    label,
    points,
    keys,
    dimension: points.length - 1,
    /** True if this basis straddles a technique discontinuity. */
    spansDiscontinuity: spans,
    ...meta,
  };
}

/** Interpolate a basis at barycentric weights given as a keyed object. */
export function interpolate(basis, coords) {
  const weights = basis.keys.map((k) => Math.max(0, coords[k] ?? 0));
  const { point, discreteNotes } = combine(basis.points.map((p) => p.point), weights);
  const total = weights.reduce((s, x) => s + x, 0) || 1;
  const normalised = {};
  basis.keys.forEach((k, i) => { normalised[k] = weights[i] / total; });
  return {
    coords: normalised,
    point,
    discreteNotes,
    constructible: constructibility(point, discreteNotes),
  };
}
