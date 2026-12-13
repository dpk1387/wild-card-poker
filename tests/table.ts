// Table-screen checks: outs, per-seat equity bookkeeping, numeric hand names.
import { Card, makeCard, orderHole, parseCards } from '../src/engine/cards';
import {
  bestHand,
  bestPLO,
  bestSuper,
  setLadder,
  FIVE_KIND,
  FLUSH,
  FULL_HOUSE,
  QUADS,
  STRAIGHT,
  TRIPS,
  TWO_PAIR,
} from '../src/engine/evaluate';
import { DEFAULT_RULES } from '../src/engine/rules';
import { evalHole, holeCount } from '../src/engine/variant';
import { computeOuts } from '../src/engine/outs';
import { simulate } from '../src/engine/equity';
import { seatEquity } from '../src/engine/equityPool';
import { compareHands } from '../src/engine/naming';
import { nameOfHand } from '../src/engine/naming';

let fails = 0;
const ok = (cond: boolean, what: string) => {
  if (!cond) fails++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
};
const c = (rank: number, suit: number): Card => makeCard(rank, suit);
const show = (cs: Card[]): string => cs.map((x) => `${(x >> 2) + 2}.${x & 3}`).join(' ');

setLadder(true);

// --- outs on a dry flop: the kings are drawing to a set ----------------
{
  const hero: [Card, Card] = [c(14, 3), c(14, 2)]; // As Ah
  const villain: [Card, Card] = [c(13, 3), c(13, 2)]; // Ks Kh
  const board = [c(7, 1), c(9, 3), c(11, 0)]; // 7d 9s Jc — no wild ranks
  const [h, v] = computeOuts([hero, villain], board, true);
  ok(!h.behind && !h.level, 'aces are ahead on the flop, not level');
  ok(v.behind, 'kings are behind');
  // The two remaining kings make a set; a wild 2 also wins for the villain
  // (it becomes a king) but is no help to the hero, so all four 2s count.
  // A 5 is not an out: the hero copies it to an ace.
  const want = [c(13, 0), c(13, 1), c(2, 0), c(2, 1), c(2, 2), c(2, 3)].sort((a, b) => a - b);
  ok(
    v.clean.length === want.length && v.clean.slice().sort((a, b) => a - b).every((x, i) => x === want[i]),
    `kings' outs are the 2 kings and four 2s (${show(v.clean)})`,
  );
  ok(v.chop.length === 0, 'no chop outs for the kings');
  ok(h.clean.length === 0 && h.chop.length === 0, 'the hand that is ahead gets no out list');
}

// --- outs with a wild on the board -------------------------------------
{
  // 7d 2c 9s: the wild 2 makes trip kings for the villain and cannot be an
  // ace for the hero, so the aces are the ones behind.
  const hero: [Card, Card] = [c(14, 3), c(14, 2)];
  const villain: [Card, Card] = [c(13, 3), c(13, 2)];
  const [h, v] = computeOuts([hero, villain], [c(7, 1), c(2, 0), c(9, 3)], true);
  ok(h.behind, 'the wild 2 puts the aces behind');
  ok(h.clean.includes(c(14, 0)) && h.clean.includes(c(14, 1)), `the remaining aces are outs (${show(h.clean)})`);
  ok(!v.behind, 'the kings are ahead, so they have no out list');
  ok(v.clean.length === 0 && !v.level, 'no outs, and not level, for a hand that is ahead');
}

// --- a live chop shows as level ------------------------------------------
{
  // Ah Ad 7c, Ks Qs against Kh Qh: both play the aces and their own K Q.
  const hero: [Card, Card] = [c(13, 3), c(12, 3)];
  const villain: [Card, Card] = [c(13, 2), c(12, 2)];
  const [h, v] = computeOuts([hero, villain], [c(14, 2), c(14, 1), c(7, 0)], true);
  ok(h.level && v.level, 'a shared best hand is level for both seats');
  ok(!h.behind && !v.behind, 'neither side of a chop is behind');
}

// --- a level seat still gets its winning outs ---------------------------
{
  // 6h 7c Js Qs, AsKs against AhKh: both play A K Q J 7, so the pot is split
  // now. Nine spades make the hero a flush, and the 3s (suit wild) and 4s
  // (bug) do the same thing, so fifteen cards take the pot outright.
  const hero: [Card, Card] = [c(14, 3), c(13, 3)];
  const villain: [Card, Card] = [c(14, 2), c(13, 2)];
  const [h, v] = computeOuts([hero, villain], [c(12, 3), c(11, 3), c(7, 0), c(6, 2)], true);
  ok(h.level && v.level, 'level: the two big-card hands share the pot on the turn');
  ok(h.clean.length === 15, `level: fifteen cards win outright for the hero (${h.clean.length})`);
  ok(h.clean.includes(c(3, 1)) && h.clean.includes(c(4, 2)), 'level: a wild 3 and a wild 4 are winning outs');
  ok(v.clean.length === 0, 'level: the villain has no winning out');
  ok(h.chop.length === 29 && v.chop.length === 29, 'level: the other twenty-nine cards chop');
}

