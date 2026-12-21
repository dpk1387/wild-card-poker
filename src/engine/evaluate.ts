// The hand evaluator: a direct TypeScript port of the verified C++ engine
// (legacy/wild_equity.cpp). It scores one hand with the full showdown order:
//
//   category -> fewest wild cards -> strength of the actual cards -> kickers
//
// A wild card may never be a kicker, a 4 may change rank or suit but not both
// (unless the other four cards are natural to the straight flush), a 2 is never
// an ace, and a wild 2 and a wild 5 may not represent the same rank.
//
// The port keeps the C++ structure (option table, filtered wild assignments,
// 5-card key) so it stays close to native speed and can be validated hand for
// hand against the native binary.

import { Card, makeCard, rankOf, suitOf } from './cards';
import { GameRules } from './rules';

/** The evaluator switches each house rule flips; everything else is fixed. */
type WildRules = Pick<GameRules, 'two' | 'three' | 'four' | 'five' | 'six' | 'quadsCap' | 'fiveKind'>;
const NO_RULES: WildRules = { two: 'king', three: 'wild', four: 'four', five: 'wild', six: 'natural', quadsCap: false, fiveKind: 'forbidden' };

export const HIGH = 0;
export const PAIR = 1;
export const TWO_PAIR = 2;
export const TRIPS = 3;
export const STRAIGHT = 4;
export const FULL_HOUSE = 5;
export const FLUSH = 6;
export const QUADS = 7;
export const FIVE_KIND = 8;
export const STRAIGHT_FLUSH = 9;
export const ROYAL = 10;

export const CATEGORY_LABELS = [
  'High card',
  'One pair',
  'Two pair',
  'Three of a kind',
  'Straight',
  'Full house',
  'Flush',
  'Four of a kind',
  'Five of a kind',
  'Straight flush',
  'Royal flush',
] as const;

// ---------------------------------------------------------------- ladder ---

// The player's own copy of the rules puts the full house above the flush.
// Set false for the printed rulebook order (flush above full house).
let gFhOverFlush = true;

export function setLadder(fhOverFlush: boolean): void {
  gFhOverFlush = fhOverFlush;
}

export function ladderIsFhOverFlush(): boolean {
  return gFhOverFlush;
}

/** Category strength under the active ladder. Always a strict ordering. */
export function catRank(c: number): number {
  if (!gFhOverFlush) return c;
  if (c === FLUSH) return FULL_HOUSE;
  if (c === FULL_HOUSE) return FLUSH;
  return c;
}

export interface HandView {
  cat: number;
  /** How many wild cards the chosen five-card hand actually uses. */
  wilds: number;
  /** Packed tiebreak, five rank nibbles. */
  tb: number;
  /** The five printed cards, in the order the assignment found them. */
  printed: Card[];
  /** The same five slots as represented (wilds replaced by what they stand for). */
  final: Card[];
  /** True for the slots that used a wild card. */
  wildFlags: boolean[];
  /** True for the slots whose printed card was one of the hole cards. */
  holeFlags: boolean[];
  /** True when the hand exists as printed, with no wild at all. */
  natural: boolean;
}

// -------------------------------------------------------------- 5-card key --

const cnt = new Int32Array(15);
const distinct = new Int32Array(5);
const order = new Int32Array(5);

let v5cat = -1;
let v5tb = 0;

