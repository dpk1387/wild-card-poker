// Add N fresh boards to every heads-up matchup square. This is a direct C
// port of the TypeScript evaluator (src/engine/evaluate.ts, bestHand for the
// seven-card Hold'em case) and of the board sampler in src/engine/headsup.ts
// (mulberry32 + full Fisher-Yates on the 48 live cards). The C version is
// only here for speed: adding 15,000 boards to each of the 14,365 squares of
// both rule sets is ~430 million hand evaluations, days of work in JS.
//
//   gcc -O3 -march=native -pthread -o /tmp/headsup_topup tools/headsup_topup.c
//   /tmp/headsup_topup <added-boards-per-square> <forbidden|allowed> <out.jsonl> [threads]
//   /tmp/headsup_topup --cell <hero> <rival> <boards-per-group> <seed> <forbidden|allowed>
//   /tmp/headsup_topup --eval <forbidden|allowed>          (reads 7 card ids per line)
//
// The grid mode's argument is the number of boards to add to each square; it
// is split evenly over the square's live combo-pair groups (rounded), so the
// row's boards entry is that square's actual added board count.
//
//   /tmp/headsup_topup --to-group <forbidden|allowed> <plan.txt> <out.jsonl> [threads]
//
// --to-group tops every pair group (blocker matchup) up by a per-cell count
// read from plan.txt (one added-boards-per-group integer per cell, in cell
// order; 0 marks a cell to leave alone). It is resumable: cells already in
// out.jsonl are skipped, a torn last line is cut off, and every finished cell
// is appended and flushed at once, so the same command can simply be run
// again after an interruption. Its seeds use a separate mix
// ((k * 0x9e3779b1) + 0x7f4a7c15) so the new boards are independent of the
// samples already stored.
// bestHand7Fast is the hot-path evaluator; --cross compares it with the
// reference bestHand7 on random/wild-heavy hands and --leafverify does the
// same exhaustively for every 5-card printed hand x wild mask against key5.
//
// Output: one JSON object per cell, {"k": i*169+j, "row": [share,win,chop,loss,0,0,boards]},
// from the lower-indexed hand's point of view, matching tools/resolve_headsup.ts.
// The seed for the added boards is ((k * 0x27d4eb2d) + 0x165667b1) >>> 0, a
// different mix from the one the original solves used, so the new boards are an
// independent sample that is averaged with the stored rows by tools/merge_headsup_topup.py.
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <pthread.h>
#include <time.h>
#include <unistd.h>

#define HIGH 0
#define PAIR 1
#define TWO_PAIR 2
#define TRIPS 3
#define STRAIGHT 4
#define FULL_HOUSE 5
#define FLUSH 6
#define QUADS 7
#define FIVE_KIND 8
#define STRAIGHT_FLUSH 9
#define ROYAL 10

static inline int rankOf(int c) { return 2 + (c >> 2); }
static inline int suitOf(int c) { return c & 3; }
static inline int makeCard(int r, int s) { return ((r - 2) << 2) | s; }

/* Rule switches this tool supports: DEFAULT_RULES (2 -> K, 3 wild, 4 bug only, 5 wild,
 * quads cap on) with five of a kind either forbidden or allowed. */
static int g_twoAsAce = 0;
static int g_fourAsAce = 0;
static int g_quadsCap = 1;
static int g_fiveKindAllowed = 0;
static int g_fhOverFlush = 1;
static unsigned long long g_cSub, g_cLeaf, g_cKey5, g_cGo, g_cFilter;
static unsigned long long g_nslotHist[6], g_k0Sum, g_kMax, g_subWith[5][6], g_leafByN[6];

static inline int catRank(int c) {
  if (!g_fhOverFlush) return c;
  if (c == FLUSH) return FULL_HOUSE;
  if (c == FULL_HOUSE) return FLUSH;
  return c;
}

/* ------------------------------------------------------------- 5-card key */
static int key5(const int *c, const int *wf, int *tbOut) {
  int cnt[15] = {0};
  int distinct[5];
  int order[5];
  int s0 = c[0] & 3;
  int fl = 1;
  for (int i = 0; i < 5; i++) {
    cnt[2 + (c[i] >> 2)]++;
    if ((c[i] & 3) != s0) fl = 0;
  }
  int nd = 0;
  for (int r = 2; r <= 14; r++) if (cnt[r]) distinct[nd++] = r;
  int st = 0, hi = 0;
  if (nd == 5) {
    if (distinct[0] == 2 && distinct[1] == 3 && distinct[2] == 4 && distinct[3] == 5 && distinct[4] == 14) {
      st = 1; hi = 5;
    } else {
      int ok = 1;
      for (int i = 1; i < 5; i++) if (distinct[i] != distinct[0] + i) ok = 0;
      if (ok) { st = 1; hi = distinct[4]; }
    }
  }
  int cat;
  if (fl && st) cat = hi == 14 ? ROYAL : STRAIGHT_FLUSH;
  else {
    int mx = 0, pairs = 0, trips = 0;
    for (int r = 2; r <= 14; r++) {
      if (cnt[r] > mx) mx = cnt[r];
      if (cnt[r] == 2) pairs++;
      if (cnt[r] == 3) trips++;
    }
    if (mx == 5) cat = FIVE_KIND;
    else if (mx == 4) cat = QUADS;
    else if (fl) cat = FLUSH;
    else if (trips == 1 && pairs == 1) cat = FULL_HOUSE;
    else if (st) cat = STRAIGHT;
    else if (trips == 1) cat = TRIPS;
    else if (pairs == 2) cat = TWO_PAIR;
    else if (pairs == 1) cat = PAIR;
    else cat = HIGH;
  }
  if (cat == HIGH) {
    for (int i = 0; i < 5; i++) if (wf[i]) return -1;
  } else if (cat == PAIR || cat == TWO_PAIR || cat == TRIPS || cat == FULL_HOUSE || cat == QUADS || cat == FIVE_KIND) {
    for (int i = 0; i < 5; i++) if (wf[i] && cnt[2 + (c[i] >> 2)] < 2) return -1;
  }
  int no = 0;
  int simple = cat == STRAIGHT || cat == FLUSH || cat == STRAIGHT_FLUSH || cat == ROYAL;
  if (simple) {
    int straight = cat == STRAIGHT || cat == STRAIGHT_FLUSH || cat == ROYAL;
    if (straight) order[no++] = hi;
    for (int r = 14; r >= 2 && no < 5; r--) {
      if (straight && r == hi) continue;
      for (int m = 0; m < cnt[r] && no < 5; m++) order[no++] = r;
    }
  } else {
    for (int k = 5; k >= 1; k--)
      for (int r = 14; r >= 2; r--)
        if (cnt[r] == k) for (int m = 0; m < k; m++) order[no++] = r;
  }
  for (int i = no; i < 5; i++) order[i] = 2;
  int tb = 0;
  for (int i = 0; i < 5; i++) tb = (tb << 4) | (order[i] - 2);
  *tbOut = tb;
  return cat;
}

/* ---------------------------------------------------------------- options */
typedef struct { int16_t idx; uint8_t wild; uint8_t bug; } Option;

