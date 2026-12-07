import { readFileSync } from 'node:fs';
import { OPENS, THREE_BET_CUT, type Cell, type Depth, type Seat } from '../src/data/ranges';
import { DEFAULT_RULES, type GameRules } from '../src/engine/rules';
import { ALL_KEYS, SOLVED_KEYS, presetLabel, resolvePreset } from '../src/data/presetMeta';

type Preset = {
  rfi: { pot: number; size: number; depths: Depth[]; seats: Record<string, Record<string, { pure: Record<string, Cell>; mix: Record<string, Cell> }>> };
  threeBet: Record<string, Record<string, Record<string, number>>>;
  atc: Record<string, number>;
};
const load = (key: string): Preset => JSON.parse(readFileSync(`public/presets/${key}.json`, 'utf8'));
const DEFAULT = load('king_wild_four_flat');
const RANGES = DEFAULT.rfi;
const THREE_BET = DEFAULT.threeBet;

let bad = 0;
function check(ok: boolean, label: string) {
  if (!ok) {
    bad++;
    console.log(`FAIL ${label}`);
  } else console.log(`ok ${label}`);
}

const seats: Seat[] = ['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN'];
const depths: Depth[] = [250, 200, 175, 150, 125, 100, 75, 50, 25];
/** Cell order, the order every chart prints. */
const ACT = ['jam', 'raise', 'call', 'fold'] as const;
const combosOf = (name: string) => (name.length === 2 ? 6 : name.endsWith('s') ? 4 : 12);
const pct = (n: number) => `${((100 * n) / 1326).toFixed(1)}%`;
const sum = (c: Cell) => c[0] + c[1] + c[2] + c[3];

check(RANGES.depths.join(',') === depths.join(','), `nine stack depths ${RANGES.depths.join('/')}`);
check([4, 6, 10].includes(RANGES.size), `raise size ${RANGES.size} is solved`);

for (const seat of seats) {
  for (const d of depths) {
    const s = RANGES.seats[seat]?.[String(d)];
    check(!!s, `${seat} ${d} present`);
    if (!s) continue;
    check(Object.keys(s.pure).length === 169, `${seat} ${d} has 169 class EVs`);
    check(Object.keys(s.mix).length === 169, `${seat} ${d} has 169 class frequencies`);
  }
}

// Every cell is four actions, and every mixed row is a probability four-tuple.
let worstSum = 0;
let width = true;
for (const seat of seats)
  for (const d of depths)
    for (const c of Object.values(RANGES.seats[seat][String(d)].pure)) if (c.length !== 4) width = false;
check(width, 'every EV cell holds jam, raise, call and fold');
for (const seat of seats)
  for (const d of depths)
    for (const c of Object.values(RANGES.seats[seat][String(d)].mix)) worstSum = Math.max(worstSum, Math.abs(sum(c) - 1));
check(worstSum < 0.002, `every mix sums to 1 (worst ${worstSum.toFixed(5)})`);

/** Combo-weighted combos of the range that take action `a`. */
const share = (seat: Seat, d: Depth, a: 0 | 1 | 2 | 3) => {
  let n = 0;
  for (const [name, m] of Object.entries(RANGES.seats[seat][String(d)].mix)) n += m[a] * combosOf(name);
  return n;
};

for (const d of depths) {
  console.log(
    `${d} mixed: ` +
      seats
        .map((s) => `${s} ` + ACT.map((_, i) => `${ACT[i][0].toUpperCase()}${pct(share(s, d, i as 0))}`).join(' '))
        .join('  '),
  );
  for (const s of seats) {
    const total = ACT.reduce((acc, _, i) => acc + share(s, d, i as 0), 0);
    check(Math.abs(total - 1326) < 4, `${d} ${s} mixed shares add up to 1,326 combos (${total.toFixed(0)})`);
  }
}

// An open shove is only offered at 50 and below.
const jamShare = (seat: Seat, d: Depth) => share(seat, d, 0);
for (const seat of seats) {
  check(jamShare(seat, 200) < 1 && jamShare(seat, 100) < 1, `${seat}: no open jam at 200 or 100 deep`);
  check(jamShare(seat, 50) > 0.2 * 1326, `${seat}: shoves at least a fifth at 50 deep (${pct(jamShare(seat, 50))})`);
  check(jamShare(seat, 25) > jamShare(seat, 50), `${seat}: shoves more at 25 than at 50 deep`);
}

