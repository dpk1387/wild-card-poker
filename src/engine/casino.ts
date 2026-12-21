// Shared pieces of the casino games: table limits, bet-field parsing and the
// small-hand evaluators (three-card hands, four-card hands and the two-card
// hand Pai Gow compares).
//
// Every casino game plays the rulebook's standing house rules (DEFAULT_RULES),
// so the Settings tab does not change them.

import { Card, rankOf, suitOf } from './cards';
import {
  buildOpts,
  FLUSH,
  HIGH,
  Option,
  PAIR,
  QUADS,
  STRAIGHT,
  STRAIGHT_FLUSH,
  TRIPS,
  TWO_PAIR,
} from './evaluate';
import { nameOfHand, wildNoteText } from './naming';
import { DEFAULT_RULES, GameRules } from './rules';

export const CASINO_RULES: GameRules = DEFAULT_RULES;
export const CASINO_MIN_BET = 100;
export const CASINO_MAX_BET = 10_000;
export const CASINO_SIDE_MAX = 2_500;

/** The evaluator's global caps (rule 4.4 and 3.3): three wilds, two bugs in one hand. */
const WILD_CAP = 3;
const BUG_CAP = 2;

export const money = (n: number): string => n.toLocaleString('en-US');

/** One row of a casino paytable: category -> net win in units of the bet. */
export interface PayRow {
  cat: number;
  pay: number;
}

export const payForCat = (table: PayRow[], cat: number): number => table.find((r) => r.cat === cat)?.pay ?? 0;

/** Reads one typed chip amount. `off` lets an empty field mean the bet is not taken. */
export function parseChip(text: string, label: string, min: number, max: number, off = false): { value: number; error: string | null } {
  const t = text.trim();
  if (off && t === '') return { value: 0, error: null };
  const n = t === '' ? NaN : Number(t);
  if (!Number.isInteger(n) || n < min || n > max) {
    const range = min === 0 ? `0 to ${money(max)}` : `${money(min)} to ${money(max)}`;
    return { value: 0, error: `${label} must be a whole number from ${range}${off ? ', or left empty for off' : ''}.` };
  }
  return { value: n, error: null };
}

// ------------------------------------------------------- three- and four-card hands

export type SmallN = 3 | 4;

export interface SmallHand {
  n: SmallN;
  /** One of the five-card category constants (FULL_HOUSE and FIVE_KIND never occur). */
  cat: number;
  /** Order inside this n-card game: higher wins. */
  rank: number;
  /** Packed tiebreak, n rank nibbles. */
  tb: number;
  wilds: number;
  natural: boolean;
  printed: Card[];
  final: Card[];
  wildFlags: boolean[];
}

// Three-card poker: straight flush (ace high included) > three of a kind > straight > flush > pair.
const RANK3: Record<number, number> = { [HIGH]: 0, [PAIR]: 1, [FLUSH]: 2, [STRAIGHT]: 3, [TRIPS]: 4, [STRAIGHT_FLUSH]: 5 };
// Four-card poker: quads > straight flush > trips > flush > straight > two pair > pair.
const RANK4: Record<number, number> = { [HIGH]: 0, [PAIR]: 1, [TWO_PAIR]: 2, [STRAIGHT]: 3, [FLUSH]: 4, [TRIPS]: 5, [STRAIGHT_FLUSH]: 6, [QUADS]: 7 };

/** Order of a category inside the n-card game (-1 is not a category of that game). */
export const smallCatRank = (cat: number, n: SmallN): number => (n === 3 ? RANK3 : RANK4)[cat] ?? -1;

export const SMALL_LABELS: Record<number, Record<number, string>> = {
  3: { [HIGH]: 'High card', [PAIR]: 'Pair', [FLUSH]: 'Flush', [STRAIGHT]: 'Straight', [TRIPS]: 'Three of a kind', [STRAIGHT_FLUSH]: 'Straight flush' },
  4: {
    [HIGH]: 'High card',
    [PAIR]: 'Pair',
    [TWO_PAIR]: 'Two pair',
    [STRAIGHT]: 'Straight',
    [FLUSH]: 'Flush',
    [TRIPS]: 'Three of a kind',
    [STRAIGHT_FLUSH]: 'Straight flush',
    [QUADS]: 'Four of a kind',
  },
};

