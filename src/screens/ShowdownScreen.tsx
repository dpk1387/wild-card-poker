import { useEffect, useMemo, useRef, useState } from 'react';
import { Card } from '../engine/cards';
import { HandView, setLadder } from '../engine/evaluate';
import { Variant, evalHole, holeCount } from '../engine/variant';
import { compareHands, explainWin, handName, wildNotes } from '../engine/naming';
import { Aggregate, RunHandle, runEquity, seatEquity } from '../engine/equityPool';
import { computeOuts } from '../engine/outs';
import { CardFace, CardSlot } from '../components/CardView';
import { CardPicker } from '../components/CardPicker';
import { CardInput } from '../components/CardInput';
import { OutsCell } from '../components/OutsCell';
import { Btn, Panel, Segmented, Tag, cx, pct } from '../components/ui';
import { useSettings } from '../settings';

type Pick = { kind: 'board'; a: number } | { kind: 'hand'; a: number; b: number };

/** One board as it was actually dealt out, and who takes that board's slice of the pot. */
type Run = { board: Card[]; views: Array<HandView | null>; winners: number[] };

const MAX_PLAYERS = 6;
const TRIALS = 10000;
const RUN_LABEL: Record<number, string> = { 1: 'once', 2: 'twice', 3: 'three times' };
const emptyHand = (n: number): Array<Card | null> => Array.from({ length: n }, () => null);
const full = (h: Array<Card | null>): h is Card[] => h.length > 0 && h.every((c) => c !== null);

/** Sixths cover every share a pot split one, two or three ways can produce. */
const SIXTH: Record<number, string> = { 0: '—', 1: '⅙', 2: '⅓', 3: '½', 4: '⅔', 5: '⅚', 6: 'all' };
const shareLabel = (x: number): string => SIXTH[Math.round(x * 6)] ?? `${Math.round(x * 100)}%`;

/**
 * All-in showdown for a live table: the money is already in, so type the hands
 * and the board that is out, and the screen prices the pot. Running it twice or
 * three times means typing the 2 or 3 boards as they were dealt: the cards that
 * came after the all-in, on top of the board already on the table. Nothing is
 * generated for you.
 */
