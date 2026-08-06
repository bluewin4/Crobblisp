/**
 * GENERATED FILE — do not edit. `python3 scripts/embed-cluster.py` rewrites it.
 *
 * Vertices derived by CLUSTERING rather than chosen. 398 in-family recipes were
 * embedded in the model space and k-means clustered; k = 4 won on silhouette
 * (0.346). These are the four centroids.
 *
 * WHY THIS EXISTS. The hand-picked poured vertices rested on n = 2, 1 and 1, and
 * the surface showed it: a plane fitted it at R-squared 0.83, meaning a triangle
 * was asserting two axes the data could only support one of. Clustering found the
 * batter cobbler IS a large real mode (n = 96, 92% melted) while sonker and
 * pudding cake are not modes at all — they sit further from every centroid than
 * the centroids sit from each other.
 *
 * SOURCE: prashantsingh001/recipes-dataset-64k-dishes, the only candidate dataset
 * carrying quantities WITH units (94% of lines, against 0% for the Food.com dumps).
 *
 * WHAT THIS POPULATION IS. Mass-market American home cooking, not the curated
 * tier-1 sources the rubbed vertices came from. They disagree, and neither is
 * wrong: sugar here runs 119 at the crisp corner against the curated 75. Read
 * these vertices as "what people actually post", not "what tests best".
 *
 * PHYSICAL PROPERTIES ARE INHERITED. This dataset has no pan sizes, oven
 * temperatures or bake times, so each vertex borrows them from its nearest
 * hand-built counterpart and says so in `inheritedFrom`.
 */

export const CLUSTER_VERTICES = {
  oat_crisp: {
    key: 'oat-crisp',
    label: 'Oat crisp',
    short: 'Oat crisp',
    blurb: 'Rolled oats standing in for half the flour, rubbed or tossed with melted butter and scattered dry.',
    n: 142,
    meltedShare: 0.423,
    inheritedFrom: 'crisp',
    technique: { fatState: 'cold', assembly: 'on-top' },
    ingredients: {
      flour: 52.6,
      oats: 47.4,
      butter: 62.8,
      sugar: 119.2,
      salt: 0.26,
      buttermilk: 0.7,
      egg: 0.0,
      nuts: 4.5,
      bakingPowder: 0.06,
      bakingSoda: 0.07,
    },
    examples: ['Mom\'s Peach Crisp', 'Fresh Cherry Crisp', 'Cherry Crisp', 'Cherry Crumble'],
  },
  dump_batter: {
    key: 'dump-batter',
    label: 'Dump batter',
    short: 'Dump batter',
    blurb: 'Melted butter, a very sweet pourable batter, fruit on top. The mass-market cobbler.',
    n: 96,
    meltedShare: 0.917,
    inheritedFrom: 'batter',
    technique: { fatState: 'melted', assembly: 'under-fruit' },
    ingredients: {
      flour: 100.0,
      oats: 0.0,
      butter: 90.1,
      sugar: 198.3,
      salt: 0.66,
      buttermilk: 174.1,
      egg: 0.0,
      nuts: 1.7,
      bakingPowder: 3.4,
      bakingSoda: 0.04,
    },
    examples: ['Peach, Berry, and Rhubarb Dump Cake', 'Easy Southern Peach Cobbler', 'Best Peach Cobbler Ever', 'Quick and Easy Peach Cobbler'],
  },
  lean_cobbler: {
    key: 'lean-cobbler',
    label: 'Lean cobbler',
    short: 'Lean cobbler',
    blurb: 'The restrained corner — least fat, least sugar, a little liquid and a little lift.',
    n: 91,
    meltedShare: 0.33,
    inheritedFrom: 'cobbler',
    technique: { fatState: 'cold', assembly: 'on-top' },
    ingredients: {
      flour: 99.6,
      oats: 0.4,
      butter: 40.3,
      sugar: 106.4,
      salt: 0.93,
      buttermilk: 33.1,
      egg: 0.0,
      nuts: 2.1,
      bakingPowder: 3.08,
      bakingSoda: 0.05,
    },
    examples: ['Old Fashioned Peach Cobbler', 'The Ultimate Berry Crumble', 'Don\'t Go Heatin\' the House Gluten-Free Fresh Cherry Crumble', 'Pear and Sour Cherry Crisp'],
  },
  rich_streusel: {
    key: 'rich-streusel',
    label: 'Rich streusel',
    short: 'Streusel',
    blurb: 'Bone dry, very rich, very sweet, and the only corner carrying nuts.',
    n: 69,
    meltedShare: 0.188,
    inheritedFrom: 'crumble',
    technique: { fatState: 'cold', assembly: 'on-top' },
    ingredients: {
      flour: 94.4,
      oats: 5.6,
      butter: 98.4,
      sugar: 199.2,
      salt: 0.78,
      buttermilk: 0.0,
      egg: 0.0,
      nuts: 12.0,
      bakingPowder: 1.19,
      bakingSoda: 0.0,
    },
    examples: ['Peach Cobbler Coffee Cake', 'Fresh Southern Peach Cobbler', 'Fresh Southern Peach Cobbler', 'Peach and Blueberry Cobbler'],
  },
};

export const CLUSTER_KEYS = ['oat_crisp', 'dump_batter', 'lean_cobbler', 'rich_streusel'];