const scnt = new Int32Array(15);
let sCat = -1;
let sTb = 0;

/** Scores one assignment of an n-card hand. sCat < 0 means the reading is illegal. */
function scoreSmall(c: ArrayLike<number>, wf: ArrayLike<number>, n: SmallN): void {
  sCat = -1;
  const cnt = scnt;
  cnt.fill(0);
  const s0 = c[0] & 3;
  let fl = true;
  for (let i = 0; i < n; i++) {
    cnt[2 + (c[i] >> 2)]++;
    if ((c[i] & 3) !== s0) fl = false;
  }
  let distinct = 0;
  let hi = 0;
  let lo = 15;
  for (let r = 2; r <= 14; r++)
    if (cnt[r]) {
      distinct++;
      if (r > hi) hi = r;
      if (r < lo) lo = r;
    }

  // Straights: ace high or low only. An ace-low straight is the 3-high A-2-3 in
  // three-card poker and the 4-high A-2-3-4 in four-card poker.
  let st = false;
  if (distinct === n) {
    if (n === 3) {
      if (lo === 2 && hi === 14 && cnt[3]) {
        st = true;
        hi = 3;
      } else if (hi - lo === 2) st = true;
    } else {
      if (lo === 2 && hi === 14 && cnt[3] && cnt[4]) {
        st = true;
        hi = 4;
      } else if (hi - lo === 3) st = true;
    }
  }

  let quads = 0;
  let trips = 0;
  let pairs = 0;
  for (let r = 2; r <= 14; r++) {
    const k = cnt[r];
    if (k === 4) quads++;
    else if (k === 3) trips++;
    else if (k === 2) pairs++;
  }

  let cat = HIGH;
  if (n === 3) {
    // There is no separate royal category in the short games: A-K-Q suited is the top straight flush.
    if (fl && st) cat = STRAIGHT_FLUSH;
    else if (trips) cat = TRIPS;
    else if (st) cat = STRAIGHT;
    else if (fl) cat = FLUSH;
    else if (pairs) cat = PAIR;
  } else {
    if (quads) cat = QUADS;
    else if (fl && st) cat = STRAIGHT_FLUSH;
    else if (trips) cat = TRIPS;
    else if (fl) cat = FLUSH;
    else if (st) cat = STRAIGHT;
    else if (pairs === 2) cat = TWO_PAIR;
    else if (pairs === 1) cat = PAIR;
  }

  // A wild card must be part of the hand that is made, never a kicker.
  if (cat === HIGH) {
    for (let i = 0; i < n; i++)
      if (wf[i]) return;
  } else if (cat === PAIR || cat === TWO_PAIR || cat === TRIPS || cat === QUADS) {
    for (let i = 0; i < n; i++)
      if (wf[i] && cnt[2 + (c[i] >> 2)] < 2) return;
  }

  // Tiebreak: for the simple hands the ranks high to low (a straight from its
  // top card); otherwise ordered by count, then rank.
  const ord: number[] = [];
  const straightCat = cat === STRAIGHT || cat === STRAIGHT_FLUSH;
  if (straightCat || cat === FLUSH) {
    if (straightCat) ord.push(hi);
    for (let r = 14; r >= 2 && ord.length < n; r--) {
      if (straightCat && r === hi) continue;
      for (let m = 0; m < cnt[r] && ord.length < n; m++) ord.push(r);
    }
  } else {
    for (let k = n; k >= 1; k--)
      for (let r = 14; r >= 2; r--)
        if (cnt[r] === k) for (let m = 0; m < k && ord.length < n; m++) ord.push(r);
  }
  while (ord.length < n) ord.push(2);
  let tb = 0;
  for (let i = 0; i < n; i++) tb = (tb << 4) | (ord[i] - 2);
  sCat = cat;
  sTb = tb;
}

/**
 * Best n-card hand (n = 3 or 4) under the wild rules. Same order as the
 * five-card game: category, then fewest wilds, then the cards themselves.
 */