// Deep stacks play raise-or-fold; shallow stacks stop raising.
for (const seat of seats) {
  check(share(seat, 200, 1) > 0.2 * 1326, `${seat}: raises a real range at 200 deep (${pct(share(seat, 200, 1))})`);
  check(share(seat, 25, 1) < share(seat, 100, 1), `${seat}: raises less at 25 than at 100 deep`);
  check(share(seat, 200, 3) > 0.35 * 1326, `${seat}: still folds a lot at 200 deep (${pct(share(seat, 200, 3))})`);
}

// The button and the cutoff give up less of their range than UTG at every depth.
for (const d of depths) {
  check(share('BTN', d, 3) < share('UTG', d, 3), `${d}: BTN folds less than UTG`);
  check(share('CO', d, 3) < share('BB', d, 3), `${d}: CO folds less than BB`);
}

// Genuine mixing, not a table of pure picks.
let mixedHands = 0;
for (const seat of seats)
  for (const m of Object.values(RANGES.seats[seat]['100'].mix)) if (Math.max(...m) < 0.9) mixedHands++;
check(mixedHands >= 20, `some hands genuinely mix at 100 deep (${mixedHands})`);

// The pure view picks the highest-EV action, and the mix's best action agrees for
// most of the range even though tied hands are free to swing.
for (const d of depths) {
  let agree = 0;
  let seen = 0;
  for (const [name, c] of Object.entries(RANGES.seats.BTN[String(d)].pure)) {
    const mix = RANGES.seats.BTN[String(d)].mix[name];
    const evPick = c.indexOf(Math.max(...c));
    const mixPick = mix.indexOf(Math.max(...mix));
    seen++;
    if (evPick === mixPick) agree++;
  }
  check(agree > 100, `${d} BTN pure and mixed agree on most classes (${agree}/${seen})`);
}

// The 3-bet charts: any seat can open, so there are nine columns, each solved at
// all nine depths for all 169 classes. The stored number is the hero's equity
// against the opener's range, and the hero's own seat never enters it: everyone
// between the two folded and the model ends at the 3-bet.
const ORDER: Seat[] = ['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN'];
check(Object.keys(THREE_BET).length === 9, `nine 3-bet columns (${Object.keys(THREE_BET).length})`);
for (const opener of ORDER) {
  const col = THREE_BET[opener];
  check(!!col, `${opener} can open and has a 3-bet column`);
  if (!col) continue;
  check(Object.keys(col).length === 9, `${opener}'s column covers nine depths`);
  for (const d of depths) {
    const row = col[String(d)];
    check(!!row && Object.keys(row).length === 169, `${opener} ${d} has 169 class equities`);
    if (!row) continue;
    const vals = Object.values(row);
    check(vals.every((v) => v >= 0 && v <= 1), `${opener} ${d} equities are fractions`);
  }
}
// Every seat faces the other eight, and each of those opens has a column.
for (const hero of ORDER) {
  const facing = OPENS.filter((o) => o !== hero);
  check(facing.length === 8, `${hero} can face eight openers (${facing.length})`);
  check(facing.every((o) => !!THREE_BET[o]), `${hero} finds a chart for every one of them`);
}

// The chart is this ranking cut by combos, so the cut must land where it says:
// the 3-bet slice is THREE_BET_CUT.bet of all 1,326 combos, the call the rest of
// the way to THREE_BET_CUT.call, and nothing is left out.
for (const opener of ORDER) {
  const row = THREE_BET[opener]['100'];
  const order = Object.entries(row).sort((a, b) => b[1] - a[1]);
  let combos = 0;
  let bet = 0;
  let call = 0;
  for (const [name] of order) {
    combos += combosOf(name);
    const share = combos / 1326;
    if (share <= THREE_BET_CUT.bet) bet += combosOf(name);
    else if (share <= THREE_BET_CUT.call) call += combosOf(name);
  }
  check(combos === 1326, `vs ${opener} the ranking covers all 1,326 combos`);
  check(
    Math.abs(bet / 1326 - THREE_BET_CUT.bet) < 0.02,
    `vs ${opener} 3-bets about ${+(100 * THREE_BET_CUT.bet).toFixed(1)}% of combos (${pct(bet)})`,
  );
  check(
    Math.abs((bet + call) / 1326 - THREE_BET_CUT.call) < 0.02,
    `vs ${opener} 3-bets or calls about ${+(100 * THREE_BET_CUT.call).toFixed(1)}% (${pct(bet + call)})`,
  );
}

