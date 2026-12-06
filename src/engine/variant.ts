// Which game is being played. 'nlh' is the core game: two hole cards, up to
// three wilds and two bugs. 'super' is the Super Hold'em adaptation (10.2):
// three hole cards, one, two or all three of them play, one wild and one bug.

import { Card } from './cards';
import { HandView, bestHand, bestSuper } from './evaluate';

export type Variant = 'nlh' | 'super';

export const VARIANTS: Variant[] = ['nlh', 'super'];

export const holeCount = (v: Variant): number => (v === 'super' ? 3 : 2);

export const VARIANT_LABEL: Record<Variant, string> = {
  nlh: "Hold'em",
  super: "Super Hold'em",
};

/** Best hand for one seat, from its hole cards and the board it has. */
export function evalHole(hole: Card[], board: Card[], variant: Variant, noWild = false): HandView | null {
  if (variant === 'super') return bestSuper(hole, board, noWild);
  if (hole.length < 2) return null;
  const cards = [...hole, ...board];
  if (cards.length < 5) return null;
  return bestHand(cards, cards.length, 0b0000011, noWild);
}
