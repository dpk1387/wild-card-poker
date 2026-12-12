import { equity } from '../src/engine/equity';
import { parseCards } from '../src/engine/cards';
for (const h of ['AsAd', 'KsKd', 'QsQd', 'AhKh', '7c2d']) {
  const r = equity({ players: 2, hole: [parseCards(h), []], board: [], trials: 4000, seed: 5 });
  console.log(h, (100 * r[0].win / (r[0].win + r[0].lose + r[0].tie)).toFixed(2));
}
