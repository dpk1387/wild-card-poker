// Monte Carlo equity for Wild Card Hold'em. One chunk of trials runs on one
// thread; the worker pool in src/workers slices a run into chunks.

import { Card, FULL_DECK } from './cards';
import { HandView, setLadder } from './evaluate';
import { combosOfClass } from './headsup';
import { compareHands } from './naming';
import { Variant, evalHole, holeCount } from './variant';
import { DEFAULT_RULES, GameRules } from './rules';

export interface SimSpec {
  /** Two hole cards, or three in Super Hold'em. */
  hero: Card[];
  board: Card[];
  /** Total players at the table, hero included. */
  players: number;
  /** Opponent hands that are known exactly (they are not re-dealt). */
  known: Card[][];
  variant: Variant;
  trials: number;
  seed: number;
  fhOverFlush: boolean;
  rules: GameRules;
}

/** Win / chop / lose and the final category mix for one seat. */
export interface SeatStats {
  win: number;
  tie: number;
  lose: number;
  /** Sum of the pot share won: 1 per outright win, 1/winners per chop. */
  frac: number;
  hist: number[];
}

export interface SimPartial {
  trials: number;
  /** Index 0 is the hero, then the opponents in seat order. */
  seats: SeatStats[];
  heroView: HandView | null;
  exact: boolean;
}

export const emptySeats = (n: number): SeatStats[] =>
  Array.from({ length: n }, () => ({ win: 0, tie: 0, lose: 0, frac: 0, hist: new Array(11).fill(0) }));

export interface FieldCell {
  /** Hero's average share of the pot against `opponents` random hands. */
  share: number;
  win: number;
  /** Fraction of trials where the hero shared the best hand. */
  chop: number;
  loss: number;
  trials: number;
}

/**
 * Equity of one starting-hand class against N random opponents (2-8), averaged
 * over every concrete combo of the class: each combo fights the same number of
 * random fields, so a class is the flat mean of its combos, suits included.
 * This is the Equity tab's live "Vs N" solve; the pre-solved heads-up ATC
 * preset stays the Vs 1 numbers.
 */
export function classVsField(
  name: string,
  opponents: number,
  trialsPerCombo: number,
  rules: GameRules,
  fhOverFlush: boolean,
  seed: number,
): FieldCell {
  const combos = combosOfClass(name);
  let win = 0;
  let tie = 0;
  let lose = 0;
  let frac = 0;
  let total = 0;
  for (let c = 0; c < combos.length; c++) {
    const r = simulate({
      hero: combos[c],
      board: [],
      players: opponents + 1,
      known: [],
      variant: 'nlh',
      trials: trialsPerCombo,
      seed: seed + c * 7919,
      fhOverFlush,
      rules,
    });
    const s = r.seats[0];
    win += s.win;
    tie += s.tie;
    lose += s.lose;
    frac += s.frac;
    total += s.win + s.tie + s.lose;
  }
  const n = total || 1;
  return { share: frac / n, win: win / n, chop: tie / n, loss: lose / n, trials: total };
}

