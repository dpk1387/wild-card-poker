// Wild Card Three Card Poker: Ante (fold or play 1x), an optional Pair Plus
// side bet, and a dealer who must qualify with a natural pair or better.
//
// User's rule: Pair Plus needs a natural pair; the dealer qualifies with a
// natural pair or better, where a natural or wild flush, straight, trips or
// straight flush all qualify.

import { Card, FULL_DECK, shuffle } from './cards';
import { FLUSH, PAIR, STRAIGHT_FLUSH, TRIPS } from './evaluate';
import {
  CASINO_MAX_BET,
  CASINO_MIN_BET,
  CASINO_SIDE_MAX,
  compareSmall,
  evalSmall,
  isNaturalPair,
  naturalPairOrBetter,
  parseChip,
  PayRow,
  payForCat,
  SmallHand,
} from './casino';

/**
 * Pair Plus, set for the wild deck: a natural pair pays 1 to 1 (a pair that
 * needs a wild card does not pay); a flush 2 to 1; three of a kind 2 to 1;
 * a straight flush 4 to 1. Straights come up about once in five hands with
 * these wilds, so they do not pay here.
 */
export const TCP_PAIR_PLUS_PAY: PayRow[] = [
  { cat: FLUSH, pay: 2 },
  { cat: TRIPS, pay: 2 },
  { cat: STRAIGHT_FLUSH, pay: 4 },
];

export const TCP_PAIR_PLUS_NATURAL = 1;

/** Pair Plus multiplier for a three-card hand (0 when it does not pay). */
export function pairPlusMultiplier(h: SmallHand): number {
  if (h.cat === PAIR) return isNaturalPair(h) ? TCP_PAIR_PLUS_NATURAL : 0;
  if (!naturalPairOrBetter(h, 3)) return 0;
  return payForCat(TCP_PAIR_PLUS_PAY, h.cat);
}

export interface ThreeCardBet {
  ante: number;
  pairPlus: number;
  error: string | null;
}

/** Reads the typed Ante and Pair Plus fields; either may be left empty for off, but not both. */
export function readThreeCardBet(anteText: string, pairPlusText: string, bankroll: number): ThreeCardBet {
  const ante = parseChip(anteText, 'Ante', CASINO_MIN_BET, CASINO_MAX_BET, true);
  const pairPlus = parseChip(pairPlusText, 'Pair Plus', CASINO_MIN_BET, CASINO_SIDE_MAX, true);
  if (ante.error) return { ante: 0, pairPlus: 0, error: ante.error };
  if (pairPlus.error) return { ante: 0, pairPlus: 0, error: pairPlus.error };
  if (ante.value === 0 && pairPlus.value === 0) return { ante: 0, pairPlus: 0, error: 'Enter an Ante, a Pair Plus bet, or both.' };
  if (ante.value + pairPlus.value > bankroll) return { ante: 0, pairPlus: 0, error: 'Ante and Pair Plus come to more than your bankroll.' };
  return { ante: ante.value, pairPlus: pairPlus.value, error: null };
}

export interface ThreeCardResult {
  folded: boolean;
  playerHand: SmallHand;
  dealerHand: SmallHand;
  dealerQualified: boolean;
  /** Comparison of the hands; 'tie' includes equal hands that differ only in wilds. */
  outcome: 'player' | 'dealer' | 'tie';
  /** Net result of each bet in chips. */
  ante: number;
  play: number;
  pairPlus: number;
  pairPlusPay: number;
  net: number;
}

export interface ThreeCardState {
  phase: 'decide' | 'done';
  player: Card[];
  dealer: Card[];
  ante: number;
  pairPlus: number;
  /** The Play wager; 0 until the player plays. */
  play: number;
  result?: ThreeCardResult;
}

export type ThreeCardAction = { type: 'play' } | { type: 'fold' };

export function deal(rand: () => number, opts: { ante?: number; pairPlus?: number } = {}): ThreeCardState {
  const cards = shuffle([...FULL_DECK], rand);
  const st: ThreeCardState = {
    phase: 'decide',
    player: cards.slice(0, 3),
    dealer: cards.slice(3, 6),
    ante: opts.ante ?? 0,
    pairPlus: opts.pairPlus ?? 0,
    play: 0,
  };
  // With no Ante there is nothing to decide: the Pair Plus bet is settled at once.
  if (st.ante === 0) return { ...st, phase: 'done', result: settle(st, false) };
  return st;
}

export function act(s: ThreeCardState, a: ThreeCardAction): ThreeCardState {
  if (s.phase === 'done') return s;
  if (a.type === 'play') {
    const next: ThreeCardState = { ...s, phase: 'done', play: s.ante };
    next.result = settle(next, false);
    return next;
  }
  const next: ThreeCardState = { ...s, phase: 'done' };
  next.result = settle(next, true);
  return next;
}

function settle(s: ThreeCardState, folded: boolean): ThreeCardResult {
  const playerHand = evalSmall(s.player, 3);
  const dealerHand = evalSmall(s.dealer, 3);
  const cmp = compareSmall(playerHand, dealerHand);
  const outcome = cmp > 0 ? 'player' : cmp < 0 ? 'dealer' : 'tie';
  const dealerQualified = naturalPairOrBetter(dealerHand, 3);
  const pairPlusPay = pairPlusMultiplier(playerHand);

  let ante = folded ? -s.ante : 0;
  let play = 0;
  if (!folded) {
    if (!dealerQualified) {
      // Dealer does not qualify: the Ante is paid even money and the Play bet pushes.
      ante = s.ante;
    } else if (outcome === 'player') {
      ante = s.ante;
      play = s.play;
    } else if (outcome === 'dealer') {
      ante = -s.ante;
      play = -s.play;
    }
  }
  // The Pair Plus bet rides on the player's three cards alone, folded or not.
  const pairPlus = s.pairPlus === 0 ? 0 : pairPlusPay > 0 ? s.pairPlus * pairPlusPay : -s.pairPlus;

  return {
    folded,
    playerHand,
    dealerHand,
    dealerQualified,
    outcome,
    ante,
    play,
    pairPlus,
    pairPlusPay,
    net: ante + play + pairPlus,
  };
}
