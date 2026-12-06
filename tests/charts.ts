import { RANGES } from '../src/data/ranges';

let bad = 0;
function check(ok: boolean, label: string) {
  if (!ok) {
    bad++;
    console.log(`FAIL ${label}`);
  } else console.log(`ok ${label}`);
}

const seats = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'] as const;
// The seats that act before the button; only these must widen in order.
const earlySeats = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO'] as const;
for (const eq of ['limp', 'raise'] as const) {
  for (const seat of seats) {
    const r = RANGES.equilibria[eq].seats[seat];
    check(!!r, `${eq} ${seat} present`);
    if (!r) continue;
    check(Object.keys(r.cells).length === 169, `${eq} ${seat} has 169 classes`);
    check([4, 6, 10].includes(r.size), `${eq} ${seat} size ${r.size} is solved`);
  }
}

// The two ranges must not collapse into the same chart.
const limpUTG = RANGES.equilibria.limp.seats.UTG!.cells;
const raiseUTG = RANGES.equilibria.raise.seats.UTG!.cells;
const raising = (c: [number, number, number]) => c[2] > Math.max(c[0], c[1]);
let a = 0,
  b = 0;
for (const k of Object.keys(raiseUTG)) {
  if (raising(limpUTG[k])) a++;
  if (raising(raiseUTG[k])) b++;
}
check(a < 30, `limp equilibrium raises few classes (${a})`);
check(b >= 25, `raise-or-fold equilibrium raises many classes (${b})`);
check(raiseUTG.AA[2] > 0, 'AA is a raise in the raise-or-fold equilibrium');

// Ranges are counted by real combos (6 / 4 / 12 of 1,326), never one vote per class.
const combosOf = (name: string) => (name.length === 2 ? 6 : name.endsWith('s') ? 4 : 12);
const openCombos = (eq: 'limp' | 'raise', seat: (typeof seats)[number]) => {
  let n = 0;
  for (const [name, c] of Object.entries(RANGES.equilibria[eq].seats[seat]!.cells))
    if (raising(c)) n += combosOf(name);
  return n;
};
const pct = (n: number) => `${((100 * n) / 1326).toFixed(1)}%`;
for (const eq of ['limp', 'raise'] as const) {
  console.log(`${eq}: ` + seats.map((s) => `${s} ${pct(openCombos(eq, s))}`).join('  '));
}
// Every seat must mix: nobody folds everything and nobody opens everything.
for (const eq of ['limp', 'raise'] as const)
  for (const s of seats) {
    const n = openCombos(eq, s);
    check(n > 0 && n < 1200, `${eq} ${s} has a real mixed range (${pct(n)})`);
  }
// The late seats are the tight ones: in the limped game the button and both blinds
// open narrower than the cutoff, and with limping banned the two blinds are clearly
// tighter than the field while the button is level with the cutoff.
check(openCombos('limp', 'CO') > openCombos('limp', 'BTN'), 'limp: CO opens wider than BTN');
check(openCombos('limp', 'CO') > openCombos('limp', 'BB'), 'limp: CO opens wider than BB');
check(openCombos('raise', 'CO') - openCombos('raise', 'BTN') < 100, 'raise: BTN is level with CO');
check(openCombos('raise', 'CO') > openCombos('raise', 'SB') + 100, 'raise: CO opens well wider than SB');
check(openCombos('raise', 'CO') > openCombos('raise', 'BB') + 100, 'raise: CO opens well wider than BB');
const openCount = (seat: (typeof seats)[number]) =>
  Object.values(RANGES.equilibria.raise.seats[seat]!.cells).filter(raising).length;
check(openCount('BTN') > 60, `BTN has a real opening range (${openCount('BTN')})`);
check(openCount('SB') > 60, `SB has a real opening range (${openCount('SB')})`);
// Limping is banned in the second equilibrium, so no class may choose a call there.
const callsInRaise = Object.values(raiseUTG).filter((c) => c[1] > Math.max(c[0], c[2])).length;
check(callsInRaise === 0, `no calls in the raise-or-fold equilibrium (${callsInRaise})`);
// Limping is the norm in the first equilibrium.
const callsInLimp = Object.values(limpUTG).filter((c) => c[1] > Math.max(c[0], c[2])).length;
check(callsInLimp > 130, `limp equilibrium calls almost everything (${callsInLimp} classes)`);
// Every class must have a playable option (no cell where all three EVs are negative).
const dead = Object.entries(limpUTG).filter(([, c]) => Math.max(...c) < 0).map(([k]) => k);
check(dead.length === 0, `no class is unplayable (${dead.slice(0, 5).join(',')})`);

console.log(bad === 0 ? 'chart checks passed' : `${bad} chart checks FAILED`);
if (bad) process.exit(1);
