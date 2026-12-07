import { OPENS, RANGES, THREE_BET, THREE_BET_CUT, type Cell, type Depth, type Seat } from '../src/data/ranges';
import { RANGES_ACE, RANGES_ACE_THREE_BET } from '../src/data/rangesAce';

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

// The 2s-as-aces preset is a separate solve with the same shape. It only has
// to be complete and self-consistent; its numbers are whatever the solver found.
let aceShape = true;
let aceWorst = 0;
for (const seat of seats) {
  for (const d of depths) {
    const s = RANGES_ACE.seats[seat]?.[String(d)];
    if (!s || Object.keys(s.pure).length !== 169 || Object.keys(s.mix).length !== 169) aceShape = false;
    else for (const m of Object.values(s.mix)) aceWorst = Math.max(aceWorst, Math.abs(sum(m) - 1));
  }
}
check(aceShape, 'the 2s-as-aces preset covers nine seats, nine depths, 169 classes');
check(aceWorst < 0.002, `every 2s-as-aces mix sums to 1 (worst ${aceWorst.toFixed(5)})`);
let aceCols = true;
for (const opener of ORDER) {
  const col = RANGES_ACE_THREE_BET[opener];
  if (!col || Object.keys(col).length !== 9) aceCols = false;
  else
    for (const d of depths) {
      const row = col[String(d)];
      if (!row || Object.keys(row).length !== 169) aceCols = false;
      else if (!Object.values(row).every((v) => v >= 0 && v <= 1)) aceCols = false;
    }
}
check(aceCols, 'the 2s-as-aces preset carries nine complete 3-bet columns');
check(
  JSON.stringify(RANGES_ACE.seats.UTG['100'].mix.AA) !== JSON.stringify(RANGES.seats.UTG['100'].mix.AA),
  'the 2s-as-aces preset is a different solve from the default',
);

console.log(bad === 0 ? 'chart checks passed' : `${bad} chart checks FAILED`);
if (bad) process.exit(1);
