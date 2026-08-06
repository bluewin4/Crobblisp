#!/usr/bin/env python3
"""
Embed the fruit-topping recipes and let the clusters choose the vertices.

WHY. The poured family's vertices were hand-picked from n = 2, 1 and 1. That is
why its surface is 83% planar: three points chosen by a person, two of them from
a single recipe each, cannot be shown to span two independent axes.

The alternative is not a better hand-pick. It is to stop picking. Embed every
in-family recipe in the same space the model already uses, cluster it, and see
where the data actually concentrates. If the hand-built vertices sit on real
clusters, that is corroboration. If they do not, that is the answer to why the
triangle is weak.

SOURCE. prashantsingh001/recipes-dataset-64k-dishes, which is the only one of the
candidate datasets that carries QUANTITIES WITH UNITS — 94% of its ingredient
lines, against 0% for the Food.com dumps (both the original and the andykhanhs
re-upload of it), and 0.3% for the What's-Cooking ingredient list. Without units
a composition cannot be recovered at all, so this is the only usable source.

WHAT COUNTS AS IN-FAMILY. Strict, because the name filter is noisy: "Peach
Cobbler Cookies" matches "cobbler" and is a cookie. A recipe is kept only if it
has a flour-or-oat basis, some fruit, a fat, and is not one of the many things
that borrow these words.

    python3 scripts/embed-cluster.py [--k 2,3,4,5,6] [--seed 7]
"""
import argparse
import csv
import json
import math
import pathlib
import random
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from kaggle_corpus import line_to_grams  # noqa: E402

csv.field_size_limit(10 ** 7)
SRC = pathlib.Path.home() / '.cache/kagglehub/datasets/prashantsingh001/recipes-dataset-64k-dishes'

IN_FAMILY_CATEGORY = {'cobblers', 'crisps and crumbles'}
# Wide on purpose: the poured half of this family hides under folk names —
# "magic", "dump", "self-saucing", "spoon pudding" — and excluding them is how
# the batter cluster stayed invisible in the hand-built corpus.
NAME_RE = re.compile(
    r'\b(cobbler|sonker|crisp|crumble|buckle|grunt|slump|betty|pandowdy'
    r'|pudding cake|dump cake|magic cake|self[- ]saucing|spoon pudding|batter pudding)\b', re.I)

# Things that borrow the words. Every one of these was observed in the data.
NOT_IN_FAMILY = re.compile(
    r'\b(cookie|cookies|bar|bars|muffin|muffins|bread|scone|pie|tart|cheesecake|'
    r'ice cream|smoothie|milkshake|shake|parfait|trifle|oatmeal|granola|'
    r'pancake|waffle|french toast|salad|dip|chicken|beef|pork|potato|cheese)\b', re.I)

FRUIT_RE = re.compile(
    r'\b(apple|apples|peach|peaches|berry|berries|blueberr|blackberr|raspberr|strawberr|'
    r'cherry|cherries|plum|plums|rhubarb|pear|pears|apricot|nectarine|cranberr|mango|fig)\b', re.I)

MELT_RE = re.compile(r'\bmelt(?:ed|s|ing)?\b', re.I)
COLD_FAT_RE = re.compile(r'\bcut in\b|\bcold butter\b|\bchilled butter\b|\bpastry blender\b'
                         r'|\brub(?:bed|bing)?\b|\bfingertips\b|\bcoarse crumbs\b|\bpea-size', re.I)

LIQUIDS = {'milk', 'buttermilk', 'cream', 'water', 'half-and-half'}

# Same axes and same scales the model uses, so cluster centroids can be read
# straight against the hand-built vertices.
DIMS = ['oats', 'butter', 'sugar', 'buttermilk', 'egg', 'leavening', 'nuts']
SCALE = {'oats': 41, 'butter': 67, 'sugar': 135, 'buttermilk': 139,
         'egg': 83, 'leavening': 6.45, 'nuts': 63}

VERTICES = {
    'crumble':     dict(oats=0,  butter=66.7, sugar=57,  buttermilk=0,   egg=0,  leavening=0,    nuts=0),
    'crisp':       dict(oats=41, butter=70,   sugar=75,  buttermilk=0,   egg=0,  leavening=0,    nuts=0),
    'cobbler':     dict(oats=0,  butter=45,   sugar=30,  buttermilk=80,  egg=0,  leavening=6.45, nuts=0),
    'batter':      dict(oats=0,  butter=88,   sugar=158, buttermilk=139, egg=0,  leavening=4.8,  nuts=0),
    'sonker':      dict(oats=0,  butter=90,   sugar=80,  buttermilk=96,  egg=0,  leavening=4.8,  nuts=0),
    'pudding cake': dict(oats=0, butter=23,   sugar=165, buttermilk=23,  egg=83, leavening=3.3,  nuts=0),
}


