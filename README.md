# Wild Card Poker

A no-limit Hold'em variant where the low cards are wild: **2** changes rank (never to an
ace), **3** changes suit, **4** is a bug that only completes a straight, flush or straight
flush, and **5** copies the printed rank of any card in the hand or on the board. Up to
three wilds per hand, up to two bugs.

This app is the playing and testing front end for the rulebook: every edge case in the
rules can be loaded, ranked, compared and simulated in the browser.

## Screens

- **Table** — pick two hole cards (three in Super Hold'em), a flop/turn/river and up to eight
  opponents, then run a Monte Carlo (or exact, when the river is out and every opponent's
  hand is known) equity simulation for the hero. Shows win/chop/lose, equity and the
  distribution of the hands the hero actually ends up holding.
- **Hand lab** — rank any five or seven cards, or a Super Hold'em or PLO hand. Shows the best
  five, the wild count, what each wild became, the tiebreak, and what the same cards would be
  worth with no wilds. A set of rulebook replays loads the exact cards from named sections
  (8.3, 8.7, 8.9, 8.20, 8.21, 8.22, 8.24, 3.2, 3.5 …).
- **Showdown** — one board, up to six hands. Runs the real comparison order: category, then
  fewest wilds, then card strength, then kickers (never wild).
- **Odds** — exhaustive deal frequencies for five- and seven-card hands, split natural vs
  wild-assisted, at the three-wild cap, plus the sampled Super Hold'em frequencies from 10.2.
- **Rules** — the delivered rulebooks, unedited, with a section finder. On load the tab
  fetches `src/data/rules/*.txt` from GitHub, so an edit made in the GitHub web editor
  appears on the next page load with no pull, rebuild or deploy; when the fetch fails it
  uses the copy bundled in `src/data/rules` and says so.

Super Hold'em (rulebook 10.2) is a three-hole-card variant: one, two or all three hole cards
play, with at most one wild and one bug. It is a mode on Table, Hand lab, Showdown and Odds.

Every screen has a ladder toggle. The rulebooks as printed put flush above full house; the
measured seven-card frequencies favour the reverse, and the user's own copy flips it, so the
app defaults to **full house above flush**.

The header also has a Settings button: the deck can be drawn in two colours or in four
(diamonds blue, clubs green). That choice is the only thing the app stores, in
`localStorage`.

## Adding the official rules document

The Rules tab reads plain text, so the Word/Google doc stays the master copy and the `.txt`
files here are what the app shows.

1. Save the doc as plain text (Google Docs: File → Download → Plain text; Word: Save As →
   Plain Text) and split it into the same four files the app already loads:
   `wild_poker_rules.txt`, `wild_plo_rules.txt`, `wild_rules_section10.txt`,
   `wild_rules_section10_2_3.txt`, all in `src/data/rules/`.
2. Keep the numbering: the Rules tab starts a new section on any line that begins with
   `10.1.2 Title` style numbering, so section headings must keep their numbers.
3. Commit the `.txt` files (and, if you want the original in the repository too, the `.docx`
   under `docs/` — GitHub stores it and offers a download, but it cannot preview it).
4. The same edit works straight on github.com: open the `.txt` file, press the pencil, paste
   the new text, commit to `main`. Nothing needs rebuilding when the fetch is live (see below).

## Keeping the rules tab current

Edit the `.txt` files in `src/data/rules/` on github.com and the Rules tab picks the change up
on the next page load — no pull, commit or deploy needed. The fetch needs the files to be
readable without a login, so either make this repository public, or keep it private and put
the four `.txt` files in a public repository or gist of their own, then build with:

```bash
VITE_RULES_BASE=https://raw.githubusercontent.com/<user>/<rules-repo>/main npm run build
```

`raw.githubusercontent.com` caches for about five minutes, so an edit can take that long to
show; the Reload button in the Rules tab re-fetches on demand.

## Run it

```bash
npm install
npm run dev      # http://localhost:5180
```

Production build and checks:

```bash
npm run build    # tsc --noEmit && vite build  -> dist/
npm test         # rulebook spot checks + engine sanity
npm run lint     # type check only
```

## How the engine was checked

`src/engine/evaluate.ts` is a TypeScript port of the C++ evaluator that produced the
published counts. It was verified two ways:

1. **Parity with the native tool.** 20,000 random five-card and 20,000 random seven-card
   hands were run through both the TypeScript evaluator and the C++ one, with zero
   mismatches in category or wild count.
2. **Rulebook replays.** Each numbered example in the rulebook (quad kings from two wild 2s,
   the lone 4 that stays a four, the four-natural-card straight-flush exception, five aces
   from `AAAA5`, …) is asserted in `tests/parity.ts`.

Equity simulation is cross-checked against exact enumeration: on a flop spot the simulation
and the full 1,070,190-runout enumeration agree inside the simulation's margin of error, and
a river spot with a known opponent returns the enumerated result exactly.

## Layout

```
src/engine/     cards, evaluator (wild assignment search), equity simulation, worker pool
src/screens/    Table, Hand lab, Showdown, Odds, Rules
src/components/ cards, card picker, panels and controls
src/data/       deal frequencies, rulebook replays, rulebook text
tests/          parity and rulebook checks
```

The evaluator enforces, in this order: best category, then fewest wilds, then card strength,
then kickers; at least one hole card used; no wild as a kicker; no wild 2 as an ace; no wild
2 and wild 5 on the same rank; a 4 changing rank or suit but not both, except when the other
four cards are four of the five of a straight flush.
