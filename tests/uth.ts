// Casino checks: Wild Card Ultimate Texas Hold'em flow, paytables and settlement.
import { parseCards } from '../src/engine/cards';
import { HIGH, PAIR, QUADS, TRIPS } from '../src/engine/evaluate';
import {
  act,
  deal,
  legalPlays,
  payFor,
  readUthBet,
  UTH_BLIND_PAY,
  UTH_MAX_BET,
  UTH_MIN_BET,
  UTH_QUADS_MAX,
  UTH_QUADS_PAY,
  type UthState,
} from '../src/engine/uth';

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

// Rigged states for settlement checks. `board` is the full five cards; the
// helpers show as many as the phase allows and leave the rest in the deck.
const base = (p: string, d: string, extra: Partial<UthState>): UthState => ({
  phase: 'preflop',
  deck: [],
  player: cards(p),
  dealer: cards(d),
  board: [],
  ante: 1,
  blind: 1,
  quads: 0,
  play: 0,
  ...extra,
});
/** Player to act on the flop (3 board cards shown, 2 left in the deck). */
const onFlop = (p: string, d: string, board: string, extra: Partial<UthState> = {}) => {
  const b = cards(board);
  return base(p, d, { phase: 'flop', board: b.slice(0, 3), deck: b.slice(3), ...extra });
};
/** Player to act on the river (all 5 board cards shown). */
const onRiver = (p: string, d: string, board: string, extra: Partial<UthState> = {}) => {
  const b = cards(board);
  return base(p, d, { phase: 'river', board: b, deck: [], ...extra });
};
/** Player to act preflop with all 5 board cards waiting in the deck. */
const preflop = (p: string, d: string, board: string, extra: Partial<UthState> = {}) =>
  base(p, d, { phase: 'preflop', board: [], deck: cards(board), ...extra });

// ------------------------------------------------------------ deal & flow ---

{
  const s = deal(rng(7), { quads: 100 });
  const seen = [...s.player, ...s.dealer, ...s.deck];
  ok(s.phase === 'preflop' && s.board.length === 0, 'a hand starts preflop with no board');
  ok(s.player.length === 2 && s.dealer.length === 2, 'two hole cards each');
  ok(s.deck.length === 48, '48 cards left in the deck after the hole cards');
  ok(new Set(seen).size === 52, 'no card is dealt twice');
  ok(s.ante === 1 && s.blind === 1 && s.quads === 100 && s.play === 0, 'ante, blind and the quads side bet posted, nothing played');

  const noQuads = deal(rng(7));
  ok(noQuads.quads === 0, 'the quads bet is optional');

  ok(JSON.stringify(legalPlays(s)) === '[3,4]', 'preflop: play 3x or 4x, or check');
  ok(act(s, { type: 'fold' }).phase === 'preflop', 'cannot fold preflop');
  ok(act(s, { type: 'play', mult: 2 }) === s, '2x is not a legal preflop play');

  const flop = act(s, { type: 'check' });
  ok(flop.phase === 'flop' && flop.board.length === 3 && flop.deck.length === 45, 'a check sees the flop');
  ok(JSON.stringify(legalPlays(flop)) === '[2]', 'flop: play 2x or check');
  ok(act(flop, { type: 'play', mult: 3 }) === flop, '3x is not a legal flop play');

  const turnRiver = act(flop, { type: 'check' });
  ok(turnRiver.phase === 'river' && turnRiver.board.length === 5 && turnRiver.deck.length === 43, 'the second check sees the last two cards');
  ok(JSON.stringify(legalPlays(turnRiver)) === '[1]', 'river: play 1x or fold');
  ok(act(turnRiver, { type: 'check' }) === turnRiver, 'checking on the river is not allowed');

  const folded = act(turnRiver, { type: 'fold' });
  ok(folded.phase === 'done' && !!folded.result?.folded, 'folding ends the hand');
  ok(folded.result!.ante === -1 && folded.result!.blind === -1 && folded.result!.play === 0, 'a fold loses the ante and the blind only');

  const played = act(turnRiver, { type: 'play', mult: 1 });
  ok(played.phase === 'done' && played.play === 1 && !!played.result, 'playing 1x ends the hand');
  ok(played.board.length === 5 && played.deck.length === 43, 'the board is complete when the player bets');
  ok(act(played, { type: 'check' }) === played, 'a finished hand takes no more actions');

  const big = act(s, { type: 'play', mult: 4 });
  ok(big.phase === 'done' && big.play === 4 && big.board.length === 5 && big.deck.length === 43, 'a preflop 4x runs out the whole board');
}