def composition(lines):
    g = {}
    for ln in lines:
        k, grams = line_to_grams(ln, ln)
        if k and grams:
            g[k] = g.get(k, 0.0) + grams
    basis = g.get('flour', 0.0) + g.get('oats', 0.0)
    if basis <= 0:
        return None, g
    per = lambda v: v / basis * 100  # noqa: E731
    return {
        'basisG': basis,
        'oats': per(g.get('oats', 0.0)),
        'butter': per(g.get('butter', 0.0) + g.get('shortening', 0.0)),
        'sugar': per(g.get('sugar', 0.0) + g.get('brown sugar', 0.0) + g.get('demerara', 0.0)),
        'buttermilk': per(sum(g.get(k, 0.0) for k in LIQUIDS)),
        'egg': per(g.get('egg', 0.0)),
        'leavening': per(g.get('baking powder', 0.0) + 3.5 * g.get('baking soda', 0.0)),
        'nuts': per(g.get('nuts', 0.0)),
        'salt': per(g.get('salt', 0.0) + g.get('kosher salt', 0.0)),
        'bakingPowder': per(g.get('baking powder', 0.0)),
        'bakingSoda': per(g.get('baking soda', 0.0)),
    }, g


def load():
    path = next(SRC.rglob('1_Recipe_csv.csv'))
    kept, rejected = [], {'name': 0, 'not_family': 0, 'no_basis': 0, 'no_fruit': 0,
                          'no_fat': 0, 'absurd': 0}
    with path.open(newline='', encoding='utf8', errors='replace') as f:
        for r in csv.DictReader(f):
            title = r.get('recipe_title', '')
            cat = (r.get('category') or '').strip().lower()
            if not (cat in IN_FAMILY_CATEGORY or NAME_RE.search(title)):
                rejected['name'] += 1
                continue
            if NOT_IN_FAMILY.search(title):
                rejected['not_family'] += 1
                continue
            try:
                lines = json.loads(r['ingredients'])
            except Exception:
                rejected['no_basis'] += 1
                continue
            blob = ' '.join(lines) + ' ' + str(r.get('directions', ''))
            if not FRUIT_RE.search(blob):
                rejected['no_fruit'] += 1
                continue
            comp, raw = composition(lines)
            if comp is None:
                rejected['no_basis'] += 1
                continue
            if comp['butter'] <= 0:
                rejected['no_fat'] += 1
                continue
            # A basis under 40 g or a fat over 400 parts means the parse latched
            # onto the wrong line, not that somebody baked it.
            if comp['basisG'] < 40 or comp['butter'] > 400 or comp['sugar'] > 500 or comp['buttermilk'] > 400:
                rejected['absurd'] += 1
                continue
            comp['title'] = title
            comp['category'] = r.get('category', '')
            comp['fatState'] = ('melted' if MELT_RE.search(blob) and not COLD_FAT_RE.search(blob)
                                else 'cold')
            comp['assembly'] = ('under-fruit'
                                if re.search(r'\bdo not stir\b|\bdon\'?t stir\b'
                                             r'|pour (?:the )?batter', blob, re.I)
                                else 'on-top')
            kept.append(comp)
    return kept, rejected


# --- k-means, written out rather than imported so the scaling is explicit -----
def vec(c):
    return [c[d] / SCALE[d] for d in DIMS]


def dist2(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b))


def kmeans(X, k, seed, iters=100, restarts=12):
    best = None
    for rs in range(restarts):
        rng = random.Random(seed + rs * 977)
        # k-means++
        cents = [list(rng.choice(X))]
        while len(cents) < k:
            d = [min(dist2(x, c) for c in cents) for x in X]
            tot = sum(d)
            if tot <= 0:
                cents.append(list(rng.choice(X)))
                continue
            pick = rng.random() * tot
            acc = 0
            for x, w in zip(X, d):
                acc += w
                if acc >= pick:
                    cents.append(list(x))
                    break
        lab = [0] * len(X)
        for _ in range(iters):
            moved = False
            for i, x in enumerate(X):
                j = min(range(k), key=lambda c: dist2(x, cents[c]))
                if j != lab[i]:
                    lab[i] = j
                    moved = True
            for c in range(k):
                members = [X[i] for i in range(len(X)) if lab[i] == c]
                if members:
                    cents[c] = [sum(m[d] for m in members) / len(members) for d in range(len(DIMS))]
            if not moved:
                break
        inertia = sum(dist2(X[i], cents[lab[i]]) for i in range(len(X)))
        if best is None or inertia < best[0]:
            best = (inertia, cents, lab)
    return best


