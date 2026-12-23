import { existsSync, readFileSync } from 'node:fs';
import { ATC_COMBOS } from '../src/data/atc';
import { OPENS, type Depth } from '../src/data/ranges';
import { RANKS, combosOf, handName, pctOf } from '../src/data/hands';
import { ALL_KEYS, SOLVED_KEYS } from '../src/data/presetMeta';
import { classVsField } from '../src/engine/equity';
import { DEFAULT_RULES, ruleKey } from '../src/engine/rules';

type Preset = {
  rfi: { seats: Record<string, Record<string, unknown>> };
  threeBet: Record<string, Record<string, Record<string, number>>>;
  atc: Record<string, number>;
};
const load = (key: string): Preset => JSON.parse(readFileSync(`public/presets/${key}.json`, 'utf8'));
const DEFAULT = load('king_wild_four_flat');
const ATC = DEFAULT.atc;
const THREE_BET = DEFAULT.threeBet;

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

const atcKeys = Object.keys(ATC);
check(atcKeys.length === 169, 'ATC has 169 classes');
check(atcKeys.every((k) => set.has(k)), 'ATC keys are the grid names');
check(
  Object.values(ATC).every((v) => v > 0 && v < 100),
  'every ATC equity is a readable percent',
);
check(ATC['22'] > ATC['AA'], 'a pair of wilds beats a pair of aces');
check(ATC['AKs'] > ATC['AKo'], 'suited beats offsuit');
const worstClass = atcKeys.reduce((a, b) => (ATC[a] <= ATC[b] ? a : b));
check(worstClass.endsWith('o') && !worstClass.startsWith('A'), `the worst hand is an offsuit no-ace hand (${worstClass})`);

// One ATC table per solved combination, shipped inside that combination's file,
// so the Equity grid follows every switch in Settings.
let atcOk = true;
for (const key of SOLVED_KEYS) {
  const t = load(key).atc;
  if (!t || Object.keys(t).length !== 169) atcOk = false;
  else if (!Object.keys(t).every((k) => set.has(k))) atcOk = false;
  else if (!Object.values(t).every((v) => v > 0 && v < 100)) atcOk = false;
}
check(ALL_KEYS.length === 108, `108 rule combinations (${ALL_KEYS.length})`);
check(atcOk, 'every combination ships its own 169-class ATC table');

const ace = load('ace_wild_four_flat').atc;
const natural2 = load('natural_wild_four_flat').atc;
const natural3 = load('king_natural_four_flat').atc;
check(natural2['22'] < natural2['AA'], '2s natural: aces beat a pair of twos');
check(ace['AA'] > ATC['AA'], '2s as aces lifts aces above the default rules');
check(ace['ATs'] > ATC['ATs'], '2s as aces lifts a dominating ace (ATs) too');
check(natural3['33'] < ATC['33'], '3s natural: a pair of threes stops being a wild pair');
check(load('king_wild_four_cap').atc['22'] < ATC['22'], 'the quads cap pulls the wild pairs back');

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

// Live Vs N solve: shares fall as the field grows, the parts add up, and
// every combo of the class stands behind the same number of trials.
{
  const aa2 = classVsField('AA', 2, 40, DEFAULT_RULES, true, 4242);
  const aa8 = classVsField('AA', 8, 40, DEFAULT_RULES, true, 4242);
  const aks = classVsField('AKs', 3, 40, DEFAULT_RULES, true, 777);
  check(aa8.share < aa2.share, `AA keeps less against 8 than against 2 (${aa8.share.toFixed(3)} < ${aa2.share.toFixed(3)})`);
  check(Math.abs(aa2.win + aa2.chop + aa2.loss - 1) < 1e-9, 'win, split and loss add up to the whole');
  check(aa2.share >= aa2.win - 1e-9 && aa2.share <= aa2.win + aa2.chop + 1e-9, 'equity sits between win and win+split');
  check(aa8.trials === 240 && aks.trials === 160, `trials are combos x per-combo (${aa8.trials}, ${aks.trials})`);
  check(aks.share > 0 && aks.share < 1, 'a suited class returns a share inside the pot');
}

// Shipped Vs N grids: one file for every count the tab offers (2-8), at the
// tab's trials per combo. The key must match the current rule key or the tab
// silently falls back to a live solve.
{
  for (let opp = 2; opp <= 8; opp++) {
    const path = `public/field/vs${opp}.json`;
    if (!existsSync(path)) {
      check(false, `${path} exists`);
      continue;
    }
    const data = JSON.parse(readFileSync(path, 'utf8')) as {
      key: string; opponents: number; trialsPerCombo: number; cells: Array<[number, number, number, number, number]>;
    };
    check(data.key === `${ruleKey(DEFAULT_RULES)}|fh|vs${opp}`, `${path} key matches the default rules (${data.key})`);
    check(data.opponents === opp && data.trialsPerCombo === 2000, `${path} is a ${opp}-opponent solve at 2,000 trials`);
    check(data.cells.length === 169, `${path} has 169 cells`);
    let pooled = 0;
    let pooledTrials = 0;
    let rowsOk = true;
    for (const [share, win, chop, loss, trials] of data.cells) {
      if (![share, win, chop, loss, trials].every(Number.isFinite)) rowsOk = false;
      // A multiway chop can be three- or four-way, so the share is not win + split/2;
      // it only has to sit between the win rate and the win rate plus all the splits.
      else if (share < win - 1e-9 || share > win + chop + 1e-9 || Math.abs(win + chop + loss - 1) > 1e-9) rowsOk = false;
      pooled += share * trials;
      pooledTrials += trials;
    }
    check(rowsOk, `${path} rows are complete shares (win <= equity <= win + split)`);
    check(
      data.cells.every((row, i) => row[4] === combosOf(classes[i]) * 2000),
      `${path} trials are combos x 2,000 for every class`,
    );
    const fair = 1 / (opp + 1);
    check(
      Math.abs(pooled / pooledTrials - fair) < 0.003,
      `${path} averages to the equal share 1/${opp + 1} (${(pooled / pooledTrials).toFixed(4)} vs ${fair.toFixed(4)})`,
    );
  }
  if (existsSync('public/field/vs7.json') && existsSync('public/field/vs8.json')) {
    const aa = (opp: number) => JSON.parse(readFileSync(`public/field/vs${opp}.json`, 'utf8')).cells[classes.indexOf('AA')][0] as number;
    check(aa(7) > aa(8), `AA keeps less against 8 than against 7 (${aa(7).toFixed(3)} > ${aa(8).toFixed(3)})`);
  }
}

if (bad) {
  console.log(`${bad} failures`);
  process.exit(1);
}
console.log('equity checks passed');
