// Casino checks: the shared helpers and the four-card/short-deck games
// (Three Card Poker, Let It Ride, Pai Gow Poker, Mississippi Stud, Crazy 4 Poker).
import { parseCards } from '../src/engine/cards';
import { bestHand, HIGH, PAIR, TRIPS } from '../src/engine/evaluate';
import { compareHands, handName } from '../src/engine/naming';
import { DEFAULT_RULES } from '../src/engine/rules';
import {
  best4of5,
  CASINO_RULES,
  compareLow2,
  compareSmall,
  evalSmall,
  isNaturalPair,
  naturalPairOrBetter,
  pairRankOf,
  smallHandName,
} from '../src/engine/casino';
import {
  act as tcAct,
  deal as tcDeal,
  pairPlusMultiplier,
  readThreeCardBet,
  sixCardHand,
  sixCardMultiplier,
  type ThreeCardState,
} from '../src/engine/threeCard';
import {
  act as lirAct,
  deal as lirDeal,
  LIR_PAIR_FLOOR,
  LIR_PAY,
  lirMultiplier,
  readLirBet,
  type LirState,
} from '../src/engine/letItRide';
import { act as pgAct, deal as pgDeal, evalSplit, houseSplit, readPaiGowBet, splitLegal } from '../src/engine/paiGow';
import {
  act as msAct,
  deal as msDeal,
  MS_PAY,
  msMultiplier,
  msThreeCardMultiplier,
  readMsBet,
  type MsState,
} from '../src/engine/mississippiStud';
import {
  acesUpMultiplier,
  act as c4Act,
  c4Eligible,
  c4MaxMult,
  c4PlayRange,
  deal as c4Deal,
  readCrazy4Bet,
  superMultiplier,
  superQualifies,
} from '../src/engine/crazy4';

let fails = 0;
const ok = (cond: boolean, what: string) => {
  if (!cond) fails++;
  console.log(`${cond ? 'ok  ' : 'fail'} ${what}`);
};
const cards = (t: string) => parseCards(t)!;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const hand5 = (t: string) => bestHand(cards(t), 5, 0b11111, false, 3, 2, CASINO_RULES)!;

// ---------------------------------------------------------------- evaluator
{
  // The wheel is a 5-high straight; a 6-high straight beats it.
  const wheel = hand5('As 2c 3d 4h 5s');
  const sixHigh = hand5('2c 3d 4h 5s 6c');
  ok(handName(wheel) === 'Straight, 5 high', `A-2-3-4-5 is the wheel (${handName(wheel)})`);
  ok(handName(sixHigh) === 'Straight, 6 high', `2-3-4-5-6 is a 6-high straight (${handName(sixHigh)})`);
  ok(compareHands(sixHigh, wheel) > 0, '6-high straight beats the wheel');
  ok(compareHands(wheel, sixHigh) < 0, 'the wheel loses to a 6-high straight');
  const w3 = evalSmall(cards('As 2c 3d'), 3);
  const s3 = evalSmall(cards('2c 3d 4h'), 3);
  ok(compareSmall(s3, w3) > 0, '4-high three-card straight beats A-2-3');

  // A 6 is an ordinary card: it is never a wild card and never stands for T to A.
  const a8763 = best4of5(cards('As 8d 7c 6h 3s'));
  ok(a8763.hand.cat === HIGH && a8763.hand.wilds === 0, 'A8763 stays high card with no wilds (not a pair of aces)');
  ok(smallHandName(a8763.hand) === 'High card, A' && a8763.discard === 4, `A8763 best four is high card A (${smallHandName(a8763.hand)})`);
  const a96 = evalSmall(cards('As 6h 9d'), 3);
  ok(a96.cat === HIGH && a96.wilds === 0, 'a 6 next to an ace does not make a pair of aces');
  const pair6 = evalSmall(cards('6s 6h 9d'), 3);
  ok(pair6.cat === PAIR && pair6.wilds === 0 && smallHandName(pair6) === 'Pair of 6s', 'two 6s are a natural pair of sixes');
  const copy6 = evalSmall(cards('6s 5d 6h'), 3);
  ok(copy6.cat === TRIPS && copy6.wilds === 1 && smallHandName(copy6) === 'Three of a kind, 6s', 'a 5 may still copy a printed 6');
  const fiveCard6 = hand5('As 8d 7c 6h 3s');
  ok(fiveCard6.cat === HIGH && fiveCard6.wilds === 0, 'five-card evaluator also reads a 6 as natural');
  ok(!('six' in DEFAULT_RULES), 'the rule set has no 6s setting at all');
}

