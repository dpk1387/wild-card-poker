// Hands lifted from the rulebook, kept here so every claim in the text can be
// replayed in the lab with one click.

export interface Preset {
  group: string;
  label: string;
  cards: string;
  note: string;
}

export const PRESETS: Preset[] = [
  { group: 'Wild ranks', label: 'Two wild 2s make kings full', cards: 'Ks Kh 2d 2c 7d 8h 3c', note: '8.3: a 2 changes rank only, so the 2s become kings. With the quads cap (9.1) on that is kings full of eights; turn the cap off to see quad kings.' },
  { group: 'Wild ranks', label: 'A lone 4 stays a four', cards: 'Ks Kh Kd 4c 9d 8h 3c', note: '8.7: the bug is not used, so this is trip kings.' },
  { group: 'Wild ranks', label: 'Four natural 3s are quads', cards: '3s 3h 3d 3c 9d', note: '8.22: a 3 only changes suit, and a 3 of its printed rank is natural.' },
  { group: 'Wild ranks', label: 'AAA25 is four aces', cards: 'As Ah Ad 2s 5c', note: '8.21: only one wild may rep an ace from a wild pair, so not five.' },
  { group: 'Five of a kind', label: 'AAAA5 makes five aces', cards: 'As Ah Ad Ac 5c', note: '8.24: the 5 copies a printed ace.' },
  { group: 'Five of a kind', label: 'AA555 makes five aces', cards: 'As Ah 5d 5c 5h', note: '8.24: three wild 5s reach the same rank.' },
  { group: 'The bug', label: 'T8 7 4 2 of spades is a straight flush', cards: 'Ts 8s 7s 4s 2s', note: '8.9: the 4 fills one end of the gutshot, the 2 the other. The engine may hand them either way round.' },
  { group: 'The bug', label: '9TJQ + 4d makes a straight flush', cards: '9h Th Jh Qh 4d', note: '8.20: the four-natural-card exception lets one 4 change both rank and suit.' },
  { group: 'The bug', label: '4d with KJT9 of spades', cards: 'Ks Js Ts 9s 4d', note: '8.20: the 4d becomes the Qs. Same exception.' },
  { group: 'Restrictions', label: 'A 2 may not be an ace', cards: 'As Ah Ad Ac 2s', note: '3.2: a wild 2 cannot rep an ace, so this is quad aces, not five.' },
  { group: 'Restrictions', label: 'KTT + 2 + 5 is a full house', cards: 'Ks Th Td 2c 5h', note: '3.5: the 2 and the 5 may not rep the same rank, so they split into tens and kings.' },
  { group: 'Showdown', label: 'Three natural 3s beat a flush', cards: 'As Ah Ad 3c 3d 3h Ks', note: 'A natural full house with no wilds against a flush that needs three suit wilds. Full house wins on your ladder.' },
  { group: 'Showdown', label: 'A wild 2 turns two pair into quads', cards: 'Ks Kh Kd 9c 9d 4s 2s', note: 'Kings full of nines is natural; the 2 buys quad kings instead, and the engine prefers it.' },
];
