import { readFileSync } from 'node:fs';
import { DEFAULT_RULES, type GameRules } from '../src/engine/rules';
import { resolveDataset } from '../src/data/presetMeta';

type Preset = {
  pot: number;
  size: number;
  depths: number[];
  rfi: { seats: Record<string, Record<string, { pure: Record<string, number[]>; mix: Record<string, number[]> }>> };
  threeBet: Record<string, Record<string, Record<string, number>>>;
  atc: Record<string, number>;
};

let bad = 0;
function check(ok: boolean, label: string) {
  if (!ok) {
    bad++;
    console.log(`FAIL ${label}`);
  } else console.log(`ok ${label}`);
}

// Rules with a solve of their own but no place in the 108-preset grid.
const SOLO: { key: string; name: string; rules: Pick<GameRules, 'two' | 'three' | 'four' | 'five' | 'six'> }[] = [
  { key: 'allnat', name: 'every wild rank natural', rules: { two: 'natural', three: 'natural', four: 'natural', five: 'natural', six: 'natural' } },
  { key: 'twoonly', name: '2s the only wild', rules: { two: 'king', three: 'natural', four: 'natural', five: 'natural', six: 'natural' } },
  { key: 'threeonly', name: '3s the only wild', rules: { two: 'natural', three: 'wild', four: 'natural', five: 'natural', six: 'natural' } },
  { key: 'fouroonly', name: '4s the only wild', rules: { two: 'natural', three: 'natural', four: 'four', five: 'natural', six: 'natural' } },
  { key: 'fiveonly', name: '5s the only wild', rules: { two: 'natural', three: 'natural', four: 'natural', five: 'wild', six: 'natural' } },
];

const SEATS = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const DEPTHS = [250, 200, 175, 150, 125, 100, 75, 50, 25];

for (const s of SOLO) {
  // These datasets were solved when five of a kind was allowed, so they only
  // match exactly under that switch.
  const rules: GameRules = { ...DEFAULT_RULES, ...s.rules, fiveKind: 'allowed' };
  const d = resolveDataset(rules);
  check(d.key === s.key && d.exact && d.name === s.name, `${s.key} reads its own solve`);
  const now = resolveDataset({ ...rules, fiveKind: 'forbidden' });
  check(now.key !== s.key || !now.exact, `${s.key} does not match with five of a kind forbidden`);

  const off = resolveDataset({ ...rules, quadsCap: false });
  check(off.key !== s.key || !off.exact, `${s.key} needs the quads cap to match`);

  const p: Preset = JSON.parse(readFileSync(`public/presets/${s.key}.json`, 'utf8'));
  check(p.depths.length === 9 && DEPTHS.every((x) => p.depths.includes(x)), `${s.key} has all nine depths`);
  check(
    SEATS.every((seat) => DEPTHS.every((x) => Object.keys(p.rfi.seats[seat]?.[x]?.pure ?? {}).length === 169)),
    `${s.key} has 169 RFI hands per seat and depth`,
  );
  check(Object.keys(p.threeBet).length === 9, `${s.key} has 3-bet equities for nine openers`);
  check(Object.keys(p.atc).length === 169, `${s.key} has 169 ATC equities`);
  check(p.size > 0 && p.pot > 0, `${s.key} carries the ante-game pot`);
}

// The standard game and the 6s house rule keep their old datasets.
const std = resolveDataset({ ...DEFAULT_RULES, fiveKind: 'allowed' });
check(std.key === 'king_wild_four_cap' && std.exact, 'the standard rules keep the default preset');
check(DEFAULT_RULES.six === 'natural', '6s are natural by default');

console.log(bad ? `${bad} special failures` : 'special checks passed');
if (bad) process.exit(1);
