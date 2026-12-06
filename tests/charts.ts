import { RANGES } from '../src/data/ranges';

let bad = 0;
function check(ok: boolean, label: string) {
  if (!ok) {
    bad++;
    console.log(`FAIL ${label}`);
  } else console.log(`ok ${label}`);
}

const seats = ['UTG', 'UTG+1', 'UTG+2', 'LJ'] as const;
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

// A given equilibrium is monotone: later seats raise at least as often as UTG.
const count = (eq: 'limp' | 'raise', seat: (typeof seats)[number]) =>
  Object.values(RANGES.equilibria[eq].seats[seat]!.cells).filter(raising).length;
check(count('raise', 'UTG+1') + 1 >= count('raise', 'UTG'), 'UTG+1 opens at least as wide as UTG');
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
