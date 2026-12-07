// The Charts and Equity tabs read a solved preset: one nine-depth RFI solve and
// one nine-depth 3-bet solve for a whole house-rule setting. Only the two
// switches that move the deck the most are solved (what a 2 may stand for, and
// the quads cap); every other switch is still reported as unsolved.

import type { GameRules } from '../engine/rules';
import { ATC_BY_RULES, type AtcTable } from './atc';
import { RANGES, THREE_BET, type RangeData } from './ranges';
import { RANGES_ACE, RANGES_ACE_THREE_BET } from './rangesAce';
import { RANGES_ACE_CAP, RANGES_ACE_CAP_THREE_BET } from './rangesAceCap';
import { RANGES_KING_CAP, RANGES_KING_CAP_THREE_BET } from './rangesKingCap';
import { RANGES_NATURAL, RANGES_NATURAL_THREE_BET } from './rangesNatural';
import { RANGES_NATURAL_CAP, RANGES_NATURAL_CAP_THREE_BET } from './rangesNaturalCap';

export type ThreeBetTable = Record<string, Record<string, Record<string, number>>>;

export interface Preset {
  /** What the solve assumed, for the note under the title. */
  label: string;
  rfi: RangeData;
  three: ThreeBetTable;
}

const BY_KEY: Record<string, Preset> = {
  'king|off': { label: 'the default rules', rfi: RANGES, three: THREE_BET as ThreeBetTable },
  'ace|off': { label: '2s can be aces', rfi: RANGES_ACE, three: RANGES_ACE_THREE_BET },
  'ace|on': { label: '2s can be aces and the quads cap on', rfi: RANGES_ACE_CAP, three: RANGES_ACE_CAP_THREE_BET },
  'king|on': { label: 'the quads cap on', rfi: RANGES_KING_CAP, three: RANGES_KING_CAP_THREE_BET },
  'natural|off': { label: '2s natural', rfi: RANGES_NATURAL, three: RANGES_NATURAL_THREE_BET },
  'natural|on': {
    label: '2s natural and the quads cap on',
    rfi: RANGES_NATURAL_CAP,
    three: RANGES_NATURAL_CAP_THREE_BET,
  },
};

export const presetKey = (rules: GameRules) => `${rules.two}|${rules.quadsCap ? 'on' : 'off'}`;

export function presetFor(rules: GameRules): Preset {
  return BY_KEY[presetKey(rules)] ?? BY_KEY['king|off'];
}

export function atcFor(rules: GameRules): AtcTable {
  return ATC_BY_RULES[presetKey(rules)] ?? ATC_BY_RULES['king|off'];
}
