// The 169 starting-hand classes as the charts and the equity grid lay them out:
// a 13x13 square, aces first, pairs on the diagonal, suited above it.

export const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
export const SEATS = ['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN'] as const;

export function handName(i: number, j: number): string {
  if (i === j) return RANKS[i] + RANKS[j];
  return j > i ? `${RANKS[i]}${RANKS[j]}s` : `${RANKS[j]}${RANKS[i]}o`;
}

/** How many of the 1,326 combos a class holds. */
export function combosOf(name: string): number {
  if (name.length === 2) return 6;
  return name.endsWith('s') ? 4 : 12;
}

/** A share of 1 printed as a percent: one decimal, but no terminating ".0". */
export const pctOf = (frac: number) => `${+((100 * frac).toFixed(1))}%`;