/* Build the reading options for each card of the 7-card hand. Returns the count per card. */
static void buildOpts(const int *h, int n, Option opts[8][64], int nopts[8]) {
  int pr[8], suitCnt[4] = {0};
  for (int i = 0; i < n; i++) { pr[i] = rankOf(h[i]); suitCnt[suitOf(h[i])]++; }
  for (int i = 0; i < n; i++) {
    int c = h[i], r = rankOf(c), s = suitOf(c), len = 0;
    Option *list = opts[i];
    if (r > 5 || r < 2) {
      list[len++] = (Option){(int16_t)c, 0, 0};
    } else if (r == 2) {
      int hi = g_twoAsAce ? 14 : 13;
      for (int rr = 2; rr <= hi; rr++) list[len++] = (Option){(int16_t)makeCard(rr, s), (uint8_t)(rr != 2), 0};
    } else if (r == 3) {
      for (int ss = 0; ss < 4; ss++) list[len++] = (Option){(int16_t)makeCard(3, ss), (uint8_t)(ss != s), 0};
    } else if (r == 4) {
      list[len++] = (Option){(int16_t)c, 0, 0};
      for (int rr = 2; rr <= 14; rr++) if (rr != 4) list[len++] = (Option){(int16_t)makeCard(rr, s), 1, 1};
      for (int ss = 0; ss < 4; ss++) if (ss != s) list[len++] = (Option){(int16_t)makeCard(4, ss), 1, 1};
      for (int ss = 0; ss < 4; ss++)
        if (ss != s && suitCnt[ss] >= 4)
          for (int rr = 2; rr <= 14; rr++) if (rr != 4) list[len++] = (Option){(int16_t)makeCard(rr, ss), 1, 1};
    } else {
      list[len++] = (Option){(int16_t)c, 0, 0};
      for (int j = 0; j < n; j++) {
        int rr = pr[j];
        if (rr == 5) continue;
        int cand = makeCard(rr, s), dup = 0;
        for (int m = 0; m < len; m++) if (list[m].idx == cand) dup = 1;
        if (!dup) list[len++] = (Option){(int16_t)cand, 1, 0};
      }
    }
    nopts[i] = len;
  }
}

/* ---------------------------------------------------------------- SubEval */
typedef struct {
  int pr[5], hidx[5], cur[5], wf[5], slot[5], nslot;
  int has4, ban25;
  int wildCap, bugCap;
  Option (*opts)[64];
  int (*nopts);
  Option fo[5][64];
  int nfo[5];
  int bRank, bCat, bW, bTb;
} SubEval;

static void buildFilter(SubEval *ev, const int *hand, int n) {
  g_cFilter++;
  int handRanks = 0;
  for (int i = 0; i < n; i++) handRanks |= 1 << rankOf(hand[i]);
  int suitCnt[4] = {0, 0, 0, 0};
  int flex = 0;
  for (int i = 0; i < 5; i++) {
    int r = rankOf(ev->pr[i]);
    suitCnt[suitOf(ev->pr[i])]++;
    if (r == 3 || r == 4) flex++;
  }
  int win = 0;
  for (int w = 0; w < 11; w++) {
    int ace = w == 0;
    int lo = ace ? 2 : w + 1;
    int hi = ace ? 5 : w + 5;
    int place = 0;
    for (int i = 0; i < 5; i++) {
      int r = rankOf(ev->pr[i]);
      int can;
      if (r == 3) can = lo <= 3 && 3 <= hi;
      else if (r == 4) can = 1;
      else if (r == 2) can = hi >= 2;
      else if (r == 5) {
        can = 0;
        for (int rr = lo; rr <= hi; rr++) if (handRanks & (1 << rr)) { can = 1; break; }
        if (ace && (handRanks & (1 << 14))) can = 1;
      } else can = (lo <= r && r <= hi) || (ace && r == 14);
      if (can) place++;
    }
    if (place >= 5) {
      for (int rr = lo; rr <= hi; rr++) win |= 1 << rr;
      if (ace) win |= 1 << 14;
    }
  }
  for (int p = 0; p < ev->nslot; p++) {
    int pos = ev->slot[p];
    int hp = ev->hidx[pos];
    int otherTop = 0;
    for (int i = 0; i < 5; i++)
      if (i != pos) {
        int q = rankOf(ev->pr[i]);
        if (q > otherTop) otherTop = q;
      }
    int r0 = rankOf(ev->pr[pos]);
    int s0 = suitOf(ev->pr[pos]);
    Option *src = ev->opts[hp];
    Option *dst = ev->fo[p];
    int k = 0;
    for (int j = 0; j < ev->nopts[hp]; j++) {
      Option o = src[j];
      if (!o.wild) { dst[k++] = o; continue; }
      int rr = rankOf(o.idx), ss = suitOf(o.idx);
      int ok;
      if (r0 == 2) {
        ok = suitCnt[s0] + flex >= 5 || ((handRanks >> rr) & 1) == 1 || ((win >> rr) & 1) == 1;
        if (!ok && g_twoAsAce && rr > otherTop) ok = 1;
      } else if (r0 == 3) {
        ok = suitCnt[ss] + flex >= 5;
      } else if (r0 == 4) {
        int rc = rr != 4, sc = ss != s0;
        if (rc && sc) ok = suitCnt[ss] >= 4 && ((win >> rr) & 1) == 1;
        else if (rc) ok = ((win >> rr) & 1) == 1 || (g_fourAsAce && rr == 14);
        else if (sc) ok = suitCnt[ss] + flex >= 5;
        else ok = 0;
      } else ok = 1;
      if (ok) dst[k++] = o;
    }
    ev->nfo[p] = k;
  }
}

static void leaf(SubEval *ev, int w) {
  g_cLeaf++; g_leafByN[ev->nslot]++;
  const int *pr = ev->pr, *cur = ev->cur, *wf = ev->wf;
  if (ev->has4) {
    for (int i = 0; i < 5; i++) {
      int p = pr[i], s = suitOf(p), rr = rankOf(cur[i]), ss = suitOf(cur[i]);
      if (rankOf(p) == 4 && rr != 4 && ss != s) {
        for (int j = 0; j < 5; j++)
          if (j != i) {
            int q = pr[j], rq = rankOf(q), sq = suitOf(q), r2 = rankOf(cur[j]), s2 = suitOf(cur[j]);
            int nat = rq == 2 ? r2 == 2 : rq == 3 ? s2 == sq : (r2 == rq && s2 == sq);
            if (!nat || s2 != ss) return;
          }
      }
    }
  }
  if (ev->ban25) {
    for (int i = 0; i < 5; i++)
      for (int j = i + 1; j < 5; j++) {
        int ra = rankOf(pr[i]), rb = rankOf(pr[j]);
        if (wf[i] && wf[j] && rankOf(cur[i]) == rankOf(cur[j]) && ((ra == 2 && rb == 5) || (ra == 5 && rb == 2)))
          return;
      }
  }
  int tb;
  g_cKey5++;
  int cat = key5(cur, wf, &tb);
  if (cat < 0) return;
  if (g_quadsCap && cat == QUADS && w > 1) return;
  if (!g_fiveKindAllowed && cat == FIVE_KIND) return;
  if (ev->has4) {
    for (int i = 0; i < 5; i++) {
      int p = pr[i];
      if (rankOf(p) != 4) continue;
      int rc = rankOf(cur[i]) != 4, sc = suitOf(cur[i]) != suitOf(p);
      int sf = cat == STRAIGHT_FLUSH || cat == ROYAL;
      if (rc && sc && !sf) return;
      if (rc && !sc && !sf && cat != STRAIGHT && !(g_fourAsAce && rankOf(cur[i]) == 14)) return;
      if (!rc && sc && !sf && cat != FLUSH) return;
    }
  }
  int cr = catRank(cat);
  if (cr > ev->bRank || (cr == ev->bRank && (w < ev->bW || (w == ev->bW && tb > ev->bTb)))) {
    ev->bRank = cr; ev->bCat = cat; ev->bW = w; ev->bTb = tb;
  }
}

