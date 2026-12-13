// Parity + sanity harness.
//   node_modules/.bin/esbuild tests/parity.ts --bundle --platform=node \
//     --format=esm --outfile=/tmp/parity.mjs && node /tmp/parity.mjs
// Writes hands for the native dumper, then compares native vs TypeScript.
import { writeFileSync } from 'node:fs';
import { makeCard, cardToString, Card } from '../src/engine/cards';
import { bestHand, setLadder, FULL_HOUSE, FLUSH, QUADS, STRAIGHT_FLUSH, FIVE_KIND, TRIPS, ROYAL } from '../src/engine/evaluate';

setLadder(false); // rulebook order, the order the native dumper is built with

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(20251206);
const deck = Array.from({ length: 52 }, (_, i) => i);

function deal(n: number): Card[] {
  const d = deck.slice();
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rnd() * (52 - i));
    const t = d[i];
    d[i] = d[j];
    d[j] = t;
  }
  return d.slice(0, n).sort((a, b) => a - b);
}

const N7 = Number(process.env.N7 ?? 20000);
const N5 = Number(process.env.N5 ?? 20000);

for (const [count, size, tag] of [
  [N7, 7, '7'],
  [N5, 5, '5'],
] as const) {
  const hands: string[] = [];
  const res: string[] = [];
  const t0 = Date.now();
  for (let i = 0; i < count; i++) {
    const h = deal(size);
    hands.push(h.map(cardToString).join(' '));
    const v = bestHand(h, size, 0, false);
    res.push(v ? `${v.cat} ${v.wilds} ${v.tb}` : '-1 0 0');
  }
  const dt = Date.now() - t0;
  writeFileSync(`/tmp/hands${tag}.txt`, hands.join('\n') + '\n');
  writeFileSync(`/tmp/ts${tag}.txt`, res.join('\n') + '\n');
  console.log(`${tag}-card: ${count} hands in ${dt} ms (${((count / dt) * 1000) | 0}/s)`);
}

// ---- rulebook examples that must land on the stated category -------------
interface Case {
  name: string;
  cards: string;
  cat: number;
  wilds?: number;
}
const CASES: Case[] = [
  { name: '8.3 quad kings with two wild 2s', cards: 'Ks Kh 2d 2c 7d 8h 3c', cat: QUADS, wilds: 2 },
  { name: '8.7 KKK4 stays trips', cards: 'Ks Kh Kd 4c 9d 8h 3c', cat: TRIPS, wilds: 0 },
  { name: '8.9 T8 7 4 2 spades straight flush', cards: 'Ts 8s 7s 4s 2s', cat: STRAIGHT_FLUSH },
  { name: '8.20 9TJQ + 4d straight flush', cards: '9h Th Jh Qh 4d', cat: STRAIGHT_FLUSH },
  { name: '8.22 four natural 3s are quads', cards: '3s 3h 3d 3c 9d', cat: QUADS },
  { name: '8.21 AAA25 is four aces', cards: 'As Ah Ad 2s 5c', cat: QUADS },
  { name: 'five aces from AAAA5 is quads (five of a kind forbidden)', cards: 'As Ah Ad Ac 5c', cat: QUADS },
  { name: 'five aces from AA555 is quads (five of a kind forbidden)', cards: 'As Ah 5d 5c 5h', cat: QUADS },
  { name: 'royal flush with one wild', cards: 'Ah Kh Qh Jh 2h', cat: ROYAL, wilds: 1 },
  { name: '5 copies a paired board rank', cards: 'Ks Kd 5c 9h Jc', cat: TRIPS, wilds: 1 },
];

console.log('\nrulebook cases:');
let bad = 0;
for (const c of CASES) {
  const h = c.cards.split(' ').map((s) => {
    const r = '23456789TJQKA'.indexOf(s[0].toUpperCase()) + 2;
    const su = 'cdhs'.indexOf(s[1].toLowerCase());
    return makeCard(r, su);
  });
  const v = bestHand(h, h.length, 0, false);
  const okCat = v && v.cat === c.cat;
  const okW = !v || c.wilds === undefined || v.wilds === c.wilds;
  const ok = okCat && okW;
  if (!ok) bad++;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${c.name} -> cat ${v?.cat} wilds ${v?.wilds}${v && v.cat === FLUSH ? ' (flush)' : ''}${v && v.cat === FULL_HOUSE ? ' (full house)' : ''}`,
  );
}
console.log(bad === 0 ? 'all rulebook cases passed' : `${bad} case failures`);

// ---- the two ladders must disagree exactly where they should -------------
const toCards = (t: string) =>
  t.split(' ').map((s) => makeCard('23456789TJQKA'.indexOf(s[0].toUpperCase()) + 2, 'cdhs'.indexOf(s[1].toLowerCase())));

// Three natural 3s plus trip aces: a natural full house AND a flush with three
// suit-wilds. The player's ladder must take the full house; the printed order
// takes the flush.
const both = toCards('As Ah Ad 3c 3d 3h Ks');
setLadder(true);
const fh = bestHand(both, 7, 0, false);
setLadder(false);
const fl = bestHand(both, 7, 0, false);
const ladderOk = fh?.cat === FULL_HOUSE && fh?.wilds === 0 && fl?.cat === FLUSH;
console.log(`${ladderOk ? 'ok  ' : 'FAIL'} ladder: full house > flush -> ${fh?.cat}/${fh?.wilds} wilds, flush > full house -> ${fl?.cat}/${fl?.wilds}`);
setLadder(false);
