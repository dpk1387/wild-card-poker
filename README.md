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
  (8.3, 8.7, 8.9, 8.20, 8.21, 8.22, 8.24, 3.2, R2 …).
- **Showdown** — one board, up to six hands. Runs the real comparison order: category, then
  fewest wilds, then card strength, then kickers (never wild).
- **Odds** — exhaustive deal frequencies for five- and seven-card hands, split natural vs
  wild-assisted, at the three-wild cap, plus the sampled Super Hold'em frequencies from 10.2.
- **Rules** — the official rulebook with a section finder, and the Hold'em, 10.1 and
  10.2-10.4 documents cut from it at read time. On load the tab fetches `Game Rules.md`
  from GitHub, so an edit made in the GitHub web editor appears on the next page load with
  no pull, rebuild or deploy; when the fetch fails it uses the bundled copy and says so.

Super Hold'em (rulebook 10.2) is a three-hole-card variant: one, two or all three hole cards
play, with at most one wild and one bug. It is a mode on Table, Hand lab, Showdown and Odds.

Every screen has a ladder toggle. The rulebooks as printed put flush above full house; the
measured seven-card frequencies favour the reverse, and the user's own copy flips it, so the
app defaults to **full house above flush**.

The header also has a Settings button: the deck can be drawn in two colours or in four
(diamonds blue, clubs green). That choice is the only thing the app stores, in
`localStorage`.

## The rules documents

`Game Rules.md` in the repository root is the one master copy: markdown, tables and all.
The Rules tab fetches it from GitHub on every page load and renders it, and the three
smaller documents in the tab (Hold'em, Section 10.1, Sections 10.2-10.4) are cut straight
out of that same text at read time — same words, same tables, same formatting, no second
copy to keep in sync.

So the only rule edit is to `Game Rules.md`, either in the GitHub web editor (press the
pencil, change the text, commit to `main`) or locally. Nothing needs rebuilding while the
fetch is live; the Reload button re-fetches on demand. `raw.githubusercontent.com` caches
for about five minutes.

The fetch needs the file to be readable without a login, so either make this repository
public, or keep it private and point the build at another public copy:

```bash
VITE_RULES_BASE=https://raw.githubusercontent.com/<user>/<rules-repo>/main npm run build
```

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

## Repository layout

| Path | What it is |
|---|---|
| `index.html`, `vite.config.ts`, `tsconfig.json` | App entry and build config |
| `src/main.tsx`, `src/App.tsx` | App start-up and the screen switcher |
| `src/screens/` | One file per tab: Table, Hand lab, Showdown, Odds, Charts, Equity, Heads-up, Rules |
| `src/engine/` | The maths: cards, hand evaluation, equity, outs, variants, heads-up data |
| `src/components/` | Shared bits drawn on several screens (card faces/inputs, outs cell, UI helpers) |
| `src/data/` | Baked-in datasets (ranges, odds counts, presets) and the preset/rule loaders |
| `src/workers/` | Web workers that keep equity maths off the main thread |
| `src/settings.tsx` | The Settings button and its persisted choices |
| `public/presets/` | Pre-solved chart/equity datasets, one JSON per rule preset (fetched at runtime) |
| `public/headsup/` | The solved heads-up matchup grids for the default rules: `solved.json` (five of a kind allowed) and `solved_forbidden.json` (five of a kind forbidden), each solved to 18,000 boards per blocker matchup (pair group) |
| `public/field/` | Pre-solved Vs N grids (`vs2.json`–`vs8.json`, Equity tab) for the default rules |
| `tests/` | One test file per engine area (`npm test` runs them all) |
| `tools/merge_headsup.py` | Merges newly solved heads-up rows into `public/headsup/solved.json` (guarded against flipped win/loss) |
| `tools/headsup_topup.c` | Fast C port of the evaluator and board sampler that adds fresh boards to heads-up squares, either a total per square or a resumable per-blocker-matchup top-up (`gcc -O3 -march=native -pthread -o /tmp/headsup_topup tools/headsup_topup.c`; `/tmp/headsup_topup --to-group <forbidden|allowed> plan.txt out.jsonl 1`) |
| `tools/merge_headsup_topup.py` | Averages `tools/headsup_topup.c` output into a shipped heads-up dataset, weighted by board count (guarded against flipped win/loss) |
| `tools/resolve_field.ts` | Solves one Vs N grid with the browser engine and writes `public/field/vs<opp>.json` (`node tools/resolve_field.mjs <opp>`) |
| `tools/probes/` | Old one-off scratch scripts kept for reference; not part of the app or tests |
| `Game Rules.md` | The master rulebook. The Rules tab fetches it from GitHub on load, so edit this file (here or on GitHub) and no rebuild is needed |

Generated/build output (`dist/`, `node_modules/`, `.tmp/` test bundles) is git-ignored and
can be deleted at any time; `npm test` and `npm run build` recreate what they need.
