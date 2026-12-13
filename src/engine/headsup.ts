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

/** Suit-isomorphic pair groups; relabeling suits preserves every outcome. */
function pairGroups(pairs: Array<[Combo, Combo]>): Array<{ pair: [Combo, Combo]; count: number }> {
  const perms = [[0,1,2,3],[0,1,3,2],[0,2,1,3],[0,2,3,1],[0,3,1,2],[0,3,2,1],[1,0,2,3],[1,0,3,2],[1,2,0,3],[1,2,3,0],[1,3,0,2],[1,3,2,0],[2,0,1,3],[2,0,3,1],[2,1,0,3],[2,1,3,0],[2,3,0,1],[2,3,1,0],[3,0,1,2],[3,0,2,1],[3,1,0,2],[3,1,2,0],[3,2,0,1],[3,2,1,0]];
  const groups = new Map<string, { pair: [Combo, Combo]; count: number }>();
  for (const pair of pairs) { let best = ''; for (const perm of perms) { const key = pair.flat().map((card) => `${card >> 2}:${perm[card & 3]}`).join(','); if (!best || key < best) best = key; } const found = groups.get(best); if (found) found.count++; else groups.set(best, { pair, count: 1 }); }
  return [...groups.values()];
}

export interface Matchup {
  /** The legal (your combo, their combo) pairs. */
  pairs: Array<[Combo, Combo]>;
  /** Their combos in all. */
  combos: number;
  /** How many of their combos survive your blockers, for each combo of yours. */
  live: number;
}

/** Suit-isomorphic pair groups this cell simulates once per board batch. */
export function pairGroupCount(heroName: string, rivalName: string): number {
  return pairGroups(pairsOf(combosOfClass(heroName), combosOfClass(rivalName))).length;
}

/**
 * The blocker accounting for one cell. A combo of theirs that shares a card with
 * one of yours cannot be dealt, so it is dropped; every surviving pair counts
 * once, which makes the cell the flat average over the deals that can actually
 * happen rather than an average over class names.
 */
export function matchupOf(heroName: string, rivalName: string): Matchup {
  const hero = combosOfClass(heroName);
  const rival = combosOfClass(rivalName);
  const pairs = pairsOf(hero, rival);
  // Both classes are suit-symmetric, so every one of your combos keeps the same
  // number of theirs; the first one is the number for the whole cell.
  const live = hero.length ? Math.round(pairs.length / hero.length) : 0;
  return { pairs, combos: rival.length, live };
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
  /** `rival`'s share of the pot, chops split. */
  share: number;
  /** `rival` wins outright, loses outright, or chops, as fractions of the boards. */
  win: number;
  loss: number;
  chop: number;
  boards: number;
  /** Their combos, and how many survive your blockers. */
  combos: number;
  live: number;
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
  const m = matchupOf(heroName, rivalName);
  if (!m.pairs.length) {
    return { share: 0, win: 0, loss: 0, chop: 0, boards: 0, combos: m.combos, live: 0 };
  }
  const pairs = m.pairs;
  const groups = pairGroups(pairs);
  const per = Math.max(1, boards);
  const hole: Card[] = new Array(2);
  let won = 0;
  let lost = 0;
  let chopped = 0;
  let total = 0;

  for (let p = 0; p < groups.length; p++) {
    const [h, r] = groups[p].pair;
    const weight = groups[p].count;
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
      if (!hv || !rv) continue;
      const cmp = compareHands(hv, rv);
      if (cmp > 0) won += weight;
      else if (cmp === 0) chopped += weight;
      else lost += weight;
      total += weight;
    }
  }
  const n = total || 1;
  const chop = chopped / n;
  const normalized = heroName === rivalName;
  const win = normalized ? (1 - chop) / 2 : won / n;
  const loss = normalized ? (1 - chop) / 2 : lost / n;
  return {
    share: win + chop / 2,
    win,
    loss,
    chop,
    boards: total,
    combos: m.combos,
    live: m.live,
  };
}

