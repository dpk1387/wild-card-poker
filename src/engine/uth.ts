// Wild Card Ultimate Texas Hold'em.
//
// The house game is built on the rulebook's standing house rules (DEFAULT_RULES):
// the paytables are fixed, so the Settings tab does not change the casino.

import { Card, FULL_DECK, shuffle } from './cards';
import { bestHand, catRank, HandView, QUADS, ROYAL, STRAIGHT_FLUSH, TRIPS } from './evaluate';
import { compareHands } from './naming';
import { DEFAULT_RULES, GameRules } from './rules';

export const UTH_RULES: GameRules = DEFAULT_RULES;

/** The dealer must qualify with three of a kind or better (a pair is almost automatic in the wild deck). */
export const UTH_QUALIFY_CAT = TRIPS;

export interface UthPayRow {
  cat: number;
  pay: number;
}

/** Winning Blind bets: quads 2 to 1, straight flush 10 to 1, royal 40 to 1; any other win pushes. */
export const UTH_BLIND_PAY: UthPayRow[] = [
  { cat: ROYAL, pay: 40 },
  { cat: STRAIGHT_FLUSH, pay: 10 },
  { cat: QUADS, pay: 2 },
];

/** Quads side bet: quads 10 to 1, straight flush 40 to 1, royal 150 to 1. */
export const UTH_QUADS_PAY: UthPayRow[] = [
  { cat: ROYAL, pay: 150 },
  { cat: STRAIGHT_FLUSH, pay: 40 },
  { cat: QUADS, pay: 10 },
];

export const payFor = (cat: number, table: UthPayRow[]): number => table.find((r) => r.cat === cat)?.pay ?? 0;

/** Table limits in chips. The ante may be 100 to 10,000; the Quads side bet is 0 (off) to 2,500. */
export const UTH_MIN_BET = 100;
export const UTH_MAX_BET = 10_000;
export const UTH_QUADS_MAX = 2_500;

export interface UthBet {
  ante: number;
  quads: number;
  error: string | null;
}

/** Reads the typed ante and Quads-bet fields; an empty Quads field means the side bet is off. */
export function readUthBet(anteText: string, quadsText: string, bankroll: number): UthBet {
  const money = (n: number) => n.toLocaleString('en-US');
  const ante = anteText.trim() === '' ? NaN : Number(anteText);
  const quads = quadsText.trim() === '' ? 0 : Number(quadsText);
  if (!Number.isInteger(ante) || ante < UTH_MIN_BET || ante > UTH_MAX_BET)
    return { ante: 0, quads: 0, error: `Ante must be a whole number from ${money(UTH_MIN_BET)} to ${money(UTH_MAX_BET)}.` };
  if (!Number.isInteger(quads) || quads < 0 || quads > UTH_QUADS_MAX)
    return { ante: 0, quads: 0, error: `Quads bet must be a whole number from 0 to ${money(UTH_QUADS_MAX)}.` };
  if (2 * ante + quads > bankroll) return { ante: 0, quads: 0, error: 'Ante, blind and Quads bet come to more than your bankroll.' };
  return { ante, quads, error: null };
}

export type UthPhase = 'preflop' | 'flop' | 'river' | 'done';
export type UthOutcome = 'player' | 'dealer' | 'tie';

export interface UthResult {
  folded: boolean;
  playerHand: HandView;
  dealerHand: HandView;
  dealerQualified: boolean;
  outcome: UthOutcome;
  /** Net result of each bet in units: positive won, negative lost, zero push. */
  ante: number;
  blind: number;
  play: number;
  quads: number;
  net: number;
  /** Multipliers the paytables awarded (0 when they did not pay). */
  blindPay: number;
  quadsPay: number;
}

export interface UthState {
  phase: UthPhase;
  /** Undealt cards left after the four hole cards. */
  deck: Card[];
  player: Card[];
  dealer: Card[];
  /** Revealed community cards: none, the flop (3) or the full board (5). */
  board: Card[];
  ante: number;
  blind: number;
  /** Quads side bet; 0 when not taken. */
  quads: number;
  /** The Play wager; 0 until the player bets. */
  play: number;
  result?: UthResult;
}