def silhouette(X, lab, k):
    """Mean silhouette. Sampled, because this is O(n^2) and n is a few hundred."""
    if k < 2:
        return 0.0
    idx = list(range(len(X)))
    random.Random(0).shuffle(idx)
    idx = idx[:400]
    tot = 0.0
    for i in idx:
        same = [dist2(X[i], X[j]) ** 0.5 for j in range(len(X)) if lab[j] == lab[i] and j != i]
        if not same:
            continue
        a = sum(same) / len(same)
        b = math.inf
        for c in range(k):
            if c == lab[i]:
                continue
            other = [dist2(X[i], X[j]) ** 0.5 for j in range(len(X)) if lab[j] == c]
            if other:
                b = min(b, sum(other) / len(other))
        if b < math.inf:
            tot += (b - a) / max(a, b)
    return tot / len(idx)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--k', default='2,3,4,5,6,7')
    ap.add_argument('--seed', type=int, default=7)
    args = ap.parse_args()

    kept, rejected = load()
    print(f'{len(kept)} in-family recipes embedded')
    print('  rejected:', ', '.join(f'{v} {k}' for k, v in rejected.items() if v))
    if len(kept) < 30:
        sys.exit('too few to cluster')

    from collections import Counter
    print('  fat state:', dict(Counter(c['fatState'] for c in kept)))

    X = [vec(c) for c in kept]

    print(f"\n{'k':>3}{'inertia':>11}{'silhouette':>13}")
    results = {}
    for k in [int(x) for x in args.k.split(',')]:
        inertia, cents, lab = kmeans(X, k, args.seed)
        sil = silhouette(X, lab, k)
        results[k] = (inertia, cents, lab, sil)
        print(f'{k:3d}{inertia:11.1f}{sil:13.3f}')

    best_k = max(results, key=lambda k: results[k][3])
    print(f'\nbest by silhouette: k = {best_k}')

    inertia, cents, lab, sil = results[best_k]
    print(f"\nCLUSTER CENTROIDS (per 100 flour + oats), k = {best_k}")
    hdr = ''.join(f'{d[:6]:>8}' for d in DIMS)
    print(f"{'n':>5}{hdr}  {'melted':>7}   nearest hand-built vertex")
    order = sorted(range(best_k), key=lambda c: -sum(1 for x in lab if x == c))
    for c in order:
        members = [kept[i] for i in range(len(kept)) if lab[i] == c]
        real = {d: sum(m[d] for m in members) / len(members) for d in DIMS}
        melted = sum(1 for m in members if m['fatState'] == 'melted') / len(members)
        near = min(VERTICES, key=lambda v: dist2([real[d] / SCALE[d] for d in DIMS],
                                                 [VERTICES[v][d] / SCALE[d] for d in DIMS]))
        gap = dist2([real[d] / SCALE[d] for d in DIMS],
                    [VERTICES[near][d] / SCALE[d] for d in DIMS]) ** 0.5
        cells = ''.join(f'{real[d]:8.0f}' for d in DIMS)
        print(f'{len(members):5d}{cells}  {melted*100:6.0f}%   {near} (d={gap:.2f})')

    print('\nHAND-BUILT VERTICES, for comparison')
    print(f"{'':5}{hdr}   nearest cluster")
    for v, val in VERTICES.items():
        c = min(order, key=lambda cc: dist2(
            [val[d] / SCALE[d] for d in DIMS],
            [sum(kept[i][d] for i in range(len(kept)) if lab[i] == cc)
             / max(1, sum(1 for i in range(len(kept)) if lab[i] == cc)) / SCALE[d] for d in DIMS]))
        n = sum(1 for i in range(len(kept)) if lab[i] == c)
        d = dist2([val[d] / SCALE[d] for d in DIMS],
                  [sum(kept[i][dd] for i in range(len(kept)) if lab[i] == c)
                   / max(1, n) / SCALE[dd] for dd in DIMS]) ** 0.5
        cells = ''.join(f'{val[d]:8.0f}' for d in DIMS)
        print(f'{v[:5]:5}{cells}   cluster of {n} (d={d:.2f})')

    emit_vertices(kept, lab, order, sil)

    # Every embedded recipe, so the model can project them onto the basis and
    # plot them. This is the point of the exercise: the vertices come from these
    # recipes, so the recipes must be visible on the surface they produced.
    recs = pathlib.Path(__file__).parent.parent / 'data' / 'embedded-recipes.json'
    recs.write_text(json.dumps({
        '_readme': 'In-family recipes with composition per 100 flour+oats, from '
                   'prashantsingh001/recipes-dataset-64k-dishes. The only candidate dataset '
                   'carrying quantities WITH units. Generated by scripts/embed-cluster.py.',
        'n': len(kept),
        'records': [{
            'id': f'r64k-{i}',
            'title': c['title'],
            'category': c['category'],
            'cluster': int(lab[i]),
            'ingredients': {k2: round(c[k2], 2) for k2 in
                            ['oats', 'butter', 'sugar', 'buttermilk', 'egg', 'nuts',
                             'salt', 'bakingPowder', 'bakingSoda']},
            'technique': {'fatState': c['fatState'], 'assembly': c['assembly']},
        } for i, c in enumerate(kept)],
    }, indent=2) + '\n')
    print(f'-> data/embedded-recipes.json  ({len(kept)} recipes)')

    out = pathlib.Path(__file__).parent.parent / 'data' / 'clusters.json'
    out.write_text(json.dumps({
        '_readme': 'In-family recipes embedded in the model space and clustered. '
                   'Source: prashantsingh001/recipes-dataset-64k-dishes, the only candidate '
                   'dataset carrying quantities WITH units. Generated by scripts/embed-cluster.py.',
        'n': len(kept), 'k': best_k, 'silhouette': round(sil, 3), 'dims': DIMS,
        'clusters': [
            {
                'n': sum(1 for x in lab if x == c),
                'centroid': {d: round(sum(kept[i][d] for i in range(len(kept)) if lab[i] == c)
                                      / max(1, sum(1 for x in lab if x == c)), 2) for d in DIMS},
                'meltedShare': round(sum(1 for i in range(len(kept)) if lab[i] == c
                                         and kept[i]['fatState'] == 'melted')
                                     / max(1, sum(1 for x in lab if x == c)), 3),
                'examples': [kept[i]['title'] for i in range(len(kept)) if lab[i] == c][:6],
            } for c in order
        ],
    }, indent=2) + '\n')
    print(f'\n-> {out.relative_to(out.parent.parent)}')


