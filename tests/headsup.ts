import { boardStream, cellEquity, combosOfClass, matchupOf } from '../src/engine/headsup';
import { DEFAULT_RULES } from '../src/engine/rules';
import { RANKS, handName } from '../src/data/hands';

let bad = 0;
function check(ok: boolean, label: string) {
  if (!ok) {
    bad++;
    console.log(`FAIL ${label}`);
  } else console.log(`ok ${label}`);
}

const NAMES = RANKS.map((_, i) => RANKS.map((__, j) => handName(i, j))).flat();

// The 169 classes must add up to the 1,326 two-card combos, with no repeats.
const all = new Set<string>();
let total = 0;
let twice = 0;
for (const n of NAMES) {
  const combos = combosOfClass(n);
  total += combos.length;
  for (const [a, b] of combos) {
    if (a === b) twice++;
    all.add(a < b ? `${a}-${b}` : `${b}-${a}`);
  }
}
check(twice === 0, 'no combo holds the same card twice');
check(NAMES.length === 169, '169 classes');
check(total === 1326, `1,326 combos in all (got ${total})`);
check(all.size === 1326, `every combo is unique (got ${all.size})`);
check(combosOfClass('AA').length === 6, 'a pair holds 6 combos');
check(combosOfClass('AKs').length === 4, 'a suited class holds 4 combos');
check(combosOfClass('AKo').length === 12, 'an offsuit class holds 12 combos');

// Every wild rank switched off: plain short-deck hold'em for the sanity checks.
const NAT: typeof DEFAULT_RULES = { two: 'natural', three: 'natural', four: 'natural', five: 'natural', six: 'natural', superWilds: 1, quadsCap: true };

// Plain short-deck hold'em: AA against KK is about 81.9% of the pot.
const t0 = Date.now();
const aaKK = cellEquity('AA', 'KK', 1200, NAT, true, 12345);
const ms = Date.now() - t0;
console.log(`AA vs KK all-natural: ${(100 * aaKK.share).toFixed(2)}% over ${aaKK.boards} boards in ${ms} ms`);
check(Math.abs(aaKK.share - 0.82) < 0.03, 'AA beats KK roughly 82% with no wilds');

const kkAA = cellEquity('KK', 'AA', 1200, NAT, true, 999);
check(Math.abs(aaKK.share + kkAA.share - 1) < 0.05, 'the two directions add up to 100%');

// A hand against itself chops almost every board, so it sits on 50%.
const mirror = cellEquity('AKs', 'AKs', 1200, NAT, true, 4242);
check(Math.abs(mirror.share - 0.5) < 0.03, `a class against itself is 50% (got ${(100 * mirror.share).toFixed(1)}%)`);

// Wilds shift the numbers, but aces must still beat kings.
const wild = cellEquity('AA', 'KK', 600, DEFAULT_RULES, true, 7);
check(wild.share > 0.5 && wild.share < 1, `AA still beats KK under the wild rules (${(100 * wild.share).toFixed(1)}%)`);
check(wild.share !== aaKK.share, 'the wild rules move the number off the plain game');

// The sampler must draw boards that look like real boards: every card equally
// likely, and never one already in a hand.
const dead = [0, 5, 10, 15];
const counts = new Array(52).fill(0);
const draw = boardStream(dead, 2024);
const BOARDS = 20000;
for (let i = 0; i < BOARDS; i++) for (const c of draw()) counts[c]++;
const dealt = counts.reduce<number>((n, v) => n + v, 0);
check(dealt === 5 * BOARDS, 'every board has five cards');
check(dead.reduce<number>((n, c) => n + counts[c], 0) === 0, 'a dead card never comes back');
const live = counts.filter((_, c) => !dead.includes(c));
const expect = dealt / 48;
const worst = Math.max(...live.map((v) => Math.abs(v - expect)));
check(worst < expect * 0.1, `each live card comes up about as often as the next (worst off by ${((100 * worst) / expect).toFixed(1)}%)`);
const lowHalf = live.slice(0, 24).reduce((n, v) => n + v, 0);
check(Math.abs(lowHalf / dealt - 0.5) < 0.02, 'low and high cards are not sorted to one end');

// A cell has to agree with the equity engine on the same class, and land in the
// same place whatever seed it is given instead of swinging with the luck.
const brute = cellEquity('A5s', 'AA', 12000, DEFAULT_RULES, true, 3);
check(Math.abs(brute.share - 0.398) < 0.02, `A5s against AA lands near the engine's 39.9% (got ${(100 * brute.share).toFixed(1)}%)`);
const spreads = [1, 2, 3, 4].map((s) => cellEquity('AA', 'KK', 1200, NAT, true, s).share);
const spread = Math.max(...spreads) - Math.min(...spreads);
check(spread < 0.05, `1200 boards settle within five points whatever the seed (${(100 * spread).toFixed(1)} spread)`);

// Every cell can be asked for: no class pair is empty.
let empty = 0;
for (const n of NAMES) {
  const c = cellEquity('AA', n, 13, NAT, true, 1);
  if (c.boards === 0) empty++;
}
check(empty === 0, 'AA has a board against every one of the 169 classes');


// Blockers: a combo sharing a card with yours cannot be dealt, so it is dropped
// rather than averaged in as if its suit were still live.
const aksVsAA = matchupOf('AA', 'AKs');
check(aksVsAA.combos === 4 && aksVsAA.live === 2, `AA blocks two of AKs's four combos (${aksVsAA.live} of ${aksVsAA.combos} live)`);
const aaVsAa = matchupOf('AA', 'AA');
check(aaVsAa.live === 1, `AA leaves exactly one live AA combo (${aaVsAa.live} of ${aaVsAa.combos})`);
const aaVsO76 = matchupOf('AA', '76o');
check(aaVsO76.live === 12, `AA blocks nothing below it (${aaVsO76.live} of ${aaVsO76.combos} live)`);
check(aksVsAA.pairs.length === aksVsAA.live * 6, 'every combo of yours faces the same number of theirs');
check(aaVsO76.pairs.length === 6 * 12, "each of AA's combos faces all twelve 76o combos");

// Win, chop and loss are shares of the same boards, and equity is the win share
// plus half the chops.
const wcl = cellEquity('AA', 'KK', 1200, NAT, true, 11);
check(Math.abs(wcl.win + wcl.chop + wcl.loss - 1) < 1e-9, 'win, chop and loss add up to one');
check(Math.abs(wcl.share - (wcl.win + wcl.chop / 2)) < 1e-9, 'equity is the win share plus half the chops');
check(wcl.boards === 1188, `AA against KK draws on all ${wcl.boards} boards`);
check(Math.abs(wcl.win - 0.82) < 0.05, `AA beats KK outright ${(100 * wcl.win).toFixed(1)}% of boards`);
const self = cellEquity('AA', 'AA', 600, NAT, true, 5);
check(self.chop > 0.5, `AA against itself chops most boards (${(100 * self.chop).toFixed(1)}%)`);

console.log(bad === 0 ? 'headsup checks passed' : `${bad} headsup checks failed`);
if (bad) process.exit(1);
