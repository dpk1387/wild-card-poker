import { ATC_BY_RULES, ATC_EQUITY, ATC_COMBOS } from '../src/data/atc';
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
const worstClass = atcKeys.reduce((a, b) => (ATC_EQUITY[a] <= ATC_EQUITY[b] ? a : b));
check(worstClass.endsWith('o') && !worstClass.startsWith('A'), `the worst hand is an offsuit no-ace hand (${worstClass})`);

// One table per house-rule combination, so the Equity grid follows Settings.
const PRESET_KEYS = [
  'king|off|wild|four',
  'king|on|wild|four',
  'ace|off|wild|four',
  'ace|on|wild|four',
  'natural|off|wild|four',
  'natural|on|wild|four',
  'king|off|uncounted|four',
  'king|off|natural|four',
  'king|off|wild|ace',
  'king|off|wild|natural',
];
check(Object.keys(ATC_BY_RULES).length === 10, 'ATC ships ten rule presets');
for (const key of PRESET_KEYS) {
  const t = ATC_BY_RULES[key];
  check(!!t && Object.keys(t).length === 169, `ATC ${key} has 169 classes`);
  if (!t) continue;
  check(Object.keys(t).every((k) => set.has(k)), `ATC ${key} keys are the grid names`);
  check(Object.values(t).every((v) => v > 0 && v < 100), `ATC ${key} equities are readable percents`);
  check(t['AKs'] > t['AKo'], `ATC ${key}: suited beats offsuit`);
}
check(ATC_BY_RULES['king|off|wild|four']['22'] > ATC_BY_RULES['king|off|wild|four']['AA'], 'default rules: a pair of wilds beats a pair of aces');
check(ATC_BY_RULES['natural|off|wild|four']['22'] < ATC_BY_RULES['natural|off|wild|four']['AA'], '2s natural: aces beat a pair of twos');
check(
  ATC_BY_RULES['ace|off|wild|four']['AA'] > ATC_BY_RULES['king|off|wild|four']['AA'],
  '2s as aces lifts aces above the default rules',
);
check(
  ATC_BY_RULES['king|off|natural|four']['33'] < ATC_BY_RULES['king|off|wild|four']['33'],
  '3s natural: a pair of threes stops being a wild pair',
);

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
