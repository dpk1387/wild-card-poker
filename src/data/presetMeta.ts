import { DEFAULT_RULES, type FourMode, type GameRules, type ThreeMode, type TwoMode } from '../engine/rules';

// Every combination of the switches the solver models is solved on its own:
// what a 2 may stand for, what a 3 or a 4 is worth, and the quads cap.
// Three ways for each wild rank and two for the cap make 54 presets.
// The 5s switch is not part of the solve; the tabs say so when it changes.

export const TWOS: TwoMode[] = ['king', 'ace', 'natural'];
export const THREES: ThreeMode[] = ['wild', 'uncounted', 'natural'];
export const FOURS: FourMode[] = ['four', 'ace', 'natural'];
export const CAPS = [false, true];

/** File name of the solved preset for these rules. */
export function presetKey(rules: GameRules): string {
  return `${rules.two}_${rules.three}_${rules.four}_${rules.quadsCap ? 'cap' : 'flat'}`;
}

export const ALL_KEYS: string[] = TWOS.flatMap((two) =>
  THREES.flatMap((three) => FOURS.flatMap((four) => CAPS.map((cap) => `${two}_${three}_${four}_${cap ? 'cap' : 'flat'}`))),
);

const TWO_LABEL: Record<TwoMode, string | null> = { king: null, ace: '2s can be aces', natural: '2s natural' };
const THREE_LABEL: Record<ThreeMode, string | null> = {
  wild: null,
  uncounted: 'wild 3s that stop counting',
  natural: '3s natural',
};
const FOUR_LABEL: Record<FourMode, string | null> = { four: null, ace: '4s can be aces', natural: '4s natural' };

/** What the solve for these rules was run with, for the note under the title. */
export function presetLabel(rules: GameRules): string {
  const parts = [TWO_LABEL[rules.two], THREE_LABEL[rules.three], FOUR_LABEL[rules.four]].filter(
    (x): x is string => !!x,
  );
  if (rules.quadsCap) parts.push('the quads cap on');
  if (parts.length === 0) return 'the default rules';
  return parts.join(', ').replace(/, ([^,]*)$/, ' and $1');
}

/** Presets that have a solved dataset on disk. */
export const SOLVED: string[] = [
  'king_wild_four_flat',
  'king_wild_four_cap',
  'ace_wild_four_flat',
  'ace_wild_four_cap',
  'natural_wild_four_flat',
  'natural_wild_four_cap',
  'king_uncounted_four_flat',
  'king_natural_four_flat',
  'king_wild_ace_flat',
  'king_wild_natural_flat',
  'ace_uncounted_four_flat',
  'ace_wild_ace_flat',
  'ace_natural_four_flat',
  'natural_wild_ace_flat',
  'natural_uncounted_four_flat',
];

export const SOLVED_KEYS: string[] = ALL_KEYS.filter((k) => SOLVED.includes(k));

function rulesOfKey(key: string): GameRules {
  const [two, three, four, cap] = key.split('_');
  return {
    ...DEFAULT_RULES,
    two: two as TwoMode,
    three: three as ThreeMode,
    four: four as FourMode,
    quadsCap: cap === 'cap',
  };
}

export function labelForKey(key: string): string {
  return presetLabel(rulesOfKey(key));
}

// The 2s rule moves hands the most, then the 4, then the 3, then the cap.
const WEIGHT = [3, 2, 2, 1];

/** The solved preset closest to these rules, and whether it matches exactly. */
export function resolvePreset(rules: GameRules): { key: string; exact: boolean } {
  const key = presetKey(rules);
  if (SOLVED_KEYS.includes(key)) return { key, exact: true };
  const want = key.split('_');
  let best = SOLVED_KEYS[0];
  let bestCost = Infinity;
  for (const cand of SOLVED_KEYS) {
    const have = cand.split('_');
    let cost = 0;
    for (let i = 0; i < 4; i++) if (have[i] !== want[i]) cost += WEIGHT[i];
    if (cost < bestCost) {
      bestCost = cost;
      best = cand;
    }
  }
  return { key: best, exact: false };
}

/** Switches the preset set does not cover at all (the 5s rule). */
export function unsolved(rules: GameRules): string[] {
  return rules.five !== DEFAULT_RULES.five ? ['5s natural'] : [];
}