// ------------------------------------------------------------- paytables ---

ok(payFor(QUADS, UTH_BLIND_PAY) === 2, 'Blind pays 2 to 1 on quads');
ok(payFor(9, UTH_BLIND_PAY) === 10, 'Blind pays 10 to 1 on a straight flush');
ok(payFor(10, UTH_BLIND_PAY) === 40, 'Blind pays 40 to 1 on a royal flush');
ok(payFor(TRIPS, UTH_BLIND_PAY) === 0 && payFor(PAIR, UTH_BLIND_PAY) === 0, 'Blind pushes below quads');
ok(payFor(QUADS, UTH_QUADS_PAY) === 10, 'Quads pays 10 to 1 on quads');
ok(payFor(9, UTH_QUADS_PAY) === 40, 'Quads pays 40 to 1 on a straight flush');
ok(payFor(10, UTH_QUADS_PAY) === 150, 'Quads pays 150 to 1 on a royal flush');
ok(payFor(TRIPS, UTH_QUADS_PAY) === 0 && payFor(HIGH, UTH_QUADS_PAY) === 0, 'Quads loses below quads');

// ------------------------------------------------------------ settlement ---

{
  // Player makes quads with one wild (a 2 standing for the third king), dealer makes quads.
  const s = act(onRiver('Qs 2h', 'As Js', 'Kc Kd Kh 7c 9d', { quads: 1 }), { type: 'play', mult: 1 });
  const r = s.result!;
  ok(r.playerHand.cat === QUADS && r.playerHand.wilds === 1, 'the wild 2 completes quads (quads cap allows one wild)');
  ok(r.dealerHand.cat === TRIPS && r.dealerQualified, 'the dealer opens with quads');
  ok(r.outcome === 'player', 'quads beat quads');
  ok(r.ante === 1 && r.blind === 2 && r.play === 1, 'winning hand: ante 1:1, Blind pays 2:1 on quads, Play 1:1');
  ok(r.blindPay === 2, 'Blind paytable recorded as 2 to 1');
  ok(r.quads === 10 && r.quadsPay === 10, 'Quads side bet pays 10:1 on quads even on a winning hand');
  ok(r.net === 14, 'net for the hand is 14 units');
}

{
  // Player wins with natural quads: the Blind only pushes below quads.
  const s = act(onFlop('Ks Kh', 'Js Jh', 'Kc 7d 9c 6d Jd', { quads: 1 }), { type: 'play', mult: 2 });
  const r = s.result!;
  ok(r.playerHand.cat === TRIPS && r.dealerHand.cat === TRIPS && r.dealerQualified && r.outcome === 'player', 'natural quads K beat natural quads J, both qualifying');
  ok(r.ante === 1 && r.blind === 0 && r.play === 2, 'ante 1:1, Blind pushes below quads, Play pays 2x');
  ok(r.blindPay === 0, 'no Blind paytable award below quads');
  ok(r.quads === -1, 'Quads side bet loses below quads');
  ok(r.net === 2, 'net is ante + Play minus the Quads stake');
}

