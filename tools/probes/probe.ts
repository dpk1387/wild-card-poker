import { parseCards } from '../src/engine/cards';
import { bestHand } from '../src/engine/evaluate';

function show(label: string, hole: string, board: string) {
  const cards = [...parseCards(hole), ...parseCards(board)];
  const h = bestHand(cards, cards.length, 0b11);
  console.log(label, JSON.stringify(h && { cat: h.cat, tb: h.tb, w: h.wilds, name: h.name }));
}
show('vill 5h5s on Ks9d4c7h2c  ', '5h5s', 'Ks9d4c7h2c');
show('AA on Qs9d4c7h2c        ', 'AsAh', 'Qs9d4c7h2c');
show('KK on Qs9d4c7h2c        ', 'KsKh', 'Qs9d4c7h2c');
show('AA vs KK: KK on As9d4c7h2c', 'KsKh', 'As9d4c7h2c');
