import { Card, cardLabel, rankChar, rankOf, suitOf } from './cards';
import {
  CATEGORY_LABELS,
  FLUSH,
  FULL_HOUSE,
  FIVE_KIND,
  HandView,
  HIGH,
  PAIR,
  QUADS,
  ROYAL,
  STRAIGHT,
  STRAIGHT_FLUSH,
  TRIPS,
  TWO_PAIR,
  catRank,
} from './evaluate';

const PLURAL = [
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
  'sevens',
  'eights',
  'nines',
  'tens',
  'jacks',
  'queens',
  'kings',
  'aces',
];
const SINGLE = [
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'jack',
  'queen',
  'king',
  'ace',
];

export const categoryLabel = (cat: number): string => CATEGORY_LABELS[cat] ?? 'No hand';

export const plural = (rank: number): string => PLURAL[rank - 2];
export const single = (rank: number): string => SINGLE[rank - 2];

/** Names a made five-card hand from the cards themselves. */
export function nameOfHand(cat: number, final: Card[]): string {
  const cnt = new Map<number, number>();
  for (const c of final) {
    const r = rankOf(c);
    cnt.set(r, (cnt.get(r) ?? 0) + 1);
  }
  const byCount = [...cnt.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const highOfStraight = (): number => {
    const ranks = [...new Set(final.map(rankOf))].sort((a, b) => a - b);
    if (ranks.length === 5 && ranks[0] === 2 && ranks[4] === 14) return 5;
    return ranks[4] ?? 0;
  };
  switch (cat) {
    case HIGH:
      return `High card, ${single(highRank(final))}`;
    case PAIR:
      return `Pair of ${plural(byCount[0][0])}`;
    case TWO_PAIR:
      return `Two pair, ${plural(byCount[0][0])} and ${plural(byCount[1][0])}`;
    case TRIPS:
      return `Three of a kind, ${plural(byCount[0][0])}`;
    case STRAIGHT:
      return `Straight, ${single(highOfStraight())} high`;
    case FLUSH:
      return `Flush, ${single(highRank(final))} high`;
    case FULL_HOUSE:
      return `${cap(plural(byCount[0][0]))} full of ${plural(byCount[1][0])}`;
    case QUADS:
      return `Four of a kind, ${plural(byCount[0][0])}`;
    case FIVE_KIND:
      return `Five of a kind, ${plural(byCount[0][0])}`;
    case STRAIGHT_FLUSH:
      return `Straight flush, ${single(highOfStraight())} high`;
    case ROYAL:
      return 'Royal flush';
    default:
      return categoryLabel(cat);
  }
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const highRank = (final: Card[]): number => Math.max(...final.map(rankOf));

export const handName = (v: HandView): string => nameOfHand(v.cat, v.final);

export const wildCountLabel = (n: number): string =>
  n === 0 ? 'no wilds' : n === 1 ? '1 wild' : `${n} wilds`;

/** What each wild card in the chosen five actually did. */
export function wildNotes(v: HandView): Array<{ slot: number; text: string }> {
  const out: Array<{ slot: number; text: string }> = [];
  for (let i = 0; i < 5; i++) {
    if (!v.wildFlags[i]) continue;
    const p = v.printed[i];
    const f = v.final[i];
    const pr = rankOf(p);
    const ps = suitOf(p);
    const fr = rankOf(f);
    const fs = suitOf(f);
    const kind = pr === 2 ? 'rank wild' : pr === 3 ? 'suit wild' : pr === 4 ? 'bug' : 'pair wild';
    const what: string[] = [];
    if (pr === 2) what.push(`becomes the ${single(fr)}`);
    else if (pr === 3) what.push(`changes suit to ${suitWord(fs)}`);
    else if (pr === 4) {
      if (fr !== 4) what.push(`becomes the ${single(fr)}`);
      if (fs !== ps) what.push(`changes suit to ${suitWord(fs)}`);
      if (fr === 4 && fs === ps) what.push('plays as a natural four');
    } else {
      what.push(fr === 5 && fs === ps ? 'plays as a natural five' : `copies the ${single(fr)}`);
    }
    out.push({ slot: i, text: `${cardLabel(p)} ${kind}: ${what.join(', ')}` });
  }
  return out;
}

const SUIT_WORDS = ['clubs', 'diamonds', 'hearts', 'spades'];
const suitWord = (s: number): string => SUIT_WORDS[s];

/** >0 when a wins, <0 when b wins, 0 for a chop. */
export function compareHands(a: HandView, b: HandView): number {
  const ra = catRank(a.cat);
  const rb = catRank(b.cat);
  if (ra !== rb) return ra > rb ? 1 : -1;
  if (a.wilds !== b.wilds) return a.wilds < b.wilds ? 1 : -1;
  if (a.tb !== b.tb) return a.tb > b.tb ? 1 : -1;
  return 0;
}

/** The ranks of the chosen five, high to low, as a readable string. */
export function tiebreakRanks(tb: number): number[] {
  const out: number[] = [];
  for (let shift = 16; shift >= 0; shift -= 4) out.push(((tb >> shift) & 0xf) + 2);
  return out;
}

export function rankString(cards: Card[]): string {
  return cards.map((c) => rankChar(rankOf(c))).join(' ');
}

/** Why `winner` beat `loser`, in the rulebook's order of comparison. */
export function explainWin(winner: HandView, loser: HandView): string {
  const ra = catRank(winner.cat);
  const rb = catRank(loser.cat);
  if (ra !== rb) return `better hand: ${categoryLabel(winner.cat).toLowerCase()} beats ${categoryLabel(loser.cat).toLowerCase()}`;
  if (winner.wilds !== loser.wilds)
    return `same category, fewer wild cards: ${wildCountLabel(winner.wilds)} against ${wildCountLabel(loser.wilds)}`;
  if (winner.tb !== loser.tb) return 'same category and wild count, stronger cards';
  return 'identical hands';
}
