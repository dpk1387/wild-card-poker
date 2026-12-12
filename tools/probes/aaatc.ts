import { simulate } from '../src/engine/equity';
import { parseCards } from '../src/engine/cards';
import { DEFAULT_RULES } from '../src/engine/rules';
const hands = ['AsAd','KsKd','QsQd','JsJd','TsTd','AsKs','AsTs','KsTs','As2s','7c2d'];
for (const two of ['king','ace'] as const) {
  const rules = { ...DEFAULT_RULES, two };
  const out: string[] = [];
  for (const h of hands) {
    const r = simulate({ hero: parseCards(h), board: [], players: 2, known: [], variant: 'nlh', trials: 20000, seed: 11, fhOverFlush: true, rules });
    out.push(`${h} ${((r.seats[0].frac / r.trials) * 100).toFixed(1)}`);
  }
  console.log(`two=${two}: ` + out.join('  '));
}
