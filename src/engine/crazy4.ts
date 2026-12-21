// Wild Card Crazy 4 Poker: five cards each; the best four count. Equal Ante
// and Super Bonus bets, an optional Play bet (1x to 3x the Ante, or 1x only
// without a pair of aces or better), an optional Aces Up side bet paid on
// your five cards alone, and a dealer who qualifies with king high or better.
//
// User's rule: the wild 2s to 5s play under the rulebook, which makes trips
// and quads common; the Super Bonus paytable is set for that deck.

import { Card, FULL_DECK, shuffle } from './cards';
import {
  bestHand,
  FLUSH,
  FULL_HOUSE,
  HandView,
  HIGH,
  PAIR,
  QUADS,
  ROYAL,
  STRAIGHT,
  STRAIGHT_FLUSH,
  TRIPS,
  TWO_PAIR,
} from './evaluate';
import {
  best4of5,
  CASINO_MAX_BET,
  CASINO_MIN_BET,
  CASINO_RULES,
  CASINO_SIDE_MAX,
  compareSmall,
  money,
  pairRankOf,
  parseChip,
  PayRow,
  payForCat,
  SmallHand,
  smallCatRank,
  topRankOf,
} from './casino';

/**
 * Super Bonus paytable (net, to one), set for the wild deck. Wilds make three
 * of a kind about a third of all five-card hands, so only four of a kind
 * (1 to 1) and straight flushes (10 to 1) pay.
 */
export const C4_SUPER_PAY: PayRow[] = [
  { cat: QUADS, pay: 1 },
  { cat: STRAIGHT_FLUSH, pay: 10 },
];

/**
 * Whether the four-card hand qualifies for a Super Bonus payoff. Four of a
 * kind and straight flush only: in a four-card hand a straight flush ranks
 * below four of a kind, so it is named explicitly rather than compared by rank.
 */
export function superQualifies(h: SmallHand): boolean {
  return h.cat === QUADS || h.cat === STRAIGHT_FLUSH;
}

/** Net multiplier of the Super Bonus bet; 0 when the hand does not qualify. */
export function superMultiplier(h: SmallHand): number {
  return superQualifies(h) ? payForCat(C4_SUPER_PAY, h.cat) : 0;
}

/** A four-card hand of a pair of aces or better may bet Play up to 3x the Ante. */
export function c4Eligible(h: SmallHand): boolean {
  return smallCatRank(h.cat, 4) > smallCatRank(PAIR, 4) || (h.cat === PAIR && pairRankOf(h) === 14);
}

/** The most the player may bet on Play: 3x the Ante with a pair of aces or better, otherwise 1x. */
export function c4MaxMult(player5: Card[]): 1 | 3 {
  return c4Eligible(best4of5(player5).hand) ? 3 : 1;
}

/**
 * Aces Up, the side bet (the renamed Queens Up), set for the wild deck: paid
 * on your five cards alone, whether or not you beat the dealer. It is a
 * natural pair of aces or better. Two pair, three of a kind, straight and
 * full house pay 2 to 1; flush 4 to 1; four of a kind 8 to 1; straight flush
 * 40 to 1; royal flush 100 to 1.
 */
export const C4_ACES_UP_PAY: PayRow[] = [
  { cat: ROYAL, pay: 100 },
  { cat: STRAIGHT_FLUSH, pay: 40 },
  { cat: QUADS, pay: 8 },
  { cat: FLUSH, pay: 4 },
  { cat: TWO_PAIR, pay: 2 },
  { cat: TRIPS, pay: 2 },
  { cat: STRAIGHT, pay: 2 },
  { cat: FULL_HOUSE, pay: 2 },
];

export const C4_ACES_UP_NATURAL = 1;

/** Aces Up multiplier for your five cards (0 when they do not pay). */
export function acesUpMultiplier(h: HandView): number {
  if (h.cat === PAIR) return h.wilds === 0 && pairRankOf(h) === 14 ? C4_ACES_UP_NATURAL : 0;
  return payForCat(C4_ACES_UP_PAY, h.cat);
}

/** Your five cards, paid by the Aces Up side bet. */
export function fiveCardHand(cards: Card[]): HandView {
  return bestHand(cards, 5, 0b11111, false, 3, 2, CASINO_RULES)!;
}

/** The smallest and largest Play bet the hand allows: 1x the Ante, up to 3x with a pair of aces or better. */
export function c4PlayRange(player5: Card[], ante: number): { min: number; max: number } {
  return { min: ante, max: ante * c4MaxMult(player5) };
}

export interface Crazy4Bet {
  ante: number;
  side: number;
  error: string | null;
}

/**
 * Reads the typed Ante and Aces Up bet: Ante and Super Bonus are equal, so
 * the bankroll must cover twice the Ante plus the side bet. Aces Up may be
 * left empty for off.
 */
