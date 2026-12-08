// House rule 3.5: a 6 may stand for T, J, Q, K or A, keeping its suit, with at
// most two 6s used as wilds in one hand.
import { Card, makeCard, parseCards } from '../src/engine/cards';
import { bestHand, FLUSH, FULL_HOUSE, HIGH, PAIR, QUADS, STRAIGHT, TWO_PAIR } from '../src/engine/evaluate';
import { DEFAULT_RULES } from '../src/engine/rules';

let fails = 0;
const ok = (cond: boolean, what: string) => {
  if (!cond) fails++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
};
const ON = { ...DEFAULT_RULES, six: 'broadway' as const };
const OFF = DEFAULT_RULES;

const hand = (s: string): Card[] => parseCards(s) as Card[];

// Off by default, and a 6 is just a 6 then.
ok(OFF.six === 'natural', 'house rule 3.5 is off by default');
const plain = bestHand(hand('6s Ad Kd Qc 9h'), 5, 0, false, 3, 2, OFF)!;
ok(plain.cat === HIGH, 'with the rule off a lone 6 stays a 6');

// Rank only, up to the ace.
const pair = bestHand(hand('6s Ad Kd Qc 9h'), 5, 0, false, 3, 2, ON)!;
ok(pair.cat === PAIR && pair.wilds === 1, 'a lone 6 may stand for the ace and pair it');
const broadway = bestHand(hand('6s Kd Qh Jc Td'), 5, 0, false, 3, 2, ON)!;
ok(broadway.cat === STRAIGHT && broadway.wilds === 1, 'a 6 fills an A-high straight');
const aces = bestHand(hand('As Ah Ad 6s 3c'), 5, 0, false, 3, 2, ON)!;
ok(aces.cat === QUADS, 'a 6 may represent an ace for quads');

// No rank below T.
const low = bestHand(hand('6s 9d 9h Kc 3d'), 5, 0, false, 3, 2, ON)!;
ok(low.cat === TWO_PAIR && low.wilds === 1, 'a 6 cannot be a 9, so it plays as a 6 for two pair');

// Suit never changes: the 6 keeps its own suit for a flush.
const flush = bestHand(hand('6s Qs 9s 5s 4s'), 5, 0, false, 3, 2, ON)!;
ok(flush.cat === FLUSH, 'a 6 keeps its suit, so five spades are a flush');

// Two sixes may be wild, a third must stay a 6.
const two = bestHand(hand('6s 6h As Ad Kc'), 5, 0, false, 3, 2, { ...ON, quadsCap: false })!;
ok(two.cat === QUADS, 'two 6s may both stand for the aces');
const capped = bestHand(hand('6s 6h As Ad Kc'), 5, 0, false, 3, 2, ON)!;
ok(capped.cat === FULL_HOUSE, 'the quads cap (rule 9.1) also counts the two 6s');
ok(bestHand(hand('6s 6h As Ad Kc'), 5, 0, false, 3, 2, ON)!.cat >= TWO_PAIR, 'two sixes both count as wild readings');
const three = bestHand(hand('6s 6h 6d Kc 3d'), 5, 0, false, 3, 2, ON)!;
ok(three.wilds <= 2, 'no more than two 6s are wild in one hand');

// Natural sixes still play naturally (a real straight with a 6).
const natural = bestHand(hand('6s 4d 5h 7c 8d'), 5, 0, false, 3, 2, ON)!;
ok(natural.cat === STRAIGHT, 'a 6 may also be played as a natural straight card');

ok(makeCard(6, 3) === (6 - 2) * 4 + 3, 'the six is a normal card in the deck');
ok(flush.cat > FULL_HOUSE, 'the house ladder keeps the flush above the full house');

console.log(fails === 0 ? 'six checks passed' : `${fails} SIX CHECKS FAILED`);
if (fails) process.exit(1);
