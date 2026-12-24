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
const NAT: typeof DEFAULT_RULES = { two: 'natural', three: 'natural', four: 'natural', five: 'natural', superWilds: 1, quadsCap: true };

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
check(wcl.boards > 0, `AA against KK draws on all ${wcl.boards} boards`);
check(Math.abs(wcl.win - 0.82) < 0.05, `AA beats KK outright ${(100 * wcl.win).toFixed(1)}% of boards`);
const self = cellEquity('AA', 'AA', 600, NAT, true, 5);
check(self.chop > 0.5, `AA against itself chops most boards (${(100 * self.chop).toFixed(1)}%)`);
check(Math.abs(self.win - self.loss) < 1e-12, 'same-hand win and loss are symmetric');
const sameClasses = ['AA', 'AKs', 'AQs', 'AJs'];
for (const name of sameClasses) {
  const result = cellEquity(name, name, 600, DEFAULT_RULES, true, 17);
  check(Math.abs(result.win - result.loss) < 1e-12, `${name} same-hand win and loss are symmetric`);
}

// The bundled solved dataset: rows are stored from the low-indexed hand's
// perspective as [share, win, split, loss, ...]. A flipped win/loss would
// invert a square's colour, so pin down known rows in both directions plus
// the row arithmetic for every entry.
const { readFileSync } = await import('node:fs');
const saved = JSON.parse(readFileSync('public/headsup/solved.json', 'utf8')) as { version: number; perGroup: number; out: Record<string, number[]> };
const IDX = new Map(NAMES.map((n, i) => [n, i]));
const storedShare = (a: string, b: string) => {
  const ia = IDX.get(a)!, ib = IDX.get(b)!;
  const row = saved.out[`${Math.min(ia, ib)},${Math.max(ia, ib)}`];
  return row ? (ia <= ib ? row[0] : 1 - row[0]) : NaN;
};
let badRows = 0;
for (const [key, row] of Object.entries(saved.out)) {
  const [share, win, chop, loss] = row;
  if (row.length !== 7 || Math.abs(win + chop + loss - 1) > 0.002 || Math.abs(share - (win + chop / 2)) > 0.002) badRows++;
  const [lo, hi] = key.split(',').map(Number);
  if (lo === hi && (Math.abs(win - loss) > 1e-9 || Math.abs(share - 0.5) > 1e-9)) badRows++;
}
check(badRows === 0, `solved dataset rows are internally consistent (${Object.keys(saved.out).length} entries, ${badRows} bad)`);

