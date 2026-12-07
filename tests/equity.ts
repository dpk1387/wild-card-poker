import { ATC_EQUITY, ATC_COMBOS } from '../src/data/atc';
import { OPENS, THREE_BET, type Depth } from '../src/data/ranges';
import { RANKS, combosOf, handName, pctOf } from '../src/data/hands';

let bad = 0;
function check(ok: boolean, label: string) {
  if (!ok) {
    bad++;
    console.log(`FAIL ${label}`);
  } else console.log(`ok ${label}`);
}

const depths: Depth[] = [250, 200, 175, 150, 125, 100, 75, 50, 25];
const classes = RANKS.flatMap((_, i) => RANKS.map((__, j) => handName(i, j)));
const set = new Set(classes);

check(set.size === 169, 'the grid names 169 distinct classes');
check(classes.reduce((n, c) => n + combosOf(c), 0) === ATC_COMBOS, `classes add up to ${ATC_COMBOS} combos`);
check(handName(4, 4) === 'TT' && handName(0, 4) === 'ATs' && handName(4, 0) === 'ATo', 'tens are labelled T');
check(pctOf(0.466) === '46.6%' && pctOf(0.5) === '50%', 'percents keep a decimal and drop a trailing .0');

const atcKeys = Object.keys(ATC_EQUITY);
check(atcKeys.length === 169, 'ATC has 169 classes');
check(atcKeys.every((k) => set.has(k)), 'ATC keys are the grid names');
const atcValues = Object.values(ATC_EQUITY);
check(
  atcValues.every((v) => v > 0 && v < 100),
  'every ATC equity is a readable percent',
);
check(ATC_EQUITY['22'] > ATC_EQUITY['AA'], 'a pair of wilds beats a pair of aces');
check(ATC_EQUITY['AKs'] > ATC_EQUITY['AKo'], 'suited beats offsuit');
check(Math.min(...atcValues) === ATC_EQUITY['76o'], 'the worst hand is an unpaired no-wild offsuit');

for (const o of OPENS) {
  for (const d of depths) {
    const col = THREE_BET[o]?.[String(d)];
    check(!!col, `range equity for ${o} at ${d} exists`);
    if (!col) continue;
    check(Object.keys(col).length === 169, `range equity for ${o} at ${d} covers 169 classes`);
    check(
      Object.entries(col).every(([k, v]) => set.has(k) && v > 0 && v < 1),
      `range equity for ${o} at ${d} is a share of 1`,
    );
  }
}

if (bad) {
  console.log(`${bad} failures`);
  process.exit(1);
}
console.log('equity checks passed');