// --- outs need a flop, and stop on the river -----------------------------
{
  const hero: [Card, Card] = [c(14, 3), c(14, 2)];
  const board5 = [c(7, 1), c(2, 0), c(9, 3), c(11, 0), c(5, 1)];
  const r = computeOuts([hero, [c(13, 3), c(13, 2)]], board5, true);
  ok(r.every((x) => x.note !== null), 'river: no cards to come');
  const pre = computeOuts([hero, [c(13, 3), c(13, 2)]], [], true);
  ok(pre.every((x) => x.note !== null), 'no flop: outs are not counted');
}

// --- per-seat bookkeeping ----------------------------------------------
{
  const spec = {
    hero: [c(14, 3), c(13, 3)] as [Card, Card],
    board: [c(10, 3), c(9, 3), c(2, 1)],
    players: 4,
    known: [[c(14, 2), c(14, 0)] as [Card, Card]],
    trials: 3000,
    seed: 424242,
    fhOverFlush: true,
  };
  const r = simulate(spec);
  ok(r.seats.length === 4, 'one stat block per seat');
  ok(
    r.seats.every((s) => s.win + s.tie + s.lose === r.trials),
    'every seat accounts for every trial',
  );
  const total = r.seats.reduce((a, s) => a + seatEquity(s), 0);
  ok(Math.abs(total - 1) < 1e-9, `seat equities sum to 100% (${(total * 100).toFixed(6)})`);
  ok(Math.abs(total - 1) < 1e-9 && r.trials === 3000, 'trial count reported');
}

// --- river with every hand known: exact, and stable --------------------
{
  const spec = {
    hero: [c(14, 3), c(14, 2)] as [Card, Card],
    board: [c(13, 0), c(7, 1), c(2, 0), c(9, 3), c(3, 0)],
    players: 2,
    known: [[c(13, 3), c(13, 2)] as [Card, Card]],
    trials: 5000,
    seed: 7,
    fhOverFlush: true,
  };
  const r = simulate(spec);
  ok(r.exact, 'all hands known on the river is exact');
  ok(r.trials === 1, 'exact river is a single runout');
  ok(Math.abs(seatEquity(r.seats[0]) + seatEquity(r.seats[1]) - 1) < 1e-12, 'river equities sum to 100%');
  ok(r.seats[0].win + r.seats[1].win === 1 || r.seats[0].tie === 1, 'one outright winner or a chop');
}

// --- numbers, not words, in hand names --------------------------------
{
  const fh = bestHand([c(13, 3), c(13, 2), c(13, 0), c(4, 0), c(4, 1)], 5, 0b0000011, false);
  ok(!!fh && fh.cat === FULL_HOUSE, 'kings full of fours ranks as a full house');
  ok(nameOfHand(FULL_HOUSE, [c(13, 3), c(13, 2), c(13, 0), c(4, 0), c(4, 1)]) === 'Ks full of 4s', `numeric full house name (${nameOfHand(FULL_HOUSE, [c(13, 3), c(13, 2), c(13, 0), c(4, 0), c(4, 1)])})`);
  const st = [c(10, 3), c(9, 2), c(8, 0), c(7, 1), c(6, 3)];
  ok(nameOfHand(STRAIGHT, st) === 'Straight, 10 high', `numeric straight name (${nameOfHand(STRAIGHT, st)})`);
}

