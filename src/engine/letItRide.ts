// Wild Card Let It Ride: three equal bets (bet 1, bet 2 and the $ bet), three
// hole cards and two community cards dealt one at a time. Before each of the
// first two cards is turned the player may pull the next bet back or let it
// ride: the first decision is on bet 1, the second is on bet 2. The $ bet always rides.
//
// User's rule: pairs pay only when they are natural (no wild card used);
// two pair, trips, straights, flushes, full houses, quads, straight flushes
// and royals pay even when they are made with wild cards.

import { Card, FULL_DECK, shuffle } from './cards';
import {
  FLUSH,
  FULL_HOUSE,
  HandView,
  PAIR,
  QUADS,
  ROYAL,
  STRAIGHT,
  STRAIGHT_FLUSH,
  TRIPS,
  TWO_PAIR,
} from './evaluate';
import { bestHand } from './evaluate';
import { CASINO_MAX_BET, CASINO_MIN_BET, CASINO_RULES, money, pairRankOf, parseChip, PayRow, payForCat } from './casino';

/**
 * Let It Ride paytable (net, to one), set for the wild deck. A natural pair
 * of queens or better pays 1 to 1; two pair 1; three of a kind 1; straight 1;
 * flush 1; full house 1; four of a kind 2; straight flush 10; royal 20.
 * The wilds make three of a kind about as common as a pair, so the paytable
 * is flat until the rare hands.
 */
export const LIR_PAY: PayRow[] = [
  { cat: TWO_PAIR, pay: 1 },
  { cat: TRIPS, pay: 1 },
  { cat: STRAIGHT, pay: 1 },
  { cat: FLUSH, pay: 1 },
  { cat: FULL_HOUSE, pay: 1 },
  { cat: QUADS, pay: 2 },
  { cat: STRAIGHT_FLUSH, pay: 10 },
  { cat: ROYAL, pay: 20 },
];

/** The lowest natural pair that pays (queens or better). */
export const LIR_PAIR_FLOOR = 12;

/** Multiplier on a live bet (0 when the hand does not pay). */
export function lirMultiplier(h: HandView): number {
  if (h.cat === PAIR) {
    // Only a natural pair of queens or better pays; a wild pair never does.
    return h.wilds === 0 && pairRankOf(h) >= LIR_PAIR_FLOOR ? 1 : 0;
  }
  return payForCat(LIR_PAY, h.cat);
}

export interface LirBet {
  bet: number;
  error: string | null;
}

/** Reads the typed bet: each of the three bets is the same amount and the bankroll must cover all three. */
export function readLirBet(betText: string, bankroll: number): LirBet {
  const bet = parseChip(betText, 'Bet', CASINO_MIN_BET, CASINO_MAX_BET);
  if (bet.error) return { bet: 0, error: bet.error };
  if (3 * bet.value > bankroll)
    return { bet: 0, error: `Three bets of ${money(bet.value)} (${money(3 * bet.value)}) come to more than your bankroll.` };
  return { bet: bet.value, error: null };
}

export type LirPhase = 'first' | 'second' | 'done';

export interface LirResult {
  hand: HandView;
  /** Multiplier on each bet that stayed up. */
  pay: number;
  /** How many of the three bets were pulled back (0, 1 or 2). */
  pulled: number;
  /** Bets left on the table. */
  live: number;
  /** Net per live bet in chips: pay × bet when it wins, -bet when it loses. */
  perBet: number;
  /** Net per spot in chips, in table order: bet 1 (pulled first), bet 2 (pulled second), the $ bet (always live). */
  bets: number[];
  net: number;
}

export interface LirState {
  phase: LirPhase;
  player: Card[];
  /** Community cards turned so far: 1 at 'second', 2 when done. */
  board: Card[];
  deck: Card[];
  bet: number;
  pulled: number;
  result?: LirResult;
}

export type LirAction = { type: 'ride' } | { type: 'pull' };

export function deal(rand: () => number, opts: { bet?: number } = {}): LirState {
  const cards = shuffle([...FULL_DECK], rand);
  return { phase: 'first', player: cards.slice(0, 3), board: [], deck: cards.slice(3, 5), bet: opts.bet ?? 0, pulled: 0 };
}

export function act(s: LirState, a: LirAction): LirState {
  if (s.phase === 'done') return s;
  const pulled = s.pulled + (a.type === 'pull' ? 1 : 0);
  const board = [...s.board, s.deck[0]];
  const deck = s.deck.slice(1);
  const next: LirState = { ...s, board, deck, pulled };
  if (s.phase === 'first') {
    next.phase = 'second';
    return next;
  }
  next.phase = 'done';
  next.result = settle(next);
  return next;
}

function settle(s: LirState): LirResult {
  const hand = bestHand([...s.player, ...s.board], 5, 0b11111, false, 3, 2, CASINO_RULES)!;
  const pay = lirMultiplier(hand);
  const live = 3 - s.pulled;
  const perBet = pay > 0 ? s.bet * pay : -s.bet;
  // The first decision pulls bet 1 back, the second decision pulls bet 2; the $ bet always rides.
  const bets = [0, 1, 2].map((i) => (i < s.pulled ? 0 : perBet));
  return { hand, pay, pulled: s.pulled, live, perBet, bets, net: live * perBet };
}
