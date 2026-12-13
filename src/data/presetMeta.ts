import { DEFAULT_RULES, type FourMode, type GameRules, type ThreeMode, type TwoMode } from '../engine/rules';

// Every combination of the switches the solver models is solved on its own:
// what a 2 may stand for, what a 3, 4 or 5 is worth, and the quads cap.
// Three ways for each wild rank and two for the cap make 108 presets.
// A 5s solve is named with a trailing `_5nat`; the other keys keep the name
// they had before the 5s dimension existed.

export const TWOS: TwoMode[] = ['king', 'ace', 'natural'];
export const THREES: ThreeMode[] = ['wild', 'uncounted', 'natural'];
export const FOURS: FourMode[] = ['four', 'ace', 'natural'];
export const FIVES: Fives[] = ['wild', 'natural'];
export const CAPS = [false, true];

export type Fives = 'wild' | 'natural';

function baseKey(two: string, three: string, four: string, cap: boolean): string {
  return `${two}_${three}_${four}_${cap ? 'cap' : 'flat'}`;
}

/** File name of the solved preset for these rules. */
export function presetKey(rules: GameRules): string {
  const base = baseKey(rules.two, rules.three, rules.four, rules.quadsCap);
  return (rules.five as Fives) === 'natural' ? `${base}_5nat` : base;
}

export const ALL_KEYS: string[] = TWOS.flatMap((two) =>
  THREES.flatMap((three) =>
    FOURS.flatMap((four) =>
      CAPS.flatMap((cap) =>
        FIVES.map((five) => (five === 'natural' ? `${baseKey(two, three, four, cap)}_5nat` : baseKey(two, three, four, cap))),
      ),
    ),
  ),
);

const TWO_LABEL: Record<TwoMode, string | null> = { king: null, ace: '2s can be aces', natural: '2s natural' };
const THREE_LABEL: Record<ThreeMode, string | null> = {
  wild: null,
  uncounted: 'wild 3s that stop counting',
  natural: '3s natural',
};
const FOUR_LABEL: Record<FourMode, string | null> = { four: null, ace: '4s can be aces', natural: '4s natural' };
const FIVE_LABEL: Record<Fives, string | null> = { wild: null, natural: '5s natural' };