static void go(SubEval *ev, int p, int w, int bugs) {
  g_cGo++;
  if (p == ev->nslot) { leaf(ev, w); return; }
  int pos = ev->slot[p];
  Option *list = ev->fo[p];
  int k = ev->nfo[p];
  for (int i = 0; i < k; i++) {
    Option o = list[i];
    int nw = w + o.wild, nb = bugs + o.bug;
    if (nw > ev->wildCap || nb > ev->bugCap) continue;
    ev->cur[pos] = o.idx;
    ev->wf[pos] = o.wild;
    go(ev, p + 1, nw, nb);
  }
  ev->cur[pos] = ev->pr[pos];
  ev->wf[pos] = 0;
}

/* Best hand over the 21 five-card subsets of seven cards (holeMask bit 0/1 = the hole cards). */
typedef struct { int cat, wilds, tb; } Best;

static int bestHand7(const int *cards, int holeMask, Best *out) {
  Option opts[8][64];
  int nopts[8];
  buildOpts(cards, 7, opts, nopts);
  SubEval ev;
  memset(&ev, 0, sizeof ev);
  ev.opts = opts;
  ev.nopts = nopts;
  ev.wildCap = 3;
  ev.bugCap = 2;
  int bRank = -1, bCat = -1, bW = 99, bTb = -1;
  int sub[5];
  for (int a = 0; a < 7; a++)
    for (int b = a + 1; b < 7; b++)
      for (int c = b + 1; c < 7; c++)
        for (int d = c + 1; d < 7; d++)
          for (int e = d + 1; e < 7; e++) {
            int m = (1 << a) | (1 << b) | (1 << c) | (1 << d) | (1 << e);
            if (holeMask && !(m & holeMask)) continue;
            int idx[5] = {a, b, c, d, e};
            for (int i = 0; i < 5; i++) sub[i] = cards[idx[i]];
            ev.nslot = 0;
            ev.has4 = 0;
            int n2 = 0, n5 = 0;
            for (int i = 0; i < 5; i++) {
              int card = sub[i], r = rankOf(card);
              ev.pr[i] = card; ev.cur[i] = card; ev.wf[i] = 0; ev.hidx[i] = idx[i];
              if (r == 4) ev.has4 = 1;
              if (r == 2) n2++;
              if (r == 5) n5++;
              if (r >= 2 && r <= 5) ev.slot[ev.nslot++] = i;
            }
            ev.ban25 = n2 > 0 && n5 > 0;
            if (ev.nslot == 0) {
              int zeroWf[5] = {0, 0, 0, 0, 0};
              int tb;
              int cat = key5(sub, zeroWf, &tb);
              if (cat < 0 || (cat == FIVE_KIND && !g_fiveKindAllowed)) continue;
              int r = catRank(cat);
              if (r > bRank || (r == bRank && (0 < bW || (0 == bW && tb > bTb)))) {
                bRank = r; bCat = cat; bW = 0; bTb = tb;
              }
              continue;
            }
            g_cSub++; g_nslotHist[ev.nslot]++;
            ev.bRank = -1; ev.bCat = -1; ev.bW = 99; ev.bTb = -1;
            buildFilter(&ev, cards, 7);
            for (int pp = 0; pp < ev.nslot; pp++) g_subWith[pp][rankOf(ev.pr[ev.slot[pp]])]++;
            go(&ev, 0, 0, 0);
            if (ev.bRank < 0) continue;
            if (ev.bCat == FIVE_KIND && !g_fiveKindAllowed) continue;
            int r = catRank(ev.bCat);
            if (r > bRank || (r == bRank && (ev.bW < bW || (ev.bW == bW && ev.bTb > bTb)))) {
              bRank = r; bCat = ev.bCat; bW = ev.bW; bTb = ev.bTb;
            }
          }
  if (bCat < 0) return 0;
  out->cat = bCat; out->wilds = bW; out->tb = bTb;
  return 1;
}

/* --------------------------------------------------- fast evaluator path */
/* Same semantics as key5 + leaf + go above, restructured for speed: rank and
 * suit counts are maintained incrementally down a flattened option search,
 * the category is read off those counts, and the tiebreak is only built when
 * a leaf can actually beat the best hand so far. The reference path above
 * stays for --verify and the exhaustive --leafverify check. */
static unsigned char g_straightTab[8192];

static void initFastTables(void) {
  for (int m = 0; m < 8192; m++) {
    int best = 0;
    if ((m & 0x100F) == 0x100F) best = 5; /* A-2-3-4-5 */
    for (int hi = 6; hi <= 14; hi++) {
      int need = 0x1F << (hi - 6);
      if ((m & need) == need) best = hi;
    }
    g_straightTab[m] = (unsigned char)best;
  }
}

typedef struct {
  SubEval ev;
  int cnt[15], kinds[6], suitCnt[4], mask, dcount, mx, has4n, fourPos[5];
} FastEval;

static inline void fsAdd(FastEval *f, int card) {
  int r = rankOf(card), su = suitOf(card), k = f->cnt[r];
  if (k) f->kinds[k]--; else { f->mask |= 1 << (r - 2); f->dcount++; }
  f->cnt[r] = k + 1;
  f->kinds[k + 1]++;
  if (k + 1 > f->mx) f->mx = k + 1;
  f->suitCnt[su]++;
}

static inline void fsRem(FastEval *f, int card) {
  int r = rankOf(card), su = suitOf(card), k = f->cnt[r];
  f->kinds[k]--;
  f->cnt[r] = k - 1;
  if (k > 1) f->kinds[k - 1]++; else { f->mask ^= 1 << (r - 2); f->dcount--; }
  if (f->kinds[f->mx] == 0) f->mx--;
  f->suitCnt[su]--;
}

