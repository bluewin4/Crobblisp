#!/usr/bin/env python3
"""
Do people actually like poured-batter cobblers? A ratings study.

WHY. The poured family rests on four records and ONE rating. Everything weak
about it traces back to that: a surface a plane fits with R-squared 0.83, half
the dynamic range of the rubbed one, no calibration. Restructuring the score
terms against no data is fitting to noise.

WHAT THIS CAN AND CANNOT DO, established by measurement rather than assumed.

  CANNOT: supply composition. Food.com's structured quantities carry NO UNITS —
  0 of 334,267 sampled quantity tokens contain a single unit word, so "1/2"
  against "flour" could be a cup or a teaspoon. On top of that,
  RecipeIngredientParts and RecipeIngredientQuantities have different lengths in
  353 of 558 candidate recipes (63%), because the parts list silently drops
  entries. Positional pairing is unsafe and unit inference would be guessing.
  A first version of this script tried to extract per-100-flour ratios anyway;
  it is recorded here as a dead end rather than deleted, because "the obvious
  source cannot answer this" is worth knowing.

  CAN: classify by INSTRUCTION TEXT, which needs no quantities at all, and report
  the RATING DISTRIBUTION per class. That is exactly what the poured family is
  missing — not another composition, but evidence that anybody likes it.

Output: data/poured-mined.json.

    python3 scripts/mine-poured.py [--min-reviews 5]
"""
import argparse
import ast
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from kaggle_corpus import line_to_grams, identify, parse_qty  # noqa: E402

import pandas as pd  # noqa: E402

CACHE = pathlib.Path.home() / '.cache/kagglehub/datasets/irkaal/foodcom-recipes-and-reviews/versions/2'

# Names worth opening. Deliberately wide — the composition test does the real
# work, and a name filter that is too clever throws away the folk names ("magic
# cobbler", "dump cake") that are exactly this family.
NAME_RE = re.compile(
    r'\b(cobbler|sonker|crisp|crumble|crumbles|buckle|grunt|slump|betty|brown betty'
    r'|pudding cake|dump cake|magic cake)\b', re.I)

# Savoury and non-dessert uses of the same words. The existing classifier already
# learned this the hard way — "Crisp Roasted Potatoes" and "Cobbler-Style
# Chicken" both slipped through an earlier version.
SAVOURY_RE = re.compile(
    r'\b(chicken|beef|pork|turkey|shrimp|fish|salmon|potato|potatoes|bacon|sausage'
    r'|cheese|onion|broccoli|casserole|tuna|ham|veggie|vegetable|pizza|taco|rice)\b', re.I)

MELT_RE = re.compile(r'\bmelt(?:ed|s|ing)?\b', re.I)
COLD_FAT_RE = re.compile(r'\bcut in\b|\bcold butter\b|\bchilled butter\b|\bpastry blender\b'
                         r'|\brub(?:bed|bing)? (?:the )?butter\b|\bfingertips\b', re.I)
# The signature move: batter goes down, fruit on top, nothing is stirred.
NO_STIR_RE = re.compile(r'\bdo not stir\b|\bdon\'?t stir\b|\bwithout stirring\b', re.I)
POUR_OVER_RE = re.compile(r'\bpour (?:the )?batter\b|\bpour (?:the )?mixture over\b', re.I)
FRUIT_ON_TOP_RE = re.compile(r'(spoon|pour|add|place|scatter|drop)\s+(the\s+)?'
                             r'(fruit|berries|peaches|apples|cherries|filling)\s+'
                             r'(over|on top|on the top|evenly over)', re.I)

LIQUIDS = {'milk', 'buttermilk', 'cream', 'water', 'half-and-half'}


def r_vector(cell):
    """
    Food.com stores parallel R character vectors: c("a", "b", NA).

    The NA matters. Quantities and ingredient parts are positionally paired, and
    a missing quantity is written as a BARE NA rather than "". Extracting only
    quoted strings silently drops that slot and shifts every later quantity onto
    the wrong ingredient — which affected 334 of 541 candidate recipes here, and
    would have mis-attributed most of the corpus rather than merely losing it.
    """
    s = str(cell).strip()
    if s in ('nan', 'None', ''):
        return []
    if not s.startswith('c('):
        return [s.strip('"')]
    inner = s[2:-1] if s.endswith(')') else s[2:]
    out, buf, quoted, esc = [], [], False, False
    for ch in inner:
        if esc:
            buf.append(ch); esc = False
        elif ch == '\\':
            esc = True
        elif ch == '"':
            quoted = not quoted
        elif ch == ',' and not quoted:
            out.append(''.join(buf).strip()); buf = []
        else:
            buf.append(ch)
    out.append(''.join(buf).strip())
    return ['' if x == 'NA' else x for x in out]


