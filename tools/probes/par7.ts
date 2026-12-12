import * as fs from 'fs';
import { bestHand } from '../src/engine/evaluate';
import type { GameRules } from '../src/engine/rules';

const a = process.argv.slice(2);
const rules = {
  two: a[0] as GameRules['two'],
  three: a[1] as GameRules['three'],
  four: a[2] as GameRules['four'],
  five: a[3] as GameRules['five'],
  quadsCap: a[4] === 'on',
};
const nums = fs.readFileSync(0, 'utf8').trim().split(/\s+/).map(Number);
const out: string[] = [];
for (let i = 0; i + 7 <= nums.length; i += 7) {
  const h = nums.slice(i, i + 7);
  const v = bestHand(h, 7, 0, false, 3, 2, rules);
  out.push(v ? `${v.cat} ${v.wilds} ${v.tb}` : '-1 0 0');
}
process.stdout.write(out.join('\n') + '\n');