export function readCrazy4Bet(anteText: string, sideText: string, bankroll: number): Crazy4Bet {
  const bad = { ante: 0, side: 0 };
  const ante = parseChip(anteText, 'Ante', CASINO_MIN_BET, CASINO_MAX_BET);
  const side = parseChip(sideText, 'Aces Up', CASINO_MIN_BET, CASINO_SIDE_MAX, true);
  if (ante.error) return { ...bad, error: ante.error };
  if (side.error) return { ...bad, error: side.error };
  const total = 2 * ante.value + side.value;
  if (total > bankroll)
    return {
      ...bad,
      error: `Ante and Super Bonus of ${money(ante.value)} each${side.value > 0 ? ` and Aces Up of ${money(side.value)}` : ''} come to ${money(total)}, more than your bankroll.`,
    };
  return { ante: ante.value, side: side.value, error: null };
}

export interface Crazy4Result {
  folded: boolean;
  playerHand: SmallHand;
  dealerHand: SmallHand;
  /** The index of the card left out of the five, for each side. */
  playerDiscard: number;
  dealerDiscard: number;
  dealerQualified: boolean;
  outcome: 'player' | 'dealer' | 'tie';
  /** Net result of each bet in chips. */
  ante: number;
  play: number;
  superBonus: number;
  /** Super Bonus multiplier paid, 0 when the hand did not qualify. */
  superPay: number;
  /** Aces Up: net result, multiplier paid and the five cards it was paid on. */
  side: number;
  sidePay: number;
  sideHand: HandView;
  net: number;
}

export interface Crazy4State {
  phase: 'decide' | 'done';
  player: Card[];
  dealer: Card[];
  ante: number;
  /** The Aces Up side bet stake; 0 when not bet. */
  side: number;
  play: number;
  result?: Crazy4Result;
}

export type Crazy4Action = { type: 'fold' } | { type: 'play'; amount: number };

export function deal(rand: () => number, opts: { ante?: number; side?: number } = {}): Crazy4State {
  const cards = shuffle([...FULL_DECK], rand);
  return {
    phase: 'decide',
    player: cards.slice(0, 5),
    dealer: cards.slice(5, 10),
    ante: opts.ante ?? 0,
    side: opts.side ?? 0,
    play: 0,
  };
}

/**
 * A Play bet is any whole amount from 1x to 3x the Ante when the hand allows
 * 3x, and exactly 1x otherwise. Anything else is ignored.
 */
export function act(s: Crazy4State, a: Crazy4Action): Crazy4State {
  if (s.phase === 'done') return s;
  if (a.type === 'play') {
    const { min, max } = c4PlayRange(s.player, s.ante);
    if (!Number.isInteger(a.amount) || a.amount < min || a.amount > max) return s;
    const next: Crazy4State = { ...s, phase: 'done', play: a.amount };
    next.result = settle(next, false);
    return next;
  }
  const next: Crazy4State = { ...s, phase: 'done' };
  next.result = settle(next, true);
  return next;
}

function settle(s: Crazy4State, folded: boolean): Crazy4Result {
  const p = best4of5(s.player);
  const d = best4of5(s.dealer);
  const cmp = compareSmall(p.hand, d.hand);
  const playerHand = p.hand;
  const dealerHand = d.hand;
  // The dealer qualifies with king high or better.
  const dealerQualified = smallCatRank(dealerHand.cat, 4) > smallCatRank(HIGH, 4) || topRankOf(dealerHand) >= 13;
  const outcome = cmp > 0 ? 'player' : cmp < 0 ? 'dealer' : 'tie';
  const superPay = superMultiplier(playerHand);
  // Aces Up rides on your five cards alone, folded or not.
  const sideHand = fiveCardHand(s.player);
  const sidePay = acesUpMultiplier(sideHand);
  const side = s.side === 0 ? 0 : sidePay > 0 ? s.side * sidePay : -s.side;

  let ante = 0;
  let play = 0;
  let superBonus = 0;
  if (folded) {
    // Folding forfeits the Ante and the Super Bonus.
    ante = -s.ante;
    superBonus = -s.ante;
  } else {
    if (!dealerQualified) {
      // Dealer does not qualify: the Ante pushes and the Play bet wins.
      ante = 0;
      play = s.play;
      superBonus = superPay > 0 ? s.ante * superPay : 0;
    } else {
      if (outcome === 'player') {
        ante = s.ante;
        play = s.play;
      } else if (outcome === 'dealer') {
        ante = -s.ante;
        play = -s.play;
      }
      // The Super Bonus pays on a qualifying hand whatever the dealer holds; otherwise it
      // pushes unless the player loses a qualified dealer's hand.
      superBonus = superPay > 0 ? s.ante * superPay : outcome === 'dealer' ? -s.ante : 0;
    }
  }
  return {
    folded,
    playerHand,
    dealerHand,
    playerDiscard: p.discard,
    dealerDiscard: d.discard,
    dealerQualified,
    outcome,
    ante,
    play,
    superBonus,
    superPay,
    side,
    sidePay,
    sideHand,
    net: ante + play + superBonus + side,
  };
}
