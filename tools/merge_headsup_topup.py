#!/usr/bin/env python3
"""Merge added heads-up boards (tools/headsup_topup.c output) into a shipped dataset.

    .tmp/headsup_topup 15000 forbidden .tmp/add_forbidden.jsonl 2
    python3 tools/merge_headsup_topup.py .tmp/add_forbidden.jsonl public/headsup/solved_forbidden.json

For the per-blocker-matchup top-up (tools/headsup_topup.c --to-group), pass the
target boards per pair group as a third argument:

    python3 tools/merge_headsup_topup.py .tmp/added.jsonl public/headsup/solved.json 18000

The stored rows must then already carry their true old totals, and every merged
row must count a whole multiple of the target (target x pair groups).  In that
mode the dataset records perGroup instead of added.

The top-up file has one JSON line per unordered cell:
    {"k": i*169+j, "row": [share, win, chop, loss, 0, 0, boards]}
from the lower-indexed hand's side (the same orientation as the stored rows).
Each stored row is averaged with the added row weighted by its board count, so
the result is the plain average over old + added boards.  Guards abort before
anything is written if the added sample disagrees with the stored row by more
than sampling noise (a flipped win/loss would show up here) or if any row is
inconsistent.  Each stored row's board count must be its true total over all
pair groups: a file that stored a per-pair-group count (as the allowed
dataset's original 3,000 rows did) must have those counts corrected first, or
the added boards get far too much weight.
"""
import json
import sys

# Added (15k boards) vs stored: the per-square sampling noise on the difference
# is ~0.018 (the boards are clustered by combo-pair group, so 15k boards are
# worth far fewer than 15k independent deals; measured sd of a 15k row is
# ~0.014), so 0.12 is ~7 sigma while a flipped win/loss is ~1.0.
MAX_SHARE_DRIFT = 0.12
CELLS = 169 * 170 // 2


def main():
    added_path, solved_path = sys.argv[1], sys.argv[2]
    per_group = int(sys.argv[3]) if len(sys.argv) > 3 else None
    added = {}
    for line in open(added_path):
        if not line.strip():
            continue
        item = json.loads(line)
        k = item['k']
        if k in added:
            sys.exit(f'ABORT duplicate cell {k}')
        added[k] = item['row']
    data = json.load(open(solved_path))
    out = data['out']
    if len(out) != CELLS:
        sys.exit(f'ABORT {solved_path} has {len(out)} rows, expected {CELLS}')
    if len(added) != CELLS:
        sys.exit(f'ABORT top-up has {len(added)} cells, expected {CELLS}')

    worst = (0.0, None)
    added_total = 0
    for k in range(169 * 169):
        i, j = divmod(k, 169)
        if i > j:
            continue
        key = f'{i},{j}'
        old = out.get(key)
        new = added.get(k)
        if old is None or new is None:
            sys.exit(f'ABORT missing row {key} (stored {old is not None}, added {new is not None})')
        for label, row in (('stored', old), ('added', new)):
            share, win, chop, loss, boards = row[0], row[1], row[2], row[3], row[6]
            if not (boards > 0 and abs(win + chop + loss - 1) < 0.002 and abs(share - (win + chop / 2)) < 0.002):
                sys.exit(f'ABORT inconsistent {label} row {key}: {row}')
            if i == j and (abs(share - 0.5) > 1e-9 or abs(win - loss) > 1e-9):
                sys.exit(f'ABORT diagonal {label} row {key} is not symmetric: {row}')
            if not (0 <= win <= 1 and 0 <= chop <= 1 and 0 <= loss <= 1):
                sys.exit(f'ABORT out-of-range {label} row {key}: {row}')
        drift = abs(new[0] - old[0])
        if drift > worst[0]:
            worst = (drift, key)
        if drift > MAX_SHARE_DRIFT:
            flipped = abs((1 - new[0]) - old[0])
            hint = ' (flipped added sample matches: win/loss swap?)' if flipped <= MAX_SHARE_DRIFT else ''
            sys.exit(f'ABORT {key}: added share {new[0]:.4f} vs stored {old[0]:.4f}{hint}')
        b0, b1 = old[6], new[6]
        if per_group and (b0 + b1) % per_group:
            sys.exit(f'ABORT {key}: {b0} old + {b1} added boards is not a multiple of {per_group} per pair group')
        n = b0 + b1
        merged = [(old[v] * b0 + new[v] * b1) / n for v in range(4)]
        out[key] = [*merged, 0, 0, b0 + b1]
        added_total += b1

    data['version'] = int(data.get('version', 1)) + 1
    data['boards'] = round(sum(r[6] for r in out.values()) / len(out))
    if per_group:
        data['perGroup'] = per_group
        data.pop('added', None)
    else:
        data['added'] = 15000
    with open(solved_path, 'w') as f:
        json.dump(data, f, separators=(',', ':'))
    print(f'{solved_path}: merged {CELLS} rows, +{added_total:,} boards '
          f'({added_total / CELLS:,.1f} a square), worst share drift {worst[0]:.4f} at {worst[1]}, '
          f'mean {data["boards"]:,} boards a square now')


if __name__ == '__main__':
    main()