// ------------------------------------------------------------ Three Card Poker
{
  const natPair = evalSmall(cards('Ks Kh 7c'), 3);
  const wildPair = evalSmall(cards('Ks 2c 7d'), 3);
  const wildFlush = evalSmall(cards('As 7s 3c'), 3);
  const high = evalSmall(cards('As Kh 9d'), 3);
  ok(isNaturalPair(natPair) && pairPlusMultiplier(natPair) === 1, 'Pair Plus pays a natural pair 1 to 1');
  ok(!isNaturalPair(wildPair) && pairPlusMultiplier(wildPair) === 0, 'Pair Plus pays nothing for a pair made with a wild');
  ok(naturalPairOrBetter(wildFlush, 3) && pairPlusMultiplier(wildFlush) === 2, 'a wild flush qualifies and pays a wild flush 2 to 1');
  ok(!naturalPairOrBetter(wildPair, 3), 'a wild pair does not qualify the dealer');
  ok(!naturalPairOrBetter(high, 3), 'high card does not qualify the dealer');

  const rig = (p: string, d: string, ante = 100, pairPlus = 0, sixCard = 0): ThreeCardState => ({
    phase: 'decide',
    player: cards(p),
    dealer: cards(d),
    ante,
    pairPlus,
    sixCard,
    play: 0,
  });

  // Player has a natural pair of kings, dealer's pair of kings is made with a wild: dealer does not qualify.
  // (Aces cannot be copied by a wild 2, so a pair of kings is the highest pair a wild 2 makes.)
  {
    const s = rig('Qs Qh 9c', 'Ks 2c 7d', 100, 50);
    const out = tcAct(s, { type: 'play' });
    ok(out.phase === 'done' && out.result!.dealerQualified === false, 'dealer with only a wild pair does not qualify');
    ok(out.result!.ante === 100 && out.result!.play === 0, 'ante wins even money and Play pushes when the dealer does not qualify');
    ok(out.result!.pairPlus === 50, 'the natural pair pays Pair Plus');
    ok(out.result!.net === 150, `non-qualifying dealer: net ${out.result!.net} is +150`);
  }
  // Both qualify, player wins.
  {
    const s = rig('As Ah Kd', 'Qs Qh 3d', 100, 50);
    const out = tcAct(s, { type: 'play' });
    ok(out.result!.dealerQualified === true && out.result!.outcome === 'player', 'natural pair of queens qualifies for the dealer');
    ok(out.result!.ante === 100 && out.result!.play === 100 && out.result!.net === 250, `winning both pays ante, play and Pair Plus (net ${out.result!.net})`);
  }
  // Fold: ante lost, Pair Plus still pays.
  {
    const s = rig('As Ah Kd', 'Qs Qh 3d', 100, 50);
    const out = tcAct(s, { type: 'fold' });
    ok(out.result!.folded && out.result!.ante === -100 && out.result!.play === 0, 'fold loses the ante and no play bet is made');
    ok(out.result!.pairPlus === 50 && out.result!.net === -50, `folded hand still pays Pair Plus (net ${out.result!.net})`);
  }
  // Dealer qualifies and beats the player.
  {
    const s = rig('Ks Kh 9c', 'As Ah 3d', 100, 0);
    const out = tcAct(s, { type: 'play' });
    ok(out.result!.outcome === 'dealer' && out.result!.ante === -100 && out.result!.play === -100 && out.result!.net === -200, 'dealer win takes ante and play');
  }
  // A state built by deal is always playable and fold settles; bet reader.
  {
    const s = tcDeal(rng(5), { ante: 100, pairPlus: 100 });
    ok(s.phase === 'decide' && s.player.length === 3 && s.dealer.length === 3, 'deal gives three cards each');
    ok(tcAct(s, { type: 'fold' }).phase === 'done', 'fold ends the hand');
    ok(readThreeCardBet('', '', '', 10000).error !== null, 'three empty bets are refused');
    ok(readThreeCardBet('100', '', '', 10000).ante === 100 && readThreeCardBet('100', '', '', 10000).pairPlus === 0 && readThreeCardBet('100', '', '', 10000).sixCard === 0, 'both side bets may be left empty for off');
    ok(readThreeCardBet('', '100', '', 10000).ante === 0 && readThreeCardBet('', '100', '', 10000).pairPlus === 100, 'a Pair Plus bet alone is allowed');
    ok(readThreeCardBet('', '', '100', 10000).sixCard === 100 && readThreeCardBet('', '', '100', 10000).pairPlus === 0, 'a 6 Card Bonus bet alone is allowed');
    ok(readThreeCardBet('100', '9950', '', 10000).error !== null, 'bets above the bankroll are refused');
    ok(readThreeCardBet('100', '9850', '100', 10000).error !== null, 'all three bets above the bankroll are refused');
    ok(readThreeCardBet('100', '2501', '', 100000).error !== null && readThreeCardBet('100', '', '2501', 100000).error !== null, 'a side bet above 2,500 is refused');
    ok(readThreeCardBet('abc', '100', '', 10000).error !== null && readThreeCardBet('1e9', '100', '', 10000).error !== null && readThreeCardBet('100', '', 'x', 10000).error !== null, 'malformed bets are refused');
  }
  // 6 Card Bonus: the best five of the player's three cards and the dealer's three.
  {
    ok(sixCardMultiplier(sixCardHand(cards('9s 9h 9c'), cards('Kd Qd Jd'))) === 3, '6 Card Bonus pays three of a kind 3 to 1');
    ok(sixCardMultiplier(sixCardHand(cards('As Ks Qs'), cards('Jd Td 9d'))) === 2, '6 Card Bonus pays a straight 2 to 1');
    ok(sixCardMultiplier(sixCardHand(cards('As Ah 9c'), cards('Kd Qh 7c'))) === 0, '6 Card Bonus pays nothing for a pair');
    ok(sixCardMultiplier(sixCardHand(cards('Ks Kh 9c'), cards('Qs Qh 7d'))) === 0, '6 Card Bonus pays nothing for two pair');
  }
  {
    // Trips of nines pay the 6 Card Bonus 3 to 1 even when the hand is folded; the Pair Plus bet loses.
    const s = rig('9s 9h 9c', 'Kd Qd Jd', 100, 50, 50);
    const out = tcAct(s, { type: 'play' });
    ok(out.result!.sixCardPay === 3 && out.result!.sixCard === 150, `6 Card Bonus pays 3 to 1 on trips (${out.result!.sixCard})`);
    ok(out.result!.sixCard === out.result!.sixCardPay * 50 && out.result!.net === out.result!.ante + out.result!.play + out.result!.pairPlus + out.result!.sixCard, '6 Card Bonus is in the net');
    const folded = tcAct(s, { type: 'fold' });
    ok(folded.result!.sixCard === 150 && folded.result!.ante === -100 && folded.result!.pairPlus === 100, 'a folded hand still pays the 6 Card Bonus and Pair Plus (trips pay 2 to 1)');
    ok(folded.result!.net === folded.result!.ante + folded.result!.play + folded.result!.pairPlus + folded.result!.sixCard, 'six-card net identity holds on a fold');
  }
  {
    // A pair does not pay the 6 Card Bonus: the stake is lost.
    const out = tcAct(rig('As Ah 9c', 'Kd Qh 7c', 100, 0, 50), { type: 'play' });
    ok(out.result!.sixCardPay === 0 && out.result!.sixCard === -50, '6 Card Bonus loses when the best five are a pair');
  }
  {
    // A 6 Card Bonus bet with no Ante settles at the deal.
    const s = tcDeal(rng(7), { sixCard: 100 });
    ok(s.phase === 'done' && s.result!.folded === false && s.result!.ante === 0 && s.result!.play === 0, 'a 6 Card Bonus bet alone settles at the deal');
    ok(s.result!.sixCard === Math.sign(s.result!.sixCardPay) * (s.result!.sixCardPay > 0 ? 100 * s.result!.sixCardPay : 100), 'side-bet-only settlement pays or loses the 6 Card Bonus');
  }
}

