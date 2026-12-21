// Wild Card Crazy 4 Poker: five cards each; the best four count. Equal Ante
// and Super Bonus bets, an optional Play bet, and a dealer who qualifies with
// king high or better.
//
// User's rule: the wild 2s to 5s play under the rulebook, which makes trips
// and quads common; the Super Bonus paytable is set for that deck.

import { Card, FULL_DECK, shuffle } from './cards';
import {
  HIGH,
  PAIR,
  QUADS,
  STRAIGHT_FLUSH,
} from './evaluate';
import {
  best4of5,
  CASINO_MAX_BET,
  CASINO_MIN_BET,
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

export interface Crazy4Bet {
  ante: number;
  error: string | null;
}

/** Reads the typed bet: Ante and Super Bonus are equal, so the bankroll must cover twice the amount. */
export function readCrazy4Bet(anteText: string, bankroll: number): Crazy4Bet {
  const ante = parseChip(anteText, 'Bet', CASINO_MIN_BET, CASINO_MAX_BET);
  if (ante.error) return { ante: 0, error: ante.error };
  if (2 * ante.value > bankroll)
    return { ante: 0, error: `Ante and Super Bonus of ${money(ante.value)} each (${money(2 * ante.value)}) come to more than your bankroll.` };
  return { ante: ante.value, error: null };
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
  net: number;
}

export interface Crazy4State {
  phase: 'decide' | 'done';
  player: Card[];
  dealer: Card[];
  ante: number;
  play: number;
  result?: Crazy4Result;
}

export type Crazy4Action = { type: 'fold' } | { type: 'play'; mult: 1 | 3 };

export function deal(rand: () => number, opts: { ante?: number } = {}): Crazy4State {
  const cards = shuffle([...FULL_DECK], rand);
  return { phase: 'decide', player: cards.slice(0, 5), dealer: cards.slice(5, 10), ante: opts.ante ?? 0, play: 0 };
}

/** A Play bet above the allowed multiple is ignored. */
export function act(s: Crazy4State, a: Crazy4Action): Crazy4State {
  if (s.phase === 'done') return s;
  if (a.type === 'play') {
    if (a.mult !== 1 && (a.mult !== 3 || c4MaxMult(s.player) !== 3)) return s;
    const next: Crazy4State = { ...s, phase: 'done', play: s.ante * a.mult };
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
  return { folded, playerHand, dealerHand, playerDiscard: p.discard, dealerDiscard: d.discard, dealerQualified, outcome, ante, play, superBonus, superPay, net: ante + play + superBonus };
}