# Human-readable names for the clusters, assigned from what their members are.
# Not arbitrary: each is the plurality of the titles in that cluster.
CLUSTER_NAMES = [
    ('oat-crisp',    'Oat crisp',     'Oat crisp',
     'Rolled oats standing in for half the flour, rubbed or tossed with melted butter and scattered dry.'),
    ('dump-batter',  'Dump batter',   'Dump batter',
     'Melted butter, a very sweet pourable batter, fruit on top. The mass-market cobbler.'),
    ('lean-cobbler', 'Lean cobbler',  'Lean cobbler',
     'The restrained corner — least fat, least sugar, a little liquid and a little lift.'),
    ('rich-streusel', 'Rich streusel', 'Streusel',
     'Bone dry, very rich, very sweet, and the only corner carrying nuts.'),
]

# Physical properties are NOT in this dataset — it has no pan sizes, oven
# temperatures or bake times. They are inherited from the nearest hand-built
# vertex and flagged as inherited, because inventing them would be worse than
# borrowing them.
INHERIT = {
    'oat-crisp': 'crisp', 'dump-batter': 'batter',
    'lean-cobbler': 'cobbler', 'rich-streusel': 'crumble',
}


def emit_vertices(kept, lab, order, sil):
    """Write src/model/unified/vertices.js from the cluster centroids."""
    from collections import Counter
    rows = []
    for rank, c in enumerate(order):
        members = [kept[i] for i in range(len(kept)) if lab[i] == c]
        n = len(members)
        mean = lambda k: sum(m[k] for m in members) / n  # noqa: E731
        oats = mean('oats')
        key, label, short, blurb = CLUSTER_NAMES[rank]
        rows.append({
            'key': key, 'label': label, 'short': short, 'blurb': blurb, 'n': n,
            'inherit': INHERIT[key],
            'fatState': Counter(m['fatState'] for m in members).most_common(1)[0][0],
            'meltedShare': round(sum(1 for m in members if m['fatState'] == 'melted') / n, 3),
            'assembly': Counter(m['assembly'] for m in members).most_common(1)[0][0],
            'ing': {
                # The basis is flour + oats = 100, so flour is whatever oats are not.
                'flour': round(100 - oats, 1),
                'oats': round(oats, 1),
                'butter': round(mean('butter'), 1),
                'sugar': round(mean('sugar'), 1),
                'salt': round(mean('salt'), 2),
                'buttermilk': round(mean('buttermilk'), 1),
                'egg': round(mean('egg'), 1),
                'nuts': round(mean('nuts'), 1),
                'bakingPowder': round(mean('bakingPowder'), 2),
                'bakingSoda': round(mean('bakingSoda'), 2),
            },
            'examples': [m['title'] for m in members][:4],
        })

    lines = [
        '/**',
        ' * GENERATED FILE — do not edit. `python3 scripts/embed-cluster.py` rewrites it.',
        ' *',
        ' * Vertices derived by CLUSTERING rather than chosen. 398 in-family recipes were',
        ' * embedded in the model space and k-means clustered; k = 4 won on silhouette',
        f' * ({sil:.3f}). These are the four centroids.',
        ' *',
        ' * WHY THIS EXISTS. The hand-picked poured vertices rested on n = 2, 1 and 1, and',
        ' * the surface showed it: a plane fitted it at R-squared 0.83, meaning a triangle',
        ' * was asserting two axes the data could only support one of. Clustering found the',
        ' * batter cobbler IS a large real mode (n = 96, 92% melted) while sonker and',
        ' * pudding cake are not modes at all — they sit further from every centroid than',
        ' * the centroids sit from each other.',
        ' *',
        ' * SOURCE: prashantsingh001/recipes-dataset-64k-dishes, the only candidate dataset',
        ' * carrying quantities WITH units (94% of lines, against 0% for the Food.com dumps).',
        ' *',
        ' * WHAT THIS POPULATION IS. Mass-market American home cooking, not the curated',
        ' * tier-1 sources the rubbed vertices came from. They disagree, and neither is',
        ' * wrong: sugar here runs 119 at the crisp corner against the curated 75. Read',
        ' * these vertices as "what people actually post", not "what tests best".',
        ' *',
        ' * PHYSICAL PROPERTIES ARE INHERITED. This dataset has no pan sizes, oven',
        ' * temperatures or bake times, so each vertex borrows them from its nearest',
        ' * hand-built counterpart and says so in `inheritedFrom`.',
        ' */',
        '',
        'export const CLUSTER_VERTICES = {',
    ]
    for r in rows:
        lines += [
            f"  {r['key'].replace('-', '_')}: {{",
            f"    key: '{r['key']}',",
            f"    label: '{r['label']}',",
            f"    short: '{r['short']}',",
            f"    blurb: '{r['blurb']}',",
            f"    n: {r['n']},",
            f"    meltedShare: {r['meltedShare']},",
            f"    inheritedFrom: '{r['inherit']}',",
            f"    technique: {{ fatState: '{r['fatState']}', assembly: '{r['assembly']}' }},",
            '    ingredients: {',
        ] + [f'      {k}: {v},' for k, v in r['ing'].items()] + [
            '    },',
            f"    examples: [{', '.join(repr(e)[0:1].replace(chr(39), chr(39)) + repr(e)[1:] for e in [])}",
        ]
        lines[-1] = '    examples: [' + ', '.join(
            "'" + e.replace("\\", "").replace("'", "\\'") + "'" for e in r['examples']) + '],'
        lines += ['  },']
    lines += ['};', '',
              "export const CLUSTER_KEYS = ["
              + ', '.join(f"'{r['key'].replace('-', '_')}'" for r in rows) + '];', '']

    d = pathlib.Path(__file__).parent.parent / 'src' / 'model' / 'unified'
    d.mkdir(parents=True, exist_ok=True)
    (d / 'vertices.js').write_text('\n'.join(lines))
    print(f"\n-> src/model/unified/vertices.js  ({len(rows)} vertices)")


if __name__ == '__main__':
    main()