// ----------------------------------------------------------------- Let It Ride
{
  ok(handName(hand5('Ks Kh 7c 9d Jc')) === 'Pair of Ks', 'rig: natural pair of kings');
  ok(handName(hand5('Ks 2c 7d 9h Jc')) === 'Pair of Ks' && hand5('Ks 2c 7d 9h Jc').wilds === 1, 'rig: wild pair of kings');
  ok(handName(hand5('Ks 2c Kd 9h Jc')) === 'Three of a kind, Ks', 'rig: wild trips of kings');
  ok(handName(hand5('Ks 2c 9d 9h Jc')) === 'Three of a kind, 9s', 'rig: wild trips of nines');
  ok(handName(hand5('Ks Kd 2c 5s 9h')) === 'Ks full of 9s', 'rig: wild two pair becomes a full house');
  ok(handName(hand5('Ks Kd Kc 5s 9h')) === 'Four of a kind, Ks', 'rig: wild quads of kings');

  // Natural pairs: only queens or better pay.
  ok(lirMultiplier(hand5('Ks Kh 7c 9d Jc')) === 1, 'natural pair of kings pays 1 to 1');
  ok(pairRankOf(hand5('Ks Kh 7c 9d Jc')) >= LIR_PAIR_FLOOR, 'pair floor is queens');
  ok(lirMultiplier(hand5('Js Jh 7c 9d Tc')) === 0, 'natural pair of jacks pays nothing');
  ok(lirMultiplier(hand5('Ks 2c 7d 9h Jc')) === 0, 'a pair made with a wild pays nothing');
  // Trips, two pair, quads pay even when wild.
  ok(lirMultiplier(hand5('Ks 2c Kd 9h Jc')) === 1, 'wild trips pays 1 to 1');
  ok(lirMultiplier(hand5('Ks 2c 9d 9h Jc')) === 1, 'wild trips (pair plus wild) pays 1 to 1');
  ok(lirMultiplier(hand5('Ks Kd 2c 5s 9h')) === 1, 'full house made with wilds pays 1 to 1');
  ok(lirMultiplier(hand5('Ks Kd Kc 5s 9h')) === 2, 'quads made with a wild pays 2 to 1');
  ok(lirMultiplier(hand5('As Ks Qs Js Ts')) === 20, 'natural royal pays 20 to 1');
  ok(hand5('As Kh 9d 8c 7s').cat === 0 && lirMultiplier(hand5('As Kh 9d 8c 7s')) === 0, 'high card pays nothing');
  ok(LIR_PAY.at(-1)!.pay === 20, 'royal is the top Let It Ride pay');

  // Rigged flow: 3 hole cards and a deck whose top two are the community cards.
  const rig = (hole: string, board: string, pulled = 0, bet = 100): LirState => ({
    phase: pulled === 0 ? 'first' : 'second',
    player: cards(hole),
    board: [],
    deck: cards(board),
    bet,
    pulled,
  });
  {
    let s = rig('Ks Kh 7c', '9d Jc');
    s = lirAct(s, { type: 'ride' });
    ok(s.phase === 'second' && s.board.length === 1 && s.pulled === 0, 'first decision turns one community card');
    s = lirAct(s, { type: 'ride' });
    ok(s.phase === 'done' && s.result!.pulled === 0 && s.result!.live === 3, 'riding both keeps all three bets');
    ok(s.result!.perBet === 100 && s.result!.net === 300, `three live bets on a natural pair of kings net +300 (${s.result!.net})`);
  }
  {
    let s = rig('Ks Kh 7c', '9d Jc');
    s = lirAct(s, { type: 'pull' });
    s = lirAct(s, { type: 'pull' });
    ok(s.result!.pulled === 2 && s.result!.live === 1 && s.result!.net === 100, `pulling twice leaves one live bet: net +100 (${s.result!.net})`);
  }
  {
    let s = rig('Js Jh 7c', '9d Tc');
    s = lirAct(s, { type: 'ride' });
    s = lirAct(s, { type: 'ride' });
    ok(s.result!.pay === 0 && s.result!.perBet === -100 && s.result!.net === -300, 'pair of jacks loses all three bets');
  }
  {
    let s = rig('As Kh 9c', '8d 7s');
    s = lirAct(s, { type: 'pull' });
    s = lirAct(s, { type: 'ride' });
    ok(s.result!.live === 2 && s.result!.net === -200, 'high card loses every live bet (two left: -200)');
    // The first decision pulls bet 1, the second pulls bet 2: the $ bet is the only one left.
    ok(s.result!.bets.join(',') === '0,-100,-100', `first decision pulls bet 1: ${s.result!.bets.join(',')}`);
  }
  {
    let s = rig('As Kh 9c', '8d 7s');
    s = lirAct(s, { type: 'pull' });
    s = lirAct(s, { type: 'pull' });
    ok(s.result!.bets.join(',') === '0,0,-100', `first and second decisions pull bet 1 then bet 2: ${s.result!.bets.join(',')}`);
  }
  {
    let s = rig('Ks Kh 7c', '9d Jc');
    s = lirAct(s, { type: 'ride' });
    s = lirAct(s, { type: 'ride' });
    ok(s.result!.bets.join(',') === '100,100,100', 'riding both pays all three spots');
  }
  {
    let s = lirAct(lirDeal(rng(9), { bet: 100 }), { type: 'ride' });
    s = lirAct(s, { type: 'pull' });
    ok(s.phase === 'done' && s.result!.hand.final.length === 5, 'deal and act give a five-card hand');
    ok(readLirBet('100', 10000).bet === 100, 'bet reader accepts 100');
    ok(readLirBet('4000', 10000).error !== null, 'bet reader refuses three bets above the bankroll');
    ok(readLirBet('99', 10000).error !== null && readLirBet('x', 10000).error !== null, 'bet reader refuses below minimum and malformed input');
  }
}