static inline int catFromState(const FastEval *f, int *hiOut) {
  int st = 0, hi = 0;
  if (f->dcount == 5) { hi = g_straightTab[f->mask]; st = hi != 0; }
  int fl = f->suitCnt[0] == 5 || f->suitCnt[1] == 5 || f->suitCnt[2] == 5 || f->suitCnt[3] == 5;
  int cat;
  if (fl && st) cat = hi == 14 ? ROYAL : STRAIGHT_FLUSH;
  else if (f->mx == 5) cat = FIVE_KIND;
  else if (f->mx == 4) cat = QUADS;
  else if (fl) cat = FLUSH;
  else if (f->kinds[3] == 1 && f->kinds[2] == 1) cat = FULL_HOUSE;
  else if (st) cat = STRAIGHT;
  else if (f->kinds[3] == 1) cat = TRIPS;
  else if (f->kinds[2] == 2) cat = TWO_PAIR;
  else if (f->kinds[2] == 1) cat = PAIR;
  else cat = HIGH;
  *hiOut = hi;
  return cat;
}

static inline int tbFromState(const FastEval *f, int cat, int hi) {
  g_cKey5++;
  int order[5], no = 0;
  if (cat == STRAIGHT || cat == STRAIGHT_FLUSH || cat == ROYAL) {
    order[no++] = hi;
    for (int r = 14; r >= 2 && no < 5; r--) {
      if (r == hi) continue;
      for (int m = 0; m < f->cnt[r] && no < 5; m++) order[no++] = r;
    }
  } else if (cat == FLUSH || cat == HIGH) {
    for (int r = 14; r >= 2 && no < 5; r--)
      for (int m = 0; m < f->cnt[r] && no < 5; m++) order[no++] = r;
  } else {
    for (int k = 5; k >= 1; k--)
      for (int r = 14; r >= 2; r--)
        if (f->cnt[r] == k) for (int m = 0; m < k; m++) order[no++] = r;
  }
  for (int i = no; i < 5; i++) order[i] = 2;
  int tb = 0;
  for (int i = 0; i < 5; i++) tb = (tb << 4) | (order[i] - 2);
  return tb;
}

static inline void fastLeaf(FastEval *f, int w) {
  g_cLeaf++;
  SubEval *ev = &f->ev;
  int hi;
  int cat = catFromState(f, &hi);
  if (cat == FIVE_KIND && !g_fiveKindAllowed) return;
  int cr = catRank(cat);
  if (cr < ev->bRank) return;
  if (cr == ev->bRank && w > ev->bW) return;
  if (g_quadsCap && cat == QUADS && w > 1) return;
  if (w) {
    if (cat == HIGH) return;
    if (cat != STRAIGHT && cat != FLUSH && cat != STRAIGHT_FLUSH && cat != ROYAL) {
      for (int i = 0; i < 5; i++)
        if (ev->wf[i] && f->cnt[rankOf(ev->cur[i])] < 2) return;
    }
  }
  if (f->has4n) {
    int sf = cat == STRAIGHT_FLUSH || cat == ROYAL;
    for (int k = 0; k < f->has4n; k++) {
      int i = f->fourPos[k];
      int p = ev->pr[i];
      int rc = rankOf(ev->cur[i]) != 4, sc = suitOf(ev->cur[i]) != suitOf(p);
      if (!rc && !sc) continue;
      if (rc && sc) {
        if (!sf) return;
        int ss = suitOf(ev->cur[i]);
        for (int j = 0; j < 5; j++)
          if (j != i) {
            int q = ev->pr[j], rq = rankOf(q), sq = suitOf(q), r2 = rankOf(ev->cur[j]), s2 = suitOf(ev->cur[j]);
            int nat = rq == 2 ? r2 == 2 : rq == 3 ? s2 == sq : (r2 == rq && s2 == sq);
            if (!nat || s2 != ss) return;
          }
      } else if (rc) {
        if (!sf && cat != STRAIGHT && !(g_fourAsAce && rankOf(ev->cur[i]) == 14)) return;
      } else {
        if (!sf && cat != FLUSH) return;
      }
    }
  }
  if (ev->ban25) {
    for (int i = 0; i < 5; i++)
      if (ev->wf[i])
        for (int j = i + 1; j < 5; j++) {
          int ra = rankOf(ev->pr[i]), rb = rankOf(ev->pr[j]);
          if (ev->wf[j] && rankOf(ev->cur[i]) == rankOf(ev->cur[j]) && ((ra == 2 && rb == 5) || (ra == 5 && rb == 2)))
            return;
        }
  }
  int tb = tbFromState(f, cat, hi);
  if (cr > ev->bRank || w < ev->bW || (w == ev->bW && tb > ev->bTb)) {
    ev->bRank = cr; ev->bCat = cat; ev->bW = w; ev->bTb = tb;
  }
}

#define FS_APPLY(level, o) do { \
    int p_ = ev->slot[level]; \
    fsRem(f, ev->pr[p_]); fsAdd(f, (o).idx); \
    ev->cur[p_] = (o).idx; ev->wf[p_] = (o).wild; \
  } while (0)
#define FS_UNDO(level, o) do { \
    int p_ = ev->slot[level]; \
    fsRem(f, (o).idx); fsAdd(f, ev->pr[p_]); \
    ev->cur[p_] = ev->pr[p_]; ev->wf[p_] = 0; \
  } while (0)

static void fastSearch(FastEval *f) {
  SubEval *ev = &f->ev;
  g_cGo++;
  const int n = ev->nslot, wc = ev->wildCap, bc = ev->bugCap;
  Option *l0 = ev->fo[0];
  const int k0 = ev->nfo[0];
  for (int i0 = 0; i0 < k0; i0++) {
    Option o0 = l0[i0];
    if (o0.wild > wc || o0.bug > bc) continue;
    FS_APPLY(0, o0);
    if (n == 1) { fastLeaf(f, o0.wild); FS_UNDO(0, o0); continue; }
    Option *l1 = ev->fo[1];
    const int k1 = ev->nfo[1];
    for (int i1 = 0; i1 < k1; i1++) {
      Option o1 = l1[i1];
      int w1 = o0.wild + o1.wild, b1 = o0.bug + o1.bug;
      if (w1 > wc || b1 > bc) continue;
      FS_APPLY(1, o1);
      if (n == 2) { fastLeaf(f, w1); FS_UNDO(1, o1); continue; }
      Option *l2 = ev->fo[2];
      const int k2 = ev->nfo[2];
      for (int i2 = 0; i2 < k2; i2++) {
        Option o2 = l2[i2];
        int w2 = w1 + o2.wild, b2 = b1 + o2.bug;
        if (w2 > wc || b2 > bc) continue;
        FS_APPLY(2, o2);
        if (n == 3) { fastLeaf(f, w2); FS_UNDO(2, o2); continue; }
        Option *l3 = ev->fo[3];
        const int k3 = ev->nfo[3];
        for (int i3 = 0; i3 < k3; i3++) {
          Option o3 = l3[i3];
          int w3 = w2 + o3.wild, b3 = b2 + o3.bug;
          if (w3 > wc || b3 > bc) continue;
          FS_APPLY(3, o3);
          if (n == 4) { fastLeaf(f, w3); FS_UNDO(3, o3); continue; }
          Option *l4 = ev->fo[4];
          const int k4 = ev->nfo[4];
          for (int i4 = 0; i4 < k4; i4++) {
            Option o4 = l4[i4];
            int w4 = w3 + o4.wild, b4 = b3 + o4.bug;
            if (w4 > wc || b4 > bc) continue;
            FS_APPLY(4, o4);
            fastLeaf(f, w4);
            FS_UNDO(4, o4);
          }
          FS_UNDO(3, o3);
        }
        FS_UNDO(2, o2);
      }
      FS_UNDO(1, o1);
    }
    FS_UNDO(0, o0);
  }
}

