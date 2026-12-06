// House-rule switches. Each one changes how the evaluator reads wild cards,
// so every screen that ranks a hand has to be handed the current set.

export interface GameRules {
  /** A wild 2 may stand for an ace (and so make four or five aces). */
  twoAsAce: boolean;
  /** A 4 may stand for an ace even when it completes no straight or flush. */
  fourAsAce: boolean;
  /** Super Hold'em wild cap: one wild, or two wilds of which one may be a bug. */
  superWilds: 1 | 2;
}

export const DEFAULT_RULES: GameRules = { twoAsAce: false, fourAsAce: false, superWilds: 1 };

/** Parse a stored value, falling back to the defaults on anything unexpected. */
export function readRules(raw: string | null): GameRules {
  if (!raw) return { ...DEFAULT_RULES };
  try {
    const o = JSON.parse(raw) as Partial<GameRules>;
    return {
      twoAsAce: o.twoAsAce === true,
      fourAsAce: o.fourAsAce === true,
      superWilds: o.superWilds === 2 ? 2 : 1,
    };
  } catch {
    return { ...DEFAULT_RULES };
  }
}

/** Short identity for a rule set, for cache keys and effect dependencies. */
export const ruleKey = (r: GameRules): string => `${r.twoAsAce ? 2 : 0}${r.fourAsAce ? 4 : 0}-${r.superWilds}`;