/** What the solve for these rules was run with, for the note under the title. */
export function presetLabel(rules: GameRules): string {
  const parts = [TWO_LABEL[rules.two], THREE_LABEL[rules.three], FOUR_LABEL[rules.four], FIVE_LABEL[rules.five as Fives]].filter(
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
  'king_wild_four_flat_5nat',
  'king_wild_four_cap_5nat',
  'king_wild_ace_flat_5nat',
  'king_wild_ace_cap',
  'king_wild_ace_cap_5nat',
  'king_wild_natural_flat_5nat',
  'king_wild_natural_cap',
  'king_wild_natural_cap_5nat',
  'king_uncounted_four_flat_5nat',
  'king_uncounted_four_cap',
  'king_uncounted_four_cap_5nat',
  'king_uncounted_ace_flat',
  'king_uncounted_ace_flat_5nat',
  'king_uncounted_ace_cap',
  'king_uncounted_ace_cap_5nat',
  'king_uncounted_natural_flat',
  'king_uncounted_natural_flat_5nat',
  'king_uncounted_natural_cap',
  'king_uncounted_natural_cap_5nat',
];

export const SOLVED_KEYS: string[] = ALL_KEYS.filter((k) => SOLVED.includes(k));

function rulesOfKey(key: string): GameRules {
  const [two, three, four, cap, five] = key.split('_');
  return {
    ...DEFAULT_RULES,
    two: two as TwoMode,
    three: three as ThreeMode,
    four: four as FourMode,
    five: (five === '5nat' ? 'natural' : 'wild') as GameRules['five'],
    quadsCap: cap === 'cap',
  };
}

export function labelForKey(key: string): string {
  return presetLabel(rulesOfKey(key));
}

// The 2s rule moves hands the most, then the 3, 4 and 5, then the cap.
const WEIGHT = [3, 2, 2, 2, 1];

/** House rule 3.5 has one solve, taken with every other switch at its default. */
export function sixStandard(rules: GameRules): boolean {
  return (
    rules.six === 'broadway' &&
    rules.two === 'king' &&
    rules.three === 'wild' &&
    rules.four === 'four' &&
    rules.five === 'wild' &&
    rules.quadsCap &&
    // The special datasets were solved when five of a kind was allowed.
    rules.fiveKind === 'allowed'
  );
}

/**
 * Games with a single wild rank (or none at all). Each was solved on its own
 * at nine stack depths, so these rules read a dataset of their own instead of
 * the nearest one from the 108-preset grid.
 */
const SPECIALS: { key: string; name: string; solved: boolean; rules: Omit<GameRules, 'quadsCap' | 'superWilds' | 'fiveKind'> }[] = [
  {
    key: 'allnat',
    solved: true,
    name: 'every wild rank natural',
    rules: { two: 'natural', three: 'natural', four: 'natural', five: 'natural', six: 'natural' },
  },
  {
    key: 'twoonly',
    solved: true,
    name: '2s the only wild',
    rules: { two: 'king', three: 'natural', four: 'natural', five: 'natural', six: 'natural' },
  },
  {
    key: 'threeonly',
    solved: true,
    name: '3s the only wild',
    rules: { two: 'natural', three: 'wild', four: 'natural', five: 'natural', six: 'natural' },
  },
  {
    key: 'fouroonly',
    solved: true,
    name: '4s the only wild',
    rules: { two: 'natural', three: 'natural', four: 'four', five: 'natural', six: 'natural' },
  },
  {
    key: 'fiveonly',
    solved: true,
    name: '5s the only wild',
    rules: { two: 'natural', three: 'natural', four: 'natural', five: 'wild', six: 'natural' },
  },
  {
    key: 'sixonly',
    solved: true,
    name: '6s the only wild',
    rules: { two: 'natural', three: 'natural', four: 'natural', five: 'natural', six: 'broadway' },
  },
];

/** The solved dataset these rules should read, with its label. */
export function resolveDataset(rules: GameRules): { key: string; exact: boolean; name: string } {
  const special = SPECIALS.find(
    (s) =>
      s.solved &&
      s.rules.two === rules.two &&
      s.rules.three === rules.three &&
      s.rules.four === rules.four &&
      s.rules.five === rules.five &&
      s.rules.six === rules.six &&
      rules.quadsCap &&
      // The special datasets were solved when five of a kind was allowed.
      rules.fiveKind === 'allowed',
  );
  if (special) return { key: special.key, exact: true, name: special.name };
  if (sixStandard(rules)) return { key: 'six', exact: true, name: '6s Broadway wild' };
  const r = resolvePreset(rules);
  return { ...r, name: labelForKey(r.key) };
}

/** The solved preset closest to these rules, and whether it matches exactly. */
export function resolvePreset(rules: GameRules): { key: string; exact: boolean } {
  const key = presetKey(rules);
  if (SOLVED_KEYS.includes(key)) return { key, exact: true };
  const want = key.endsWith('_5nat') ? key.slice(0, -5).split('_') : key.split('_');
  if (key.endsWith('_5nat')) want.push('5nat');
  let best = SOLVED_KEYS[0];
  let bestCost = Infinity;
  for (const cand of SOLVED_KEYS) {
    const have = cand.endsWith('_5nat') ? cand.slice(0, -5).split('_') : cand.split('_');
    if (cand.endsWith('_5nat')) have.push('5nat');
    let cost = 0;
    for (let i = 0; i < 5; i++) if ((have[i] ?? '') !== (want[i] ?? '')) cost += WEIGHT[i];
    if (cost < bestCost) {
      bestCost = cost;
      best = cand;
    }
  }
  return { key: best, exact: false };
}