static int bestHand7Fast(const int *cards, int holeMask, Best *out) {
  Option opts[8][64];
  int nopts[8];
  buildOpts(cards, 7, opts, nopts);
  FastEval f;
  memset(&f, 0, sizeof f);
  f.ev.opts = opts;
  f.ev.nopts = nopts;
  f.ev.wildCap = 3;
  f.ev.bugCap = 2;
  int bRank = -1, bCat = -1, bW = 99, bTb = -1;
  int sub[5];
  for (int a = 0; a < 7; a++)
    for (int b = a + 1; b < 7; b++)
      for (int c = b + 1; c < 7; c++)
        for (int d = c + 1; d < 7; d++)
          for (int e = d + 1; e < 7; e++) {
            int m = (1 << a) | (1 << b) | (1 << c) | (1 << d) | (1 << e);
            if (holeMask && !(m & holeMask)) continue;
            int idx[5] = {a, b, c, d, e};
            for (int i = 0; i < 5; i++) sub[i] = cards[idx[i]];
            SubEval *ev = &f.ev;
            ev->nslot = 0;
            f.has4n = 0;
            f.mx = 0; f.dcount = 0; f.mask = 0;
            memset(f.cnt, 0, sizeof f.cnt);
            memset(f.kinds, 0, sizeof f.kinds);
            memset(f.suitCnt, 0, sizeof f.suitCnt);
            int n2 = 0, n5 = 0;
            for (int i = 0; i < 5; i++) {
              int card = sub[i], r = rankOf(card);
              ev->pr[i] = card; ev->cur[i] = card; ev->wf[i] = 0; ev->hidx[i] = idx[i];
              if (r == 4) f.fourPos[f.has4n++] = i;
              if (r == 2) n2++;
              if (r == 5) n5++;
              if (r >= 2 && r <= 5) ev->slot[ev->nslot++] = i;
              fsAdd(&f, card);
            }
            ev->ban25 = n2 > 0 && n5 > 0;
            ev->bRank = -1; ev->bCat = -1; ev->bW = 99; ev->bTb = -1;
            if (ev->nslot == 0) fastLeaf(&f, 0);
            else {
              g_cSub++; g_nslotHist[ev->nslot]++;
              buildFilter(ev, cards, 7);
              fastSearch(&f);
            }
            if (ev->bRank < 0) continue;
            int r = ev->bRank;
            if (r > bRank || (r == bRank && (ev->bW < bW || (ev->bW == bW && ev->bTb > bTb)))) {
              bRank = r; bCat = ev->bCat; bW = ev->bW; bTb = ev->bTb;
            }
          }
  if (bCat < 0) return 0;
  out->cat = bCat; out->wilds = bW; out->tb = bTb;
  return 1;
}

/* ------------------------------------------------------------ class data */
static const char RANK_CHARS[] = "23456789TJQKA";
static const char RANKS[] = "AKQJT98765432";

typedef struct { int n; int h[12][2]; } Combos;

static int rankNum(char ch) { const char *p = strchr(RANK_CHARS, ch); return p ? (int)(p - RANK_CHARS) + 2 : 0; }

static void combosOfClass(const char *name, Combos *out) {
  int a = rankNum(name[0]), b = rankNum(name[1]);
  int len = (int)strlen(name);
  out->n = 0;
  if (len == 2) {
    for (int s1 = 0; s1 < 4; s1++)
      for (int s2 = s1 + 1; s2 < 4; s2++) {
        out->h[out->n][0] = makeCard(a, s1);
        out->h[out->n][1] = makeCard(a, s2);
        out->n++;
      }
    return;
  }
  int suited = name[2] == 's';
  for (int s1 = 0; s1 < 4; s1++)
    for (int s2 = 0; s2 < 4; s2++) {
      if (suited ? s1 != s2 : s1 == s2) continue;
      out->h[out->n][0] = makeCard(a, s1);
      out->h[out->n][1] = makeCard(b, s2);
      out->n++;
    }
}

static const int PERMS[24][4] = {
  {0,1,2,3},{0,1,3,2},{0,2,1,3},{0,2,3,1},{0,3,1,2},{0,3,2,1},
  {1,0,2,3},{1,0,3,2},{1,2,0,3},{1,2,3,0},{1,3,0,2},{1,3,2,0},
  {2,0,1,3},{2,0,3,1},{2,1,0,3},{2,1,3,0},{2,3,0,1},{2,3,1,0},
  {3,0,1,2},{3,0,2,1},{3,1,0,2},{3,1,2,0},{3,2,0,1},{3,2,1,0},
};

typedef struct { int h[2], r[2], count; } Group;

static int makeGroups(const char *hero, const char *rival, Group *groups) {
  Combos hc, rc;
  combosOfClass(hero, &hc);
  combosOfClass(rival, &rc);
  /* pairs */
  int ph[144][2], pr[144][2], np = 0;
  for (int i = 0; i < hc.n; i++)
    for (int j = 0; j < rc.n; j++) {
      int a0 = hc.h[i][0], a1 = hc.h[i][1], b0 = rc.h[j][0], b1 = rc.h[j][1];
      if (a0 == b0 || a0 == b1 || a1 == b0 || a1 == b1) continue;
      ph[np][0] = a0; ph[np][1] = a1; pr[np][0] = b0; pr[np][1] = b1; np++;
    }
  /* canonical keys: the np pair keys, then one key per group at keys[np + g] */
  static int keys[288][4];
  for (int p = 0; p < np; p++) {
    int cards[4] = {ph[p][0], ph[p][1], pr[p][0], pr[p][1]};
    int best[4] = {999, 999, 999, 999};
    for (int m = 0; m < 24; m++) {
      int cur[4];
      for (int q = 0; q < 4; q++) cur[q] = (cards[q] >> 2) * 4 + PERMS[m][cards[q] & 3];
      int less = 0;
      for (int q = 0; q < 4; q++) {
        if (cur[q] != best[q]) { less = cur[q] < best[q]; break; }
      }
      if (less) memcpy(best, cur, sizeof best);
    }
    memcpy(keys[p], best, sizeof best);
  }
  int ng = 0;
  for (int p = 0; p < np; p++) {
    int found = -1;
    for (int g = 0; g < ng; g++) {
      if (memcmp(keys[np + g], keys[p], sizeof keys[p]) == 0) { found = g; break; }
    }
    if (found >= 0) { groups[found].count++; continue; }
    memcpy(keys[np + ng], keys[p], sizeof keys[p]);
    groups[ng].h[0] = ph[p][0]; groups[ng].h[1] = ph[p][1];
    groups[ng].r[0] = pr[p][0]; groups[ng].r[1] = pr[p][1];
    groups[ng].count = 1;
    ng++;
  }
  return ng;
}