/** Scores one five-card assignment. Sets v5cat / v5tb; v5cat < 0 = illegal. */
function key5(c: Int32Array | number[], wf: Uint8Array | number[]): void {
  cnt.fill(0);
  const s0 = c[0] & 3;
  let fl = true;
  for (let i = 0; i < 5; i++) {
    cnt[2 + (c[i] >> 2)]++;
    if ((c[i] & 3) !== s0) fl = false;
  }
  let nd = 0;
  for (let r = 2; r <= 14; r++) if (cnt[r]) distinct[nd++] = r;

  let st = false;
  let hi = 0;
  if (nd === 5) {
    if (distinct[0] === 2 && distinct[1] === 3 && distinct[2] === 4 && distinct[3] === 5 && distinct[4] === 14) {
      st = true;
      hi = 5;
    } else {
      let ok = true;
      for (let i = 1; i < 5; i++) if (distinct[i] !== distinct[0] + i) ok = false;
      if (ok) {
        st = true;
        hi = distinct[4];
      }
    }
  }

  let cat: number;
  if (fl && st) cat = hi === 14 ? ROYAL : STRAIGHT_FLUSH;
  else {
    let mx = 0;
    let pairs = 0;
    let trips = 0;
    for (let r = 2; r <= 14; r++) {
      if (cnt[r] > mx) mx = cnt[r];
      if (cnt[r] === 2) pairs++;
      if (cnt[r] === 3) trips++;
    }
    if (mx === 5) cat = FIVE_KIND;
    else if (mx === 4) cat = QUADS;
    else if (fl) cat = FLUSH;
    else if (trips === 1 && pairs === 1) cat = FULL_HOUSE;
    else if (st) cat = STRAIGHT;
    else if (trips === 1) cat = TRIPS;
    else if (pairs === 2) cat = TWO_PAIR;
    else if (pairs === 1) cat = PAIR;
    else cat = HIGH;
  }

  // A wild card must be part of the hand that is made, never a kicker.
  if (cat === HIGH) {
    for (let i = 0; i < 5; i++)
      if (wf[i]) {
        v5cat = -1;
        return;
      }
  } else if (
    cat === PAIR ||
    cat === TWO_PAIR ||
    cat === TRIPS ||
    cat === FULL_HOUSE ||
    cat === QUADS ||
    cat === FIVE_KIND
  ) {
    for (let i = 0; i < 5; i++) {
      if (wf[i] && cnt[2 + (c[i] >> 2)] < 2) {
        v5cat = -1;
        return;
      }
    }
  }

  // Tiebreak: ranks ordered by (count desc, rank desc), five nibbles.
  let no = 0;
  const simple = cat === STRAIGHT || cat === FLUSH || cat === STRAIGHT_FLUSH || cat === ROYAL;
  if (simple) {
    // A straight is measured from its top card, so the wheel (5-high) sits below 6-high.
    const straight = cat === STRAIGHT || cat === STRAIGHT_FLUSH || cat === ROYAL;
    if (straight) order[no++] = hi;
    for (let r = 14; r >= 2 && no < 5; r--) {
      if (straight && r === hi) continue;
      for (let m = 0; m < cnt[r] && no < 5; m++) order[no++] = r;
    }
  } else {
    for (let k = 5; k >= 1; k--)
      for (let r = 14; r >= 2; r--) if (cnt[r] === k) for (let m = 0; m < k; m++) order[no++] = r;
  }
  for (let i = no; i < 5; i++) order[i] = 2;

  let tb = 0;
  for (let i = 0; i < 5; i++) tb = (tb << 4) | (order[i] - 2);
  v5cat = cat;
  v5tb = tb;
}

// ------------------------------------------------------------- options -----

export interface Option {
  idx: Card;
  wild: number;
  bug: number;
  /** 1 when this reading spends one of the two six-wild slots (rule 3.5). */
  six?: number;
}

/** True when this rank has been switched off as a wild card. */
function natural(rank: number, rules: WildRules): boolean {
  if (rank === 2) return rules.two === 'natural';
  if (rank === 3) return rules.three === 'natural';
  if (rank === 4) return rules.four === 'natural';
  if (rank === 5) return rules.five === 'natural';
  if (rank === 6) return false;
  return false;
}