export interface BlockerRow {
  /** How their suits sit against yours, e.g. "both covered" or "T dominates · different suit". */
  label: string;
  /** Their equity (share, chops split) within this suit pattern. */
  share: number;
  /** Concrete deals in this pattern, out of every deal that can face you. */
  weight: number;
  /** Boards simulated per suit-isomorphic group behind the row. */
  boards: number;
}

/**
 * Describe one concrete deal by which of their suits overlap yours, in the
 * hero card's terms: sharing your top card's suit is "<top> dominates",
 * sharing your second card's suit is "<second> covered", sharing neither is
 * "different suit". Which of your cards a suit matches matters (their 7 on
 * your K's suit is not their 7 on your Q's suit), so orders stay separate.
 */
function blockerLabel(heroName: string, rivalName: string, pair: [Combo, Combo]): string {
  const [h, r] = pair;
  const hs = [h[0] & 3, h[1] & 3];
  const rs = [r[0] & 3, r[1] & 3];
  const heroPair = heroName.length === 2;
  const heroSuited = !heroPair && heroName.endsWith('s');
  const frag = (suit: number): string => {
    if (heroPair) return hs.includes(suit) ? `${heroName[0]} covered` : 'different suit';
    if (heroSuited) return suit === hs[0] ? 'same suit' : 'different suit';
    if (suit === hs[0]) return `${heroName[0]} dominates`;
    if (suit === hs[1]) return `${heroName[1]} covered`;
    return 'different suit';
  };
  if (rivalName.length === 2) {
    const matches = rs.filter((suit) => hs.includes(suit)).length;
    if (matches === 2) return 'both covered';
    if (matches === 1) return 'one covered';
    return 'none covered';
  }
  if (rs[0] === rs[1]) return `suited: ${frag(rs[0])}`;
  const a = frag(rs[0]), b = frag(rs[1]);
  if (a === 'different suit' && b === 'different suit') return 'both different suits';
  return `${a} · ${b}`;
}

/**
 * Their equity split by suit-blocker pattern: every way their suits can sit
 * against yours gets its own row, weighted by how many of the real deals fall
 * in it. Patterns are the suit-isomorphic groups the cell already simulates,
 * merged when they read the same (e.g. both of your suits count as blocked
 * against a pair).
 */
export function blockerBreakdown(
  heroName: string,
  rivalName: string,
  boardsPerGroup: number,
  rules: GameRules,
  fhOverFlush: boolean,
  seed: number,
): BlockerRow[] {
  setLadder(fhOverFlush);
  const groups = pairGroups(pairsOf(combosOfClass(heroName), combosOfClass(rivalName)));
  const per = Math.max(1, boardsPerGroup);
  const hole: Card[] = new Array(2);
  const rows = new Map<string, { label: string; points: number; denom: number; weight: number }>();
  for (let p = 0; p < groups.length; p++) {
    const [h, r] = groups[p].pair;
    const weight = groups[p].count;
    const label = blockerLabel(heroName, rivalName, groups[p].pair);
    const row = rows.get(label) ?? { label, points: 0, denom: 0, weight: 0 };
    rows.set(label, row);
    row.weight += weight;
    const nextBoard = boardStream([h[0], h[1], r[0], r[1]], seed + p * 7919);
    for (let t = 0; t < per; t++) {
      const board = nextBoard();
      hole[0] = h[0];
      hole[1] = h[1];
      const hv: HandView | null = evalHole(hole, board, 'nlh', false, rules);
      hole[0] = r[0];
      hole[1] = r[1];
      const rv: HandView | null = evalHole(hole, board, 'nlh', false, rules);
      if (!hv || !rv) continue;
      const cmp = compareHands(hv, rv);
      if (cmp < 0) row.points += weight;
      else if (cmp === 0) row.points += weight / 2;
      row.denom += weight;
    }
  }
  return [...rows.values()]
    .map((row) => ({ label: row.label, share: row.denom ? row.points / row.denom : 0, weight: row.weight, boards: per }))
    .sort((a, b) => b.weight - a.weight);
}