/* ------------------------------------------------------------- sampling */
static uint32_t g_rngState;
static inline double rnd(void) {
  g_rngState += 0x6D2B79F5u;
  uint32_t t = g_rngState;
  t = (t ^ (t >> 15)) * (1u | t);
  t = t + ((t ^ (t >> 7)) * (61u | t)) ^ t;
  return (double)(t ^ (t >> 14)) / 4294967296.0;
}

typedef struct { uint8_t rest[48]; } Deck;

static void deckInit(Deck *d, const int *dead) {
  int k = 0;
  for (int c = 0; c < 52; c++) {
    int skip = 0;
    for (int i = 0; i < 4; i++) if (dead[i] == c) { skip = 1; break; }
    if (!skip) d->rest[k++] = (uint8_t)c;
  }
}

static inline void dealBoard(Deck *d, int *board) {
  uint8_t *r = d->rest;
  for (int i = 47; i > 0; i--) {
    int j = (int)(rnd() * (i + 1));
    uint8_t tmp = r[i]; r[i] = r[j]; r[j] = tmp;
  }
  for (int i = 0; i < 5; i++) board[i] = r[i];
}

static int cmpBest(const Best *a, const Best *b) {
  int ra = catRank(a->cat), rb = catRank(b->cat);
  if (ra != rb) return ra > rb ? 1 : -1;
  if (a->wilds != b->wilds) return a->wilds < b->wilds ? 1 : -1;
  if (a->tb != b->tb) return a->tb > b->tb ? 1 : -1;
  return 0;
}

typedef struct { double share, win, chop, loss; long long boards; } CellRow;

/* One cell: hero = names[i], rival = names[j] (i <= j), from the lower-indexed hand's side.
   boards is the per-group count, unless perSquare is set, in which case it is the
   target for the whole square (split evenly over the cell's combo pair groups). */
static CellRow solveCell(const char *hero, const char *rival, int boards, uint32_t seed0, int sameClass, int perSquare) {
  Group groups[144];
  int ng = makeGroups(hero, rival, groups);
  if (perSquare) {
    long long pairs = 0;
    for (int p = 0; p < ng; p++) pairs += groups[p].count;
    boards = (int)((double)boards / (double)pairs + 0.5);
    if (boards < 1) boards = 1;
  }
  long long won = 0, lost = 0, chopped = 0, total = 0;
  for (int p = 0; p < ng; p++) {
    int weight = groups[p].count;
    int dead[4] = {groups[p].h[0], groups[p].h[1], groups[p].r[0], groups[p].r[1]};
    g_rngState = seed0 + (uint32_t)p * 7919u;
    Deck deck;
    deckInit(&deck, dead);
    int heroCards[7], rivalCards[7];
    heroCards[0] = dead[0]; heroCards[1] = dead[1];
    rivalCards[0] = dead[2]; rivalCards[1] = dead[3];
    for (int t = 0; t < boards; t++) {
      dealBoard(&deck, heroCards + 2);
      memcpy(rivalCards + 2, heroCards + 2, sizeof(int) * 5);
      Best hv, rv;
      if (!bestHand7Fast(heroCards, 3, &hv)) continue;
      if (!bestHand7Fast(rivalCards, 3, &rv)) continue;
      int c = cmpBest(&hv, &rv);
      if (c > 0) won += weight;
      else if (c == 0) chopped += weight;
      else lost += weight;
      total += weight;
    }
  }
  CellRow row;
  double n = total ? (double)total : 1.0;
  double chop = chopped / n;
  double win, loss;
  if (sameClass) { win = (1 - chop) / 2; loss = win; }
  else { win = won / n; loss = lost / n; }
  row.share = win + chop / 2;
  row.win = win; row.chop = chop; row.loss = loss;
  row.boards = total;
  return row;
}

/* ------------------------------------------------------------------ main */
typedef struct { int k, i, j; } CellId;

static CellId *g_cells;
static int g_ncells;
static CellRow *g_rows;
static int g_next;
static int g_boards;
static pthread_mutex_t g_lock = PTHREAD_MUTEX_INITIALIZER;
static char g_names[169][4];
static struct timespec g_t0;
static int g_done = 0, g_lastReport = 0;

/* --to-group mode: add g_planBpg[p] boards to every pair group of cell p,
   skip cells already in the output file, and append each finished cell. */
static int *g_planBpg;
static int g_toGroup;
static unsigned char *g_skip;
static int g_pending;
static FILE *g_out;

static double elapsed(void) {
  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  return (now.tv_sec - g_t0.tv_sec) + (now.tv_nsec - g_t0.tv_nsec) / 1e9;
}

static void *worker(void *arg) {
  (void)arg;
  for (;;) {
    int idx;
    pthread_mutex_lock(&g_lock);
    idx = g_next < g_ncells ? g_next++ : -1;
    if (idx >= 0 && g_skip && g_skip[idx]) idx = -2;
    pthread_mutex_unlock(&g_lock);
    if (idx == -2) continue;
    if (idx < 0) break;
    CellId c = g_cells[idx];
    uint32_t seed0 = g_toGroup ? (uint32_t)(((uint32_t)c.k * 0x9e3779b1u) + 0x7f4a7c15u)
                               : (uint32_t)(((uint32_t)c.k * 0x27d4eb2du) + 0x165667b1u);
    CellRow r = g_toGroup ? solveCell(g_names[c.i], g_names[c.j], g_planBpg[idx], seed0, c.i == c.j, 0)
                          : solveCell(g_names[c.i], g_names[c.j], g_boards, seed0, c.i == c.j, 1);
    g_rows[idx] = r;
    pthread_mutex_lock(&g_lock);
    if (g_out) {
      fprintf(g_out, "{\"k\":%d,\"row\":[%.12g,%.12g,%.12g,%.12g,0,0,%lld]}\n",
              c.k, r.share, r.win, r.chop, r.loss, r.boards);
      fflush(g_out);
    }
    g_done++;
    int now = (int)elapsed();
    if (now - g_lastReport >= 30) {
      g_lastReport = now;
      fprintf(stderr, "done %d/%d %s  %ds  %.2f cells/s\n", g_done, g_toGroup ? g_pending : g_ncells,
              g_toGroup ? "pending" : "cells", now, g_done / (elapsed() > 0.1 ? elapsed() : 0.1));
      fflush(stderr);
    }
    pthread_mutex_unlock(&g_lock);
  }
  return NULL;
}

/* Names in the same order as NAMES in src/engine/headsup.ts: RANKS outer,
   handName(i, j) inner; cells are the upper triangle in index order. */
static void initGrid(void) {
  for (int i = 0; i < 13; i++)
    for (int j = 0; j < 13; j++) {
      char n[4];
      if (i == j) { n[0] = RANKS[i]; n[1] = RANKS[i]; n[2] = 0; n[3] = 0; }
      else if (j > i) { n[0] = RANKS[i]; n[1] = RANKS[j]; n[2] = 's'; n[3] = 0; }
      else { n[0] = RANKS[j]; n[1] = RANKS[i]; n[2] = 'o'; n[3] = 0; }
      memcpy(g_names[i * 13 + j], n, 4);
    }
  g_ncells = 169 * 170 / 2;
  g_cells = malloc(sizeof(CellId) * g_ncells);
  g_rows = malloc(sizeof(CellRow) * g_ncells);
  int q = 0;
  for (int i = 0; i < 169; i++)
    for (int j = i; j < 169; j++) { g_cells[q].k = i * 169 + j; g_cells[q].i = i; g_cells[q].j = j; q++; }
}

