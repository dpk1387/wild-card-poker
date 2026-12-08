// Card model shared by the evaluator, the UI and the workers.
// A card is an integer 0..51: idx = (rank - 2) * 4 + suit.
// rank: 2..14 (11=J, 12=Q, 13=K, 14=A), suit: 0=c, 1=d, 2=h, 3=s.

export type Card = number;

export const SUIT_CHARS = ['c', 'd', 'h', 's'] as const;
export const SUIT_GLYPHS = ['\u2663', '\u2666', '\u2665', '\u2660'] as const; // ♣ ♦ ♥ ♠
export const SUIT_NAMES = ['clubs', 'diamonds', 'hearts', 'spades'] as const;
export const RANK_CHARS = '23456789TJQKA';

export const rankOf = (c: Card): number => 2 + (c >> 2);
export const suitOf = (c: Card): number => c & 3;
export const makeCard = (rank: number, suit: number): Card => ((rank - 2) << 2) | suit;

/** True for any printed 2, 3, 4 or 5 (the deck's wild ranks). */
export const isWildRank = (
  rank: number,
  six: 'broadway' | 'natural' = 'natural'
): boolean => (rank >= 2 && rank <= 5) || (rank === 6 && six === 'broadway');

export const rankChar = (rank: number): string => RANK_CHARS[rank - 2];

/** Dealt hole cards read high to low; suits break a tie s > h > d > c. */
export function orderHole(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => rankOf(b) - rankOf(a) || suitOf(b) - suitOf(a));
}

/** "As", "10d" (10 is always written as T internally, accepted as 10 too). */
export function cardToString(c: Card): string {
  return rankChar(rankOf(c)) + SUIT_CHARS[suitOf(c)];
}

export function cardLabel(c: Card): string {
  return rankChar(rankOf(c)) + SUIT_GLYPHS[suitOf(c)];
}

export function parseCard(text: string): Card | null {
  const t = text.trim();
  if (!t) return null;
  let i = 0;
  let rank = -1;
  if (t.startsWith('10')) {
    rank = 10;
    i = 2;
  } else {
    const r = RANK_CHARS.indexOf(t[0].toUpperCase());
    if (r >= 0) {
      rank = r + 2;
      i = 1;
    }
  }
  if (rank < 0 || i >= t.length) return null;
  let suit = SUIT_CHARS.indexOf(t[i].toLowerCase() as (typeof SUIT_CHARS)[number]);
  if (suit < 0) {
    // accept suit glyphs too
    suit = SUIT_GLYPHS.indexOf(t[i] as (typeof SUIT_GLYPHS)[number]);
  }
  if (suit < 0) return null;
  return makeCard(rank, suit);
}

/** Reads "AsKd", "As Kd", "As,Kd,10h" and returns the cards, or null on junk. */
export function parseCards(text: string): Card[] | null {
  const cleaned = text.replace(/[\s,]+/g, '');
  const out: Card[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const two = cleaned.slice(i, i + 2);
    let c: Card | null = null;
    if (two === '10') {
      const s = cleaned[i + 2];
      if (s) c = parseCard('T' + s);
      if (c !== null) i += 3;
    } else {
      c = parseCard(cleaned.slice(i, i + 2));
      if (c !== null) i += 2;
    }
    if (c === null) return null;
    out.push(c);
  }
  return out;
}

export const FULL_DECK: Card[] = Array.from({ length: 52 }, (_, i) => i);

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

export function hasDuplicates(cards: Card[]): boolean {
  const seen = new Set<number>();
  for (const c of cards) {
    if (seen.has(c)) return true;
    seen.add(c);
  }
  return false;
}