export function buildOpts(h: Card[], n: number, noWild: boolean, rules: WildRules = NO_RULES): Option[][] {
  const pr = new Int32Array(n);
  const suitCnt = new Int32Array(4);
  for (let i = 0; i < n; i++) {
    pr[i] = rankOf(h[i]);
    suitCnt[suitOf(h[i])]++;
  }
  const out: Option[][] = [];
  for (let i = 0; i < n; i++) {
    const c = h[i];
    const r = rankOf(c);
    const s = suitOf(c);
    const list: Option[] = [];
    if (noWild || r > 6 || r < 2 || natural(r, rules)) {
      list.push({ idx: c, wild: 0, bug: 0 });
    } else if (r === 2) {
      const hi = rules.two === 'ace' ? 14 : 13;
      for (let rr = 2; rr <= hi; rr++) list.push({ idx: makeCard(rr, s), wild: rr !== 2 ? 1 : 0, bug: 0 });
    } else if (r === 3) {
      // A 3 only changes suit; "uncounted" keeps that wild out of the wild limit.
      const w = rules.three === 'uncounted' ? 0 : 1;
      for (let ss = 0; ss < 4; ss++) list.push({ idx: makeCard(3, ss), wild: ss !== s ? w : 0, bug: 0 });
    } else if (r === 4) {
      list.push({ idx: c, wild: 0, bug: 0 });
      for (let rr = 2; rr <= 14; rr++) if (rr !== 4) list.push({ idx: makeCard(rr, s), wild: 1, bug: 1 });
      for (let ss = 0; ss < 4; ss++) if (ss !== s) list.push({ idx: makeCard(4, ss), wild: 1, bug: 1 });
      // Rank and suit together only with four natural cards of the new suit.
      for (let ss = 0; ss < 4; ss++)
        if (ss !== s && suitCnt[ss] >= 4)
          for (let rr = 2; rr <= 14; rr++) if (rr !== 4) list.push({ idx: makeCard(rr, ss), wild: 1, bug: 1 });
    } else if (r === 6) {
      // Rule 3.5: a 6 may stand for T to A, keeping its suit.
      list.push({ idx: c, wild: 0, bug: 0 });
      for (let rr = 10; rr <= 14; rr++) list.push({ idx: makeCard(rr, s), wild: 1, bug: 0, six: 1 });
    } else {
      list.push({ idx: c, wild: 0, bug: 0 });
      for (let j = 0; j < n; j++) {
        const rr = pr[j];
        if (rr === 5) continue;
        const cand = makeCard(rr, s);
        let dup = false;
        for (let m = 0; m < list.length; m++) if (list[m].idx === cand) dup = true;
        if (!dup) list.push({ idx: cand, wild: 1, bug: 0 });
      }
    }
    out.push(list);
  }
  return out;
}

// ------------------------------------------------------------- sub-eval ----
//
// For one five-card subset of the seven, walk every reading of its wild cards.
// The filter below drops readings that can only produce a hand no better than
// one already reachable, which is what makes the whole thing fast enough for
// real-time equity. It removes no best hand: it only drops dominated ones.

class SubEval {
  pr = new Int32Array(5);
  hidx = new Int32Array(5);
  cur = new Int32Array(5);
  wf = new Uint8Array(5);
  slot = new Int32Array(5);
  nslot = 0;
  has4 = false;
  ban25 = false;
  wildCap = 3;
  bugCap = 2;
  sixCap = 2;
  twoAsAce = false;
  fourAsAce = false;
  quadsCap = false;
  fiveKindAllowed = false;

  opts: Option[][] = [];
  fo: Option[][] = [[], [], [], [], []];
  nfo = new Int32Array(5);

  bRank = -1;
  bCat = -1;
  bW = 99;
  bTb = -1;
  bCur = new Int32Array(5);
  bWf = new Uint8Array(5);

  reset(): void {
    this.bRank = -1;
    this.bCat = -1;
    this.bW = 99;
    this.bTb = -1;
  }

