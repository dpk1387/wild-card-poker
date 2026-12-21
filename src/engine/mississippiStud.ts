// Wild Card Mississippi Stud: an Ante, then three betting rounds (3rd, 4th
// and 5th street) as the three community cards are turned one at a time.
// Each round the player folds or bets 1x, 2x or 3x the Ante. All bets are
// paid together on the final two-card-plus-three-community hand. An optional
// 3 Card Bonus is paid on the two hole cards and the 3rd street card.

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
  CASINO_MAX_BET,
  CASINO_MIN_BET,
  CASINO_RULES,
  CASINO_SIDE_MAX,
  evalSmall,
  isNaturalPair,
  money,
  parseChip,
  PayRow,
  payForCat,
  SmallHand,
} from './casino';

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

/**
 * 3 Card Bonus, set for the wild deck: paid on your two hole cards and the
 * 3rd street card. A natural pair pays 1 to 1 (a pair that needs a wild card
 * does not pay); flush and straight 1 to 1; three of a kind 3 to 1; straight
 * flush 8 to 1. With these wilds a straight comes up about one hand in five,
 * so the paytable stays flat at the bottom.
 */
export const MS_THREE_PAY: PayRow[] = [
  { cat: STRAIGHT_FLUSH, pay: 8 },
  { cat: TRIPS, pay: 3 },
  { cat: STRAIGHT, pay: 1 },
  { cat: FLUSH, pay: 1 },
];

export const MS_THREE_PAIR_NATURAL = 1;

/** 3 Card Bonus multiplier for the three-card hand (0 when it does not pay). */
export function msThreeCardMultiplier(h: SmallHand): number {
  if (h.cat === PAIR) return isNaturalPair(h) ? MS_THREE_PAIR_NATURAL : 0;
  return payForCat(MS_THREE_PAY, h.cat);
}

export interface MsBet {
  ante: number;
  bonus: number;
  error: string | null;
}

/** Reads the typed Ante and 3 Card Bonus; the 3 Card Bonus may be left empty for off. */
export function readMsBet(anteText: string, bonusText: string, bankroll: number): MsBet {
  const bad = { ante: 0, bonus: 0 };
  const ante = parseChip(anteText, 'Ante', CASINO_MIN_BET, CASINO_MAX_BET);
  const bonus = parseChip(bonusText, '3 Card Bonus', CASINO_MIN_BET, CASINO_SIDE_MAX, true);
  if (ante.error) return { ...bad, error: ante.error };
  if (bonus.error) return { ...bad, error: bonus.error };
  if (ante.value + bonus.value > bankroll)
    return { ...bad, error: `Ante and 3 Card Bonus come to ${money(ante.value + bonus.value)}, more than your bankroll.` };
  return { ante: ante.value, bonus: bonus.value, error: null };
}

/** The 3 Card Bonus once it is settled on the 3rd street card (or forfeited by folding). */
export interface MsBonus {
  /** Your two hole cards and the 3rd street card; absent when you folded before the 3rd street. */
  hand?: SmallHand;
  /** Multiplier paid, 0 when it lost. */
  pay: number;
  /** Net result of the bonus bet in chips. */
  net: number;
}

const settleBonus = (stake: number, cards?: Card[]): MsBonus | undefined => {
  if (stake === 0) return undefined;
  if (!cards) return { pay: 0, net: -stake };
  const hand = evalSmall(cards, 3);
  const pay = msThreeCardMultiplier(hand);
  return { hand, pay, net: pay > 0 ? stake * pay : -stake };
};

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
  /** The 3 Card Bonus: its stake, multiplier paid, net result and three cards. */
  bonus: number;
  bonusPay: number;
  bonusNet: number;
  bonusHand?: SmallHand;
}

export interface MsState {
  phase: MsPhase;
  hole: Card[];
  /** Community cards turned so far: 0, 1, 2, or all 3 when done. */
  board: Card[];
  deck: Card[];
  ante: number;
  /** The 3 Card Bonus stake; 0 when not bet. */
  bonus: number;
  /** Raise multipliers made so far (each 1, 2 or 3). */
  bets: number[];
  /** The settled 3 Card Bonus; set on the 3rd street card or when you fold. */
  bonusSettled?: MsBonus;
  result?: MsResult;
}

export type MsAction = { type: 'fold' } | { type: 'bet'; mult: 1 | 2 | 3 };

export function deal(rand: () => number, opts: { ante?: number; bonus?: number } = {}): MsState {
  const cards = shuffle([...FULL_DECK], rand);
  return {
    phase: 'third',
    hole: cards.slice(0, 2),
    board: [],
    deck: cards.slice(2, 5),
    ante: opts.ante ?? 0,
    bonus: opts.bonus ?? 0,
    bets: [],
  };
}

export function act(s: MsState, a: MsAction): MsState {
  if (s.phase === 'done') return s;
  if (a.type === 'fold') {
    // Before the 3rd street card is turned the 3 Card Bonus has no cards to pay on: it loses.
    const next: MsState = { ...s, phase: 'done', bonusSettled: s.bonusSettled ?? settleBonus(s.bonus) };
    next.result = settle(next, true);
    return next;
  }
  const board = [...s.board, s.deck[0]];
  const deck = s.deck.slice(1);
  const bets = [...s.bets, a.mult];
  const phase: MsPhase = s.phase === 'third' ? 'fourth' : s.phase === 'fourth' ? 'fifth' : 'done';
  const next: MsState = { ...s, phase, board, deck, bets };
  if (s.phase === 'third') next.bonusSettled = settleBonus(s.bonus, [...s.hole, board[0]]);
  if (phase === 'done') next.result = settle(next, false);
  return next;
}

function settle(s: MsState, folded: boolean): MsResult {
  const hand = bestHand([...s.hole, ...s.board], 5, 0b11111, false, 3, 2, CASINO_RULES)!;
  const pay = msMultiplier(hand);
  const raises = s.bets.map((m) => m * s.ante);
  const wagered = s.ante + raises.reduce((x, y) => x + y, 0);
  const net = folded ? -wagered : wagered * pay;
  return {
    folded,
    hand,
    pay,
    ante: s.ante,
    raises,
    wagered,
    net,
    bonus: s.bonus,
    bonusPay: s.bonusSettled?.pay ?? 0,
    bonusNet: s.bonusSettled?.net ?? 0,
    bonusHand: s.bonusSettled?.hand,
  };
}