export function evalSmall(cards: Card[], n: SmallN, rules: GameRules = CASINO_RULES): SmallHand {
  const opts: Option[][] = buildOpts(cards, n, false, rules);
  const fourAsAce = rules.four === 'ace';
  const cur = new Array<Card>(n);
  const wf = new Uint8Array(n);
  const bug = new Uint8Array(n);
  let best: SmallHand | null = null;

  const leaf = () => {
    scoreSmall(cur, wf, n);
    if (sCat < 0) return;
    const cat = sCat;
    // A 4 used as a bug only ever completes a straight, a flush or a straight flush.
    const sf = cat === STRAIGHT_FLUSH;
    for (let i = 0; i < n; i++) {
      if (!bug[i]) continue;
      const rc = rankOf(cur[i]) !== 4;
      const sc = suitOf(cur[i]) !== suitOf(cards[i]);
      if (rc && sc && !sf) return;
      if (rc && !sc && !sf && cat !== STRAIGHT && !(fourAsAce && rankOf(cur[i]) === 14)) return;
      if (!rc && sc && !sf && cat !== FLUSH) return;
    }
    const w = wf[0] + wf[1] + wf[2] + (n === 4 ? wf[3] : 0);
    const rank = smallCatRank(cat, n);
    if (rank < 0) return;
    if (best && (rank < best.rank || (rank === best.rank && (w > best.wilds || (w === best.wilds && sTb <= best.tb))))) return;
    const printed = cards.slice();
    const final = Array.from(cur);
    const flags = Array.from(wf, (x) => x === 1);
    best = { n, cat, rank, tb: sTb, wilds: w, natural: w === 0, printed, final, wildFlags: flags };
  };

  const go = (i: number, w: number, bugs: number) => {
    if (i === n) {
      leaf();
      return;
    }
    const list: Option[] = opts[i];
    for (let k = 0; k < list.length; k++) {
      const o = list[k];
      if (w + o.wild > WILD_CAP || bugs + o.bug > BUG_CAP) continue;
      cur[i] = o.idx;
      wf[i] = o.wild;
      bug[i] = o.bug;
      go(i + 1, w + o.wild, bugs + o.bug);
    }
  };
  go(0, 0, 0);
  // The natural reading is always legal, so there is always a hand.
  return best!;
}

/** What each wild card in a three- or four-card hand did, slot by slot. */
export function smallWildNotes(h: { final: Card[]; printed: Card[]; wildFlags: boolean[] }): Array<{ slot: number; text: string }> {
  const out: Array<{ slot: number; text: string }> = [];
  for (let i = 0; i < h.final.length; i++) if (h.wildFlags[i]) out.push({ slot: i, text: wildNoteText(h.printed[i], h.final[i]) });
  return out;
}

/** >0 when a wins, <0 when b wins, 0 for a tie. Both hands must be the same size. */
export function compareSmall(a: SmallHand, b: SmallHand): number {
  if (a.rank !== b.rank) return a.rank > b.rank ? 1 : -1;
  if (a.wilds !== b.wilds) return a.wilds < b.wilds ? 1 : -1;
  if (a.tb !== b.tb) return a.tb > b.tb ? 1 : -1;
  return 0;
}

/** "Straight, 5 high" and friends, for a three- or four-card hand. */
export function smallHandName(h: SmallHand): string {
  if (h.cat === STRAIGHT || h.cat === STRAIGHT_FLUSH) {
    let hi = 0;
    for (const c of h.final) hi = Math.max(hi, rankOf(c));
    // Ace-low straights: A-2-3 is 3-high, A-2-3-4 is 4-high.
    const ranks = new Set(h.final.map(rankOf));
    if (ranks.has(14) && ranks.has(2) && ranks.size === h.n) hi = h.n === 3 ? 3 : 4;
    const name = h.cat === STRAIGHT ? 'Straight' : 'Straight flush';
    return `${name}, ${hi === 10 ? '10' : hi === 11 ? 'J' : hi === 12 ? 'Q' : hi === 13 ? 'K' : hi === 14 ? 'A' : String(hi)} high`;
  }
  if (h.cat === FLUSH) {
    let hi = 0;
    for (const c of h.final) hi = Math.max(hi, rankOf(c));
    return `Flush, ${hi === 10 ? '10' : hi === 11 ? 'J' : hi === 12 ? 'Q' : hi === 13 ? 'K' : hi === 14 ? 'A' : String(hi)} high`;
  }
  return nameOfHand(h.cat, h.final);
}