// ----------------------------------------------------------------- Pai Gow Poker
{
  const seven = 'As Ah 9c Jd 7s 9d 6c';
  const bad = evalSplit(cards(seven), [0, 1]);
  ok(bad.front.pair && !bad.legal, 'front pair of aces over a back pair of nines is illegal');
  const good = evalSplit(cards('As Kh Qc Jd 9s 7d 6c'), [5, 6]);
  ok(!good.front.pair && good.legal, 'front 7-6 under a back ace-high is legal');
  const pairFront = evalSplit(cards('As Kh Qc Jd 9s 9d 6c'), [4, 5]);
  ok(!pairFront.legal, 'front pair of nines over a back ace-high is illegal');

  let allLegal = true;
  for (let k = 0; k < 300; k++) {
    const s = pgDeal(rng(100 + k), { ante: 100 });
    const d = houseSplit(s.dealer);
    if (!d.legal || !splitLegal(d.front, d.back)) allLegal = false;
    let anyLegal = false;
    for (let i = 0; i < 7 && !anyLegal; i++) for (let j = i + 1; j < 7 && !anyLegal; j++) if (evalSplit(s.player, [i, j]).legal) anyLegal = true;
    if (!anyLegal) allLegal = false;
  }
  ok(allLegal, 'house way is always legal, and every deal has at least one legal player split');

  // Player: pair of kings in front, four aces in back. Dealer: pair of nines in front, two pair in back.
  // Player: pair of kings in front, high card in back -> illegal (front beats back).
  const st = {
    phase: 'set' as const,
    player: cards('As Ah Ks Kh Qd Jc 9s'),
    dealer: cards('Kd Qs Jd 9c 8s 7h Ad'),
    ante: 100,
  };
  const illegal = pgAct(st, { type: 'set', frontIdx: [0, 1] });
  ok(illegal === st, 'act refuses an illegal split (pair of aces over pair of kings) and leaves the state untouched');
  const out = pgAct(st, { type: 'set', frontIdx: [2, 3] });
  ok(out.phase === 'done' && out.result!.outcome === 'player', 'winning both hands is a player win');
  ok(out.result!.ante === 100 && out.result!.net === 100, 'winning both pays the ante even money');
  ok(out.result!.player.front.pair && out.result!.player.back.cat === 1, 'player split keeps a pair of kings in front and a pair of aces in back');

  // Same ranks on both sides: ties go to the dealer, so the player loses both hands.
  const tie = {
    phase: 'set' as const,
    player: cards('9s 9h 8d 8c 7s 7h 7c'),
    dealer: cards('9s 9h 8d 8c 7s 7h 7d'),
    ante: 100,
  };
  const tieOut = pgAct(tie, { type: 'set', frontIdx: [0, 1] });
  if (tieOut.phase !== 'done') {
    ok(false, 'rig: player split should be legal');
  } else {
    const pf = compareLow2(tieOut.result!.player.front, tieOut.result!.dealer.front);
    const pb = compareHands(tieOut.result!.player.back, tieOut.result!.dealer.back);
    ok(pf === 0 && pb === 0, 'identical splits compare equal');
    ok(tieOut.result!.playerFrontWin === false && tieOut.result!.playerBackWin === false, 'ties are not wins for the player');
    ok(tieOut.result!.outcome === 'dealer' && tieOut.result!.ante === -100, 'ties lose to the dealer');
  }
  ok(readPaiGowBet('100', 10000).ante === 100 && readPaiGowBet('', 10000).error !== null, 'Pai Gow bet reader');
  ok(readPaiGowBet('10001', 100000).error !== null && readPaiGowBet('100', 99).error !== null, 'Pai Gow bet reader enforces limits and bankroll');
}