export default function ShowdownScreen() {
  const { rules } = useSettings();
  const [variant, setVariant] = useState<Variant>('nlh');
  const holeN = holeCount(variant);
  const [board, setBoard] = useState<Array<Card | null>>([null, null, null, null, null]);
  const [hands, setHands] = useState<Array<Array<Card | null>>>([emptyHand(holeN), emptyHand(holeN)]);
  const [pick, setPick] = useState<Pick | null>(null);
  const [fhOverFlush, setFhOverFlush] = useState(true);
  const [runCount, setRunCount] = useState(1);
  const [runExtras, setRunExtras] = useState<Array<Array<Card | null>>>([]);
  const [agg, setAgg] = useState<Aggregate | null>(null);
  const [running, setRunning] = useState(false);
  const runRef = useRef<RunHandle | null>(null);

  const boardCards = board.filter((c): c is Card => c !== null);
  const used = new Set<Card>([...boardCards, ...hands.flat().filter((c): c is Card => c !== null)]);
  const everyHand = hands.length >= 2 && hands.every(full);
  const boardOk = [0, 3, 4, 5].includes(boardCards.length);
  const handKey = hands.map((h) => h.join(',')).join('|');
  const boardKey = board.join(',');
  const toCome = 5 - boardCards.length;

  // One price for the pot: counted outright whenever at most two cards are
  // left to come, sampled once (not re-rolled) preflop. No trial counter — at
  // the table you ask once and act.
  useEffect(() => {
    runRef.current?.cancel();
    runRef.current = null;
    if (!everyHand || !boardOk) {
      setAgg(null);
      setRunning(false);
      return;
    }
    setLadder(fhOverFlush);
    setRunning(true);
    runRef.current = runEquity(
      {
        hero: hands[0] as Card[],
        board: boardCards,
        players: hands.length,
        known: hands.slice(1) as Card[][],
        trials: TRIALS,
        fhOverFlush,
        variant,
        rules,
      },
      (a, done) => {
        setAgg(a);
        if (done) setRunning(false);
      },
    );
    return () => {
      runRef.current?.cancel();
      runRef.current = null;
    };
  }, [handKey, boardKey, fhOverFlush, variant, rules]);

  // A different number of runs, or a different board on the table, means the
  // boards typed for each run no longer line up: clear them.
  useEffect(() => {
    setRunExtras(Array.from({ length: runCount }, () => Array.from({ length: toCome }, () => null)));
  }, [runCount, toCome, handKey, boardKey, variant]);

  const views = useMemo(() => {
    setLadder(fhOverFlush);
    return hands.map((h) => (full(h) && boardCards.length === 5 ? evalHole(h, boardCards, variant, false, rules) : null));
  }, [hands, boardCards, fhOverFlush, variant, rules]);

  const outs = useMemo(() => {
    if (!everyHand || boardCards.length < 3 || boardCards.length > 4) return null;
    return computeOuts(hands as Card[][], boardCards, fhOverFlush, variant, rules);
  }, [everyHand, hands, boardCards, fhOverFlush, variant, rules]);

  const complete = everyHand && boardCards.length === 5;
  const ranked = complete ? hands.map((_, i) => i).sort((a, b) => compareHands(views[b]!, views[a]!)) : [];
  const leader = ranked[0];
  const chops = complete ? ranked.filter((i) => i !== leader && compareHands(views[i]!, views[leader]!) === 0) : [];

  const setVariantAndReset = (v: Variant) => {
    const n = holeCount(v);
    setVariant(v);
    setPick(null);
    setRunExtras([]);
    setBoard([null, null, null, null, null]);
    setHands((h) => h.map(() => emptyHand(n)));
    setAgg(null);
  };

  const setBoardCards = (cards: Card[]) => setBoard([0, 1, 2, 3, 4].map((i) => cards[i] ?? null));
  const setRunExtra = (r: number, cards: Card[]) =>
    setRunExtras((prev) =>
      prev.map((x, k) => (k === r ? Array.from({ length: toCome }, (_, q) => cards[q] ?? null) : x)),
    );
  const setHandCards = (i: number, cards: Card[]) =>
    setHands((prev) => prev.map((h, k) => (k === i ? Array.from({ length: holeN }, (_, q) => cards[q] ?? null) : h)));

  const place = (slot: Pick, c: Card) => {
    if (slot.kind === 'board') {
      setBoard((b) => {
        const n = [...b];
        for (let j = slot.a + 1; j < 5; j++) n[j] = null;
        n[slot.a] = c;
        return n;
      });
    } else
      setHands((prev) => prev.map((x, k) => (k === slot.a ? x.map((y, l) => (l === slot.b ? c : y)) : x)));
    setPick(null);
  };

  /** Every run board that has been typed out in full, settled against the hands. */
  const runs = useMemo<Run[] | null>(() => {
    if (runCount < 2 || !everyHand || toCome < 1) return null;
    const out: Run[] = [];
    setLadder(fhOverFlush);
    for (let r = 0; r < runCount; r++) {
      const extra = runExtras[r];
      if (!extra || extra.length !== toCome || extra.some((c) => c === null)) return null;
      const fullBoard = [...boardCards, ...(extra as Card[])];
      const vs = hands.map((h) => evalHole(h as Card[], fullBoard, variant, false, rules));
      let best = -1;
      for (let p = 0; p < vs.length; p++) {
        const v = vs[p];
        if (!v) continue;
        if (best < 0 || compareHands(v, vs[best] as HandView) > 0) best = p;
      }
      const winners =
        best < 0
          ? []
          : vs.map((v, p) => (v && compareHands(v, vs[best] as HandView) === 0 ? p : -1)).filter((p) => p >= 0);
      out.push({ board: fullBoard, views: vs, winners });
    }
    return out;
  }, [runCount, runExtras, everyHand, toCome, boardCards, hands, fhOverFlush, variant, rules]);

  /** How much of the whole pot each seat ends up with across the boards typed. */
  const taken = useMemo(() => {
    const out = hands.map(() => 0);
    if (!runs || runs.length === 0) return out;
    for (const r of runs) {
      if (r.winners.length === 0) continue;
      for (const w of r.winners) out[w] += 1 / runs.length / r.winners.length;
    }
    return out;
  }, [runs, hands.length]);

  const equityOf = (i: number) => seatEquity(agg?.seats[i]);
  const t = agg ? agg.trials : 0;
  const street =
    boardCards.length === 0
      ? 'Preflop all-in: five cards to come.'
      : boardCards.length === 3
        ? 'Flop all-in: two cards to come.'
        : boardCards.length === 4
          ? 'Turn all-in: one card to come.'
          : 'River: the hand is decided.';

  return (
    <div className="space-y-4">
      <Panel
        title="All-in showdown"
        hint="Live, not a calculator: the money is already in. Type every hand and the board that is out. Running it twice or three times means typing each board as it was dealt, not dealing a second board here."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              value={variant}
              onChange={(v) => setVariantAndReset(v === 'super' ? 'super' : v === 'plo' ? 'plo' : 'nlh')}
              options={[
                { value: 'nlh', label: "Hold'em", title: 'Two hole cards' },
                { value: 'super', label: "Super Hold'em", title: 'Three hole cards, use one, two or all three' },
                { value: 'plo', label: 'Omaha', title: 'Four hole cards, exactly two of them and exactly three board cards' },
              ]}
            />
            <Segmented
              value={fhOverFlush ? 'fh' : 'fl'}
              onChange={(v) => setFhOverFlush(v === 'fh')}
              options={[
                { value: 'fh', label: 'FH > flush' },
                { value: 'fl', label: 'Flush > FH' },
              ]}
            />
          </div>
        }
      >
        {/* the table the money is already in the middle of */}
        <div className="relative overflow-hidden rounded-2xl border border-emerald-950/80 bg-[radial-gradient(ellipse_at_50%_-10%,#1a5140_0%,#103a2c_55%,#08211a_100%)] px-4 py-4 shadow-[inset_0_2px_48px_rgba(0,0,0,0.6)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-amber-300/40 bg-amber-300/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-200">
                All in
              </span>
              <span className="text-[11px] text-emerald-100/60">{street}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="flex -space-x-1.5">
                {[0, 1, 2].map((k) => (
                  <span
                    key={k}
                    className="h-4 w-4 rounded-full border border-amber-900/70 bg-amber-400/80 shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]"
                  />
                ))}
              </span>
              <span className="text-[10px] uppercase tracking-wider text-emerald-100/50">pot locked</span>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {board.map((c, i) => (
              <CardSlot
                key={i}
                size="lg"
                card={c}
                selected={pick?.kind === 'board' && pick.a === i}
                onClick={() => setPick({ kind: 'board', a: i })}
                onClear={() => setBoard((b) => b.map((x, j) => (j >= i ? null : x)))}
              />
            ))}
          </div>
          {runs && (
            <div className="mt-4 space-y-1.5">
              {runs.map((r, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-center gap-2 rounded-lg bg-black/25 px-2.5 py-1.5 ring-1 ring-white/5"
                >
                  <span className="w-12 text-[10px] font-semibold uppercase tracking-wider text-emerald-100/50">
                    Board {i + 1}
                  </span>
                  <div className="flex gap-1">
                    {r.board.map((c, j) => (
                      <CardFace key={j} card={c} size="sm" />
                    ))}
                  </div>
                  <span className="text-[11px] text-emerald-50/90">
                    {r.winners.length === 0
                      ? 'no hand'
                      : r.winners.length === 1
                        ? `player ${r.winners[0] + 1} takes ${shareLabel(1 / runs.length)} · ${handName(r.views[r.winners[0]]!).toLowerCase()}`
                        : `${r.winners.map((w) => `player ${w + 1}`).join(' and ')} split it`}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className="text-[10px] uppercase tracking-wider text-emerald-100/40">Run it</span>
            {[1, 2, 3].map((n) => {
              const off = toCome < 1;
              return (
                <button
                  key={n}
                  onClick={() => setRunCount(n)}
                  disabled={off}
                  title={toCome < 1 ? 'The board is complete: there is nothing left to run twice' : undefined}
                  className={cx(
                    'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                    runCount === n
                      ? 'border-amber-300/60 bg-amber-300/15 text-amber-100'
                      : 'border-emerald-100/15 bg-black/20 text-emerald-100/70 hover:border-emerald-100/30 hover:text-emerald-50',
                    off && 'cursor-not-allowed opacity-40',
                  )}
                >
                  {RUN_LABEL[n]}
                </button>
              );
            })}
          </div>
        </div>

        {runs && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#2a2f37] bg-white/[0.02] px-3 py-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Pot split</span>
            {hands.map((_, i) => (
              <span
                key={i}
                className={cx(
                  'rounded-md px-2 py-0.5 text-[11px] font-semibold',
                  taken[i] > 0 ? 'bg-emerald-500/15 text-emerald-200' : 'bg-white/[0.03] text-slate-500',
                )}
              >
                Player {i + 1} {shareLabel(taken[i])}
              </span>
            ))}
            <span className="ml-auto text-[10px] text-slate-600">
              {runCount === 1
                ? 'one board, the whole pot'
                : `${runCount} boards, a ${shareLabel(1 / runCount)} share each`}
            </span>
          </div>
        )}

        {/* the seats: cards, price of the pot, made hand, live outs */}
        <div className="mt-4 space-y-2">
          {hands.map((h, i) => {
            const v = views[i];
            const out = outs?.[i];
            const eq = equityOf(i);
            const st = agg?.seats[i];
            const n = st ? st.win + st.tie + st.lose : 0;
            const wonSeat = complete && (i === leader || chops.includes(i));
            return (
              <div
                key={i}
                className={cx(
                  'grid items-start gap-3 rounded-lg border px-3 py-2.5 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)_150px_170px]',
                  wonSeat ? 'border-emerald-700/70 bg-emerald-500/[0.06]' : 'border-[#2a2f37] bg-white/[0.02]',
                )}
              >
                <div>
                  <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider">
                    <span className="text-slate-400">Player {i + 1}</span>
                    <Tag tone="amber">all in</Tag>
                    {complete && chops.includes(i) && <Tag tone="amber">chop</Tag>}
                    {complete && i === leader && <Tag tone="emerald">winner</Tag>}
                    {runs && taken[i] > 0 && <Tag tone="emerald">{shareLabel(taken[i])}</Tag>}
                    {!full(h) && <span className="font-normal normal-case tracking-normal text-slate-600">empty</span>}
                  </div>
                  <div className="flex gap-1.5">
                    {Array.from({ length: holeN }, (_, j) => (
                      <CardSlot
                        key={j}
                        size="md"
                        card={h[j]}
                        selected={pick?.kind === 'hand' && pick.a === i && pick.b === j}
                        onClick={() => setPick({ kind: 'hand', a: i, b: j })}
                        onClear={() =>
                          setHands((prev) => prev.map((x, k) => (k === i ? x.map((c, l) => (l === j ? null : c)) : x)))
                        }
                      />
                    ))}
                  </div>
                </div>

                <div>
                  {n > 0 ? (
                    <>
                      <div className="flex items-end gap-3">
                        <div className="tnum text-3xl font-semibold leading-none text-white">
                          {(eq * 100).toFixed(0)}
                          <span className="ml-0.5 text-lg text-slate-500">%</span>
                        </div>
                        <div className="pb-1 text-[10px] leading-tight text-slate-500">
                          <div>
                            win {pct(st!.win / n, 0)} · chop {pct(st!.tie / n, 0)} · lose {pct(st!.lose / n, 0)}
                          </div>
                          <div className="text-slate-600">
                            {agg?.exact ? 'of the pot, every runout counted' : `of the pot, ${t.toLocaleString()} runouts`}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex h-2.5 max-w-[320px] overflow-hidden rounded-full bg-[#2a2f37]">
                        <div className="bg-emerald-500" style={{ width: `${(st!.win / n) * 100}%` }} />
                        <div className="bg-amber-400" style={{ width: `${(st!.tie / n) * 100}%` }} />
                        <div className="bg-rose-600" style={{ width: `${(st!.lose / n) * 100}%` }} />
                      </div>
                    </>
                  ) : (
                    <p className="py-3 text-[11px] text-slate-600">
                      {running ? 'Pricing the pot…' : (agg?.error ?? 'Fill every hand to price the pot.')}
                    </p>
                  )}
                </div>

                <div>
                  {v ? (
                    <>
                      <div className={cx('text-[12px] font-semibold', wonSeat ? 'text-emerald-200' : 'text-slate-200')}>
                        {handName(v)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {v.wilds === 0 ? 'natural' : `${v.wilds} wild${v.wilds === 1 ? '' : 's'}`}
                      </div>
                      <div className="mt-1 flex gap-0.5">
                        {v.final.map((c, k) => (
                          <CardFace
                            key={k}
                            card={c}
                            size="xs"
                            wild={v.wildFlags[k]}
                            printed={v.wildFlags[k] ? v.printed[k] : undefined}
                          />
                        ))}
                      </div>
                      {wildNotes(v).length > 0 && (
                        <div className="mt-1 space-y-0.5 text-[9px] leading-tight text-amber-300/80">
                          {wildNotes(v).map((note) => (
                            <div key={note.slot}>• {note.text}</div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="text-[10px] text-slate-600">
                      {everyHand ? 'The made hand appears once the board is out.' : 'Waiting for cards.'}
                    </span>
                  )}
                </div>

                <div>
                  <OutsCell
                    out={out ?? undefined}
                    ready={everyHand}
                    boardLen={boardCards.length}
                    won={n > 0 ? st!.win / n : 0}
                    chopped={n > 0 ? st!.tie / n : 0}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#2a2f37] pt-2 text-[10px] text-slate-500">
          <span>
            {t > 0
              ? agg?.exact
                ? `Every runout counted${agg ? ` · ${agg.ms} ms` : ''}`
                : `${t.toLocaleString()} runouts, asked once${agg ? ` · ${agg.ms} ms` : ''}`
              : everyHand
                ? 'No price yet'
                : 'All-in equity needs every hand'}
          </span>
          <span className="ml-auto text-slate-600">
            {toCome > 0 ? `${toCome} card${toCome === 1 ? '' : 's'} to come` : 'board complete'}
          </span>
        </div>
      </Panel>

      {/* entry lives under the table, not on it */}
      <Panel
        title="Card entry"
        hint="Type what is on the table: “As Kh”, “AsKh”, “10d, 9c”. Click a card above to pick it instead."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Btn
              size="sm"
              onClick={() => setHands((h) => (h.length >= MAX_PLAYERS ? h : [...h, emptyHand(holeN)]))}
              disabled={hands.length >= MAX_PLAYERS}
            >
              Add player
            </Btn>
            <Btn
              size="sm"
              variant="ghost"
              onClick={() => setHands((h) => (h.length <= 2 ? h : h.slice(0, -1)))}
              disabled={hands.length <= 2}
            >
              Remove
            </Btn>
            <Btn
              size="sm"
              variant="ghost"
              onClick={() => {
                setBoard([null, null, null, null, null]);
                setHands((h) => h.map(() => emptyHand(holeN)));
              }}
            >
              Clear
            </Btn>
          </div>
        }
      >
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Board</div>
            <CardInput
              cards={board}
              max={5}
              used={new Set(hands.flat().filter((c): c is Card => c !== null) as Card[])}
              onSet={setBoardCards}
              placeholder="Ah Kd 7c 2s 9h"
            />
          </div>
          {hands.map((h, i) => (
            <div key={i}>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Player {i + 1}</div>
              <CardInput
                cards={h}
                max={holeN}
                used={
                  new Set(
                    [board, ...hands.filter((_, k) => k !== i), ...runExtras]
                      .flat()
                      .filter((c): c is Card => c !== null) as Card[],
                  )
                }
                onSet={(cards) => setHandCards(i, cards)}
                placeholder={holeN === 2 ? 'As Kh' : holeN === 3 ? 'As Kh Qd' : 'As Kh Qd Jc'}
              />
            </div>
          ))}
        </div>

        {runCount > 1 && toCome > 0 && (
          <div className="mt-3 border-t border-[#2a2f37] pt-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {runCount} boards
              </span>
              <span className="text-[10px] text-slate-600">
                type the {toCome} card{toCome === 1 ? '' : 's'} that came after the all-in on each board
              </span>
            </div>
            {boardCards.length > 0 && (
              <div className="mt-2 flex items-center gap-1">
                <span className="text-[10px] text-slate-600">on every board:</span>
                {boardCards.map((c, j) => (
                  <CardFace key={j} card={c} size="sm" />
                ))}
              </div>
            )}
            <div className="mt-2 grid gap-3 md:grid-cols-3">
              {Array.from({ length: runCount }, (_, r) => {
                const extra = runExtras[r] ?? [];
                const settled = runs?.[r];
                return (
                  <div key={r}>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Board {r + 1}</div>
                    <div className="mt-1 flex gap-1">
                      {extra.map((c, j) => (
                        <CardSlot
                          key={j}
                          size="sm"
                          card={c}
                          onClear={() =>
                            setRunExtras((prev) =>
                              prev.map((x, k) => (k === r ? x.map((y, l) => (l >= j ? null : y)) : x)),
                            )
                          }
                        />
                      ))}
                      {extra.length === 0 && <span className="text-[10px] text-slate-600">nothing to type</span>}
                    </div>
                    <CardInput
                      cards={extra}
                      max={toCome}
                      used={
                        new Set(
                          [board, ...hands, ...runExtras.filter((_, k) => k !== r)]
                            .flat()
                            .filter((c): c is Card => c !== null) as Card[],
                        )
                      }
                      onSet={(cards) => setRunExtra(r, cards)}
                      placeholder={toCome === 1 ? 'Qh' : toCome === 2 ? 'Qs 3d' : 'Qs 3d 8h 2c 7d'}
                      className="mt-1 max-w-[170px]"
                    />
                    <div className="mt-1 text-[10px] text-slate-500">
                      {settled
                        ? settled.winners.length === 0
                          ? 'no hand'
                          : settled.winners.length === 1
                            ? `player ${settled.winners[0] + 1} takes it`
                            : `${settled.winners.map((w) => `player ${w + 1}`).join(' and ')} chop it`
                        : `${extra.filter((c) => c !== null).length} of ${toCome} typed`}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <p className="mt-3 text-[10px] leading-relaxed text-slate-600">
          Every card is typed once: {handN(holeN)} per player and the board as it stands
          {toCome > 0 ? `, ${toCome} still to come` : ''}. The percentage is each hand's share of the pot over the cards
          that are left — counted outright on the flop and turn, sampled once preflop. Running it twice or three times
          does not deal anything: type each board as it came, and whoever wins a board takes that board's share.
        </p>
      </Panel>

      {(complete || runs) && (
        <Panel title={runs ? 'Result' : 'Verdict'}>
          <div className="space-y-2">
            {runs ? (
              <>
                {runs.map((r, i) => (
                  <p key={i} className="text-xs text-slate-300">
                    <span className="text-slate-500">Board {i + 1}:</span>{' '}
                    {r.winners.length === 0 ? (
                      'no hand'
                    ) : r.winners.length === 1 ? (
                      <>
                        player {r.winners[0] + 1} takes {shareLabel(1 / runs.length)} of the pot with{' '}
                        {handName(r.views[r.winners[0]]!).toLowerCase()}.
                      </>
                    ) : (
                      <>
                        {r.winners.map((w) => `player ${w + 1}`).join(' and ')} chop that {shareLabel(1 / runs.length)},{' '}
                        {shareLabel(1 / runs.length / r.winners.length)} each.
                      </>
                    )}
                  </p>
                ))}
                <p className="text-sm text-emerald-200">
                  {hands
                    .map((_, i) => ({ i, x: taken[i] }))
                    .filter((s) => s.x > 0)
                    .map((s) => `player ${s.i + 1} takes ${shareLabel(s.x)}`)
                    .join(' · ')}
                  .
                </p>
                {runs.some((r) => r.winners.length > 1) && (
                  <p className="text-[11px] text-slate-500">
                    A chopped board splits its share evenly; a whole chip that cannot be halved goes to the worst seat
                    (rule 7.4).
                  </p>
                )}
              </>
            ) : chops.length > 0 ? (
              <>
                <p className="text-sm text-amber-200">
                  Chop between {[leader, ...chops].map((c) => `player ${c + 1}`).join(', ')}.
                </p>
                <p className="text-xs text-slate-400">
                  Same category, same wild count, same five cards. The pot splits evenly and the odd chip goes to the
                  worst seat (rule 7.4).
                </p>
              </>
            ) : (
              <>
                <p className="text-sm text-emerald-200">
                  Player {leader + 1} wins with {handName(views[leader]!).toLowerCase()}.
                </p>
                {ranked.slice(1).map((i) => (
                  <p key={i} className="text-xs text-slate-400">
                    Player {leader + 1} over player {i + 1}: {explainWin(views[leader]!, views[i]!)}
                    {views[i]!.cat === views[leader]!.cat && ` (${handName(views[leader]!)} against ${handName(views[i]!)})`}.
                  </p>
                ))}
              </>
            )}
          </div>
        </Panel>
      )}

      {pick && <CardPicker used={used} title="Pick a card" onPick={(c) => place(pick, c)} onClose={() => setPick(null)} />}
    </div>
  );
}

const handN = (n: number) => (n === 2 ? 'two hole cards' : n === 3 ? 'three hole cards' : 'four hole cards');