export function validate(spec: Omit<SimSpec, 'trials' | 'seed'>): string | null {
  const used = new Set<number>();
  const all = [...spec.hero, ...spec.board, ...spec.known.flat()];
  const holeN = holeCount(spec.variant);
  if (spec.hero.length !== holeN) return holeN === 2 ? 'Pick both hole cards.' : `Pick all ${holeN} hole cards.`;
  if (spec.known.some((h) => h.length !== holeN)) return 'A pinned hand has the wrong number of cards.';
  if (spec.hero.some((c) => c < 0 || c > 51)) return 'Pick both hole cards.';
  for (const c of all) {
    if (used.has(c)) return 'The same card is used twice.';
    used.add(c);
  }
  if (![0, 3, 4, 5].includes(spec.board.length)) return 'The board must hold 0, 3, 4 or 5 cards.';
  if (spec.players < 2 || spec.players > 9) return 'The table is 2 to 9 players.';
  if (spec.players > 2 + spec.known.length + 8) return 'Too many players.';
  if (spec.known.length > spec.players - 1) return 'More known hands than opponents.';
  const need = 5 - spec.board.length + holeN * (spec.players - 1 - spec.known.length);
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
  // With every hand known and at most two board cards to come, the runout space
  // is small enough to count outright: 44 cards on the turn, 990 two-card
  // runouts off a flop.
  const exact = spec.known.length === spec.players - 1 && 5 - spec.board.length <= 2;

  const dead = new Uint8Array(52);
  for (const c of spec.hero) dead[c] = 1;
  for (const c of spec.board) dead[c] = 1;
  for (const h of spec.known) for (const c of h) dead[c] = 1;

  const deck: Card[] = [];
  for (const c of FULL_DECK) if (!dead[c]) deck.push(c);

  const needBoard = 5 - spec.board.length;
  const needOpp = spec.players - 1 - spec.known.length;
  const holeN = spec.hero.length;
  const draw = needBoard + holeN * needOpp;

  const out: SimPartial = {
    trials: 0,
    seats: emptySeats(spec.players),
    heroView: null,
    exact,
  };

  const total = exact ? 1 : spec.trials;
  const rand = rng32(spec.seed);
  const board: Card[] = new Array(5);
  const seatCards: Card[][] = Array.from({ length: spec.players }, () => new Array(holeN + 5));
  const views: Array<HandView | null> = new Array(spec.players).fill(null);
  const share: boolean[] = new Array(spec.players).fill(false);

  let last = Date.now();

  if (exact) {
    const boardOut: Card[] = new Array(5);
    const pick: Card[] = new Array(needBoard);
    const from = spec.board.length;
    const count = (at: number, depth: number): void => {
      if (depth === needBoard) {
        for (let i = 0; i < from; i++) boardOut[i] = spec.board[i];
        for (let i = 0; i < needBoard; i++) boardOut[from + i] = pick[i];
        let best = -1;
        for (let p = 0; p < spec.players; p++) {
          const hole = p === 0 ? spec.hero : spec.known[p - 1];
          const v = evalHole(hole, boardOut, spec.variant, false, spec.rules ?? DEFAULT_RULES);
          views[p] = v;
          if (!v) continue;
          if (best < 0 || compareHands(v, views[best] as HandView) > 0) best = p;
        }
        if (best < 0) return;
        const bestView = views[best] as HandView;
        let winners = 0;
        for (let p = 0; p < spec.players; p++) {
          const v = views[p];
          share[p] = v !== null && compareHands(v, bestView) === 0;
          if (share[p]) winners++;
        }
        for (let p = 0; p < spec.players; p++) {
          const v = views[p];
          if (!v) continue;
          const st = out.seats[p];
          st.hist[v.cat]++;
          if (share[p]) {
            if (winners === 1) st.win++;
            else st.tie++;
            st.frac += 1 / winners;
          } else {
            st.lose++;
          }
        }
        out.trials++;
        return;
      }
      for (let i = at; i < deck.length; i++) {
        pick[depth] = deck[i];
        count(i + 1, depth + 1);
      }
    };
    count(0, 0);
    return out;
  }

  for (let t = 0; t < total; t++) {
    // Partial Fisher-Yates over the first `draw` slots.
    for (let i = 0; i < draw; i++) {
      const j = i + Math.floor(rand() * (deck.length - i));


      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    for (let i = 0; i < needBoard; i++) board[i] = deck[i];
    for (let i = needBoard; i < 5; i++) board[i] = spec.board[i - needBoard];

    for (let i = 0; i < holeN; i++) seatCards[0][i] = spec.hero[i];
    let next = needBoard;
    for (let p = 1; p < spec.players; p++) {
      const pinned = p - 1 < spec.known.length ? spec.known[p - 1] : null;
      for (let i = 0; i < holeN; i++) seatCards[p][i] = pinned ? pinned[i] : deck[next++];
    }

    let best = -1;
    for (let p = 0; p < spec.players; p++) {
      const cards = seatCards[p];
      for (let i = 0; i < 5; i++) cards[holeN + i] = board[i];
      const v = evalHole(cards.slice(0, holeN), board, spec.variant, false, spec.rules ?? DEFAULT_RULES);
      views[p] = v;
      if (!v) continue;
      if (best < 0 || compareHands(v, views[best] as HandView) > 0) best = p;
    }
    if (best < 0) continue;
    const bestView = views[best] as HandView;
    let winners = 0;
    for (let p = 0; p < spec.players; p++) {
      const v = views[p];
      share[p] = v !== null && compareHands(v, bestView) === 0;
      if (share[p]) winners++;
    }

    for (let p = 0; p < spec.players; p++) {
      const v = views[p];
      if (!v) continue;
      const st = out.seats[p];
      st.hist[v.cat]++;
      if (share[p]) {
        if (winners === 1) st.win++;
        else st.tie++;
        st.frac += 1 / winners;
      } else {
        st.lose++;
      }
    }
    if (!out.heroView) out.heroView = views[0];
    out.trials++;

    if (onProgress && (t & 255) === 255) {
      const now = Date.now();
      if (now - last > 120) {
        last = now;
        if (!onProgress({ ...out, seats: out.seats.map((s) => ({ ...s, hist: s.hist.slice() })) })) break;
      }
    }
  }
  return out;
}