int main(int argc, char **argv) {
  initFastTables();
  if (argc >= 3 && strcmp(argv[1], "--eval") == 0) {
    g_fiveKindAllowed = strcmp(argv[2], "allowed") == 0;
    int cards[7];
    while (1) {
      int got = 0;
      while (got < 7 && scanf("%d", &cards[got]) == 1) got++;
      if (got < 7) break;
      Best b;
      if (bestHand7(cards, 3, &b)) printf("%d %d %d\n", b.cat, b.wilds, b.tb);
      else printf("-1 0 0\n");
    }
    return 0;
  }
  if (argc >= 2 && strcmp(argv[1], "--counts") == 0) {
    /* Self-check: the number of suit-isomorphism groups per cell, for comparing with pairGroupCount. */
    for (int i = 0; i < 13; i++)
      for (int j = 0; j < 13; j++) {
        char n[4];
        if (i == j) { n[0] = RANKS[i]; n[1] = RANKS[i]; n[2] = 0; n[3] = 0; }
        else if (j > i) { n[0] = RANKS[i]; n[1] = RANKS[j]; n[2] = 's'; n[3] = 0; }
        else { n[0] = RANKS[j]; n[1] = RANKS[i]; n[2] = 'o'; n[3] = 0; }
        memcpy(g_names[i * 13 + j], n, 4);
      }
    for (int a = 0; a < 169; a++)
      for (int b = a; b < 169; b++) {
        Group g[144];
        printf("%d,%d %d\n", a, b, makeGroups(g_names[a], g_names[b], g));
      }
    return 0;
  }
  if (argc >= 7 && strcmp(argv[1], "--cell") == 0) {
    /* Self-check against cellEquity(hero, rival, boards, rules, true, seed): prints the row. */
    g_fiveKindAllowed = strcmp(argv[6], "allowed") == 0;
    int boards = atoi(argv[4]);
    uint32_t seed = (uint32_t)strtoul(argv[5], NULL, 10);
    CellRow r = solveCell(argv[2], argv[3], boards, seed, strcmp(argv[2], argv[3]) == 0, 0);
    printf("%.12g %.12g %.12g %.12g %lld\n", r.share, r.win, r.chop, r.loss, r.boards);
    return 0;
  }
  if (argc >= 3 && strcmp(argv[1], "--cross") == 0) {
    /* Cross-check the fast evaluator against the reference port on random and wild-heavy 7-card hands. */
    int nhand = atoi(argv[2]);
    g_fiveKindAllowed = argc > 3 && strcmp(argv[3], "allowed") == 0;
    uint32_t st = 1234567u;
    long bad = 0, found = 0;
    for (int h = 0; h < nhand; h++) {
      int cards[7], nc = 0;
      int heavy = (h & 1);
      while (nc < 7) {
        st = st * 1664525u + 1013904223u;
        int c = (int)((st >> 8) % 52);
        if (heavy) {
          int r = 2 + (c >> 2);
          int wantWild = ((st >> 4) & 1);
          if (wantWild && r > 5) continue;
        }
        int dup = 0;
        for (int q = 0; q < nc; q++) if (cards[q] == c) dup = 1;
        if (!dup) cards[nc++] = c;
      }
      if (heavy) { /* put wild cards into the first two positions half the time so they are hole cards */
        if (h & 2) {
          for (int i = 0; i < 7 && i < 2; i++) {
            int r = 2 + (cards[i] >> 2);
            if (r > 5)
              for (int j = 2; j < 7; j++) {
                int rj = 2 + (cards[j] >> 2);
                if (rj <= 5) { int t = cards[i]; cards[i] = cards[j]; cards[j] = t; break; }
              }
          }
        }
      }
      Best a, b;
      int ra = bestHand7(cards, 3, &a), rb = bestHand7Fast(cards, 3, &b);
      if (ra != rb || (ra && (a.cat != b.cat || a.wilds != b.wilds || a.tb != b.tb))) {
        if (bad < 10) {
          printf("MISMATCH hand");
          for (int q = 0; q < 7; q++) printf(" %d", cards[q]);
          printf(" ref=%d(%d,%d,%d) fast=%d(%d,%d,%d)\n", ra, a.cat, a.wilds, a.tb, rb, b.cat, b.wilds, b.tb);
        }
        bad++;
      }
      if (ra) found++;
    }
    printf("cross hands %d found %ld mismatches %ld\n", nhand, found, bad);
    return bad ? 1 : 0;
  }
  if (argc >= 2 && strcmp(argv[1], "--leafverify") == 0) {
    /* Exhaustive: every 5-card printed hand x every wild-position mask, fast cat/tb vs key5. */
    long checked = 0, bad = 0, rejected = 0;
    int cards[5];
    for (int a = 0; a < 48; a++)
      for (int b = a + 1; b < 49; b++)
        for (int c = b + 1; c < 50; c++)
          for (int d = c + 1; d < 51; d++)
            for (int e = d + 1; e < 52; e++) {
              cards[0] = a; cards[1] = b; cards[2] = c; cards[3] = d; cards[4] = e;
              for (int m = 0; m < 32; m++) {
                int wf[5];
                FastEval f;
                memset(&f, 0, sizeof f);
                for (int i = 0; i < 5; i++) { wf[i] = (m >> i) & 1; fsAdd(&f, cards[i]); }
                int hi;
                int cat = catFromState(&f, &hi);
                int tb = tbFromState(&f, cat, hi);
                int rtb = 0;
                int rcat = key5(cards, wf, &rtb);
                checked++;
                if (rcat >= 0) {
                  if (rcat != cat || rtb != tb) {
                    if (bad < 5) printf("LEAF MISMATCH %d %d %d %d %d mask %d ref=%d/%x fast=%d/%x\n", a, b, c, d, e, m, rcat, rtb, cat, tb);
                    bad++;
                  }
                } else {
                  rejected++;
                  int why = 0;
                  if (cat == HIGH) for (int i = 0; i < 5; i++) if (wf[i]) why = 1;
                  if (cat == PAIR || cat == TWO_PAIR || cat == TRIPS || cat == FULL_HOUSE || cat == QUADS || cat == FIVE_KIND)
                    for (int i = 0; i < 5; i++)
                      if (wf[i] && f.cnt[rankOf(cards[i])] < 2) why = 1;
                  if (!why) {
                    if (bad < 5) printf("LEAF REJECT MISMATCH %d %d %d %d %d mask %d cat %d\n", a, b, c, d, e, m, cat);
                    bad++;
                  }
                }
              }
            }
    printf("leafverify checked %ld rejected %ld mismatches %ld\n", checked, rejected, bad);
    return bad ? 1 : 0;
  }
  if (argc >= 4 && strcmp(argv[1], "--stats") == 0) {
    /* Cost breakdown over the first argc>4 cells, single-threaded. */
    g_fiveKindAllowed = strcmp(argv[3], "allowed") == 0;
    int ncell = argc > 4 ? atoi(argv[4]) : 100;
    int boards = atoi(argv[2]);
    for (int i = 0; i < 13; i++)
      for (int j = 0; j < 13; j++) {
        char n[4];
        if (i == j) { n[0] = RANKS[i]; n[1] = RANKS[i]; n[2] = 0; n[3] = 0; }
        else if (j > i) { n[0] = RANKS[i]; n[1] = RANKS[j]; n[2] = 's'; n[3] = 0; }
        else { n[0] = RANKS[j]; n[1] = RANKS[i]; n[2] = 'o'; n[3] = 0; }
        memcpy(g_names[i * 13 + j], n, 4);
      }
    int q = 0;
    clock_gettime(CLOCK_MONOTONIC, &g_t0);
    for (int i = 0; i < 169 && q < ncell; i++)
      for (int j = i; j < 169 && q < ncell; j++) {
        int k = i * 169 + j;
        uint32_t seed0 = (uint32_t)(((uint32_t)k * 0x27d4eb2du) + 0x165667b1u);
        solveCell(g_names[i], g_names[j], boards, seed0, i == j, 0);
        q++;
      }
    double el = elapsed();
    double bp = (double)q * boards;
    printf("cells %d time %.2fs subunits %llu leaves %llu key5 %llu go %llu filter %llu\n",
           q, el, g_cSub, g_cLeaf, g_cKey5, g_cGo, g_cFilter);
    for (int i = 0; i < 6; i++) printf("nslot %d: subunits %llu leaves %llu\n", i, g_nslotHist[i], g_leafByN[i]);
    for (int i = 0; i < 5; i++) { printf("slot %d wild-rank cards:", i); for (int r = 2; r <= 5; r++) printf(" r%d=%llu", r, g_subWith[i][r]); printf("\n"); }
    printf("per cell: %.2f ms; leaves/cell %.0f; tb/cell %.0f; per leaf %.1f ns\n", el * 1000 / q, (double)g_cLeaf / q, (double)g_cKey5 / q, el * 1e9 / (double)(g_cLeaf ? g_cLeaf : 1));
    if (0) printf("per cell: %.2f ms; per go %.1f ns; per leaf %.1f ns; per key5 %.1f ns\n",
           el * 1000 / q, el * 1e9 / (double)g_cGo, el * 1e9 / (double)g_cLeaf, el * 1e9 / (double)g_cKey5);
    return 0;
  }
  if (argc >= 5 && strcmp(argv[1], "--to-group") == 0) {
    /* Resumable per-blocker-matchup top-up. */
    g_fiveKindAllowed = strcmp(argv[2], "allowed") == 0;
    const char *planPath = argv[3];
    const char *outPath = argv[4];
    int threads = argc > 5 ? atoi(argv[5]) : 2;
    if (threads < 1) threads = 1;
    if (threads > 64) threads = 64;
    initGrid();
    g_toGroup = 1;
    g_planBpg = malloc(sizeof(int) * g_ncells);
    FILE *pf = fopen(planPath, "r");
    if (!pf) { perror(planPath); return 1; }
    for (int p = 0; p < g_ncells; p++)
      if (fscanf(pf, "%d", &g_planBpg[p]) != 1) {
        fprintf(stderr, "plan file %s has fewer than %d entries\n", planPath, g_ncells);
        return 1;
      }
    fclose(pf);
    g_skip = calloc(g_ncells, 1);
    static int kToP[169 * 169];
    for (int k = 0; k < 169 * 169; k++) kToP[k] = -1;
    for (int p = 0; p < g_ncells; p++) kToP[g_cells[p].k] = p;
    FILE *ef = fopen(outPath, "r");
    if (ef) {
      char *line = NULL;
      size_t cap = 0;
      ssize_t n;
      long goodLen = 0;
      while ((n = getline(&line, &cap, ef)) > 0) {
        if (line[n - 1] != '\n') break; /* torn last line: dropped and rewritten */
        goodLen = ftell(ef);
        int k;
        if (sscanf(line, "{\"k\":%d,", &k) == 1 && k >= 0 && k < 169 * 169 && kToP[k] >= 0) g_skip[kToP[k]] = 1;
      }
      free(line);
      fclose(ef);
      if (truncate(outPath, goodLen) != 0) { perror("truncate"); return 1; }
    }
    /* A zero plan entry marks a cell to leave alone; treat it as already done. */
    for (int p = 0; p < g_ncells; p++) { if (g_planBpg[p] <= 0) g_skip[p] = 1; else if (!g_skip[p]) g_pending++; }
    g_out = fopen(outPath, "a");
    if (!g_out) { perror(outPath); return 1; }
    clock_gettime(CLOCK_MONOTONIC, &g_t0);
    fprintf(stderr, "to-group %s: %d of %d cells pending, threads %d\n", argv[2], g_pending, g_ncells, threads);
    if (g_pending == 0) {
      fclose(g_out);
      fprintf(stderr, "ALLDONE 0 pending, %s is complete\n", outPath);
      return 0;
    }
    pthread_t th[64];
    for (int t = 0; t < threads; t++) pthread_create(&th[t], NULL, worker, NULL);
    for (int t = 0; t < threads; t++) pthread_join(th[t], NULL);
    fclose(g_out);
    fprintf(stderr, "ALLDONE %d of %d pending cells in %.0fs -> %s\n", g_done, g_pending, elapsed(), outPath);
    return g_done == g_pending ? 0 : 1;
  }
  if (argc < 4) {
    fprintf(stderr, "usage: %s <added-boards-per-square> <forbidden|allowed> <out.jsonl> [threads]\n", argv[0]);
    fprintf(stderr, "       %s --to-group <forbidden|allowed> <plan.txt> <out.jsonl> [threads]\n", argv[0]);
    return 2;
  }
  g_boards = atoi(argv[1]);
  g_fiveKindAllowed = strcmp(argv[2], "allowed") == 0;
  const char *outPath = argv[3];
  int threads = argc > 4 ? atoi(argv[4]) : 2;
  if (threads < 1) threads = 1;
  initGrid();

  clock_gettime(CLOCK_MONOTONIC, &g_t0);
  fprintf(stderr, "cells %d, added boards per square %d, fiveKind %s, threads %d\n", g_ncells, g_boards, argv[2], threads);
  pthread_t th[64];
  if (threads > 64) threads = 64;
  for (int t = 0; t < threads; t++) pthread_create(&th[t], NULL, worker, NULL);
  for (int t = 0; t < threads; t++) pthread_join(th[t], NULL);

  FILE *f = fopen(outPath, "w");
  if (!f) { perror("open"); return 1; }
  /* Emit in cell order so a later merge can stream the file. */
  for (int p = 0; p < g_ncells; p++) {
    CellRow r = g_rows[p];
    fprintf(f, "{\"k\":%d,\"row\":[%.12g,%.12g,%.12g,%.12g,0,0,%lld]}\n", g_cells[p].k, r.share, r.win, r.chop, r.loss, r.boards);
  }
  fclose(f);
  fprintf(stderr, "ALLDONE %d cells in %.0fs -> %s\n", g_ncells, elapsed(), outPath);
  return 0;
}