// Each solved combination ships its own grids; the rest fall back to the
// closest solve and say so in the tab, so only the solved files are read here.
const labels = new Set<string>();
let allOk = true;
for (const key of SOLVED_KEYS) {
  let p: Preset | null = null;
  try {
    p = load(key);
  } catch {
    console.log(`FAIL ${key}: no solve file`);
    allOk = false;
    continue;
  }
  for (const seat of seats) {
    for (const d of depths) {
      const sh = p.rfi.seats[seat]?.[String(d)];
      if (!sh || Object.keys(sh.pure).length !== 169 || Object.keys(sh.mix).length !== 169) allOk = false;
    }
  }
  for (const opener of ORDER) {
    const col = p.threeBet[opener];
    if (!col || Object.keys(col).length !== 9) allOk = false;
    else
      for (const d of depths) {
        const row = col[String(d)];
        if (!row || Object.keys(row).length !== 169) allOk = false;
        else if (!Object.values(row).every((v) => v >= 0 && v <= 1)) allOk = false;
      }
  }
  if (Object.keys(p.atc).length !== 169) allOk = false;
}
check(ALL_KEYS.length === 108, `108 settings combinations (${ALL_KEYS.length})`);
check(SOLVED_KEYS.length > 0, `solved combinations on disk (${SOLVED_KEYS.length})`);
check(allOk, 'every combination covers nine seats, nine depths, 169 classes and nine 3-bet columns');

const ruleSets: GameRules[] = [];
for (const two of ['king', 'ace', 'natural'] as const)
  for (const three of ['wild', 'uncounted', 'natural'] as const)
    for (const four of ['four', 'ace', 'natural'] as const)
      for (const quadsCap of [false, true])
        for (const five of ['wild', 'natural'] as const) ruleSets.push({ ...DEFAULT_RULES, two, three, four, five, quadsCap });
let keysMatch = true;
for (const r of ruleSets) {
  labels.add(presetLabel(r));
  const { key, exact } = resolvePreset(r);
  if (!exact) continue;
  if (load(key).rfi.seats.UTG['100'].mix.AA === undefined) keysMatch = false;
}
check(keysMatch, 'every solved rule set names a solve file that holds its grids');
check(resolvePreset({ ...DEFAULT_RULES, two: 'ace', three: 'natural', four: 'natural', quadsCap: true, five: 'natural' }).exact === false,
  'an unsolved combination falls back instead of asking for a missing file');
check(labels.size === 108, 'the 108 combinations have 108 distinct labels');

check(
  JSON.stringify(load('ace_wild_four_flat').rfi.seats.UTG['100'].mix.AA) !==
    JSON.stringify(DEFAULT.rfi.seats.UTG['100'].mix.AA),
  'the 2s-as-aces solve differs from the default',
);
check(
  JSON.stringify(load('king_natural_four_flat').rfi.seats.UTG['100'].mix.AA) !==
    JSON.stringify(DEFAULT.rfi.seats.UTG['100'].mix.AA),
  'the 3s-natural solve differs from the default',
);
check(
  JSON.stringify(load('king_wild_ace_flat').rfi.seats.SB['100'].mix.A5s) !==
    JSON.stringify(DEFAULT.rfi.seats.SB['100'].mix.A5s),
  'the 4s-as-aces solve differs from the default',
);
check(
  JSON.stringify(load('king_wild_natural_flat').rfi.seats.SB['100'].mix.A4s) !==
    JSON.stringify(DEFAULT.rfi.seats.SB['100'].mix.A4s),
  'the 4s-natural solve differs from the default',
);
check(
  JSON.stringify(load('king_wild_four_cap').rfi.seats.UTG['100'].mix.AA) !==
    JSON.stringify(DEFAULT.rfi.seats.UTG['100'].mix.AA),
  'the quads-cap solve differs from the default',
);
check(
  presetLabel({ ...DEFAULT_RULES, two: 'ace', three: 'natural', quadsCap: true }) ===
    '2s can be aces, 3s natural and the quads cap on',
  'a three-part label reads as a sentence',
);

console.log(bad === 0 ? 'chart checks passed' : `${bad} chart checks FAILED`);
if (bad) process.exit(1);
