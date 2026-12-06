import { RANGES, type Cell } from '../src/data/ranges';

let bad = 0;
function check(ok: boolean, label: string) {
  if (!ok) {
    bad++;
    console.log(`FAIL ${label}`);
  } else console.log(`ok ${label}`);
}

const seats = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'] as const;
const combosOf = (name: string) => (name.length === 2 ? 6 : name.endsWith('s') ? 4 : 12);
const pct = (n: number) => `${((100 * n) / 1326).toFixed(1)}%`;
const sum = (c: Cell) => c[0] + c[1] + c[2];

for (const eq of ['limp', 'raise'] as const) {
  for (const seat of seats) {
    const r = RANGES.equilibria[eq].seats[seat];
    check(!!r, `${eq} ${seat} present`);
    if (!r) continue;
    check(Object.keys(r.cells).length === 169, `${eq} ${seat} has 169 classes`);
    check([4, 6, 10].includes(r.size), `${eq} ${seat} size ${r.size} is solved`);
    check(Object.keys(r.mix ?? {}).length === 169, `${eq} ${seat} has a mix for every class`);
  }
}

// Every mixed row must be a probability triple.
let worstSum = 0;
for (const eq of ['limp', 'raise'] as const)
  for (const seat of seats)
    for (const c of Object.values(RANGES.equilibria[eq].seats[seat]!.mix!)) worstSum = Math.max(worstSum, Math.abs(sum(c) - 1));
check(worstSum < 0.002, `every mix sums to 1 (worst ${worstSum.toFixed(5)})`);

// Combo-weighted share of the range that takes an action, in the mixed view.
const share = (eq: 'limp' | 'raise', seat: (typeof seats)[number], a: 0 | 1 | 2) => {
  let n = 0;
  for (const [name, m] of Object.entries(RANGES.equilibria[eq].seats[seat]!.mix!)) n += m[a] * combosOf(name);
  return n;
};
for (const eq of ['limp', 'raise'] as const) {
  console.log(`${eq} mixed: ` + seats.map((s) => `${s} F${pct(share(eq, s, 0))} C${pct(share(eq, s, 1))} R${pct(share(eq, s, 2))}`).join('  '));
  for (const s of seats) {
    const total = share(eq, s, 0) + share(eq, s, 1) + share(eq, s, 2);
    check(Math.abs(total - 1326) < 3, `${eq} ${s} mixed shares add up to 1,326 combos (${total.toFixed(0)})`);
  }
}

// No class may call when limping is banned.
let callsInRaise = 0;
for (const s of seats) for (const m of Object.values(RANGES.equilibria.raise.seats[s]!.mix!)) if (m[1] > 1e-6) callsInRaise++;
check(callsInRaise === 0, `no calls anywhere in the raise-or-fold equilibrium (${callsInRaise})`);

// Limping is the norm when it is allowed, and raising is a minority play.
for (const s of seats) {
  check(share('limp', s, 1) > 0.6 * 1326, `limp ${s} calls most of its range (${pct(share('limp', s, 1))})`);
  check(share('limp', s, 2) < 0.35 * 1326, `limp ${s} raises a minority (${pct(share('limp', s, 2))})`);
}

// The late seats are the tight ones: in the limped game the button and both blinds
// open narrower than the cutoff, and with limping banned the two blinds are clearly
// tighter than the field while the button is level with the cutoff.
check(share('limp', 'CO', 2) > share('limp', 'BTN', 2), 'limp: CO opens wider than BTN');
check(share('limp', 'CO', 2) > share('limp', 'BB', 2), 'limp: CO opens wider than BB');
check(Math.abs(share('raise', 'CO', 2) - share('raise', 'BTN', 2)) < 100, 'raise: BTN is level with CO');
check(share('raise', 'CO', 2) > share('raise', 'SB', 2) + 100, 'raise: CO opens well wider than SB');
check(share('raise', 'CO', 2) > share('raise', 'BB', 2) + 100, 'raise: CO opens well wider than BB');

// The two equilibria must not collapse into the same chart.
check(share('raise', 'UTG', 2) > share('limp', 'UTG', 2) + 300, 'raise-or-fold raises far more than limp');
check(RANGES.equilibria.raise.seats.UTG!.mix!.AA[2] > 0.5, 'AA raises in the raise-or-fold equilibrium');

// Genuine mixing: some hands must split their frequency rather than lock to one action.
for (const s of seats) {
  let mixed = 0;
  for (const m of Object.values(RANGES.equilibria.limp.seats[s]!.mix!)) if (Math.max(...m) < 0.9) mixed++;
  check(mixed >= 5, `limp ${s} has genuinely mixed hands (${mixed})`);
}
// A pure chart is one action per hand; it must still agree with the mix's best action
// on most of the range even though tied hands are free to swing.
for (const s of seats) {
  const r = RANGES.equilibria.raise.seats[s]!;
  let agree = 0;
  for (const [name, c] of Object.entries(r.cells)) {
    const evPick = c[2] > Math.max(c[0], c[1]) ? 2 : c[0] > c[1] ? 0 : 1;
    const mixPick = r.mix![name].indexOf(Math.max(...r.mix![name]));
    if (evPick === mixPick) agree++;
  }
  check(agree > 100, `raise ${s} pure and mixed agree on most classes (${agree})`);
}

console.log(bad === 0 ? 'chart checks passed' : `${bad} chart checks FAILED`);
if (bad) process.exit(1);
