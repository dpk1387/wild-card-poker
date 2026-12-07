// The Charts and Equity tabs read a solved preset: one nine-depth RFI solve and
// one nine-depth 3-bet solve for a whole house-rule setting. Solved: what a 2
// may stand for, what a 3 is worth, and the quads cap. The 3s presets exist only
// with the other two switches at their defaults, so a mixed setting falls back to
// the 3s preset and the tab reports the differences it cannot model.

import type { GameRules, ThreeMode } from '../engine/rules';
import { ATC_BY_RULES, type AtcTable } from './atc';
import { RANGES, THREE_BET, type RangeData } from './ranges';
import { RANGES_ACE, RANGES_ACE_THREE_BET } from './rangesAce';
import { RANGES_3N, RANGES_3N_THREE_BET } from './ranges3Natural';
import { RANGES_3U, RANGES_3U_THREE_BET } from './ranges3Uncounted';
import { RANGES_ACE_CAP, RANGES_ACE_CAP_THREE_BET } from './rangesAceCap';
import { RANGES_KING_CAP, RANGES_KING_CAP_THREE_BET } from './rangesKingCap';
import { RANGES_NATURAL, RANGES_NATURAL_THREE_BET } from './rangesNatural';
import { RANGES_NATURAL_CAP, RANGES_NATURAL_CAP_THREE_BET } from './rangesNaturalCap';

export type ThreeBetTable = Record<string, Record<string, Record<string, number>>>;

export interface Preset {
  /** What the solve assumed, for the note under the title. */
  label: string;
  rfi: RangeData;
  threeBet: ThreeBetTable;
  /** The switches this solve was run with; anything else is a gap. */
  assumes: { two: GameRules['two']; three: ThreeMode; quadsCap: boolean };
}

const BY_KEY: Record<string, Preset> = {
  'king|off|wild': {
    label: 'the default rules',
    rfi: RANGES,
    threeBet: THREE_BET as ThreeBetTable,
    assumes: { two: 'king', three: 'wild', quadsCap: false },
  },
  'ace|off|wild': {
    label: '2s can be aces',
    rfi: RANGES_ACE,
    threeBet: RANGES_ACE_THREE_BET,
    assumes: { two: 'ace', three: 'wild', quadsCap: false },
  },
  'ace|on|wild': {
    label: '2s can be aces and the quads cap on',
    rfi: RANGES_ACE_CAP,
    threeBet: RANGES_ACE_CAP_THREE_BET,
    assumes: { two: 'ace', three: 'wild', quadsCap: true },
  },
  'king|on|wild': {
    label: 'the quads cap on',
    rfi: RANGES_KING_CAP,
    threeBet: RANGES_KING_CAP_THREE_BET,
    assumes: { two: 'king', three: 'wild', quadsCap: true },
  },
  'natural|off|wild': {
    label: '2s natural',
    rfi: RANGES_NATURAL,
    threeBet: RANGES_NATURAL_THREE_BET,
    assumes: { two: 'natural', three: 'wild', quadsCap: false },
  },
  'natural|on|wild': {
    label: '2s natural and the quads cap on',
    rfi: RANGES_NATURAL_CAP,
    threeBet: RANGES_NATURAL_CAP_THREE_BET,
    assumes: { two: 'natural', three: 'wild', quadsCap: true },
  },
  'king|off|uncounted': {
    label: 'wild 3s that stop counting as wild',
    rfi: RANGES_3U,
    threeBet: RANGES_3U_THREE_BET,
    assumes: { two: 'king', three: 'uncounted', quadsCap: false },
  },
  'king|off|natural': {
    label: '3s natural',
    rfi: RANGES_3N,
    threeBet: RANGES_3N_THREE_BET,
    assumes: { two: 'king', three: 'natural', quadsCap: false },
  },
};

export const presetKey = (rules: GameRules) =>
  `${rules.two}|${rules.quadsCap ? 'on' : 'off'}|${rules.three}`;

/** The solve that answers this setting, and which of its switches it could not. */
export function presetFor(rules: GameRules): Preset {
  const exact = BY_KEY[presetKey(rules)];
  if (exact) return exact;
  if (rules.three !== 'wild') return BY_KEY[`king|off|${rules.three}`];
  return BY_KEY[`${rules.two}|${rules.quadsCap ? 'on' : 'off'}|wild`] ?? BY_KEY['king|off|wild'];
}

export function atcFor(rules: GameRules): AtcTable {
  const key = presetKey(rules);
  if (ATC_BY_RULES[key]) return ATC_BY_RULES[key];
  if (rules.three !== 'wild' && ATC_BY_RULES[`king|off|${rules.three}`]) {
    return ATC_BY_RULES[`king|off|${rules.three}`];
  }
  return ATC_BY_RULES[`${rules.two}|${rules.quadsCap ? 'on' : 'off'}|wild`] ?? ATC_BY_RULES['king|off|wild'];
}

const TWO_LABEL: Record<string, string> = {
  king: '2s not aces',
  ace: '2s can be aces',
  natural: '2s natural',
};
const THREE_LABEL: Record<string, string> = {
  wild: '3s wild',
  uncounted: 'wild 3s that stop counting',
  natural: '3s natural',
};

/** The switches the current settings change that this preset was not solved with. */
export function presetGaps(rules: GameRules, preset: Preset): string[] {
  const out: string[] = [];
  if (rules.two !== preset.assumes.two) out.push(TWO_LABEL[rules.two] ?? rules.two);
  if (rules.three !== preset.assumes.three) out.push(THREE_LABEL[rules.three] ?? rules.three);
  if (rules.quadsCap !== preset.assumes.quadsCap) out.push('the quads cap');
  return out;
}
