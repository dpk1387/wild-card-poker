// Which game is being played. 'nlh' is the core game: two hole cards, up to
// three wilds and two bugs. 'super' is the Super Hold'em adaptation (10.2):
// three hole cards, one, two or all three of them play, one wild and one bug.
// 'plo' is the Omaha adaptation (10.1): four hole cards, exactly two of them
// and exactly three board cards, two wilds and one bug.

import { Card } from './cards';
import { HandView, bestHand, bestPLO, bestSuper } from './evaluate';
import { DEFAULT_RULES, GameRules } from './rules';

export type Variant = 'nlh' | 'super' | 'plo';

export const VARIANTS: Variant[] = ['nlh', 'super', 'plo'];

export const holeCount = (v: Variant): number => (v === 'super' ? 3 : v === 'plo' ? 4 : 2);

export const VARIANT_LABEL: Record<Variant, string> = {
  nlh: "Hold'em",
  super: "Super Hold'em",
  plo: 'Omaha',
};

/** Omaha's caps, rulebook 10.1.3. */
export const PLO_WILD_CAP = 2;
export const PLO_BUG_CAP = 1;

/** Best hand for one seat, from its hole cards and the board it has. */
export function evalHole(
  hole: Card[],
  board: Card[],
  variant: Variant,
  noWild = false,
  rules: GameRules = DEFAULT_RULES,
): HandView | null {
  if (variant === 'super') return bestSuper(hole, board, noWild, rules.superWilds, 1, rules);
  if (variant === 'plo') {
    if (hole.length < 2) return null;
    return bestPLO(hole, board, noWild, PLO_WILD_CAP, PLO_BUG_CAP, rules);
  }
  if (hole.length < 2) return null;
  const cards = [...hole, ...board];
  if (cards.length < 5) return null;
  return bestHand(cards, cards.length, 0b0000011, noWild, 3, 2, rules);
}
