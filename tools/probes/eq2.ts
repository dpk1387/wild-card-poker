import { simulate } from '../src/engine/equity';
import { parseCards } from '../src/engine/cards';
import { DEFAULT_RULES } from '../src/engine/rules';

const pairs: Array<[string, string]> = [
  ['AsAd', 'KsKd'],
  ['AsAd', '7c2d'],
  ['KsKd', '7c2d'],
  ['AsAd', '3c2d'],
  ['QsQd', 'JsJd'],
];
for (const [a, b] of pairs) {
  const r = simulate({
    hero: parseCards(a),
    board: [],
    players: 2,
    known: [parseCards(b)],
    variant: 'nlh',
    trials: 3000,
    seed: 7,
    fhOverFlush: true,
    rules: DEFAULT_RULES,
  });
  const s = r.seats[0];
  console.log(`${a} vs ${b}: ${a} ${(100 * s.frac / r.trials).toFixed(1)}%  (win ${s.win} tie ${s.tie})`);
}
