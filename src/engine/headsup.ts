// Heads-up class matchups: the equity of one of the 169 starting hands against
// another, averaged over the concrete combos of both classes and over boards.
// Cards are dealt at random, so a cell is a sampled number: the screen says how
// many boards stand behind it.

import { Card, makeCard } from './cards';
import { HandView, setLadder } from './evaluate';
import { compareHands } from './naming';
import { evalHole } from './variant';
import { GameRules } from './rules';

export type Combo = [Card, Card];

const RANK_CHARS = '23456789TJQKA';
const rankNum = (ch: string): number => RANK_CHARS.indexOf(ch) + 2;

/** The concrete two-card hands a class stands for: 6 for a pair, 4 suited, 12 offsuit. */
export function combosOfClass(name: string): Combo[] {
  const a = rankNum(name[0]);
  const b = rankNum(name[1]);
  const out: Combo[] = [];
  if (name.length === 2) {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = s1 + 1; s2 < 4; s2++) out.push([makeCard(a, s1), makeCard(a, s2)]);
    return out;
  }
  for (let s1 = 0; s1 < 4; s1++) {
    for (let s2 = 0; s2 < 4; s2++) {
      if (name.endsWith('s') ? s1 !== s2 : s1 === s2) continue;
      out.push([makeCard(a, s1), makeCard(b, s2)]);
    }
  }
  return out;
}

/** Every pair of combos that can face each other: the four cards must all differ. */
function pairsOf(hero: Combo[], rival: Combo[]): Array<[Combo, Combo]> {
  const out: Array<[Combo, Combo]> = [];
  for (const h of hero) {
    for (const r of rival) {
      if (h[0] === r[0] || h[0] === r[1] || h[1] === r[0] || h[1] === r[1]) continue;
      out.push([h, r]);
    }
  }
  return out;
}

/** mulberry32, the same generator the equity worker uses. */
function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface CellResult {
  /** Hero's share of the pot, chops split. */
  share: number;
  boards: number;
}

/**
 * Boards drawn at random from the 52 cards minus `dead`. Every call reshuffles
 * the whole deck: shuffling only the front of the previous board's order dealt
 * the low cards far too often and skewed every equity in the grid.
 */
export function boardStream(dead: Card[], seed: number): () => Card[] {
  const rand = rng32(seed);
  const skip = new Set<Card>(dead);
  const rest = new Uint8Array(52 - skip.size);
  let k = 0;
  for (let c = 0; c < 52; c++) if (!skip.has(c)) rest[k++] = c;
  return () => {
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = rest[i];
      rest[i] = rest[j];
      rest[j] = tmp;
    }
    return [rest[0], rest[1], rest[2], rest[3], rest[4]];
  };
}

/**
 * Equity of `hero` against `rival` heads-up, all in, five cards to come. Each
 * valid combo pair gets the same number of boards, so the cell is the average
 * over the class, not over one lucky pair of suits.
 */
export function cellEquity(
  heroName: string,
  rivalName: string,
  boards: number,
  rules: GameRules,
  fhOverFlush: boolean,
  seed: number,
): CellResult {
  setLadder(fhOverFlush);
  const pairs = pairsOf(combosOfClass(heroName), combosOfClass(rivalName));
  if (!pairs.length) return { share: 0, boards: 0 };
  const per = Math.max(1, Math.round(boards / pairs.length));
  const hole: Card[] = new Array(2);
  let won = 0;
  let total = 0;

  for (let p = 0; p < pairs.length; p++) {
    const [h, r] = pairs[p];
    // A stream of its own for each combo pair: one shared seed made every pair
    // repeat the same luck, so a cell swung by several points instead of settling.
    const nextBoard = boardStream([h[0], h[1], r[0], r[1]], seed + p * 7919);
    for (let t = 0; t < per; t++) {
      const board = nextBoard();
      hole[0] = h[0];
      hole[1] = h[1];
      const hv: HandView | null = evalHole(hole, board, 'nlh', false, rules);
      hole[0] = r[0];
      hole[1] = r[1];
      const rv: HandView | null = evalHole(hole, board, 'nlh', false, rules);
      total++;
      if (!hv || !rv) continue;
      const cmp = compareHands(hv, rv);
      if (cmp > 0) won += 1;
      else if (cmp === 0) won += 0.5;
    }
  }
  return { share: total ? won / total : 0, boards: total };
}
