// Wild Card Pai Gow Poker: seven cards each, split into a five-card back hand
// and a two-card front hand. Every hand is played under the wild rules.
//
// The house sets by a simple house way: the strongest legal front hand that
// the back hand can still beat (ties on strength go to the stronger back).

import { Card, FULL_DECK, shuffle } from './cards';
import { bestHand, HandView, HIGH, PAIR } from './evaluate';
import { compareHands } from './naming';
import {
  CASINO_MAX_BET,
  CASINO_MIN_BET,
  CASINO_RULES,
  compareLow2,
  evalLow2,
  Low2,
  pairRankOf,
  parseChip,
} from './casino';

export interface PaiGowSplit {
  /** Indices into the seven cards of the two cards played in front. */
  frontIdx: [number, number];
  front: Low2;
  back: HandView;
  legal: boolean;
}

/** The front hand must be lower than, or equal to, the back hand. */
export function splitLegal(front: Low2, back: HandView): boolean {
  if (back.cat === HIGH) {
    if (front.pair) return false;
    // Both are high-card hands: compare highest card, then second card.
    const ranks = back.final.map((c) => 2 + (c >> 2)).sort((a, b) => b - a);
    if (front.hi !== ranks[0]) return front.hi < ranks[0];
    return front.lo <= ranks[1];
  }
  if (front.pair) {
    if (back.cat !== PAIR) return true;
    return front.hi <= pairRankOf(back);
  }
  return true;
}

/** Evaluates one way of splitting seven cards: frontIdx gives the two front cards. */
export function evalSplit(cards: Card[], frontIdx: [number, number]): PaiGowSplit {
  const front = evalLow2([cards[frontIdx[0]], cards[frontIdx[1]]]);
  const rest = cards.filter((_, i) => i !== frontIdx[0] && i !== frontIdx[1]);
  const back = bestHand(rest, 5, 0b11111, false, 3, 2, CASINO_RULES)!;
  return { frontIdx, front, back, legal: splitLegal(front, back) };
}

/** The house way: the strongest legal front; on a tie in front strength, the stronger back. */
export function houseSplit(cards: Card[]): PaiGowSplit {
  let best: PaiGowSplit | null = null;
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++) {
      const sp = evalSplit(cards, [i, j]);
      if (!sp.legal) continue;
      if (!best) {
        best = sp;
        continue;
      }
      const f = compareLow2(sp.front, best.front);
      if (f > 0 || (f === 0 && compareHands(sp.back, best.back) > 0)) best = sp;
    }
  // Splitting the two highest cards up front is always a high-card front under a high-card back,
  // so a legal split always exists.
  return best!;
}

export interface PaiGowBet {
  ante: number;
  error: string | null;
}

export function readPaiGowBet(anteText: string, bankroll: number): PaiGowBet {
  const ante = parseChip(anteText, 'Ante', CASINO_MIN_BET, CASINO_MAX_BET);
  if (ante.error) return { ante: 0, error: ante.error };
  if (ante.value > bankroll) return { ante: 0, error: 'The Ante is more than your bankroll.' };
  return { ante: ante.value, error: null };
}

export interface PaiGowResult {
  player: PaiGowSplit;
  dealer: PaiGowSplit;
  playerFrontWin: boolean;
  playerBackWin: boolean;
  outcome: 'player' | 'dealer' | 'push';
  /** Net result of the Ante in chips. */
  ante: number;
  net: number;
}

export interface PaiGowState {
  phase: 'set' | 'done';
  player: Card[];
  dealer: Card[];
  ante: number;
  result?: PaiGowResult;
}

export type PaiGowAction = { type: 'set'; frontIdx: [number, number] };

export function deal(rand: () => number, opts: { ante?: number } = {}): PaiGowState {
  const cards = shuffle([...FULL_DECK], rand);
  return { phase: 'set', player: cards.slice(0, 7), dealer: cards.slice(7, 14), ante: opts.ante ?? 0 };
}

/** Sets the player's two front cards and settles. An illegal split leaves the state untouched. */
export function act(s: PaiGowState, a: PaiGowAction): PaiGowState {
  if (s.phase === 'done') return s;
  const [i, j] = a.frontIdx;
  if (i === j || i < 0 || j < 0 || i > 6 || j > 6) return s;
  const player = evalSplit(s.player, a.frontIdx);
  if (!player.legal) return s;
  const dealer = houseSplit(s.dealer);
  // Ties go to the dealer: the player must win each hand outright.
  const playerFrontWin = compareLow2(player.front, dealer.front) > 0;
  const playerBackWin = compareHands(player.back, dealer.back) > 0;
  const outcome = playerFrontWin && playerBackWin ? 'player' : !playerFrontWin && !playerBackWin ? 'dealer' : 'push';
  const ante = outcome === 'player' ? s.ante : outcome === 'dealer' ? -s.ante : 0;
  return { ...s, phase: 'done', result: { player, dealer, playerFrontWin, playerBackWin, outcome, ante, net: ante } };
}