  buildFilter(hand: Card[], n: number): void {
    const pr = this.pr;
    let handRanks = 0;
    for (let i = 0; i < n; i++) handRanks |= 1 << rankOf(hand[i]);
    const suitCnt = [0, 0, 0, 0];
    let flex = 0;
    for (let i = 0; i < 5; i++) {
      const r = rankOf(pr[i]);
      suitCnt[suitOf(pr[i])]++;
      if (r === 3 || r === 4) flex++;
    }
    let win = 0;
    for (let w = 0; w < 11; w++) {
      const ace = w === 0;
      const lo = ace ? 2 : w + 1;
      const hi = ace ? 5 : w + 5;
      let place = 0;
      for (let i = 0; i < 5; i++) {
        const r = rankOf(pr[i]);
        let can: boolean;
        if (r === 3) can = lo <= 3 && 3 <= hi;
        else if (r === 4) can = true;
        else if (r === 2) can = hi >= 2;
        else if (r === 6) can = (lo <= 6 && 6 <= hi) || hi >= 10;
        else if (r === 5) {
          can = false;
          for (let rr = lo; rr <= hi; rr++)
            if (handRanks & (1 << rr)) {
              can = true;
              break;
            }
          if (ace && handRanks & (1 << 14)) can = true;
        } else can = (lo <= r && r <= hi) || (ace && r === 14);
        if (can) place++;
      }
      if (place >= 5) {
        for (let rr = lo; rr <= hi; rr++) win |= 1 << rr;
        if (ace) win |= 1 << 14;
      }
    }
    for (let p = 0; p < this.nslot; p++) {
      const pos = this.slot[p];
      const hp = this.hidx[pos];
      // Highest printed rank among the other four cards of this subset.
      let otherTop = 0;
      for (let i = 0; i < 5; i++)
        if (i !== pos) {
          const q = rankOf(pr[i]);
          if (q > otherTop) otherTop = q;
        }
      const r0 = rankOf(pr[pos]);
      const s0 = suitOf(pr[pos]);
      const src = this.opts[hp];
      const dst = this.fo[p];
      let k = 0;
      for (let j = 0; j < src.length; j++) {
        const o = src[j];
        if (!o.wild) {
          dst[k++] = o;
          continue;
        }
        const rr = rankOf(o.idx);
        const ss = suitOf(o.idx);
        let ok: boolean;
        if (r0 === 2) {
          ok = suitCnt[s0] + flex >= 5 || ((handRanks >> rr) & 1) === 1 || ((win >> rr) & 1) === 1;
          // An ace outranks anything printed, so that reading is never dominated.
          if (!ok && this.twoAsAce && rr > otherTop) ok = true;
        } else if (r0 === 3) {
          ok = suitCnt[ss] + flex >= 5;
        } else if (r0 === 4) {
          const rc = rr !== 4;
          const sc = ss !== s0;
          if (rc && sc) ok = suitCnt[ss] >= 4 && ((win >> rr) & 1) === 1;
          else if (rc) ok = ((win >> rr) & 1) === 1 || (this.fourAsAce && rr === 14);
          else if (sc) ok = suitCnt[ss] + flex >= 5;
          else ok = false;
        } else {
          ok = true; // a 5 only ever copies a printed rank
        }
        if (ok) dst[k++] = o;
      }
      dst.length = k;
      this.nfo[p] = k;
    }
  }

  leaf(w: number): void {
    const pr = this.pr;
    const cur = this.cur;
    const wf = this.wf;
    if (this.has4) {
      for (let i = 0; i < 5; i++) {
        const p = pr[i];
        const s = suitOf(p);
        const rr = rankOf(cur[i]);
        const ss = suitOf(cur[i]);
        if (rankOf(p) === 4 && rr !== 4 && ss !== s) {
          // Rank and suit both moved: only a straight flush may use that.
          for (let j = 0; j < 5; j++)
            if (j !== i) {
              const q = pr[j];
              const rq = rankOf(q);
              const sq = suitOf(q);
              const r2 = rankOf(cur[j]);
              const s2 = suitOf(cur[j]);
              const nat = rq === 2 ? r2 === 2 : rq === 3 ? s2 === sq : r2 === rq && s2 === sq;
              if (!nat || s2 !== ss) return;
            }
        }
      }
    }
    if (this.ban25) {
      for (let i = 0; i < 5; i++)
        for (let j = i + 1; j < 5; j++) {
          const ra = rankOf(pr[i]);
          const rb = rankOf(pr[j]);
          if (
            wf[i] &&
            wf[j] &&
            rankOf(cur[i]) === rankOf(cur[j]) &&
            ((ra === 2 && rb === 5) || (ra === 5 && rb === 2))
          )
            return;
        }
    }
    key5(cur, wf);
    if (v5cat < 0) return;
    // Rule 9.1, the quads half: four of a kind may not lean on two wilds. The
    // other readings of this subset are still searched, so the hand falls back
    // to trips or two pair instead of disappearing.
    if (this.quadsCap && v5cat === QUADS && w > 1) return;
    // Five of a kind is forbidden under the current default: the reading is
    // dropped and the hand falls back to the best other reading (usually
    // quads with the wild kept, or a straight flush when one exists).
    if (!this.fiveKindAllowed && v5cat === FIVE_KIND) return;
    if (this.has4) {
      for (let i = 0; i < 5; i++) {
        const p = pr[i];
        if (rankOf(p) !== 4) continue;
        const rc = rankOf(cur[i]) !== 4;
        const sc = suitOf(cur[i]) !== suitOf(p);
        const sf = v5cat === STRAIGHT_FLUSH || v5cat === ROYAL;
        if (rc && sc && !sf) return;
        if (rc && !sc && !sf && v5cat !== STRAIGHT && !(this.fourAsAce && rankOf(cur[i]) === 14)) return;
        if (!rc && sc && !sf && v5cat !== FLUSH) return;
      }
    }
    const cr = catRank(v5cat);
    if (cr > this.bRank || (cr === this.bRank && (w < this.bW || (w === this.bW && v5tb > this.bTb)))) {
      this.bRank = cr;
      this.bCat = v5cat;
      this.bW = w;
      this.bTb = v5tb;
      this.bCur.set(cur);
      this.bWf.set(wf);
    }
  }

