// Exact enumerations produced by wild7.cpp / wild_poker_counter.cpp.
// "natural" = the category is reachable without any wild card.
// "wild" = only reachable with at least one 2/3/4/5 doing wild work.

export interface ShareRow {
  name: string;
  share: number;
}

export interface Row {
  name: string;
  cat: number;
  natural: number;
  wild: number;
  total: number;
}

const r = (name: string, cat: number, natural: number, wild: number, total: number): Row => ({ name, cat, natural, wild, total });

// Order shown on screen follows the player's ladder (full house above flush).
export const SEVEN: Row[] = [
  r('Royal flush', 10, 4324, 164816, 169140),
  r('Straight flush', 9, 36360, 1248336, 1284696),
  r('Five of a kind', 8, 0, 1083804, 1083804),
  r('Four of a kind', 7, 133388, 14201940, 14335328),
  r('Full house', 5, 1339344, 19319952, 20659296),
  r('Flush', 6, 3288236, 19058220, 22346456),
  r('Straight', 4, 4657120, 24238740, 28895860),
  r('Three of a kind', 3, 1737284, 16236576, 17973860),
  r('Two pair', 2, 8020152, 2459304, 10479456),
  r('One pair', 1, 9573264, 5041920, 14615184),
  r('High card', 0, 1941480, 0, 1941480),
];

export const FIVE: Row[] = [
  r('Royal flush', 10, 4, 136, 140),
  r('Straight flush', 9, 36, 1372, 1408),
  r('Five of a kind', 8, 0, 1148, 1148),
  r('Four of a kind', 7, 532, 57440, 57972),
  r('Full house', 5, 2640, 101704, 104344),
  r('Flush', 6, 4740, 38304, 43044),
  r('Straight', 4, 10008, 145800, 155808),
  r('Three of a kind', 3, 29568, 442560, 472128),
  r('Two pair', 2, 70308, 170160, 240468),
  r('One pair', 1, 483408, 602184, 1085592),
  r('High card', 0, 436908, 0, 436908),
];

// Super Hold'em (10.2): three hole cards, all freely used, cap 1 wild / 1 bug.
// Per-player sampled frequencies from rulebook 10.2.7 (300,000-500,000 deals),
// so these are shares, not exact counts.
export const SUPER: ShareRow[] = [
  { name: 'Royal flush', share: 0.00166 },
  { name: 'Straight flush', share: 0.01117 },
  { name: 'Five of a kind', share: 0.00152 },
  { name: 'Four of a kind', share: 0.06772 },
  { name: 'Full house', share: 0.19177 },
  { name: 'Flush', share: 0.20177 },
  { name: 'Straight', share: 0.25653 },
  { name: 'Three of a kind', share: 0.14615 },
  { name: 'Two pair', share: 0.07055 },
  { name: 'One pair', share: 0.04933 },
  { name: 'High card', share: 0.00183 },
];

export const TOTAL_5 = 2598960;
export const TOTAL_7 = 133784560;

export const totalOf = (rows: Row[]): number => rows.reduce((a, b) => a + b.total, 0);

/** Share of 7-card deals that hold no 2, 3, 4 or 5 at all. */
export const NO_WILD_IN_7 = (function () {
  let p = 1;
  for (let i = 0; i < 7; i++) p *= (36 - i) / (52 - i);
  return p;
})();

export const oneIn = (n: number, total: number): string => (n === 0 ? '—' : `1 in ${Math.round(total / n).toLocaleString()}`);