// --- PLO: exactly two hole cards and three board cards ---------------
{
  // Kd Qc 4c 4d with Js Ts 9h 7c 6d: the king-high straight needs exactly two
  // hole cards and three board cards.
  const view = bestPLO([c(13, 1), c(12, 0), c(4, 0), c(4, 1)], [c(11, 3), c(10, 3), c(9, 2), c(7, 0), c(6, 1)]);
  ok(!!view && view.cat === STRAIGHT, `PLO finds the king-high straight (${view ? nameOfHand(view.cat, view.printed) : 'none'})`);
  // The board is a flush on its own, but PLO may play only three of the five.
  const oneHole = bestPLO([c(14, 0), c(13, 1), c(8, 2), c(7, 2)], [c(13, 3), c(12, 3), c(9, 3), c(7, 3), c(6, 3)]);
  ok(!!oneHole && oneHole.cat < FLUSH, `PLO refuses a board-only flush (${oneHole ? oneHole.cat : 'none'})`);
  // Three cards to a board still leaves PLO with nothing.
  ok(bestPLO([c(14, 1), c(3, 0)], [c(12, 3), c(11, 3), c(10, 3)]) !== null, 'PLO ranks two hole cards and a three-card flop');
  ok(bestPLO([c(14, 1), c(3, 0)], [c(12, 3), c(11, 3)]) === null, 'PLO waits for a flop');
}

// --- PLO's two-wild cap ------------------------------------------------
{
  // Ah Kh 3c 3d 3s 7c 8d: the three 3s are three of a kind on their own, and
  // all three as hearts make a flush, which needs the core game's three wilds.
  const cards = [c(14, 2), c(13, 2), c(3, 0), c(3, 1), c(3, 3), c(7, 0), c(8, 1)];
  ok(bestHand(cards, 7, 0, false)!.cat === FLUSH, 'core game: three suit wilds make the flush');
  ok(bestHand(cards, 7, 0, false, 2, 1)!.cat === TRIPS, 'PLO cap of two wilds drops it to trip 3s');
}

// --- a behind hand drawing only to a chop -----------------------------
{
  // 9s 8s on Ts Jh Ad Qc is a queen-high straight; 8d 7d has no pair and no
  // straight. Any nine gives the villain Q-J-T-9-8 using the 8d, which is the
  // same queen-high straight, so the nines are chop outs and nothing wins.
  const hero: [Card, Card] = [c(9, 3), c(8, 3)];
  const villain: [Card, Card] = [c(8, 1), c(7, 1)];
  const board = [c(10, 3), c(11, 2), c(14, 1), c(12, 0)];
  const [h, v] = computeOuts([hero, villain], board, true);
  ok(!h.behind, 'the queen-high straight is ahead');
  ok(v.behind, 'the bare 8-7 is behind');
  ok(v.clean.length === 0, `no clean outs for the bare 8-7 (${show(v.clean)})`);
  const want = [c(9, 0), c(9, 1), c(9, 2)].sort((a, b) => a - b);
  ok(show([...v.chop].sort((a, b) => a - b)) === show(want), `the three other nines are chop outs (${show(v.chop)})`);
}

// --- dealt hole cards read high to low --------------------------------
{
  const sorted = orderHole(parseCards('2c Kd 7h')!);
  ok(show(sorted) === show([c(13, 1), c(7, 2), c(2, 0)]), `hole cards sorted high to low (${show(sorted)})`);
  const tied = orderHole(parseCards('Kh Ks')!);
  ok(show(tied) === show([c(13, 3), c(13, 2)]), `a rank tie breaks spades first (${show(tied)})`);
}

// --- Super Hold'em: three hole cards, one wild and one bug ------------
{
  ok(holeCount('nlh') === 2 && holeCount('super') === 3, 'Super Hold\'em deals three hole cards');
  const hole = parseCards('As Kd Qc')!;
  const board = parseCards('Js Ts 9c 4h 2d')!;
  const viaSuper = bestSuper(hole, board);
  const viaBest = bestHand([...hole, ...board], 8, 0b0000111, false, 1, 1);
  ok(!!viaSuper && !!viaBest && viaSuper.cat === viaBest.cat && viaSuper.tb === viaBest.tb, 'bestSuper matches the eight-card search at cap 1/1');
  // A K Q J T is only a straight with all three hole cards in play.
  ok(!!viaSuper && viaSuper.cat === STRAIGHT, `all three hole cards play (cat ${viaSuper?.cat})`);
  const viaVariant = evalHole(hole, board, 'super');
  ok(!!viaVariant && viaVariant.cat === viaSuper!.cat && viaVariant.tb === viaSuper!.tb, 'evalHole routes super to bestSuper');
  // The 2d is a wild rank but the straight already beats anything it adds.
  ok(viaSuper!.wilds === 0 || viaSuper!.wilds <= 1, `super never uses more than one wild (${viaSuper!.wilds})`);
}