  go(p: number, w: number, bugs: number, sixes: number): void {
    if (p === this.nslot) {
      this.leaf(w);
      return;
    }
    const pos = this.slot[p];
    const list = this.fo[p];
    const k = this.nfo[p];
    for (let i = 0; i < k; i++) {
      const o = list[i];
      const nw = w + o.wild;
      const nb = bugs + o.bug;
      const n6 = sixes + (o.six ? 1 : 0);
      if (nw > this.wildCap || nb > this.bugCap || n6 > this.sixCap) continue;
      this.cur[pos] = o.idx;
      this.wf[pos] = o.wild;
      this.go(p + 1, nw, nb, n6);
    }
    this.cur[pos] = this.pr[pos];
    this.wf[pos] = 0;
  }
}

// ------------------------------------------------------------ entry point --

/**
 * Best hand from `cards` (5 to 8; eight is three hole cards plus a full board).
 * `holeMask` marks which cards are hole cards
 * (the chosen five must include at least one). `noWild` ranks the printed
 * cards only. `wildCap`/`bugCap` lower the global three-wild, two-bug limits,
 * as the PLO adaptations do.
 */
export function bestHand(
  cards: Card[],
  n: number,
  holeMask = 0,
  noWild = false,
  wildCap = 3,
  bugCap = 2,
  rules: WildRules = NO_RULES,
): HandView | null {
  if (n < 5 || n > 8) return null;
  let bRank = -1;
  let bCat = -1;
  let bW = 99;
  let bTb = -1;
  let bPrinted: Card[] | null = null;
  let bFinal: Card[] | null = null;
  let bFlags: boolean[] | null = null;
  let bHoles: boolean[] | null = null;

  const opts = buildOpts(cards, n, noWild, rules);
  const ev = new SubEval();
  ev.opts = opts;
  ev.wildCap = wildCap;
  ev.bugCap = bugCap;
  ev.sixCap = 2;
  ev.twoAsAce = rules.two === 'ace';
  ev.fourAsAce = rules.four === 'ace';
  ev.quadsCap = rules.quadsCap === true;
  ev.fiveKindAllowed = rules.fiveKind === 'allowed';
  const sub = new Int32Array(5);
  const idx = new Int32Array(5);
  const zeroWf = new Uint8Array(5);

  const take = (
    cat: number,
    w: number,
    tb: number,
    printed: Card[],
    final: Card[],
    flags: boolean[],
    holes: boolean[],
  ) => {
    if (cat === FIVE_KIND && rules.fiveKind !== 'allowed') return;
    const r = catRank(cat);
    if (r > bRank || (r === bRank && (w < bW || (w === bW && tb > bTb)))) {
      bRank = r;
      bCat = cat;
      bW = w;
      bTb = tb;
      bPrinted = printed;
      bFinal = final;
      bFlags = flags;
      bHoles = holes;
    }
  };

  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const m = (1 << a) | (1 << b) | (1 << c) | (1 << d) | (1 << e);
            if (holeMask && !(m & holeMask)) continue;
            idx[0] = a;
            idx[1] = b;
            idx[2] = c;
            idx[3] = d;
            idx[4] = e;
            sub[0] = cards[a];
            sub[1] = cards[b];
            sub[2] = cards[c];
            sub[3] = cards[d];
            sub[4] = cards[e];

            ev.nslot = 0;
            ev.has4 = false;
            let n2 = 0;
            let n5 = 0;
            for (let i = 0; i < 5; i++) {
              const card = sub[i];
              ev.pr[i] = card;
              ev.cur[i] = card;
              ev.wf[i] = 0;
              ev.hidx[i] = idx[i];
              const r = rankOf(card);
              if (r === 4) ev.has4 = true;
              if (r === 2) n2++;
              if (r === 5) n5++;
              if (!noWild && r >= 2 && r <= 5) ev.slot[ev.nslot++] = i;
            }
            ev.ban25 = n2 > 0 && n5 > 0;

            if (ev.nslot === 0) {
              key5(sub, zeroWf);
              if (v5cat >= 0) {
                const printed = Array.from(sub);
                take(
                  v5cat,
                  0,
                  v5tb,
                  printed,
                  printed.slice(),
                  [false, false, false, false, false],
                  [0, 1, 2, 3, 4].map((i) => ((holeMask >> idx[i]) & 1) === 1),
                );
              }
              continue;
            }

            ev.reset();
            ev.buildFilter(cards, n);
            ev.go(0, 0, 0, 0);
            if (ev.bRank < 0) continue;
            const printed = Array.from(ev.pr);
            const final = Array.from(ev.bCur);
            const flags = [0, 1, 2, 3, 4].map((i) => ev.bWf[i] === 1);
            const holes = [0, 1, 2, 3, 4].map((i) => ((holeMask >> idx[i]) & 1) === 1);
            take(ev.bCat, ev.bW, ev.bTb, printed, final, flags, holes);
          }

  if (bCat < 0 || !bPrinted || !bFinal || !bFlags || !bHoles) return null;

  return {
    cat: bCat,
    wilds: bW,
    tb: bTb,
    printed: bPrinted,
    final: bFinal,
    wildFlags: bFlags,
    holeFlags: bHoles,
    natural: bW === 0,
  };
}

