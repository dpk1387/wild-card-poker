// Monte Carlo equity for Wild Card Hold'em. One chunk of trials runs on one
// thread; the worker pool in src/workers slices a run into chunks.

import { Card, FULL_DECK } from './cards';
import { bestHand, HandView, setLadder } from './evaluate';
import { compareHands } from './naming';

export interface SimSpec {
  hero: [Card, Card];
  board: Card[];
  /** Total players at the table, hero included. */
  players: number;
  /** Opponent hands that are known exactly (they are not re-dealt). */
  known: Array<[Card, Card]>;
  trials: number;
  seed: number;
  fhOverFlush: boolean;
}

export interface SimPartial {
  trials: number;
  win: number;
  tie: number;
  lose: number;
  hist: number[];
  heroView: HandView | null;
  exact: boolean;
}

export function validate(spec: Omit<SimSpec, 'trials' | 'seed'>): string | null {
  const used = new Set<number>();
  const all = [...spec.hero, ...spec.board, ...spec.known.flat()];
  if (spec.hero.some((c) => c < 0 || c > 51)) return 'Pick both hole cards.';
  for (const c of all) {
    if (used.has(c)) return 'The same card is used twice.';
    used.add(c);
  }
  if (![0, 3, 4, 5].includes(spec.board.length)) return 'The board must hold 0, 3, 4 or 5 cards.';
  if (spec.players < 2 || spec.players > 9) return 'The table is 2 to 9 players.';
  if (spec.players > 2 + spec.known.length + 8) return 'Too many players.';
  if (spec.known.length > spec.players - 1) return 'More known hands than opponents.';
  const need = 5 - spec.board.length + 2 * (spec.players - 1 - spec.known.length);
  if (need > 52 - used.size) return 'Not enough cards left in the deck.';
  return null;
}

/** mulberry32: small, fast, and good enough for cards. */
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

export function simulate(spec: SimSpec, onProgress?: (p: SimPartial) => boolean): SimPartial {
  setLadder(spec.fhOverFlush);
  const forcedBoard = spec.board.length === 5;
  const exact = forcedBoard && spec.known.length === spec.players - 1;

  const dead = new Uint8Array(52);
  for (const c of spec.hero) dead[c] = 1;
  for (const c of spec.board) dead[c] = 1;
  for (const h of spec.known) for (const c of h) dead[c] = 1;

  const deck: Card[] = [];
  for (const c of FULL_DECK) if (!dead[c]) deck.push(c);

  const needBoard = 5 - spec.board.length;
  const needOpp = spec.players - 1 - spec.known.length;
  const draw = needBoard + 2 * needOpp;

  const out: SimPartial = {
    trials: 0,
    win: 0,
    tie: 0,
    lose: 0,
    hist: new Array(11).fill(0),
    heroView: null,
    exact,
  };

  const total = exact ? 1 : spec.trials;
  const board: Card[] = new Array(7);
  const heroCards: Card[] = new Array(7);
  const oppCards: Card[] = new Array(7);
  const rand = rng32(spec.seed);
  let last = Date.now();

  for (let t = 0; t < total; t++) {
    // Partial Fisher-Yates over the first `draw` slots.
    for (let i = 0; i < draw; i++) {
      const j = i + Math.floor(rand() * (deck.length - i));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    heroCards[0] = spec.hero[0];
    heroCards[1] = spec.hero[1];
    for (let i = 0; i < needBoard; i++) board[i] = deck[i];
    for (let i = needBoard; i < 5; i++) board[i] = spec.board[i - needBoard];
    for (let i = 0; i < 5; i++) heroCards[2 + i] = board[i];

    const heroView = bestHand(heroCards, 7, 0b0000011, false);
    if (!heroView) continue;
    if (!out.heroView) out.heroView = heroView;
    out.hist[heroView.cat]++;

    let state = 0; // 1 win, 0 tie so far, -1 lose
    let next = needBoard;
    for (let p = 0; p < spec.players - 1; p++) {
      let h0: Card;
      let h1: Card;
      if (p < spec.known.length) {
        h0 = spec.known[p][0];
        h1 = spec.known[p][1];
      } else {
        h0 = deck[next++];
        h1 = deck[next++];
      }
      oppCards[0] = h0;
      oppCards[1] = h1;
      for (let i = 0; i < 5; i++) oppCards[2 + i] = board[i];
      const ov = bestHand(oppCards, 7, 0b0000011, false);
      if (!ov) continue;
      const c = compareHands(heroView, ov);
      if (c < 0) {
        state = -1;
        break;
      }
      if (c === 0) state = 1;
    }
    if (state < 0) out.lose++;
    else if (state > 0) out.tie++;
    else out.win++;
    out.trials++;

    if (onProgress && (t & 255) === 255) {
      const now = Date.now();
      if (now - last > 120) {
        last = now;
        if (!onProgress({ ...out, hist: out.hist.slice() })) break;
      }
    }
  }
  return out;
}
