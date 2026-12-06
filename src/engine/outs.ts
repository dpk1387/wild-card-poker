// "What can the next card do for me?" Outs are counted against every known
// hand at the table: a card is an out for a seat when that one card, and no
// further card, puts the seat level with or ahead of the current best hand.

import { Card, FULL_DECK } from './cards';
import { HandView, setLadder } from './evaluate';
import { compareHands } from './naming';
import { Variant, evalHole } from './variant';
import { DEFAULT_RULES, GameRules } from './rules';

export interface SeatOuts {
  /** The seat is not already level with or ahead of the best hand. */
  behind: boolean;
  /** Unseen cards that make this seat the only best hand. Filled for a seat
   *  that is behind or level: a level seat's are the cards that take the pot. */
  clean: Card[];
  /** Unseen cards that make this seat tie for best. */
  chop: Card[];
  /** The seat is currently level with the best hand (a chop is live). */
  level: boolean;
  /** Why there are no outs to count, when that is the case. */
  note: string | null;
}

const EMPTY = (note: string): SeatOuts => ({ behind: false, clean: [], chop: [], level: false, note });

/**
 * Outs for every seat, given every hole hand and the board. All hands must be
 * known: outs against unseen random hands are not a fixed set of cards.
 */
export function computeOuts(
  hands: Card[][],
  board: Card[],
  fhOverFlush: boolean,
  variant: Variant = 'nlh',
  rules: GameRules = DEFAULT_RULES,
): SeatOuts[] {
  if (board.length >= 5) return hands.map(() => EMPTY('River dealt — no cards to come'));
  if (board.length < 3) return hands.map(() => EMPTY('Deal the flop to count outs'));

  setLadder(fhOverFlush);
  const seats = hands.length;
  const dead = new Set<Card>();
  for (const h of hands) for (const c of h) dead.add(c);
  for (const c of board) dead.add(c);

  const viewOf = (seat: number, extra: number): HandView | null => {
    const extraBoard = extra >= 0 ? [...board, extra] : board;
    return evalHole(hands[seat], extraBoard, variant, false, rules);
  };

  const nowBest = (): { best: number; level: boolean[] } => {
    let best = -1;
    for (let s = 0; s < seats; s++) {
      const v = viewOf(s, -1);
      if (!v) continue;
      if (best < 0 || compareHands(v, viewOf(best, -1) as HandView) > 0) best = s;
    }
    const level = new Array<boolean>(seats).fill(false);
    if (best >= 0) {
      const bv = viewOf(best, -1) as HandView;
      let tied = 0;
      for (let s = 0; s < seats; s++) {
        const v = viewOf(s, -1);
        level[s] = v !== null && compareHands(v, bv) === 0;
        if (level[s]) tied++;
      }
      // The leader always compares equal to itself; it is only "level" when
      // somebody else shares the hand, otherwise it is simply ahead.
      if (tied < 2) level[best] = false;
    }
    return { best, level };
  };

  const cur = nowBest();
  const out: SeatOuts[] = hands.map((_, s) => ({
    behind: s !== cur.best && !cur.level[s],
    clean: [],
    chop: [],
    level: cur.level[s],
    note: null,
  }));
  if (out.every((o) => !o.behind && !o.level)) return out;

  const views: Array<HandView | null> = new Array(seats).fill(null);
  for (const c of FULL_DECK) {
    if (dead.has(c)) continue;
    let best = -1;
    for (let s = 0; s < seats; s++) {
      const v = viewOf(s, c);
      views[s] = v;
      if (!v) continue;
      if (best < 0 || compareHands(v, views[best] as HandView) > 0) best = s;
    }
    if (best < 0) continue;
    const bv = views[best] as HandView;
    let winners = 0;
    for (let s = 0; s < seats; s++) {
      const v = views[s];
      if (v && compareHands(v, bv) === 0) winners++;
    }
    for (let s = 0; s < seats; s++) {
      if (!out[s].behind && !out[s].level) continue;
      const v = views[s];
      if (!v || compareHands(v, bv) !== 0) continue;
      if (winners === 1) out[s].clean.push(c);
      else out[s].chop.push(c);
    }
  }
  return out;
}