/**
 * PLO: exactly two hole cards and three board cards. `wildCap`/`bugCap`
 * default to the Omaha adaptation's two wilds and one bug.
 */
export function bestPLO(
  hole: Card[],
  board: Card[],
  noWild = false,
  wildCap = 2,
  bugCap = 1,
  rules: WildRules = NO_RULES,
): HandView | null {
  if (hole.length < 2 || board.length < 3) return null;
  const better = (a: HandView, b: HandView): boolean => {
    const ra = catRank(a.cat);
    const rb = catRank(b.cat);
    if (ra !== rb) return ra > rb;
    if (a.wilds !== b.wilds) return a.wilds < b.wilds;
    return a.tb > b.tb;
  };
  let best: HandView | null = null;
  for (let i = 0; i < hole.length - 1; i++)
    for (let j = i + 1; j < hole.length; j++)
      for (let a = 0; a < board.length - 2; a++)
        for (let b = a + 1; b < board.length - 1; b++)
          for (let c = b + 1; c < board.length; c++) {
            const v = bestHand(
              [hole[i], hole[j], board[a], board[b], board[c]],
              5,
              0,
              noWild,
              wildCap,
              bugCap,
              rules,
            );
            if (v && (!best || better(v, best))) best = v;
          }
  return best;
}

/** Super Hold'em (rulebook 10.2): one wild and one bug, not three and two. */
export const SUPER_WILD_CAP = 1;
export const SUPER_BUG_CAP = 1;

/**
 * Super Hold'em: three hole cards and five board cards, one, two or all three
 * hole cards play, and the board alone never does. The wild caps are the ones
 * 10.2.3 sets for the variant.
 */
export function bestSuper(
  hole: Card[],
  board: Card[],
  noWild = false,
  wildCap = SUPER_WILD_CAP,
  bugCap = SUPER_BUG_CAP,
  rules: WildRules = NO_RULES,
): HandView | null {
  if (hole.length < 1 || board.length < 2) return null;
  return bestHand(
    [...hole, ...board],
    hole.length + board.length,
    (1 << hole.length) - 1,
    noWild,
    wildCap,
    bugCap,
    rules,
  );
}
