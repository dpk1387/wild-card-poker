// House-rule switches. Each one changes how the evaluator reads wild cards,
// so every screen that ranks a hand has to be handed the current set.
//
// One setting per wild rank. "natural" turns that rank's wildness off, so the
// card is only ever played as printed.

/** 2s: can stand for the ace, stops at the king, or is not wild at all. */
export type TwoMode = 'ace' | 'king' | 'natural';
/**
 * 3s: wild (a suit change counts as a wild), uncounted (a 3 may still change
 * suit but the change does not count towards the three-wild limit), natural.
 */
export type ThreeMode = 'wild' | 'uncounted' | 'natural';
/** 4s: may become an ace at any time, stays a bug that only completes, or natural. */
export type FourMode = 'ace' | 'four' | 'natural';
/** 5s: wild, or not wild at all. */
export type FiveMode = 'wild' | 'natural';
/**
 * 6s: house rule 3.5. A 6 may stand for T, J, Q, K or A (never lower, never a
 * suit change). At most two 6s in one hand may be used that way.
 */
export type SixMode = 'broadway' | 'natural';

export interface GameRules {
  two: TwoMode;
  three: ThreeMode;
  four: FourMode;
  five: FiveMode;
  six: SixMode;
  /** Super Hold'em wild cap: one wild, or two wilds of which one may be a bug. */
  superWilds: 1 | 2;
  /**
   * Rule 9.1: four of a kind may use at most one wild card. Five of a kind is
   * left alone, so the ladder does not move. On by default.
   */
  quadsCap: boolean;
  /**
   * Five of a kind: forbidden (a five-card rank run falls back to quads, or to
   * a straight flush / royal when the hand also makes one) or allowed.
   * Forbidden by default.
   */
  fiveKind: 'forbidden' | 'allowed';
}

export const DEFAULT_RULES: GameRules = {
  two: 'king',
  three: 'wild',
  four: 'four',
  five: 'wild',
  // House rule 3.5 is optional and off unless it is switched on.
  six: 'natural',
  superWilds: 1,
  // Rule 9.1 is in force: four of a kind may use at most one wild card.
  quadsCap: true,
  fiveKind: 'forbidden',
};

const TWO: TwoMode[] = ['ace', 'king', 'natural'];
const THREE: ThreeMode[] = ['wild', 'uncounted', 'natural'];
const FOUR: FourMode[] = ['ace', 'four', 'natural'];
const FIVE: FiveMode[] = ['wild', 'natural'];
const SIX: SixMode[] = ['broadway', 'natural'];

/** Parse a stored value, falling back to the defaults on anything unexpected. */
export function readRules(raw: string | null): GameRules {
  if (!raw) return { ...DEFAULT_RULES };
  try {
    const o = JSON.parse(raw) as Partial<GameRules> & { twoAsAce?: boolean; fourAsAce?: boolean };
    // Older saves stored only the two ace switches.
    const two = TWO.includes(o.two as TwoMode) ? (o.two as TwoMode) : o.twoAsAce === true ? 'ace' : 'king';
    const four = FOUR.includes(o.four as FourMode) ? (o.four as FourMode) : o.fourAsAce === true ? 'ace' : 'four';
    return {
      two,
      three: THREE.includes(o.three as ThreeMode) ? (o.three as ThreeMode) : 'wild',
      four,
      five: FIVE.includes(o.five as FiveMode) ? (o.five as FiveMode) : 'wild',
      six: SIX.includes(o.six as SixMode) ? (o.six as SixMode) : 'natural',
      superWilds: o.superWilds === 2 ? 2 : 1,
      // Saves from before the cap setting existed have no field; the cap is on by default.
      quadsCap: o.quadsCap !== false,
      // Saves from before this setting existed had five of a kind allowed;
      // the chosen default from now on is forbidden.
      fiveKind: o.fiveKind === 'allowed' ? 'allowed' : 'forbidden',
    };
  } catch {
    return { ...DEFAULT_RULES };
  }
}

/** Short identity for a rule set, for cache keys and effect dependencies. */
export const ruleKey = (r: GameRules): string =>
  `${r.two}-${r.three}-${r.four}-${r.five}-${r.six}-${r.superWilds}-${r.quadsCap ? 'quads1' : 'quadsany'}-${r.fiveKind}`;
