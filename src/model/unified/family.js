import { CLUSTER_VERTICES, CLUSTER_KEYS } from './vertices.js';
import { morphology } from '../morphology.js';
import { score, SCORE_DOMAIN } from '../score.js';
import { pourMorphology } from '../poured/morphology.js';
import { pouredScore } from '../poured/score.js';
import { hydrationOf } from '../poured/vertices.js';
import { SUGAR_BLEND } from '../vertices.js';

/**
 * The UNIFIED basis: four vertices, found by clustering rather than chosen.
 *
 * ---------------------------------------------------------------------------
 * WHAT MAKES THIS DIFFERENT FROM THE OTHER TWO FAMILIES
 *
 * The rubbed and poured families are hand-built: a person picked three recipes
 * per triangle and argued for them. That worked for the rubbed side, where each
 * vertex rests on 13-18 curated sources. It failed for the poured side, where two
 * of three vertices rest on a single recipe each — and the surface said so, a
 * plane fitting it at R-squared 0.83.
 *
 * These four vertices were not picked. 398 in-family recipes were embedded in the
 * shared space and clustered; k = 4 won on silhouette. Sizes are 142, 96, 91 and
 * 69, so every corner stands on a real mode.
 *
 * FOUR points, not three, because the data has four modes. The space already
 * supported bases of any size — that was the whole reason for building it — so
 * this costs nothing structurally. It is a tetrahedron, navigated as a triangle
 * plus a depth control.
 * ---------------------------------------------------------------------------
 *
 * THE ONE PLACE THIS BASIS DOES SOMETHING THE OTHERS DO NOT
 *
 * It SPANS A TECHNIQUE BOUNDARY. Three vertices are cold-fat toppings placed on
 * the fruit; the dump-batter vertex is melted fat poured under it. The physics of
 * those two are not the same model — one is about how much topping stands clear
 * of the fruit, the other about whether the batter rises through it — so the
 * score and morphology are DISPATCHED on the blended technique coordinate.
 *
 * That produces a discontinuity where the blend crosses over, and it is the same
 * kind of honest step as the pre-bake seam in the poured family: at that point a
 * cook genuinely does one thing or the other. It is flagged rather than smoothed,
 * because smoothing it would mean averaging two mechanisms into a third that
 * describes nothing.
 *
 * MASS uses measured load per cm² for all four vertices, unlike the rubbed
 * family's thickness-and-density chain. With a basis this wide the chain would
 * have to blend across two different derivations; one measured rule is cleaner
 * and every one of the four figures is measured.
 */

/**
 * Physical properties, inherited and labelled as such.
 *
 * The clustering source has no pan sizes, oven temperatures or bake times, so
 * these come from the nearest hand-built vertex. Inventing them would be worse
 * than borrowing them, and borrowing silently would be worse than both.
 */
const INHERITED_PHYSICAL = {
  crisp:   { loadGPerCm2: 0.832, ovenExpansion: 1.05, ovenC: 177, minutes: 48, restMinutes: 15, prebakeFruit: 0 },
  batter:  { loadGPerCm2: 1.12,  ovenExpansion: 1.8,  ovenC: 177, minutes: 35, restMinutes: 10, prebakeFruit: 0 },
  cobbler: { loadGPerCm2: 0.847, ovenExpansion: 1.7,  ovenC: 190, minutes: 42, restMinutes: 20, prebakeFruit: 0 },
  crumble: { loadGPerCm2: 1.008, ovenExpansion: 1.0,  ovenC: 200, minutes: 38, restMinutes: 10, prebakeFruit: 0 },
};

const vertices = {};
for (const key of CLUSTER_KEYS) {
  const v = CLUSTER_VERTICES[key];
  vertices[key] = { ...v, physical: { ...INHERITED_PHYSICAL[v.inheritedFrom] } };
}

export const UNIFIED_KEYS = CLUSTER_KEYS;
export const UNIFIED_VERTICES = vertices;

export const UNIFIED_FIELDS = [
  'flour', 'oats', 'butter', 'sugar', 'salt', 'buttermilk', 'egg', 'nuts',
  'bakingPowder', 'bakingSoda',
];

/** Melted fat poured under the fruit is the poured mechanism; anything else is not. */
const isPoured = (technique) =>
  technique?.fatState === 'melted' && technique?.assembly === 'under-fruit';

export const UNIFIED_FAMILY = {
  key: 'unified',
  label: 'Unified (clustered)',
  short: 'Unified',
  blurb:
    'Four vertices found by clustering 398 real recipes, not chosen. Spans both techniques, '
    + 'so the physics switches where the blend crosses from cold-and-on-top to melted-and-under.',
  keys: UNIFIED_KEYS,
  vertices: UNIFIED_VERTICES,
  fields: UNIFIED_FIELDS,
  physicalFields: ['loadGPerCm2', 'ovenExpansion', 'ovenC', 'minutes', 'restMinutes', 'prebakeFruit'],
  // Deliberately the rubbed domain, so the three surfaces are on ONE scale where
  // they can legitimately be compared — this basis is scored by both sub-models.
  scoreDomain: SCORE_DOMAIN,
  liquidLabel: 'milk',
  axisLabel: 'sugar & liquid →',
  sugarBlend: SUGAR_BLEND,
  /** True for the UI: a tetrahedron needs a fourth control. */
  simplexDimension: 3,

  hydration: (ing, fatBorneWater) => hydrationOf(ing) + fatBorneWater,

  morphology: (b) =>
    isPoured(b.technique)
      ? pourMorphology({
          ingredients: b.ingredients,
          leaveningPower: b.leaveningPower,
          prebakeFruit: b.physical.prebakeFruit,
        })
      : morphology(b.hydration),

  mass: (dish, physical) => dish.areaCm2 * physical.loadGPerCm2,

  score: (args) =>
    isPoured(args.technique) ? pouredScore(args) : score(args),

  presets: [
    ...UNIFIED_KEYS.map((k) => ({
      label: UNIFIED_VERTICES[k].short,
      coords: Object.fromEntries(UNIFIED_KEYS.map((j) => [j, j === k ? 1 : 0])),
    })),
    { label: 'Centre', coords: Object.fromEntries(UNIFIED_KEYS.map((k) => [k, 1 / 4])) },
  ],
  tablePoints: [
    ...UNIFIED_KEYS.map((k) => [
      UNIFIED_VERTICES[k].label,
      Object.fromEntries(UNIFIED_KEYS.map((j) => [j, j === k ? 1 : 0])),
    ]),
    ['Centroid', Object.fromEntries(UNIFIED_KEYS.map((k) => [k, 1 / 4]))],
  ],
};