export type UthAction = { type: 'check' } | { type: 'play'; mult: number } | { type: 'fold' };

export function deal(rand: () => number, opts: { ante?: number; quads?: number } = {}): UthState {
  const cards = shuffle([...FULL_DECK], rand);
  const ante = opts.ante ?? 1;
  return {
    phase: 'preflop',
    deck: cards.slice(4),
    player: cards.slice(0, 2),
    dealer: cards.slice(2, 4),
    board: [],
    ante,
    blind: ante,
    quads: opts.quads ?? 0,
    play: 0,
  };
}

/** Play multipliers open to the player right now. */
export function legalPlays(s: UthState): number[] {
  if (s.phase === 'preflop') return [3, 4];
  if (s.phase === 'flop') return [2];
  if (s.phase === 'river') return [1];
  return [];
}

export function act(s: UthState, a: UthAction): UthState {
  if (s.phase === 'done') return s;

  if (a.type === 'check') {
    if (s.phase === 'preflop') {
      return { ...s, phase: 'flop', board: s.deck.slice(0, 3), deck: s.deck.slice(3) };
    }
    if (s.phase === 'flop') {
      return { ...s, phase: 'river', board: [...s.board, ...s.deck.slice(0, 2)], deck: s.deck.slice(2) };
    }
    // The board is complete: the player must bet or fold.
    return s;
  }

  if (a.type === 'play') {
    if (!legalPlays(s).includes(a.mult)) return s;
    const need = 5 - s.board.length;
    const next: UthState = {
      ...s,
      phase: 'done',
      play: s.ante * a.mult,
      board: [...s.board, ...s.deck.slice(0, need)],
      deck: s.deck.slice(need),
    };
    next.result = settle(next, false);
    return next;
  }

  // Fold is only offered after two checks, with the board complete.
  if (s.phase !== 'river') return s;
  return { ...s, phase: 'done', result: settle(s, true) };
}

function settle(s: UthState, folded: boolean): UthResult {
  const playerHand = bestHand([...s.player, ...s.board], 7, 0b11, false, 3, 2, UTH_RULES)!;
  const dealerHand = bestHand([...s.dealer, ...s.board], 7, 0b11, false, 3, 2, UTH_RULES)!;
  const cmp = compareHands(playerHand, dealerHand);
  const outcome: UthOutcome = cmp > 0 ? 'player' : cmp < 0 ? 'dealer' : 'tie';
  const dealerQualified = catRank(dealerHand.cat) >= catRank(UTH_QUALIFY_CAT);
  const blindPay = payFor(playerHand.cat, UTH_BLIND_PAY);
  const quadsPay = payFor(playerHand.cat, UTH_QUADS_PAY);

  let ante = 0;
  let blind = 0;
  let play = 0;

  if (folded) {
    ante = -s.ante;
    blind = -s.blind;
  } else {
    if (dealerQualified) {
      if (outcome === 'player') {
        ante = s.ante;
        // A winning hand under four of a kind pushes the Blind.
        blind = blindPay > 0 ? s.blind * blindPay : 0;
      } else if (outcome === 'dealer') {
        ante = -s.ante;
        blind = -s.blind;
      }
    }
    // Dealer does not qualify: Ante and Blind push, and the Play bet still follows the hands.
    if (outcome === 'player') play = s.play;
    else if (outcome === 'dealer') play = -s.play;
  }

  const quads = s.quads === 0 ? 0 : quadsPay > 0 ? s.quads * quadsPay : -s.quads;

  return {
    folded,
    playerHand,
    dealerHand,
    dealerQualified,
    outcome,
    ante,
    blind,
    play,
    quads,
    net: ante + blind + play + quads,
    blindPay: !folded && dealerQualified && outcome === 'player' ? blindPay : 0,
    quadsPay,
  };
}
