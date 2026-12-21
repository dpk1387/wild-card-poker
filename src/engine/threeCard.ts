// Wild Card Three Card Poker: Ante (fold or play 1x), optional Pair Plus and
// 6 Card Bonus side bets, and a dealer who must qualify with a natural pair
// or better.
//
// User's rule: Pair Plus needs a natural pair; the dealer qualifies with a
// natural pair or better, where a natural or wild flush, straight, trips or
// straight flush all qualify.

import { Card, FULL_DECK, shuffle } from './cards';
import { bestHand, FLUSH, FULL_HOUSE, HandView, PAIR, QUADS, ROYAL, STRAIGHT, STRAIGHT_FLUSH, TRIPS } from './evaluate';
import {
  CASINO_MAX_BET,
  CASINO_MIN_BET,
  CASINO_RULES,
  CASINO_SIDE_MAX,
  compareSmall,
  evalSmall,
  isNaturalPair,
  naturalPairOrBetter,
  money,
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

/**
 * 6 Card Bonus, set for the wild deck: the player's three cards and the
 * dealer's three are combined and the best five of the six are paid. Three of
 * a kind 3 to 1; straight or full house 2 to 1; flush 4 to 1; four of a kind
 * 10 to 1; straight flush 50 to 1; royal flush 100 to 1. Two pair, a pair or
 * high card does not pay: with these wilds two pair and trips come up far too
 * often to pay at those rates.
 */
export const TCP_SIX_PAY: PayRow[] = [
  { cat: ROYAL, pay: 100 },
  { cat: STRAIGHT_FLUSH, pay: 50 },
  { cat: QUADS, pay: 10 },
  { cat: FLUSH, pay: 4 },
  { cat: TRIPS, pay: 3 },
  { cat: FULL_HOUSE, pay: 2 },
  { cat: STRAIGHT, pay: 2 },
];

/** The best five of the player's three cards plus the dealer's three. */
export function sixCardHand(player: Card[], dealer: Card[]): HandView {
  return bestHand([...player, ...dealer], 5, 0b111111, false, 3, 2, CASINO_RULES)!;
}

/** 6 Card Bonus multiplier for the best five of the six cards (0 when it does not pay). */
export function sixCardMultiplier(h: HandView): number {
  return payForCat(TCP_SIX_PAY, h.cat);
}

export interface ThreeCardBet {
  ante: number;
  pairPlus: number;
  sixCard: number;
  error: string | null;
}

/**
 * Reads the typed Ante, Pair Plus and 6 Card Bonus fields. A side bet may be
 * left empty for off; at least one of the three bets must be made.
 */
export function readThreeCardBet(anteText: string, pairPlusText: string, sixText: string, bankroll: number): ThreeCardBet {
  const bad = { ante: 0, pairPlus: 0, sixCard: 0 };
  const ante = parseChip(anteText, 'Ante', CASINO_MIN_BET, CASINO_MAX_BET, true);
  const pairPlus = parseChip(pairPlusText, 'Pair Plus', CASINO_MIN_BET, CASINO_SIDE_MAX, true);
  const sixCard = parseChip(sixText, '6 Card Bonus', CASINO_MIN_BET, CASINO_SIDE_MAX, true);
  if (ante.error) return { ...bad, error: ante.error };
  if (pairPlus.error) return { ...bad, error: pairPlus.error };
  if (sixCard.error) return { ...bad, error: sixCard.error };
  if (ante.value === 0 && pairPlus.value === 0 && sixCard.value === 0)
    return { ...bad, error: 'Enter an Ante, a Pair Plus bet, a 6 Card Bonus bet, or a combination.' };
  const total = ante.value + pairPlus.value + sixCard.value;
  if (total > bankroll) return { ...bad, error: `Ante, Pair Plus and 6 Card Bonus come to ${money(total)}, more than your bankroll.` };
  return { ante: ante.value, pairPlus: pairPlus.value, sixCard: sixCard.value, error: null };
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
  sixCard: number;
  sixCardPay: number;
  /** Best five of the player's three cards and the dealer's three. */
  sixHand: HandView;
  net: number;
}

export interface ThreeCardState {
  phase: 'decide' | 'done';
  player: Card[];
  dealer: Card[];
  ante: number;
  pairPlus: number;
  sixCard: number;
  /** The Play wager; 0 until the player plays. */
  play: number;
  result?: ThreeCardResult;
}

export type ThreeCardAction = { type: 'play' } | { type: 'fold' };

export function deal(rand: () => number, opts: { ante?: number; pairPlus?: number; sixCard?: number } = {}): ThreeCardState {
  const cards = shuffle([...FULL_DECK], rand);
  const st: ThreeCardState = {
    phase: 'decide',
    player: cards.slice(0, 3),
    dealer: cards.slice(3, 6),
    ante: opts.ante ?? 0,
    pairPlus: opts.pairPlus ?? 0,
    sixCard: opts.sixCard ?? 0,
    play: 0,
  };
  // With no Ante there is nothing to decide: the side bets are settled at once.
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
  // The 6 Card Bonus is paid on the best five of your three cards and the dealer's three, folded or not.
  const sixHand = sixCardHand(s.player, s.dealer);
  const sixCardPay = sixCardMultiplier(sixHand);
  const sixCard = s.sixCard === 0 ? 0 : sixCardPay > 0 ? s.sixCard * sixCardPay : -s.sixCard;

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
    sixCard,
    sixCardPay,
    sixHand,
    net: ante + play + pairPlus + sixCard,
  };
}
