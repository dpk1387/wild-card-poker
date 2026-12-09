import { readFileSync } from 'node:fs';
import { SLICES, sliceDoc } from '../src/data/rulesDocs';
import { DEFAULT_RULES, readRules } from '../src/engine/rules';
import { PRESETS } from '../src/data/presets';
import { parseCards } from '../src/engine/cards';
import { bestHand } from '../src/engine/evaluate';
import { nameOfHand } from '../src/engine/naming';

const master = readFileSync('Game Rules.md', 'utf8');
let fail = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'ok' : 'FAIL'} ${what}`);
  if (!ok) fail++;
};

const core = sliceDoc(master, undefined, SLICES.core.to);
const s10 = sliceDoc(master, SLICES.s10.from, SLICES.s10.to);
const s10b = sliceDoc(master, SLICES.s10b.from);

check(core.includes('## 1\\. THE GAME'), 'core starts at section 1');
check(core.includes('## 9\\.'), 'core reaches section 9');
check(!core.includes('10\\. ADAPTATIONS'), 'core stops before section 10');

check(s10.startsWith('### 10.1'), 'section 10.1 starts on its own heading');
check(!s10.includes('### 10.2'), 'section 10.1 stops at 10.2');
const table = master
  .split('\n')
  .filter((l) => l.startsWith('|'))
  .find((l) => s10.includes(l));
check(!!table, 'section 10.1 keeps the rulebook markdown table rows');
check(s10.split('\n').every((l) => master.split('\n').includes(l)), 'section 10.1 is verbatim rulebook text');

check(s10b.startsWith('### 10.2'), 'sections 10.2-10.4 start on 10.2');
check(s10b.includes('### 10.3') && s10b.includes('### 10.4'), 'sections 10.3 and 10.4 are present');
check(s10b.split('\n').every((l) => master.split('\n').includes(l)), 'sections 10.2-10.4 are verbatim rulebook text');

// Section 10 is the container for the two variant documents, so its own
// heading is the only one that lives in the master alone.
const heads = master.split('\n').filter((l) => /^#{2,3}\s/.test(l) && !/^##\s+10\\?\./.test(l));
const all = [core, s10, s10b].join('\n');
check(heads.every((h) => all.includes(h)), 'every rulebook heading appears in a sliced document');

// A save written before the cap setting existed has no quadsCap field: the cap
// is part of the game now, so it must load on rather than silently off.
check(readRules('{"two":"king","three":"wild","four":"four","five":"wild"}').quadsCap, 'an older save loads with the quads cap on');
check(!readRules('{"two":"king","three":"wild","four":"four","five":"wild","quadsCap":false}').quadsCap, 'an explicit "no cap" is honoured');

// The lab labels have to match what the engine actually returns for the cards.
const first = PRESETS[0];
const view = bestHand(parseCards(first.cards), 7, 0, false, 3, 2, DEFAULT_RULES);
const made = view ? nameOfHand(view.cat, view.final) : 'nothing';
check(made === 'Ks full of 8s', `the first lab preset reads "${made}" under the default rules`);
check(first.label === 'Two wild 2s make kings full', 'and the button agrees');

console.log(fail === 0 ? 'rules checks passed' : `${fail} rules check(s) failed`);
process.exit(fail === 0 ? 0 : 1);