// --- house-rule switches ----------------------------------------------
{
  const ACE = { ...DEFAULT_RULES, two: 'ace' as const };
  const quads = parseCards('As Ah Ad Ac 2s')!;
  ok(bestHand(quads, 5, 0, false)!.cat === QUADS, 'default: A A A A + wild 2 is four of a kind');
  ok(bestHand(quads, 5, 0, false, 3, 2, ACE)!.cat === QUADS, '2s as aces: A A A A + wild 2 is quads (five of a kind forbidden)');
  ok(bestHand(quads, 5, 0, false, 3, 2, { ...ACE, fiveKind: 'allowed' as const })!.cat === FIVE_KIND, 'five of a kind allowed: A A A A + wild 2 is five aces');

  // The 2-as-ace rule does not lift the ban on a wild 2 and a wild 5
  // representing the same rank, so the pair below stays aces and nines.
  const mixed = bestHand(parseCards('As 2s 5s 9d 7c')!, 5, 0, false, 3, 2, ACE)!;
  ok(mixed.cat === 2, `2s as aces: a 2 and a 5 still may not both be aces (cat ${mixed.cat})`);

  const bug = parseCards('As Ah Ad 4c 9s')!;
  const BUG = { ...DEFAULT_RULES, four: 'ace' as const };
  ok(bestHand(bug, 5, 0, false)!.cat === TRIPS, 'default: A A A + 4 stays trip aces');
  ok(bestHand(bug, 5, 0, false, 3, 2, BUG)!.cat === QUADS, '4s as aces: A A A + 4 makes quad aces');
  // Per-rank wild settings: each one can be switched off or made uncounted.
  // Only two 3s can help here, and under the cap of one they cannot both play.
  const two3 = parseCards('As Ks Qs 3d 3h')!;
  ok(bestHand(two3, 5, 0, false, 1)!.cat !== FLUSH, 'two wild 3s over the cap: no flush at cap 1');
  const FREE3 = { ...DEFAULT_RULES, three: 'uncounted' as const };
  ok(bestHand(two3, 5, 0, false, 1, 2, FREE3)!.cat === FLUSH, 'uncounted 3s: two suit changes are free of the wild cap');
  const NAT3 = { ...DEFAULT_RULES, three: 'natural' as const };
  ok(bestHand(parseCards('7s 7h 7d 3c 3s')!, 5, 0, false, 3, 2, NAT3)!.cat === FULL_HOUSE, '3s natural: 7s full of 3s, never five 7s');
  const NAT5 = { ...DEFAULT_RULES, five: 'natural' as const };
  ok(bestHand(parseCards('Qs Qh Qd Qc 5s')!, 5, 0, false, 3, 2, NAT5)!.cat === QUADS, '5s natural: quads, never five queens');
  const NAT4 = { ...DEFAULT_RULES, four: 'natural' as const };
  ok(bestHand(parseCards('As Ah Ad Ac 4s')!, 5, 0, false, 3, 2, NAT4)!.cat === QUADS, '4s natural: four aces, no five of a kind');
  const NAT2 = { ...DEFAULT_RULES, two: 'natural' as const };
  ok(bestHand(parseCards('As Ah Ad Ac 2s')!, 5, 0, false, 3, 2, NAT2)!.cat === QUADS, '2s natural: four aces, no five of a kind');

  const offRank = parseCards('4c Ks Kh 9d 7c')!;
  ok(bestHand(offRank, 5, 0, false, 3, 2, BUG)!.cat === 1, '4s as aces still cannot become a king');

  const sh = parseCards('2s 2h 9d')!;
  const shBoard = parseCards('9c 9h Ks Qd 8c')!;
  ok(bestSuper(sh, shBoard)!.cat === QUADS, 'super at one wild: two 9s and a wild make quads');
  ok(bestSuper(sh, shBoard, false, 2, 1)!.cat === QUADS, 'super at two wilds: five 9s reads as quads (five of a kind forbidden)');
}

// --- the quads cap: four of a kind may use at most one wild -----------
{
  const CAP = DEFAULT_RULES;
  const OPEN = { ...DEFAULT_RULES, quadsCap: false };
  const quadsPair = parseCards('Ks Kh 5c 5d 9c')!; // two 5s as kings
  ok(bestHand(quadsPair, 5, 0, false, 3, 2, OPEN)!.cat === QUADS, 'with the cap off quads may use two wilds');
  ok(bestHand(quadsPair, 5, 0, false, 3, 2, DEFAULT_RULES)!.cat === FULL_HOUSE, 'the quads cap is on by default');
  ok(
    bestHand(quadsPair, 5, 0, false, 3, 2, CAP)!.cat === FULL_HOUSE,
    'with the quads cap the same hand falls back to a full house',
  );
  const fiveKings = parseCards('Ks Kh 5c 5d Kd')!;
  ok(bestHand(fiveKings, 5, 0, false, 3, 2, CAP)!.cat === QUADS, 'five of a kind forbidden: five kings read as quads');
  const oneWild = parseCards('Ks Kh Kd 5c 9c')!; // one 5 as a king
  ok(bestHand(oneWild, 5, 0, false, 3, 2, CAP)!.cat === QUADS, 'one wild still makes quads under the cap');
}