// -------------------------------------------------------------- Mississippi Stud
{
  ok(msMultiplier(hand5('9s 9h 8d 8c 7s')) === 1, 'two pair pays 1 to 1');
  ok(msMultiplier(hand5('As Kh 9d 8c 7s')) === -1, 'high card loses');
  ok(msMultiplier(hand5('As 7d 9d 8c 7s')) === -1, 'any pair loses with this wild deck');
  ok(msMultiplier(hand5('Ks Kd Kc 5s 9h')) === 2, 'quads pays 2 to 1');
  ok(MS_PAY.at(-1)!.pay === 25, 'royal is the top Mississippi Stud pay');
  // 3 Card Bonus: two hole cards plus the 3rd street card.
  ok(msThreeCardMultiplier(evalSmall(cards('Ks Kh 7c'), 3)) === 1, '3 Card Bonus pays a natural pair 1 to 1');
  ok(msThreeCardMultiplier(evalSmall(cards('Ks 2c 7d'), 3)) === 0, '3 Card Bonus pays nothing for a pair made with a wild');
  ok(msThreeCardMultiplier(evalSmall(cards('As 7s 3s'), 3)) === 1 && msThreeCardMultiplier(evalSmall(cards('As 7s 3c'), 3)) === 1, '3 Card Bonus pays a flush 1 to 1, wild or natural');
  ok(msThreeCardMultiplier(evalSmall(cards('As Kh Qd'), 3)) === 1, '3 Card Bonus pays a straight 1 to 1');
  ok(msThreeCardMultiplier(evalSmall(cards('Ks Kd Kc'), 3)) === 3 && msThreeCardMultiplier(evalSmall(cards('Ks Kd 2c'), 3)) === 3, '3 Card Bonus pays trips 3 to 1, wild or natural');
  ok(msThreeCardMultiplier(evalSmall(cards('As Ks Qs'), 3)) === 8, '3 Card Bonus pays a straight flush 8 to 1');
  ok(msThreeCardMultiplier(evalSmall(cards('As Kh 9d'), 3)) === 0, '3 Card Bonus pays nothing for high card');

  const rig = (hole: string, deck: string, ante = 100, bonus = 0): MsState => ({ phase: 'third', hole: cards(hole), board: [], deck: cards(deck), ante, bonus, bets: [] });
  {
    let s = rig('9s 9h', '8d 8c 7s');
    s = msAct(s, { type: 'bet', mult: 1 });
    ok(s.phase === 'fourth' && s.board.length === 1 && s.bets.length === 1, 'first bet turns the 3rd card');
    s = msAct(s, { type: 'bet', mult: 3 });
    ok(s.phase === 'fifth' && s.board.length === 2, 'second bet turns the 4th card');
    s = msAct(s, { type: 'bet', mult: 2 });
    ok(s.phase === 'done' && s.board.length === 3, 'third bet turns the 5th card and settles');
    ok(s.result!.raises.join(',') === '100,300,200' && s.result!.wagered === 700, 'raises are 1x, 3x and 2x the ante');
    ok(s.result!.pay === 1 && s.result!.net === 700, `two pair pays every bet 1 to 1 (net ${s.result!.net})`);
  }
  {
    let s = rig('9s 9h', '8d 8c 7s');
    s = msAct(s, { type: 'bet', mult: 1 });
    s = msAct(s, { type: 'fold' });
    ok(s.phase === 'done' && s.result!.folded && s.result!.raises.join(',') === '100' && s.result!.wagered === 200, 'fold keeps the ante and one raise');
    ok(s.result!.net === -200, 'fold loses the ante and every raise so far');
    ok(msAct(s, { type: 'bet', mult: 1 }) === s, 'a settled hand ignores further actions');
  }
  {
    let s = rig('As Kh', '9d 8c 7s');
    s = msAct(s, { type: 'bet', mult: 1 });
    s = msAct(s, { type: 'bet', mult: 1 });
    s = msAct(s, { type: 'bet', mult: 1 });
    ok(s.result!.pay === -1 && s.result!.net === -400, `high card loses ante and all raises (net ${s.result!.net})`);
  }
  {
    let s = msAct(msDeal(rng(21), { ante: 100 }), { type: 'bet', mult: 2 });
    s = msAct(s, { type: 'fold' });
    ok(s.phase === 'done' && s.result!.net === -300, 'deal/act flow folds after a 2x raise (net -300)');
    ok(readMsBet('100', '', 10000).ante === 100 && readMsBet('100', '', 10000).bonus === 0 && readMsBet('', '', 10000).error !== null, 'Mississippi Stud bet reader');
    ok(readMsBet('100', '100', 10000).bonus === 100, 'an optional 3 Card Bonus of 100 is read');
    ok(readMsBet('10001', '', 100000).error !== null && readMsBet('100', '', 99).error !== null && readMsBet('-5', '', 10000).error !== null, 'Mississippi Stud bet reader enforces limits and bankroll');
    ok(readMsBet('100', '2501', 100000).error !== null && readMsBet('100', '200', 299).error !== null && readMsBet('100', 'x', 10000).error !== null, 'the 3 Card Bonus is range-checked and counts against the bankroll');
  }
  // 3 Card Bonus settles on the 3rd street card; a natural pair of nines pays 1 to 1.
  {
    let s = rig('9s 9h', '8d 7d 6d', 100, 100);
    s = msAct(s, { type: 'bet', mult: 1 });
    ok(s.bonusSettled?.net === 100 && s.bonusSettled?.pay === 1, '3 Card Bonus pays on the 3rd street card');
    s = msAct(s, { type: 'fold' });
    ok(s.result!.bonusNet === 100 && s.result!.bonusPay === 1 && s.result!.bonus === 100, 'a later fold does not undo the paid 3 Card Bonus');
    ok(s.result!.net === -200 && s.result!.wagered === 200, 'main bets still lose on a fold after the 3rd street');
  }
  {
    // Folding before the 3rd street card forfeits the 3 Card Bonus; the Ante is lost too.
    const s = msAct(rig('9s 9h', '8d 7d 6d', 100, 100), { type: 'fold' });
    ok(s.result!.folded && s.result!.bonusNet === -100 && s.result!.bonusHand === undefined && s.result!.net === -100, 'folding before the 3rd street loses the Ante and the 3 Card Bonus');
  }
  {
    // Two aces with an eight: the three cards make nothing that pays.
    let s = rig('As Kh', '8d 7c 7d', 100, 100);
    s = msAct(s, { type: 'bet', mult: 1 });
    ok(s.bonusSettled?.pay === 0 && s.bonusSettled.net === -100, '3 Card Bonus loses when the three cards do not pay');
  }
}