{
  // Dealer wins after opening.
  const s = act(onRiver('Js Jh', 'Ks Kh', 'Kc 7d 9c 6d Jd', { quads: 1 }), { type: 'play', mult: 1 });
  const r = s.result!;
  ok(r.outcome === 'dealer' && r.dealerQualified, 'dealer wins and qualifies');
  ok(r.ante === -1 && r.blind === -1 && r.play === -1 && r.quads === -1 && r.net === -4, 'losing hand loses ante, blind, play and quads');
}

{
  // The rulebook ranks natural hands first: a wild-assisted hand loses to a natural hand of the same category.
  const s = act(onRiver('Ks 2h', 'Js Jh', 'Kc 7d 9c 6d Jd', { quads: 1 }), { type: 'play', mult: 1 });
  const r = s.result!;
  ok(r.playerHand.cat === TRIPS && r.playerHand.wilds === 1 && r.dealerHand.cat === TRIPS && r.dealerHand.wilds === 0, 'both make quads; the player needed the wild 2');
  ok(r.outcome === 'dealer' && r.ante === -1 && r.blind === -1 && r.play === -1, 'natural quads J beat wild-assisted quads K');
}

{
  // Dealer fails to open (pair only) and the player wins: ante and blind push, Play is paid.
  const s = act(onRiver('As Ah', 'Kh Qd', 'Ks 7h 9d Jc 8s'), { type: 'play', mult: 1 });
  const r = s.result!;
  ok(r.playerHand.cat === PAIR && r.dealerHand.cat === PAIR, 'both sides make a pair');
  ok(!r.dealerQualified && r.outcome === 'player', 'a pair does not open, and aces beat kings');
  ok(r.ante === 0 && r.blind === 0 && r.play === 1, 'no open: ante and blind push, Play pays 1:1');
  ok(r.net === 1, 'net is the Play bet alone');
}

{
  // Dealer fails to open and has the better hand: only the Play bet loses.
  const s = act(preflop('Qc 6c', 'Kh 6d', 'Ks 7h 9d Jc 8s'), { type: 'play', mult: 3 });
  const r = s.result!;
  ok(r.playerHand.cat === HIGH && r.dealerHand.cat === PAIR, 'high card against a pair');
  ok(!r.dealerQualified && r.outcome === 'dealer', 'the dealer wins but does not open');
  ok(r.ante === 0 && r.blind === 0 && r.play === -3, 'ante and blind push, the 3x Play bet loses');
  ok(r.net === -3, 'net is the Play bet alone');
}

{
  // Tie: every bet pushes except the Quads side bet, which follows the player's hand.
  const s = act(onRiver('As 6h', 'Ah 6c', 'Kc Kd 7s 9h Jc', { quads: 1 }), { type: 'play', mult: 1 });
  const r = s.result!;
  ok(r.outcome === 'tie', 'identical hands chop');
  ok(r.ante === 0 && r.blind === 0 && r.play === 0, 'a chop pushes ante, blind and play');
  ok(r.quads === -1 && r.net === -1, 'the Quads side bet still loses on a pair');
}

{
  // Folding after two checks: the Quads bet still stands on the player's seven cards.
  const r = act(onRiver('Qs 2h', 'As Js', 'Kc Kd Kh 7c 9d', { quads: 1 }), { type: 'fold' }).result!;
  ok(r.folded && r.ante === -1 && r.blind === -1 && r.play === 0, 'fold loses the ante and blind');
  ok(r.playerHand.cat === QUADS && r.quads === 10 && r.net === 8, 'the Quads bet pays on the folded hand');
  ok(r.blindPay === 0, 'a folded hand never collects the Blind');
}

// ------------------------------------------------------- table stakes ---

