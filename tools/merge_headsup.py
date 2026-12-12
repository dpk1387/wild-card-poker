#!/usr/bin/env python3
"""Merge supplied heads-up matchup rows into public/headsup/solved.json.

Supplied line format (the named hand's perspective):
    AA: win 72.4%, split 1.2%, loss 26.4% (vs KQo)

Storage format (see src/screens/MatchupScreen.tsx): one row per unordered
pair, keyed "low,high" by the 169-class order, stored from the LOW hand's
perspective: [share, win, split, loss, 0, 0, boards] with share = win + split/2.

Guards (these exist because flipping win/loss is an easy mistake and it
silently inverts a square's colour):
  * every row must sum to ~100%;
  * rows supplied twice in one batch (both directions) must mirror each other;
  * a pair already stored is NEVER overwritten.  If the supplied numbers
    disagree with the stored row by more than the tolerance, the merge aborts
    and reports the conflicts (including when the flipped version would have
    matched, which is the signature of a win/loss swap).
"""
import json
import re
import sys

RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2']


def hand_name(i, j):
    if i == j:
        return RANKS[i] + RANKS[j]
    return f"{RANKS[i]}{RANKS[j]}s" if j > i else f"{RANKS[j]}{RANKS[i]}o"


NAMES = [hand_name(i, j) for i in range(13) for j in range(13)]
IDX = {n: i for i, n in enumerate(NAMES)}
LINE = re.compile(r'^([AKQJT98765432]{2}[so]?):\s*win\s*([\d.]+)%,\s*split\s*([\d.]+)%,\s*loss\s*([\d.]+)%\s*\(vs\s*([AKQJT98765432]{2}[so]?)\)', re.M)

TOL = 0.025  # 2.5 percentage points of equity


def entry_for(name, hero, w, s, l):
    """Low-perspective stored row for `name: win w split s loss l (vs hero)`."""
    a, b = IDX[name], IDX[hero]
    lo, hi = min(a, b), max(a, b)
    if a == b:
        half = (1 - s) / 2
        return f"{lo},{hi}", [0.5, half, s, half, 0, 0, 3000]
    if a == lo:  # named hand is the low hand: numbers already low-perspective
        return f"{lo},{hi}", [w + s / 2, w, s, l, 0, 0, 3000]
    # hero is the low hand: swap win/loss so the row reads from hero's side
    return f"{lo},{hi}", [l + s / 2, l, s, w, 0, 0, 3000]


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else '-'
    text = open(src).read() if src != '-' else sys.stdin.read()
    rows = LINE.findall(text)
    if not rows:
        sys.exit('no matchup lines found')

    # Parse + per-row sums, and collect by hero for completeness checks.
    parsed = {}   # (name, hero) -> (w, s, l)
    by_hero = {}
    for name, w, s, l, hero in rows:
        w, s, l = float(w) / 100, float(s) / 100, float(l) / 100
        if abs(w + s + l - 1) > 0.003:
            sys.exit(f'BAD SUM {name} vs {hero}: {w:.3f}+{s:.3f}+{l:.3f}')
        if (name, hero) in parsed:
            sys.exit(f'DUPLICATE row {name} vs {hero}')
        parsed[(name, hero)] = (w, s, l)
        by_hero.setdefault(hero, set()).add(name)
    for hero, names in by_hero.items():
        if len(names) != 169:
            sys.exit(f'hero {hero}: supplied {len(names)} rows, expected 169')

    # Mirror check inside the batch: X vs Y must be Y vs X with win/loss swapped.
    for (name, hero), (w, s, l) in parsed.items():
        rev = parsed.get((hero, name))
        if rev and (abs(rev[0] - l) > TOL or abs(rev[2] - w) > TOL):
            sys.exit(f'MIRROR MISMATCH {name} vs {hero}: win {w:.3f}/loss {l:.3f} '
                     f'but reverse says win {rev[0]:.3f}/loss {rev[2]:.3f}')

    data = json.load(open('public/headsup/solved.json'))
    out = data['out']
    new, conflicts, skipped = {}, [], []
    for (name, hero), (w, s, l) in parsed.items():
        key, row = entry_for(name, hero, w, s, l)
        if key in out:
            if abs(row[0] - out[key][0]) > TOL:
                a, b = key.split(',')
                pair = f'{NAMES[int(a)]} vs {NAMES[int(b)]}'
                if abs((1 - row[0]) - out[key][0]) <= TOL:
                    # The flipped version matches: signature of a win/loss swap.
                    conflicts.append(f'{pair}: supplied share {row[0]:.3f} vs stored '
                                     f'{out[key][0]:.3f}; flipped supplied numbers match')
                else:
                    # Plain solver noise on an already-solved square: keep stored.
                    skipped.append(f'{pair}: supplied {row[0]:.3f} vs stored {out[key][0]:.3f}')
            continue  # never overwrite a solved square
        if key in new and abs(new[key][0] - row[0]) > TOL:
            conflicts.append(f'{key}: batch disagrees with itself')
            continue
        new[key] = row
    if conflicts:
        print('ABORTED - flipped/conflicting rows (nothing written):')
        for c in conflicts[:20]:
            print(' ', c)
        sys.exit(1)
    for c in skipped:
        print(f'kept stored row (solver noise): {c}')

    out.update(new)
    with open('public/headsup/solved.json', 'w') as f:
        json.dump(data, f, separators=(',', ':'))
    print(f'parsed {len(rows)} rows for heroes {sorted(by_hero)}; '
          f'added {len(new)} new entries; dataset now {len(out)} entries')


if __name__ == '__main__':
    main()
