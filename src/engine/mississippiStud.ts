// Wild Card Mississippi Stud: an Ante, then three betting rounds as the three
// community cards are turned one at a time. Each round the player folds or
// bets 1x, 2x or 3x the Ante. All bets are paid together on the final
// two-card-plus-three-community hand.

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
import { CASINO_MAX_BET, CASINO_MIN_BET, CASINO_RULES, parseChip, PayRow, payForCat } from './casino';

/**
 * Mississippi Stud paytable in net units of the bet, set for the wild deck:
 * two pair, three of a kind, straight, flush and full house pay 1 to 1;
 * four of a kind 2; straight flush 10; royal 25. With these wilds a pair is
 * the commonest made hand and two pair or better is more than two hands in
 * five, so no pair pays or pushes.
 */
export const MS_PAY: PayRow[] = [
  { cat: TWO_PAIR, pay: 1 },
  { cat: TRIPS, pay: 1 },
  { cat: STRAIGHT, pay: 1 },
  { cat: FLUSH, pay: 1 },
  { cat: FULL_HOUSE, pay: 1 },
  { cat: QUADS, pay: 2 },
  { cat: STRAIGHT_FLUSH, pay: 10 },
  { cat: ROYAL, pay: 25 },
];

/** Net result of one unit wagered: win multiplier (>0), 0 for a push, -1 for a loss. */
export function msMultiplier(h: HandView): number {
  if (h.cat === HIGH || h.cat === PAIR) return -1;
  return payForCat(MS_PAY, h.cat);
}

export interface MsBet {
  ante: number;
  error: string | null;
}

export function readMsBet(anteText: string, bankroll: number): MsBet {
  const ante = parseChip(anteText, 'Ante', CASINO_MIN_BET, CASINO_MAX_BET);
  if (ante.error) return { ante: 0, error: ante.error };
  if (ante.value > bankroll) return { ante: 0, error: 'The Ante is more than your bankroll.' };
  return { ante: ante.value, error: null };
}

export type MsPhase = 'third' | 'fourth' | 'fifth' | 'done';

export interface MsResult {
  folded: boolean;
  hand: HandView;
  /** Net multiplier per unit wagered (see msMultiplier). */
  pay: number;
  ante: number;
  /** Each raise bet made, in chips. */
  raises: number[];
  /** Ante plus all raises. */
  wagered: number;
  /** Net result of the Ante and of each raise in chips. */
  net: number;
}

export interface MsState {
  phase: MsPhase;
  hole: Card[];
  /** Community cards turned so far: 0, 1, 2, or all 3 when done. */
  board: Card[];
  deck: Card[];
  ante: number;
  /** Raise multipliers made so far (each 1, 2 or 3). */
  bets: number[];
  result?: MsResult;
}

export type MsAction = { type: 'fold' } | { type: 'bet'; mult: 1 | 2 | 3 };

export function deal(rand: () => number, opts: { ante?: number } = {}): MsState {
  const cards = shuffle([...FULL_DECK], rand);
  return { phase: 'third', hole: cards.slice(0, 2), board: [], deck: cards.slice(2, 5), ante: opts.ante ?? 0, bets: [] };
}

export function act(s: MsState, a: MsAction): MsState {
  if (s.phase === 'done') return s;
  if (a.type === 'fold') {
    const next: MsState = { ...s, phase: 'done' };
    next.result = settle(next, true);
    return next;
  }
  const board = [...s.board, s.deck[0]];
  const deck = s.deck.slice(1);
  const bets = [...s.bets, a.mult];
  const phase: MsPhase = s.phase === 'third' ? 'fourth' : s.phase === 'fourth' ? 'fifth' : 'done';
  const next: MsState = { ...s, phase, board, deck, bets };
  if (phase === 'done') next.result = settle(next, false);
  return next;
}

function settle(s: MsState, folded: boolean): MsResult {
  const hand = bestHand([...s.hole, ...s.board], 5, 0b11111, false, 3, 2, CASINO_RULES)!;
  const pay = msMultiplier(hand);
  const raises = s.bets.map((m) => m * s.ante);
  const wagered = s.ante + raises.reduce((x, y) => x + y, 0);
  const net = folded ? -wagered : wagered * pay;
  return { folded, hand, pay, ante: s.ante, raises, wagered, net };
}