{
  // Chips: ante 500 (blind 500), quads side bet 200. Winning quads pays 10 to 1 on the side bet.
  const s = act(onFlop('Qs 2h', 'As Js', 'Kc Kd Kh 7c 9d', { ante: 500, blind: 500, quads: 200 }), { type: 'play', mult: 2 });
  const r = s.result!;
  ok(s.play === 1000, 'Play 2x the 500 ante is 1,000');
  ok(r.ante === 500 && r.blind === 1000 && r.play === 1000, 'ante 1:1, Blind 2:1 and Play 1:1 are paid in chips');
  ok(r.quads === 2000 && r.quadsPay === 10, 'the 200 Quads side bet pays 2,000 on quads');
  ok(r.net === 4500, 'net for the hand is 4,500 chips');
}

{
  // A 1,000 ante that loses with a 500 quads bet and no quads hand.
  const r = act(onRiver('Qs 6h', 'As Js', 'Kc Kd 3h 7c 9d', { ante: 1000, blind: 1000, quads: 500 }), { type: 'fold' }).result!;
  ok(r.ante === -1000 && r.blind === -1000 && r.play === 0 && r.quads === -500, 'fold loses ante, blind and the side bet in chips');
  ok(r.net === -2500, 'net for the hand is -2,500 chips');
}

{
  // Limits: deal takes the ante and side bet as given; no side bet when quads is omitted.
  const s = deal(rng(11), { ante: 10_000, quads: 2_500 });
  ok(s.ante === 10_000 && s.blind === 10_000 && s.quads === 2_500 && s.play === 0, 'max ante 10,000 (blind matches) and max quads 2,500');
  const d = deal(rng(11), { ante: 100 });
  ok(d.ante === 100 && d.blind === 100 && d.quads === 0, 'min ante 100 with no side bet');
  ok(UTH_MIN_BET === 100 && UTH_MAX_BET === 10_000 && UTH_QUADS_MAX === 2_500, 'table limits exported');
}

// ------------------------------------------------------- typed bets ---

{
  const good = readUthBet('250', '150', 10_000);
  ok(good.error === null && good.ante === 250 && good.quads === 150, 'typed ante 250 and Quads bet 150 are accepted');
  const off = readUthBet('100', '', 200);
  ok(off.error === null && off.ante === 100 && off.quads === 0, 'an empty Quads field means the side bet is off');
  const spaced = readUthBet(' 500 ', ' 100 ', 1_100);
  ok(spaced.error === null && spaced.ante === 500 && spaced.quads === 100, 'typed amounts may carry spaces');
  const exact = readUthBet('500', '0', 1_000);
  ok(exact.error === null && exact.ante === 500, 'an ante that uses the whole bankroll is allowed');

  const bad = (anteText: string, quadsText: string, bankroll: number, label: string) => {
    const b = readUthBet(anteText, quadsText, bankroll);
    ok(b.ante === 0 && b.quads === 0 && typeof b.error === 'string' && b.error.length > 0, label);
  };
  bad('', '', 10_000, 'an empty ante is refused');
  bad('50', '', 10_000, 'an ante under the 100 minimum is refused');
  bad('10001', '', 20_000, 'an ante over the 10,000 maximum is refused');
  bad('250.5', '', 10_000, 'a fraction ante is refused');
  bad('-250', '', 10_000, 'a negative ante is refused');
  bad('abc', '', 10_000, 'a non-numeric ante is refused');
  bad('1e9', '', 1e9, 'a huge ante is refused');
  bad('100', '-50', 10_000, 'a negative Quads bet is refused');
  bad('100', '2501', 10_000, 'a Quads bet over the 2,500 maximum is refused');
  bad('100', '12.5', 10_000, 'a fraction Quads bet is refused');
  bad('100', 'abc', 10_000, 'a non-numeric Quads bet is refused');
  bad('500', '0', 999, 'an ante and blind above the bankroll are refused');
  bad('500', '100', 1_000, 'ante, blind and Quads bet above the bankroll are refused');
  bad('100', '', 50, 'any ante with too small a bankroll is refused');
}

console.log(fails ? `\n${fails} FAILED` : '\nall uth checks passed');
if (fails) process.exit(1);