def composition(parts, quants):
    """Per 100 units of dry structure (flour + oats), matching the model's basis."""
    g = {}
    for qty, ing in zip(quants, parts):
        key, grams = line_to_grams(qty, ing)
        if key is None or grams is None:
            continue
        g[key] = g.get(key, 0.0) + grams
    flour = g.get('flour', 0.0)
    oats = g.get('oats', 0.0)
    basis = flour + oats
    if basis <= 0:
        return None
    liquid = sum(g.get(k, 0.0) for k in LIQUIDS)
    per = lambda v: round(v / basis * 100, 2)  # noqa: E731
    return {
        'basisG': round(basis, 1),
        'oats': per(oats),
        'butter': per(g.get('butter', 0.0)),
        'sugar': per(g.get('sugar', 0.0) + g.get('brown sugar', 0.0)),
        'buttermilk': per(liquid),
        'egg': per(g.get('egg', 0.0)),
        'bakingPowder': per(g.get('baking powder', 0.0)),
        'bakingSoda': per(g.get('baking soda', 0.0)),
        'nuts': per(g.get('nuts', 0.0)),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--min-reviews', type=int, default=5)
    ap.add_argument('--limit', type=int, default=0)
    args = ap.parse_args()

    if not (CACHE / 'recipes.csv').exists():
        sys.exit(f'Food.com cache not found at {CACHE}')

    print('loading recipes...', flush=True)
    df = pd.read_csv(
        CACHE / 'recipes.csv', low_memory=False,
        usecols=['RecipeId', 'Name', 'RecipeIngredientParts', 'RecipeIngredientQuantities',
                 'AggregatedRating', 'ReviewCount', 'RecipeInstructions', 'RecipeCategory'])
    print(f'  {len(df):,} recipes')

    named = df[df['Name'].astype(str).str.contains(NAME_RE, na=False)]
    named = named[~named['Name'].astype(str).str.contains(SAVOURY_RE, na=False)]
    print(f'  {len(named):,} with a dessert-shaped name')

    rated = named[(named['ReviewCount'].fillna(0) >= args.min_reviews)
                  & named['AggregatedRating'].notna()]
    print(f'  {len(rated):,} with >= {args.min_reviews} reviews and a rating')

    out = []
    for _, row in rated.iterrows():
        parts = r_vector(row['RecipeIngredientParts'])
        instr = ' '.join(r_vector(row['RecipeInstructions']))
        text = f"{instr} {' '.join(parts)}"

        melted = bool(MELT_RE.search(text))
        coldfat = bool(COLD_FAT_RE.search(text))
        pours = bool(POUR_OVER_RE.search(instr))
        nostir = bool(NO_STIR_RE.search(instr))
        fruitTop = bool(FRUIT_ON_TOP_RE.search(instr))

        # Classes, from technique language only. POURED is the conjunction the
        # corpus describes: melted fat, a batter that is poured, and the fruit
        # arriving on top of it (or an explicit instruction not to stir).
        if melted and not coldfat and pours and (nostir or fruitTop):
            cls = 'poured-batter'
        elif melted and not coldfat and pours:
            cls = 'poured-other'
        elif coldfat:
            cls = 'rubbed-or-cut'
        else:
            cls = 'unclassified'

        out.append({
            'id': f"foodcom-{int(row['RecipeId'])}",
            'title': str(row['Name']),
            'rating': float(row['AggregatedRating']),
            'ratingCount': int(row['ReviewCount']),
            'class': cls,
            'signals': {'melted': melted, 'coldFat': coldfat, 'poursBatter': pours,
                        'doNotStir': nostir, 'fruitOnTop': fruitTop},
        })

    out.sort(key=lambda r: (-r['rating'], -r['ratingCount']))
    path = pathlib.Path(__file__).parent.parent / 'data' / 'poured-mined.json'
    path.write_text(json.dumps({
        '_readme': 'Food.com dessert-cobbler recipes with ratings, classified by TECHNIQUE '
                   'LANGUAGE ONLY. Composition is deliberately absent: Food.com quantities '
                   'carry no units (0 of 334,267 sampled tokens) and parts/quantities '
                   'misalign in 63% of rows, so ratios cannot be recovered. '
                   'Generated by scripts/mine-poured.py; do not edit by hand.',
        'minReviews': args.min_reviews,
        'records': out,
    }, indent=2) + '\n')

    import statistics as st
    classes = {}
    for r in out:
        classes.setdefault(r['class'], []).append(r)

    print(f'\n{len(out)} rated recipes classified by technique language\n')
    print(f"{'class':16}{'n':>5}{'median':>9}{'mean':>7}{'>=4.5':>7}{'>=4.5 %':>9}   weighted")
    for cls, rows in sorted(classes.items(), key=lambda kv: -len(kv[1])):
        rs = [r['rating'] for r in rows]
        hi = sum(1 for x in rs if x >= 4.5)
        wsum = sum(r['rating'] * r['ratingCount'] for r in rows)
        wn = sum(r['ratingCount'] for r in rows)
        print(f'{cls:16}{len(rows):5d}{st.median(rs):9.2f}{sum(rs)/len(rs):7.2f}'
              f'{hi:7d}{hi/len(rows)*100:8.0f}%{wsum/wn:11.2f}')

    poured = classes.get('poured-batter', [])
    if poured:
        print(f'\nPOURED-BATTER, top by rating (n={len(poured)}):')
        for r in poured[:15]:
            print(f"  {r['rating']:.1f}*/{r['ratingCount']:<4} {r['title'][:60]}")
    print('\nComposition is NOT reported: see the module docstring. This answers '
          '"is it liked", not "what is in it".')


if __name__ == '__main__':
    main()