/**
 * The user's rule for the pair-based bets (Three Card Pair Plus, Let It Ride
 * pairs): only a pair that exists as printed, with no wild card, is a natural
 * pair. Anything that needs a 2, 3, 4 or 5 to make the pair is not.
 */
export const isNaturalPair = (h: { cat: number; wilds: number }): boolean => h.cat === PAIR && h.wilds === 0;

/** A natural pair or better: wild-made straights, flushes, trips and straight flushes all count. */
export const naturalPairOrBetter = (h: { cat: number; wilds: number }, n: SmallN = 3): boolean =>
  smallCatRank(h.cat, n) > smallCatRank(PAIR, n) || isNaturalPair(h);

// ------------------------------------------------------------- two-card hand

export interface Low2 {
  printed: Card[];
  final: Card[];
  wildFlags: boolean[];
  wilds: number;
  natural: boolean;
  pair: boolean;
  /** High card, then the low card (equal when the hand is a pair). */
  hi: number;
  lo: number;
}

/** >0 when a is the better two-card hand (pair > high card). */
export function compareLow2(a: Low2, b: Low2): number {
  if (a.pair !== b.pair) return a.pair ? 1 : -1;
  if (a.hi !== b.hi) return a.hi > b.hi ? 1 : -1;
  if (!a.pair && a.lo !== b.lo) return a.lo > b.lo ? 1 : -1;
  if (a.wilds !== b.wilds) return a.wilds < b.wilds ? 1 : -1;
  return 0;
}

export const low2Label = (h: Low2): string => {
  const tok = (r: number) => (r === 10 ? '10' : r === 11 ? 'J' : r === 12 ? 'Q' : r === 13 ? 'K' : r === 14 ? 'A' : String(r));
  return h.pair ? `Pair of ${tok(h.hi)}s` : `${tok(h.hi)}-${tok(h.lo)} high`;
};

/**
 * The two-card hand Pai Gow compares: a pair, or high card. A wild card may
 * only be used to make the pair; with no pair it plays as printed.
 */
export function evalLow2(cards: Card[], rules: GameRules = CASINO_RULES): Low2 {
  const n = 2;
  const opts = buildOpts(cards, n, false, rules);
  let best: Low2 | null = null;
  for (const a of opts[0])
    for (const b of opts[1]) {
      if (a.bug || b.bug) continue;
      const ra = rankOf(a.idx);
      const rb = rankOf(b.idx);
      const wa = a.wild === 1;
      const wb = b.wild === 1;
      if ((wa || wb) && ra !== rb) continue;
      const w = a.wild + b.wild;
      const cand: Low2 = {
        printed: [cards[0], cards[1]],
        final: [a.idx, b.idx],
        wildFlags: [wa, wb],
        wilds: w,
        natural: w === 0,
        pair: ra === rb,
        hi: Math.max(ra, rb),
        lo: Math.min(ra, rb),
      };
      if (!best || compareLow2(cand, best) > 0) best = cand;
    }
  return best!;
}

/** Rank of the paired rank in a hand whose category is PAIR (0 when there is no pair). */
export function pairRankOf(h: { cat: number; final: Card[] }): number {
  const cnt = new Array<number>(15).fill(0);
  for (const c of h.final) cnt[rankOf(c)]++;
  for (let r = 14; r >= 2; r--) if (cnt[r] >= 2) return r;
  return 0;
}

/** Highest printed-or-final rank in the hand. */
export function topRankOf(h: { final: Card[] }): number {
  let hi = 0;
  for (const c of h.final) hi = Math.max(hi, rankOf(c));
  return hi;
}

export interface Best4of5 {
  hand: SmallHand;
  /** Index into the five cards of the card that is left out. */
  discard: number;
}

/** The best four-card hand out of five (Crazy 4 Poker). */
export function best4of5(cards: Card[], rules: GameRules = CASINO_RULES): Best4of5 {
  let best: Best4of5 | null = null;
  for (let k = 0; k < cards.length; k++) {
    const sub = cards.filter((_, i) => i !== k);
    const h = evalSmall(sub, 4, rules);
    if (!best || compareSmall(h, best.hand) > 0) best = { hand: h, discard: k };
  }
  return best!;
}