// ------------------------------------------------------------------ Crazy 4 Poker
{
  const h = (t: string) => best4of5(cards(t)).hand;
  ok(c4MaxMult(cards('As Ah 9s 7d 8c')) === 3 && c4Eligible(h('As Ah 9s 7d 8c')), 'pair of aces may play 3x');
  ok(c4MaxMult(cards('Ks Kh 9s 7d 8c')) === 1, 'pair of kings may only play 1x');
  ok(c4MaxMult(cards('As Kh 9s 7d 8c')) === 1, 'ace high may only play 1x');
  ok(c4MaxMult(cards('As Kh Qs 7d 8c')) === 1, 'high card may only play 1x');
  ok(c4MaxMult(cards('9s 9h 9d 7c 8s')) === 3, 'three of a kind may play 3x');
  ok(superQualifies(h('Ks Kd Kc 5s 9h')) && superMultiplier(h('Ks Kd Kc 5s 9h')) === 1, 'quads qualifies for the Super Bonus and pays 1 to 1');
  ok(superQualifies(h('6s 7s 8s 9s Ts')) && superMultiplier(h('6s 7s 8s 9s Ts')) === 10, 'straight flush pays the Super Bonus 10 to 1');
  ok(!superQualifies(h('Ks Kh 9s 7d 8c')) && superMultiplier(h('Ks Kh 9s 7d 8c')) === 0, 'three of a kind does not qualify for the Super Bonus');
  // Aces Up (the renamed Queens Up side bet), paid on your five cards alone.
  ok(acesUpMultiplier(hand5('As Ah Kd Qc Jd')) === 1, 'Aces Up pays a natural pair of aces 1 to 1');
  ok(acesUpMultiplier(hand5('5s Ad Kd Qh Jc')) === 0, 'Aces Up pays nothing for a pair of aces made with a wild');
  ok(acesUpMultiplier(hand5('As 3c Kd Qh Jc')) === 0, 'Aces Up pays nothing for ace high');
  ok(acesUpMultiplier(hand5('9s 9h 8d 8c 7s')) === 2 && acesUpMultiplier(hand5('Ks Kd Kc Qs 9h')) === 2 && acesUpMultiplier(hand5('As Kd Qc Jh Td')) === 2, 'Aces Up pays two pair, trips and straight 2 to 1');
  ok(acesUpMultiplier(hand5('As Ks Qs 9s 7s')) === 4 && acesUpMultiplier(hand5('Ks Kd Kc Kh 9s')) === 8 && acesUpMultiplier(hand5('As Ks Qs Js Ts')) === 100, 'Aces Up pays flush 4 to 1, quads 8 to 1 and royal 100 to 1');

  const rig = (player: string, dealer: string, ante = 100, side = 0) => ({
    phase: 'decide' as const,
    player: cards(player),
    dealer: cards(dealer),
    ante,
    side,
    play: 0,
  });
  {
    const s = rig('As Ah 9s 7d 8c', 'Ks Kh 9h 7c 8s');
    const out = c4Act(s, { type: 'play', amount: 300 });
    ok(out.phase === 'done' && out.play === 300, 'eligible hand may play 3x the ante');
    ok(out.result!.folded === false && out.result!.net === out.result!.ante + out.result!.play + out.result!.superBonus + out.result!.side, 'net is ante + play + Super Bonus + Aces Up');
    ok(c4PlayRange(s.player, 100).min === 100 && c4PlayRange(s.player, 100).max === 300, 'eligible hand may play any amount from 1x to 3x');
    ok(c4Act(s, { type: 'play', amount: 250 }).play === 250, 'eligible hand may play an in-between amount such as 2.5x');
    ok(c4Act(s, { type: 'play', amount: 301 }) === s && c4Act(s, { type: 'play', amount: 99 }) === s, 'Play outside 1x..3x is refused');
    ok(c4Act(s, { type: 'play', amount: 150.5 }) === s && c4Act(s, { type: 'play', amount: Number.NaN }) === s, 'non-whole or malformed Play amounts are refused');
  }
  {
    const s = rig('Ks Kh 9s 7d 8c', 'As Ah 9h 7c 8s', 100);
    ok(c4PlayRange(s.player, 100).min === 100 && c4PlayRange(s.player, 100).max === 100, 'ineligible hand may only play 1x');
    ok(c4Act(s, { type: 'play', amount: 300 }) === s && c4Act(s, { type: 'play', amount: 150 }) === s, 'ineligible hand may not play 3x or anything between');
    const out = c4Act(s, { type: 'play', amount: 100 });
    ok(out.phase === 'done' && out.play === 100, 'ineligible hand plays exactly 1x');
  }
  {
    const s = rig('As Ah 9s 7d 8c', 'Ks Kh 9h 7c 8s');
    const out = c4Act(s, { type: 'fold' });
    ok(out.result!.folded && out.result!.ante === -100 && out.result!.superBonus === -100 && out.result!.play === 0 && out.result!.net === -200, 'fold loses the ante and the Super Bonus');
  }
  {
    // Aces Up pays on your five cards alone: natural aces pair pays even when the hand is folded and the dealer wins.
    const s = rig('As Ah 9s 7d 8c', 'Ks Kh 9h 7c 8s', 100, 100);
    const out = c4Act(s, { type: 'fold' });
    ok(out.result!.sidePay === 1 && out.result!.side === 100 && out.result!.net === -100, `Aces Up pays on a folded hand (side ${out.result!.side}, net ${out.result!.net})`);
    const played = c4Act(s, { type: 'play', amount: 100 });
    ok(played.result!.side === 100 && played.result!.net === played.result!.ante + played.result!.play + played.result!.superBonus + played.result!.side, 'Aces Up is added to the net on a played hand');
    const lost = c4Act(rig('Ks Kh 9s 7d 8c', 'As Ah 9h 7c 8s', 100, 100), { type: 'fold' });
    ok(lost.result!.sidePay === 0 && lost.result!.side === -100 && lost.result!.net === -300, 'Aces Up loses its stake when the five cards do not pay');
  }
  {
    // Dealer does not qualify (queen high) and the player wins: ante pushes, play wins.
    const s = rig('Ks Kh 9s 7d 8c', 'Qs 7h 9h 8c Jd');
    const dq = best4of5(cards('Qs 7h 9h 8c Jd')).hand;
    ok(dq.cat === 0, 'rig: dealer is high card');
    const out = c4Act(s, { type: 'play', amount: 100 });
    ok(out.result!.dealerQualified === false, 'queen high dealer does not qualify');
    ok(out.result!.ante === 0 && out.result!.play === 100, 'non-qualifying dealer: ante pushes, play wins');
    ok(out.result!.net === out.result!.ante + out.result!.play + out.result!.superBonus + out.result!.side, 'net identity holds when the dealer does not qualify');
  }
  {
    // Dealer qualifies with king high or better and wins: ante and play lose.
    const s = rig('9s 9h 7s 8d Jc', 'Ks Kh Qh Jc 9d');
    const out = c4Act(s, { type: 'fold' });
    ok(out.result!.folded, 'rig: fold settles');
    // Play case with a qualifying dealer who beats the player.
    const p = c4Act(rig('9s 9h 7s 8d Jc', 'Ks Kh Qh Jc 9d'), { type: 'play', amount: 100 });
    ok(p.result!.dealerQualified === true && p.result!.outcome === 'dealer' && p.result!.ante === -100 && p.result!.play === -100, 'qualifying dealer win takes ante and play');
  }

  // Invariants over random deals and every legal action.
  let inv = true;
  for (let k = 0; k < 400; k++) {
    const base = c4Deal(rng(500 + k), { ante: 100, side: k % 2 === 0 ? 0 : 100 });
    const acts: { type: 'fold' } | { type: 'play'; amount: number }[] = [{ type: 'fold' }, { type: 'play', amount: 100 }];
    if (c4MaxMult(base.player) === 3) acts.push({ type: 'play', amount: 300 }, { type: 'play', amount: 175 });
    for (const a of acts) {
      const r = c4Act(base, a).result!;
      const bad = (why: string) => () => { inv = false; console.log('  crazy4 invariant failed', why, a, r.outcome, r.dealerQualified, r.ante, r.play, r.superBonus, r.side, r.net); };
      if (r.net !== r.ante + r.play + r.superBonus + r.side) bad('net')();
      const sideNet = base.side === 0 ? 0 : r.sidePay > 0 ? base.side * r.sidePay : -base.side;
      if (r.side !== sideNet) bad('side')();
      if (a.type === 'fold' && r.net !== -200 + sideNet) bad('fold')();
      const stake = a.type === 'play' ? a.amount : 0;
      if (a.type === 'play' && !(r.dealerQualified && r.outcome === 'tie') && Math.abs(r.play) !== stake) bad('play amount')();
      if (a.type === 'play' && !r.dealerQualified && (r.ante !== 0 || r.play !== stake)) bad('no qualify')();
      if (a.type === 'play' && r.dealerQualified && r.outcome !== 'tie' && Math.abs(r.ante) !== 100) bad('ante')();
      if (a.type === 'play' && r.dealerQualified && r.outcome === 'tie' && (r.ante !== 0 || r.play !== 0)) bad('tie')();
      if (a.type === 'play' && r.dealerQualified && r.outcome === 'player' && (r.ante !== 100 || r.play !== stake)) bad('win')();
      if (a.type === 'play' && r.dealerQualified && r.outcome === 'dealer' && (r.ante !== -100 || r.play !== -stake)) bad('lose')();
    }
  }
  ok(inv, 'Crazy 4 settlement identities hold over 400 random deals (fold loses 2x ante; Aces Up paid on your five cards alone)');
  ok(readCrazy4Bet('100', '', 10000).ante === 100 && readCrazy4Bet('100', '', 10000).side === 0 && readCrazy4Bet('', '', 10000).error !== null, 'Crazy 4 bet reader');
  ok(readCrazy4Bet('100', '100', 10000).side === 100 && readCrazy4Bet('100', '50', 10000).error !== null, 'an optional Aces Up bet of 100 is read and 50 is below the minimum');
  ok(readCrazy4Bet('10001', '', 100000).error !== null && readCrazy4Bet('100', '', 199).error !== null && readCrazy4Bet('10', '', 10000).error !== null, 'Crazy 4 bet reader enforces limits and bankroll (ante + Super Bonus)');
  ok(readCrazy4Bet('100', '2501', 100000).error !== null && readCrazy4Bet('100', '100', 299).error !== null && readCrazy4Bet('100', 'abc', 10000).error !== null, 'Aces Up is range-checked and counts against the bankroll');
}

console.log(fails === 0 ? 'all casino checks passed' : `${fails} casino check(s) failed`);
process.exit(fails === 0 ? 0 : 1);