// Both shipped datasets were topped up so that every blocker matchup (a
// suit-isomorphic pair group) sits on 18,000 boards: tools/headsup_topup.c
// --to-group sampled the fresh boards per pair group, and
// tools/merge_headsup_topup.py averaged them in on top of the old per-group
// samples (allowed: 2,000 or 3,000 per group, forbidden: 2,000). A row's board
// count is therefore 18,000 times its pair groups, and its share is the
// board-weighted blend of the old and new samples.
const forbidden = JSON.parse(readFileSync('public/headsup/solved_forbidden.json', 'utf8')) as { version: number; perGroup: number; out: Record<string, number[]> };
let badForbidden = 0;
for (const [key, row] of Object.entries(forbidden.out)) {
  const [share, win, chop, loss] = row;
  if (row.length !== 7 || Math.abs(win + chop + loss - 1) > 0.002 || Math.abs(share - (win + chop / 2)) > 0.002) badForbidden++;
  const [lo, hi] = key.split(',').map(Number);
  if (lo === hi && (Math.abs(win - loss) > 1e-9 || Math.abs(share - 0.5) > 1e-9)) badForbidden++;
}
check(badForbidden === 0 && Object.keys(forbidden.out).length === 14365, `forbidden dataset rows are internally consistent (${Object.keys(forbidden.out).length} entries, ${badForbidden} bad)`);
check(Object.keys(forbidden.out).sort().join(';') === Object.keys(saved.out).sort().join(';'), 'both datasets cover the same squares');
const PER_GROUP = 18000;
const minBoards = (out: Record<string, number[]>) => Math.min(...Object.values(out).map((r) => r[6]));
const perGroupErrors = (out: Record<string, number[]>) => {
  let wrong = 0;
  for (const [key, row] of Object.entries(out)) {
    const [lo, hi] = key.split(',').map(Number);
    if (row[6] !== PER_GROUP * matchupOf(NAMES[lo], NAMES[hi]).pairs.length) wrong++;
  }
  return wrong;
};
check(perGroupErrors(saved.out) === 0, 'every allowed square counts 18,000 boards per blocker matchup');
check(perGroupErrors(forbidden.out) === 0, 'every forbidden square counts 18,000 boards per blocker matchup');
check(saved.version === 4 && saved.perGroup === PER_GROUP && forbidden.version === 3 && forbidden.perGroup === PER_GROUP, 'both datasets carry the 18,000-per-matchup top-up (allowed version 4, forbidden version 3)');
check(minBoards(saved.out) === 108000 && minBoards(forbidden.out) === 108000, `the thinnest square (6 pair groups) sits on ${minBoards(saved.out)} allowed, ${minBoards(forbidden.out)} forbidden boards`);
check(saved.out['2,30'][6] === 216000, `AQs vs QTs sits on 216,000 boards: 18,000 x 12 pair groups (${saved.out['2,30'][6]})`);
// AQs vs QTs sits on the engine's converged value (56.3% allowed, 56.4%
// forbidden), checked against tools/headsup_topup.c --cell.
check(Math.abs(storedShare('AQs', 'QTs') - 0.5629) < 0.01, `AQs vs QTs, five of a kind allowed, settles at 56.3% (${(100 * storedShare('AQs', 'QTs')).toFixed(1)}%)`);
const forbiddenShare = (a: string, b: string) => { const ia = IDX.get(a)!, ib = IDX.get(b)!; const row = forbidden.out[`${Math.min(ia, ib)},${Math.max(ia, ib)}`]; return ia <= ib ? row[0] : 1 - row[0]; };
check(Math.abs(forbiddenShare('AQs', 'QTs') - 0.5640) < 0.01, `AQs vs QTs, five of a kind forbidden, settles at 56.4% (${(100 * forbiddenShare('AQs', 'QTs')).toFixed(1)}%)`);
check(Math.abs(storedShare('AA', 'KQo') - 0.7302) < 0.01, 'AA vs KQo is 73.0% for AA (not flipped)');
check(Math.abs(storedShare('AA', 'QQ') - 0.6364) < 0.01, 'AA vs QQ is 63.6% for AA (not flipped)');
check(Math.abs(storedShare('KQo', 'QQ') - 0.4005) < 0.01, 'KQo vs QQ is 40.1% for KQo (not flipped)');
check(Math.abs(storedShare('KK', 'KQo') - 0.7811) < 0.01, 'KK vs KQo is 78.1% for KK (not flipped)');
check(Math.abs(storedShare('QJs', 'QTs') - 0.5738) < 0.01, 'QJs vs QTs is 57.4% for QJs (not flipped)');
check(Math.abs(storedShare('Q9s', 'Q8s') - 0.5760) < 0.01, 'Q9s vs Q8s is 57.6% for Q9s (not flipped)');
check(Math.abs(storedShare('AA', 'Q8s') - 0.6715) < 0.01, 'AA vs Q8s is 67.2% for AA (not flipped)');
check(Math.abs(storedShare('Q5s', 'Q7s') - 0.6896) < 0.01, 'Q5s vs Q7s is 69.0% for Q5s (not flipped)');
check(Math.abs(storedShare('AA', 'JJ') - 0.6364) < 0.01, 'AA vs JJ is 63.6% for AA (not flipped)');
check(Math.abs(storedShare('JJ', 'JTs') - 0.6638) < 0.01, 'JJ vs JTs is 66.4% for JJ (not flipped)');
check(Math.abs(storedShare('AA', 'J9s') - 0.6361) < 0.01, 'AA vs J9s is 63.6% for AA (not flipped)');
check(Math.abs(storedShare('52s', 'J9s') - 0.8052) < 0.01, '52s vs J9s is 80.5% for 52s (not flipped)');
check(Math.abs(storedShare('AA', 'J8s') - 0.6593) < 0.01, 'AA vs J8s is 65.9% for AA (not flipped)');
check(Math.abs(storedShare('JJ', 'J7s') - 0.7529) < 0.01, 'JJ vs J7s is 75.3% for JJ (not flipped)');
check(Math.abs(storedShare('KK', 'J6s') - 0.7487) < 0.01, 'KK vs J6s is 74.9% for KK (not flipped)');
check(Math.abs(storedShare('55', 'J5s') - 0.6500) < 0.01, '55 vs J5s is 65.0% for 55 (not flipped)');
check(Math.abs(storedShare('AA', 'J5s') - 0.4985) < 0.01, 'AA vs J5s is 49.9% for AA (wild 5 makes it a coin flip)');
check(Math.abs(storedShare('AKs', 'J5s') - 0.3577) < 0.01, 'AKs vs J5s is 35.8% for AKs (wild 5 dominates)');
check(Math.abs(storedShare('AA', 'Q5s') - 0.5039) < 0.01, 'AA vs Q5s is 50.4% for AA (wild 5 makes it a coin flip)');
check(Math.abs(storedShare('AA', 'Q6s') - 0.6975) < 0.01, 'AA vs Q6s is 69.8% for AA (not flipped)');
check(Math.abs(storedShare('AA', 'Q4s') - 0.5814) < 0.01, 'AA vs Q4s is 58.1% for AA (not flipped)');
check(Math.abs(storedShare('AA', 'Q3s') - 0.6990) < 0.01, 'AA vs Q3s is 69.9% for AA (not flipped)');
check(Math.abs(storedShare('Q6s', 'Q4s') - 0.4086) < 0.01, 'Q6s vs Q4s is 40.9% for Q6s (not flipped)');
check(Math.abs(storedShare('Q4s', 'Q3s') - 0.6184) < 0.01, 'Q4s vs Q3s is 61.8% for Q4s (not flipped)');
check(Math.abs(storedShare('AA', 'Q2s') - 0.4325) < 0.01, 'AA vs Q2s is 43.2% for AA (not flipped)');
check(Math.abs(storedShare('AA', 'AJo') - 0.7614) < 0.01, 'AA vs AJo is 76.1% for AA (not flipped)');
check(Math.abs(storedShare('Q2s', 'AJo') - 0.7370) < 0.01, 'Q2s vs AJo is 73.7% for Q2s (not flipped)');
check(Math.abs(storedShare('Q5s', 'Q2s') - 0.4913) < 0.01, 'Q5s vs Q2s is 49.1% for Q5s (not flipped)');
check(storedShare('AA', 'KQo') > 0.5 && storedShare('AA', 'QJs') > 0.5, 'aces sit on the winning side of their squares');

console.log(bad === 0 ? 'headsup checks passed' : `${bad} headsup checks failed`);
if (bad) process.exit(1);
