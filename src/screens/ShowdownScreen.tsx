import { useEffect, useMemo, useRef, useState } from 'react';
import { Card } from '../engine/cards';
import { setLadder } from '../engine/evaluate';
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

const MAX_PLAYERS = 6;
const emptyHand = (n: number): Array<Card | null> => Array.from({ length: n }, () => null);
const full = (h: Array<Card | null>): h is Card[] => h.length > 0 && h.every((c) => c !== null);

/**
 * All-in showdown: entered when the money is already in. Type every hand and
 * the board, and the screen shows the cards, each player's share of the pot and
 * the outs that are still live.
 */
export default function ShowdownScreen() {
  const { rules } = useSettings();
  const [variant, setVariant] = useState<Variant>('nlh');
  const holeN = holeCount(variant);
  const [board, setBoard] = useState<Array<Card | null>>([null, null, null, null, null]);
  const [hands, setHands] = useState<Array<Array<Card | null>>>([emptyHand(holeN), emptyHand(holeN)]);
  const [pick, setPick] = useState<Pick | null>(null);
  const [fhOverFlush, setFhOverFlush] = useState(true);
  const [trials, setTrials] = useState(50000);
  const [agg, setAgg] = useState<Aggregate | null>(null);
  const [running, setRunning] = useState(false);
  const runRef = useRef<RunHandle | null>(null);

  const boardCards = board.filter((c): c is Card => c !== null);
  const used = new Set<Card>([...boardCards, ...hands.flat().filter((c): c is Card => c !== null)]);
  const everyHand = hands.length >= 2 && hands.every(full);
  const boardOk = [0, 3, 4, 5].includes(boardCards.length);
  const handKey = hands.map((h) => h.join(',')).join('|');
  const boardKey = board.join(',');

  // Every hand known and every hole card typed: this is a true all-in, so the
  // rest of the board is the only thing left to come.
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
        trials,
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
  }, [handKey, boardKey, trials, fhOverFlush, variant, rules]);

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
  const won = (i: number) => complete && (i === leader || chops.includes(i));

  const setVariantAndReset = (v: Variant) => {
    const n = holeCount(v);
    setVariant(v);
    setPick(null);
    setBoard([null, null, null, null, null]);
    setHands((h) => h.map(() => emptyHand(n)));
    setAgg(null);
  };

  const setBoardCards = (cards: Card[]) => setBoard([0, 1, 2, 3, 4].map((i) => cards[i] ?? null));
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
      setHands((prev) =>
        prev.map((x, k) => (k === slot.a ? x.map((y, l) => (l === slot.b ? c : y)) : x)),
      );
    setPick(null);
  };

  const equityOf = (i: number) => seatEquity(agg?.seats[i]);
  const t = agg ? agg.trials : 0;

  return (
    <div className="space-y-4">
      <Panel
        title="All-in showdown"
        hint="Enter the hands only when the money is already in. Cards, each player's share of the pot and the live outs appear on the screen; the entry fields sit underneath."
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
        {/* the board, as it is on the table */}
        <div className="flex flex-wrap items-end gap-2">
          {board.map((c, i) => (
            <CardSlot
              key={i}
              size="lg"
              card={c}
              selected={pick?.kind === 'board' && pick.a === i}
              onClick={() => {
                if (i > 0 && board[i - 1] === null && boardCards.length < i) return;
                setPick({ kind: 'board', a: i });
              }}
              onClear={() => setBoard((b) => b.map((x, j) => (j >= i ? null : x)))}
            />
          ))}
          <div className="ml-2 pb-1 text-[11px] text-slate-500">
            {boardCards.length === 0
              ? 'Preflop all-in: five cards to come.'
              : boardCards.length === 3
                ? 'Flop: two cards to come.'
                : boardCards.length === 4
                  ? 'Turn: one card to come.'
                  : 'River: the hand is decided.'}
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {hands.map((h, i) => {
            const v = views[i];
            const out = outs?.[i];
            const eq = equityOf(i);
            const st = agg?.seats[i];
            const n = st ? st.win + st.tie + st.lose : 0;
            return (
              <div
                key={i}
                className={cx(
                  'grid items-start gap-3 rounded-lg border px-3 py-2.5 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)_150px_170px]',
                  complete && won(i) ? 'border-emerald-700/70 bg-emerald-500/[0.06]' : 'border-[#2a2f37] bg-white/[0.02]',
                )}
              >
                <div>
                  <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider">
                    <span className="text-slate-400">Player {i + 1}</span>
                    {complete && chops.includes(i) && <Tag tone="amber">chop</Tag>}
                    {complete && i === leader && <Tag tone="emerald">winner</Tag>}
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
                          {(eq * 100).toFixed(1)}
                          <span className="ml-0.5 text-lg text-slate-500">%</span>
                        </div>
                        <div className="pb-1 text-[10px] leading-tight text-slate-500">
                          <div>
                            win {pct(st!.win / n, 1)} · chop {pct(st!.tie / n, 1)} · lose {pct(st!.lose / n, 1)}
                          </div>
                          <div className="text-slate-600">of the pot, on average</div>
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
                      {running ? 'Dealing the rest of the board…' : agg?.error ?? 'Fill every hand to price the pot.'}
                    </p>
                  )}
                </div>

                <div>
                  {v ? (
                    <>
                      <div className={cx('text-[12px] font-semibold', won(i) ? 'text-emerald-200' : 'text-slate-200')}>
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

        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[#2a2f37] pt-2 text-[10px] text-slate-500">
          <div className="text-right leading-tight">
            {t > 0 ? (
              <>
                <span>
                  {t.toLocaleString()} runouts
                  {agg ? ` · ${agg.ms} ms` : ''}
                </span>
                {agg?.exact ? <span className="ml-2 text-slate-600">every runout counted</span> : null}
              </>
            ) : (
              <span className="text-slate-600">{everyHand ? 'No solve yet' : 'All-in equity needs every hand'}</span>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-slate-600">Runouts</span>
            <Segmented
              value={String(trials)}
              onChange={(v) => setTrials(Number(v))}
              options={[
                { value: '20000', label: '20k' },
                { value: '50000', label: '50k' },
                { value: '200000', label: '200k' },
              ]}
            />
          </div>
        </div>
      </Panel>

      {/* entry lives under the table, not on it */}
      <Panel
        title="Card entry"
        hint="Type cards here: “As Kh”, “AsKh”, “10d, 9c”. Click a card above to pick it instead."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Btn size="sm" onClick={() => setHands((h) => (h.length >= MAX_PLAYERS ? h : [...h, emptyHand(holeN)]))} disabled={hands.length >= MAX_PLAYERS}>
              Add player
            </Btn>
            <Btn size="sm" variant="ghost" onClick={() => setHands((h) => (h.length <= 2 ? h : h.slice(0, -1)))} disabled={hands.length <= 2}>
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
              used={new Set([...board, ...hands.flat()].filter((c): c is Card => c !== null) as Card[])}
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
                    [board, ...hands.filter((_, k) => k !== i)].flat().filter((c): c is Card => c !== null) as Card[],
                  )
                }
                onSet={(cards) => setHandCards(i, cards)}
                placeholder={holeN === 2 ? 'As Kh' : holeN === 3 ? 'As Kh Qd' : 'As Kh Qd Jc'}
              />
            </div>
          ))}
        </div>
        <p className="mt-3 text-[10px] leading-relaxed text-slate-600">
          Every card is typed once: {handN(holeN)} per player and five on the board
          {boardCards.length === 5 ? '' : `, ${5 - boardCards.length} still to come`}.{' '}
          The equity is the share of the pot each hand takes over every runout (or a large sample of them), and the
          outs are the single cards that would change the winner on the next street.
        </p>
      </Panel>

      {complete && leader !== undefined && (
        <Panel title="Verdict">
          <div className="space-y-2">
            {chops.length > 0 ? (
              <>
                <p className="text-sm text-amber-200">
                  Chop between {[leader, ...chops].map((c) => `player ${c + 1}`).join(', ')}.
                </p>
                <p className="text-xs text-slate-400">
                  Same category, same wild count, same five cards. The pot splits evenly and the odd chip goes to the worst seat (rule 7.4).
                </p>
              </>
            ) : (
              <p className="text-sm text-emerald-200">
                Player {leader + 1} wins with {handName(views[leader]!).toLowerCase()}.
              </p>
            )}
            {ranked.slice(1).map((i) => (
              <p key={i} className="text-xs text-slate-400">
                Player {leader + 1} over player {i + 1}: {explainWin(views[leader]!, views[i]!)}
                {views[i]!.cat === views[leader]!.cat && ` (${handName(views[leader]!)} against ${handName(views[i]!)})`}.
              </p>
            ))}
          </div>
        </Panel>
      )}

      {pick && <CardPicker used={used} title="Pick a card" onPick={(c) => place(pick, c)} onClose={() => setPick(null)} />}
    </div>
  );
}

const handN = (n: number) => (n === 2 ? 'two hole cards' : n === 3 ? 'three hole cards' : 'four hole cards');