// --- Omaha: exactly two hole cards and three board cards --------------
{
  const hole = parseCards('As Ah 2c 7d')!;
  const board = parseCards('Ks Kh Kd 3c 4s')!;
  ok(bestPLO(hole, board, false, 2, 1, DEFAULT_RULES)!.cat === QUADS, 'Omaha: a wild hole card can complete quads');
  // Four nines on the board would be quads if the board could play; two hole
  // cards and three board cards can only be trips.
  const quadBoard = parseCards('9s 9h 9d 9c Ks')!;
  const junk = parseCards('3c 4d 6h 8s')!;
  ok(bestPLO(junk, quadBoard, false, 2, 1, DEFAULT_RULES)!.cat === TRIPS, 'Omaha: the board never plays');
  ok(holeCount('plo') === 4, 'Omaha deals four hole cards');
  ok(evalHole(hole, parseCards('Ks Kh')!, 'plo', false, DEFAULT_RULES) === null, 'Omaha waits for the flop');
  ok(evalHole(hole, parseCards('Ks Kh 3c 4s 7d')!, 'plo', false, DEFAULT_RULES) !== null, 'Omaha ranks a five-card board');
}

// --- Postflop all-ins are counted outright, not sampled ----------------
// Turn and flop: every remaining runout is enumerated, so the answer must
// match a plain nested-loop count of the same runouts.
{
  const brute = (hero: Card[], villain: Card[], board: Card[]) => {
    const dead = new Set<Card>([...hero, ...villain, ...board]);
    const deck: Card[] = [];
    for (let i = 0; i < 52; i++) if (!dead.has(i)) deck.push(i);
    const need = 5 - board.length;
    const out = { win: 0, tie: 0, lose: 0, n: 0 };
    const pick: Card[] = new Array(need);
    const board5 = new Array<Card>(5);
    for (let i = 0; i < board.length; i++) board5[i] = board[i];
    const visit = (at: number, depth: number) => {
      if (depth === need) {
        for (let i = 0; i < need; i++) board5[board.length + i] = pick[i];
        setLadder(true);
        const a = evalHole(hero, board5, 'nlh', false, DEFAULT_RULES)!;
        const b = evalHole(villain, board5, 'nlh', false, DEFAULT_RULES)!;
        const cmp = compareHands(a, b);
        if (cmp > 0) out.win++;
        else if (cmp < 0) out.lose++;
        else out.tie++;
        out.n++;
        return;
      }
      for (let i = at; i < deck.length; i++) {
        pick[depth] = deck[i];
        visit(i + 1, depth + 1);
      }
    };
    visit(0, 0);
    setLadder(false);
    return out;
  };

  const hero = parseCards('As Ks')!;
  const villain = parseCards('Ah Kh')!;
  const turn = parseCards('Qs Js 7c 6h')!;
  const flop = parseCards('Qs Js 7c')!;
  for (const [name, board, cards] of [
    ['turn', turn, 44],
    ['flop', flop, 990],
  ] as Array<[string, Card[], number]>) {
    const want = brute(hero, villain, board);
    const got = simulate({
      hero,
      board,
      players: 2,
      known: [villain],
      variant: 'nlh',
      rules: DEFAULT_RULES,
      trials: 20000,
      seed: 7,
      fhOverFlush: true,
    });
    ok(got.exact, `${name}: the answer is counted, not sampled`);
    ok(got.trials === cards, `${name}: ${cards} runouts counted (got ${got.trials})`);
    ok(
      got.seats[0].win === want.win && got.seats[0].tie === want.tie && got.seats[0].lose === want.lose,
      `${name}: hero counts match brute force (${got.seats[0].win}/${got.seats[0].tie}/${got.seats[0].lose})`,
    );
    ok(
      got.seats[1].win === want.lose && got.seats[1].tie === want.tie && got.seats[1].lose === want.win,
      `${name}: villain counts are the mirror`,
    );
    ok(
      Math.abs(got.seats[0].frac - (want.win + want.tie / 2)) < 1e-9,
      `${name}: chopped runouts count half`,
    );
  }
}

setLadder(false);
console.log(fails === 0 ? 'table checks passed' : `${fails} table checks FAILED`);
if (fails > 0) process.exit(1);
