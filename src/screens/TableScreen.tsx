import { useEffect, useMemo, useRef, useState } from 'react';
import { Card, cardToString, orderHole } from '../engine/cards';
import { Aggregate, RunHandle, isExact, runEquity, seatEquity } from '../engine/equityPool';
import { SeatStats } from '../engine/equity';
import { setLadder, CATEGORY_LABELS } from '../engine/evaluate';
import { handName, wildCountLabel } from '../engine/naming';
import { SeatOuts, computeOuts } from '../engine/outs';
import { Variant, evalHole, holeCount } from '../engine/variant';
import { CardFace, CardSlot } from '../components/CardView';
import { CardPicker } from '../components/CardPicker';
import { CardInput } from '../components/CardInput';
import { Btn, NumField, Panel, Segmented, Stat, Tag, cx, pct } from '../components/ui';
import { useSettings } from '../settings';

type Slot = { zone: 'hero' | 'board' | 'known'; a: number; b?: number };
/** Two hole cards, or three in Super Hold'em; null marks an empty slot. */
type Hole = Array<Card | null>;

const MAX_SEATS = 9;
const emptyHole = (n: number): Hole => Array.from({ length: n }, () => null);
const emptyHoles = (n: number): Hole[] => Array.from({ length: MAX_SEATS - 1 }, () => emptyHole(n));
const full = (h: Hole): h is Card[] => h.length > 0 && h.every((c) => c !== null);
const toneOf = (cat: number): 'amber' | 'emerald' | 'sky' => (cat >= 9 ? 'amber' : cat >= 6 ? 'emerald' : 'sky');

export default function TableScreen() {
  const { rules } = useSettings();
  const [variant, setVariant] = useState<Variant>('nlh');
  const holeN = holeCount(variant);
  const [hero, setHero] = useState<Hole>(() => emptyHole(2));
  const [board, setBoard] = useState<Array<Card | null>>([null, null, null, null, null]);
  const [players, setPlayers] = useState(2);
  const [trials, setTrials] = useState(10000);
  const [fhOverFlush, setFhOverFlush] = useState(true);
  const [known, setKnown] = useState<Hole[]>(() => emptyHoles(2));
  const [pick, setPick] = useState<Slot | null>(null);
  const [agg, setAgg] = useState<Aggregate | null>(null);
  const [running, setRunning] = useState(false);
  const runRef = useRef<RunHandle | null>(null);

  const boardCards = useMemo(() => board.filter((c): c is Card => c !== null), [board]);
  const heroComplete = hero.length === holeN && full(hero);

  // Pinned hands only count as a run of complete seats from the top: a gap is
  // dealt at random, so hands below it would sit in the wrong seats.
  const pinned = useMemo(() => {
    const out: Card[][] = [];
    for (let i = 0; i < players - 1; i++) {
      const h = known[i];
      if (!h || h.length !== holeN || !full(h)) break;
      out.push(h);
    }
    return out;
  }, [known, players, holeN]);
  const everyHandPinned = heroComplete && pinned.length === players - 1;
  const gapAfter = useMemo(() => {
    for (let i = 0; i < players - 1; i++) {
      const h = known[i];
      if (!h || h.length !== holeN || !full(h)) return i;
    }
    return -1;
  }, [known, players, holeN]);

  const used = useMemo(() => {
    const s = new Set<Card>();
    for (const c of hero) if (c !== null) s.add(c);
    for (const c of boardCards) s.add(c);
    for (const h of known) for (const c of h) if (c !== null) s.add(c);
    return s;
  }, [hero, boardCards, known]);

  const without = (...own: Array<Card | null>): Set<Card> => {
    const s = new Set(used);
    for (const c of own) if (c !== null) s.delete(c);
    return s;
  };

  // Auto-run whenever a complete question is on the table.
  useEffect(() => {
    runRef.current?.cancel();
    setRunning(false);
    if (!heroComplete) {
      setAgg(null);
      return;
    }
    const t = window.setTimeout(() => {
      setRunning(true);
      runRef.current = runEquity(
        { hero: hero as Card[], board: boardCards, players, known: pinned, trials, fhOverFlush, variant, rules },
        (a, done) => {
          setAgg(a);
          if (done) setRunning(false);
        },
      );
    }, 220);
    return () => {
      window.clearTimeout(t);
      runRef.current?.cancel();
    };
  }, [hero, boardCards, players, trials, fhOverFlush, pinned, heroComplete, variant, rules]);

  const seats = agg?.seats ?? [];
  const heroStats = seats[0];
  const equity = seatEquity(heroStats);
  const margin = heroStats && agg && agg.trials > 0 ? 1.96 * Math.sqrt(Math.max(0, equity * (1 - equity)) / agg.trials) : 0;
  const exact = isExact({ board: boardCards, players, known: pinned });

  /** The best five each seat holds right now, once five cards are out. */
  const seatViews = useMemo(() => {
    setLadder(fhOverFlush);
    return Array.from({ length: players }, (_, i) => {
      const hole: Hole = i === 0 ? hero : known[i - 1] ?? emptyHole(holeN);
      if (hole.length !== holeN || !full(hole)) return null;
      return evalHole(hole, boardCards, variant, false, rules);
    });
  }, [hero, known, boardCards, players, fhOverFlush, variant, holeN, rules]);

  const outs = useMemo(() => {
    if (!everyHandPinned || boardCards.length < 3) return null;
    return computeOuts([hero as Card[], ...pinned], boardCards, fhOverFlush, variant, rules);
  }, [everyHandPinned, hero, pinned, boardCards, fhOverFlush, variant, rules]);

  const cmd = [
    'wild_equity',
    `-h ${heroComplete ? (hero as Card[]).map(cardToString).join('') : 'AhKh'}`,
    boardCards.length ? `-b ${boardCards.map(cardToString).join('')}` : '',
    players > 2 ? `-n ${players}` : '',
    ...pinned.map((h) => `-o ${h.map(cardToString).join('')}`),
    fhOverFlush ? '' : '-c',
    exact ? '' : `-t ${trials}`,
  ]
    .filter(Boolean)
    .join(' ');

  const clearBoardFrom = (i: number) => setBoard((b) => b.map((c, j) => (j >= i ? null : c)));

  /** A different game means a different number of hole cards. */
  const chooseVariant = (v: Variant) => {
    if (v === variant) return;
    const n = holeCount(v);
    setVariant(v);
    setHero(emptyHole(n));
    setKnown(emptyHoles(n));
    setPick(null);
    setAgg(null);
  };

  const setHeroCards = (cards: Card[]) => {
    setHero(Array.from({ length: holeN }, (_, i) => cards[i] ?? null));
  };
  const setBoardCards = (cards: Card[]) => {
    setBoard([0, 1, 2, 3, 4].map((i) => cards[i] ?? null));
  };
  const setKnownCards = (i: number, cards: Card[]) => {
    setKnown((k) => k.map((h, j) => (j === i ? Array.from({ length: holeN }, (_, q) => cards[q] ?? null) : h)));
  };

  const place = (slot: Slot, card: Card) => {
    if (slot.zone === 'hero') {
      setHero((h) => {
        const n: Hole = [...h];
        n[slot.a] = card;
        return n;
      });
    } else if (slot.zone === 'board') {
      setBoard((b) => {
        const n = [...b];
        for (let j = slot.a + 1; j < 5; j++) n[j] = null; // fill left to right
        n[slot.a] = card;
        return n;
      });
    } else {
      setKnown((k) => k.map((h, j) => (j !== slot.a ? h : h.map((c, q) => (q === (slot.b ?? 0) ? card : c)))));
    }
    setPick(null);
  };

  /** Shuffled copy of the cards not in `exclude`. */
  const draw = (count: number, exclude: Set<Card>): Card[] => {
    const deck = Array.from({ length: 52 }, (_, i) => i).filter((c) => !exclude.has(c));
    for (let i = 0; i < deck.length; i++) {
      const j = i + Math.floor(Math.random() * (deck.length - i));
      const t = deck[i];
      deck[i] = deck[j];
      deck[j] = t;
    }
    return deck.slice(0, count);
  };

  /** Deal every seat a hand and leave the board empty. */
  const dealAll = () => {
    const cards = draw(holeN * players, new Set<number>());
    setHero(orderHole(cards.slice(0, holeN)));
    setKnown(
      Array.from({ length: players - 1 }, (_, i) => orderHole(cards.slice((i + 1) * holeN, (i + 2) * holeN))),
    );
    setBoard([null, null, null, null, null]);
    setAgg(null);
  };

  /** Deal the rest of the flop, else the turn, else the river. */
  const boardDealLabel = boardCards.length >= 5 ? 'River dealt' : boardCards.length === 4 ? 'Deal river' : boardCards.length === 3 ? 'Deal turn' : 'Deal flop';
  const dealBoard = () => {
    const have = boardCards.length;
    if (have >= 5) return;
    const target = have < 3 ? 3 : have + 1;
    const cards = draw(target - have, used);
    setBoard((b) => {
      const n = [...b];
      let k = 0;
      for (let i = have; i < target; i++) n[i] = cards[k++];
      return n;
    });
  };

  const dealSeat = (i: number) => {
    const cur: Hole = i === 0 ? hero : known[i - 1] ?? emptyHole(holeN);
    const hole: Hole = orderHole(draw(holeN, without(...cur)));
    if (i === 0) setHero(hole);
    else setKnown((k) => k.map((h, j) => (j === i - 1 ? hole : h)));
  };

  const boardLabels = ['flop', 'flop', 'flop', 'turn', 'river'];
  // Three and four hole cards need a wider first column, which also pushes the
  // equity block to the right; the win/chop/lose bar is capped so it stays readable.
  const columns =
    holeN >= 3
      ? 'grid gap-3 lg:grid-cols-[186px_minmax(0,1fr)_150px_190px] lg:gap-4'
      : 'grid gap-3 lg:grid-cols-[130px_minmax(0,1fr)_170px_216px] lg:gap-4';

  return (
    <div className="space-y-4">
      <Panel
        title="Table"
        hint="One row per hand: board on top, then a row for each seat. Hole cards or type them."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              value={variant}
              onChange={(v) => chooseVariant(v)}
              options={[
                { value: 'nlh', label: "Hold'em", title: 'Two hole cards' },
                { value: 'super', label: "Super Hold'em", title: 'Three hole cards, use one, two or all three' },
                { value: 'plo', label: 'Omaha', title: 'Four hole cards, exactly two of them plus three board cards' },
              ]}
            />
            {exact && <Tag tone="sky">exact</Tag>}
            {running && <Tag tone="amber">running</Tag>}
          </div>
        }
      >
        <div className="overflow-x-auto">
          <div className={holeN >= 3 ? 'min-w-[940px]' : 'min-w-[880px]'}>
            <div className={cx(columns, 'hidden pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 lg:grid')}>
              <div>Hole cards</div>
              <div>Equity · win / chop / lose</div>
              <div>Outs</div>
              <div>Hand distribution</div>
            </div>

            {/* Row 1: the board */}
            <div className={cx(columns, 'items-start border-y border-[#2a2f37] py-3')}>
              <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Board
                <div className="mt-0.5 font-normal normal-case tracking-normal text-slate-600">flop · turn · river</div>
              </div>
              <div>
                <div className="flex items-end gap-2">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className={cx(i === 3 && 'ml-2')}>
                      <CardSlot
                        size="md"
                        card={board[i]}
                        selected={pick?.zone === 'board' && pick.a === i}
                        onClick={() => {
                          if (i > 0 && board[i - 1] === null && board.filter(Boolean).length < i) return;
                          setPick({ zone: 'board', a: i });
                        }}
                        onClear={() => clearBoardFrom(i)}
                      />
                      <div className="mt-1 text-center text-[9px] uppercase tracking-wide text-slate-600">{boardLabels[i]}</div>
                    </div>
                  ))}
                  <Btn size="sm" variant="ghost" onClick={dealBoard} disabled={boardCards.length >= 5} title="Deal the rest of the flop, then the turn, then the river">
                    {boardDealLabel}
                  </Btn>
                </div>
                <CardInput
                  cards={board}
                  max={5}
                  used={without(...board)}
                  onSet={setBoardCards}
                  placeholder="or type the board: Ah Kd 7c 2s 9h"
                  className="mt-1 max-w-sm"
                />
              </div>
              <div className="hidden lg:block" />
              <div className="hidden lg:block" />
            </div>

            {/* Then one row per seat: hero first. */}
            {Array.from({ length: players }, (_, i) => {
              const isHero = i === 0;
              const hole: Hole = isHero ? hero : known[i - 1] ?? [null, null];
              const stats: SeatStats | undefined = seats[i];
              const eq = seatEquity(stats);
              const t = stats ? stats.win + stats.tie + stats.lose : 0;
              const hist =
                stats && t > 0
                  ? stats.hist
                      .map((n, c) => ({ c, share: n / t }))
                      .filter((h) => h.share > 0)
                      .sort((a, b) => b.share - a.share)
                  : [];
              const view = seatViews[i];
              const out = outs?.[i];
              const pinnedHere = isHero || (i - 1 < pinned.length);
              return (
                <div
                  key={i}
                  className={cx(
                    columns,
                    'items-start border-b border-[#232830] py-3 last:border-b-0',
                    isHero && 'bg-white/[0.02]',
                  )}
                >
                  {/* hole cards */}
                  <div>
                    <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider">
                      <span className={isHero ? 'text-emerald-300' : 'text-slate-500'}>{isHero ? 'You' : `Villain ${i}`}</span>
                      {!isHero && !pinnedHere && <span className="font-normal normal-case tracking-normal text-slate-600">random</span>}
                    </div>
                    <div>
                      <div className="flex gap-2">
                      {Array.from({ length: holeN }, (_, j) => (
                        <CardSlot
                          key={j}
                          size={isHero ? 'lg' : 'sm'}
                          card={hole[j]}
                          selected={pick?.zone === (isHero ? 'hero' : 'known') && pick.a === (isHero ? j : i - 1) && pick.b === j}
                          onClick={() => setPick(isHero ? { zone: 'hero', a: j } : { zone: 'known', a: i - 1, b: j })}
                          onClear={() => {
                            if (isHero) {
                              setHero((h) => {
                                const n: Hole = [...h];
                                n[j] = null;
                                return n;
                              });
                            } else {
                              setKnown((k) => k.map((h, q) => (q === i - 1 ? (h.map((c, r) => (r === j ? null : c)) as Hole) : h)));
                            }
                          }}
                        />
                      ))}
                      </div>
                    <CardInput
                      cards={hole}
                      max={holeN}
                      used={without(...hole)}
                      onSet={(cards) => (isHero ? setHeroCards(cards) : setKnownCards(i - 1, cards))}
                      placeholder={
                        isHero
                          ? holeN === 2 ? 'As Kh' : holeN === 3 ? 'As Kh Qd' : 'As Kh Qd Jc'
                          : holeN === 2 ? 'Ks Qd' : holeN === 3 ? 'Ks Qd Jc' : 'Ks Qd Jc Th'
                      }
                      className="mt-2 max-w-[150px]"
                    />
                    <Btn
                      size="sm"
                      variant="ghost"
                      className="mt-1"
                      onClick={() => dealSeat(i)}
                      title={`Deal ${holeN} random cards for this seat`}
                    >
                      Deal
                    </Btn>
                    </div>
                  </div>

                  {/* equity and result */}
                  <div>
                    {isHero ? (
                      <>
                        {!heroComplete && (
                          <p className="py-4 text-sm text-slate-500">
                            Pick all {holeN} hole cards and the equity appears here, live.
                          </p>
                        )}
                        {heroComplete && agg?.error && <p className="py-2 text-sm text-rose-300">{agg.error}</p>}
                        {heroComplete && !agg && <p className="py-2 text-sm text-slate-500">Dealing…</p>}
                        {heroStats && t > 0 && (
                          <>
                            <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                              <div>
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Equity</div>
                                <div className="tnum text-4xl font-semibold leading-none text-white">
                                  {(eq * 100).toFixed(2)}
                                  <span className="ml-1 text-xl text-slate-500">%</span>
                                </div>
                                <div className="mt-1 text-[11px] text-slate-500">
                                  {t.toLocaleString()} trials{agg ? ` · ${agg.ms} ms` : ''}
                                  {!exact && ` · ±${(margin * 100).toFixed(2)} pts`}
                                  {exact && ' · every opposing hand counted'}
                                </div>
                              </div>
                              <div className="grid grid-cols-3 gap-2">
                                <Stat label="Win" value={pct(heroStats.win / t, 1)} tone="win" />
                                <Stat label="Chop" value={pct(heroStats.tie / t, 1)} tone="tie" />
                                <Stat label="Lose" value={pct(heroStats.lose / t, 1)} tone="lose" />
                              </div>
                            </div>
                            <div className="mt-3 flex h-3 max-w-[420px] overflow-hidden rounded-full bg-[#2a2f37]">
                              <div className="bg-emerald-500 transition-[width] duration-300" style={{ width: `${(heroStats.win / t) * 100}%` }} />
                              <div className="bg-amber-400 transition-[width] duration-300" style={{ width: `${(heroStats.tie / t) * 100}%` }} />
                              <div className="bg-rose-600 transition-[width] duration-300" style={{ width: `${(heroStats.lose / t) * 100}%` }} />
                            </div>
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-baseline gap-2">
                          <span className="tnum text-2xl font-semibold leading-none text-white">{(eq * 100).toFixed(1)}</span>
                          <span className="text-xs text-slate-500">% equity</span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 text-[11px]">
                          <span className="tnum text-emerald-300">W {stats ? pct(stats.win / Math.max(1, t), 1) : '—'}</span>
                          <span className="tnum text-amber-300">C {stats ? pct(stats.tie / Math.max(1, t), 1) : '—'}</span>
                          <span className="tnum text-rose-300">L {stats ? pct(stats.lose / Math.max(1, t), 1) : '—'}</span>
                        </div>
                        <div className="mt-1.5 flex h-1.5 max-w-[200px] overflow-hidden rounded-full bg-[#2a2f37]">
                          {stats && t > 0 && (
                            <>
                              <div className="bg-emerald-500" style={{ width: `${(stats.win / t) * 100}%` }} />
                              <div className="bg-amber-400" style={{ width: `${(stats.tie / t) * 100}%` }} />
                              <div className="bg-rose-600" style={{ width: `${(stats.lose / t) * 100}%` }} />
                            </>
                          )}
                        </div>
                      </>
                    )}
                    <div className="mt-1.5 text-[11px] leading-snug text-slate-500">
                      {view ? (
                        <>
                          <span className="text-slate-300">{handName(view)}</span>
                          <span className="text-slate-600"> · </span>
                          <span className={view.wilds > 0 ? 'text-amber-300/90' : 'text-slate-500'}>{wildCountLabel(view.wilds)}</span>
                        </>
                      ) : (
                        <span className="text-slate-600">{hole.length === holeN && full(hole) ? 'Board not out yet' : 'Unseen hand'}</span>
                      )}
                    </div>
                  </div>

                  {/* outs */}
                  <div>
                    <OutsCell
                      out={out}
                      ready={!!everyHandPinned}
                      boardLen={boardCards.length}
                      won={stats && t > 0 ? stats.win / t : 0}
                      chopped={stats && t > 0 ? stats.tie / t : 0}
                    />
                  </div>

                  {/* distribution */}
                  <div title={hist.map((h) => `${CATEGORY_LABELS[h.c]} ${pct(h.share, 1)}`).join(' · ')}>
                    {hist.length === 0 && <span className="text-[11px] text-slate-600">—</span>}
                    <div className="space-y-1">
                      {hist.slice(0, 6).map((h) => (
                        <div key={h.c}>
                          <div className="flex items-baseline justify-between gap-2 text-[10px] leading-tight">
                            <span className="truncate text-slate-400">{CATEGORY_LABELS[h.c]}</span>
                            <span className="tnum shrink-0 text-slate-500">{pct(h.share, 1)}</span>
                          </div>
                          <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-[#2a2f37]">
                            <div
                              className={cx(
                                'h-full rounded-full',
                                toneOf(h.c) === 'amber' ? 'bg-amber-400' : toneOf(h.c) === 'emerald' ? 'bg-emerald-500' : 'bg-sky-500',
                              )}
                              style={{ width: `${Math.max(1, h.share * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[#2a2f37] pt-3">
          <Btn size="sm" onClick={dealAll} title="Deal a hand to every seat and leave the board empty">
            Deal all
          </Btn>
          <Btn
            size="sm"
            variant="ghost"
            onClick={() => {
              setHero(emptyHole(holeN));
              setBoard([null, null, null, null, null]);
              setKnown(emptyHoles(holeN));
              setAgg(null);
            }}
          >
            Clear
          </Btn>
          {gapAfter >= 0 && gapAfter < players - 1 && (
            <span className="text-[11px] text-amber-300/80">
              Villain {gapAfter + 1} is random, so hands below it are random too.
            </span>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <NumField label="Players" value={players} min={2} max={MAX_SEATS} onChange={(n) => setPlayers(Math.max(2, Math.min(MAX_SEATS, Math.round(n))))} width="w-16" />
            <NumField
              label="Trials"
              value={trials}
              min={2000}
              max={400000}
              step={2000}
              onChange={(n) => setTrials(Math.max(2000, Math.min(400000, Math.round(n))))}
              width="w-24"
            />
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Ladder</div>
              <Segmented
                value={fhOverFlush ? 'fh' : 'fl'}
                onChange={(v) => setFhOverFlush(v === 'fh')}
                options={[
                  { value: 'fh', label: 'FH > flush', title: 'Your ladder: full house outranks a flush' },
                  { value: 'fl', label: 'Flush > FH', title: 'Printed rulebook order: flush outranks a full house' },
                ]}
              />
            </div>
          </div>
        </div>
      </Panel>

      <Panel title="Same question, native tool">
        <p className="mb-2 text-[11px] leading-relaxed text-slate-500">Every number here can be reproduced with the calculator that shipped with the rulebook.</p>
        {variant === 'nlh' ? (
          <code className="block break-words rounded-md border border-[#2a2f37] bg-[#121417] px-2.5 py-2 text-[11px] leading-relaxed text-emerald-300">{cmd}</code>
        ) : (
          <p className="text-[11px] leading-relaxed text-slate-400">
            {variant === 'plo'
              ? "The shipped calculator deals two hole cards, so there is no command line for Omaha (four hole cards, exactly two used). The numbers above come from the page's own engine, which applies 10.1's two-wild, one-bug cap."
              : `The shipped calculator deals two hole cards, so there is no command line for Super Hold'em. The numbers above come from the page's own engine, which applies 10.2's ${rules.superWilds === 2 ? 'two-wild (one of them a bug)' : 'one-wild, one-bug'} cap.`}
          </p>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
          The native tool is still on the printed ladder; add -c only when you want flush above full house. Outs are worked out in the page: one card, every hand, no further cards.
        </p>
      </Panel>

      {pick && <CardPicker used={used} title="Pick a card" onPick={(c) => place(pick, c)} onClose={() => setPick(null)} />}
    </div>
  );
}

function OutsCell({
  out,
  ready,
  boardLen,
  won,
  chopped,
}: {
  out?: SeatOuts;
  ready: boolean;
  boardLen: number;
  won: number;
  chopped: number;
}) {
  if (!ready) return <span className="text-[11px] leading-snug text-slate-600">Pin every hand to count outs</span>;
  if (!out) return <span className="text-[11px] text-slate-600">{boardLen < 3 ? 'Deal the flop' : '—'}</span>;
  if (out.note) return <span className="text-[11px] leading-snug text-slate-600">{out.note}</span>;
  if (!out.behind) return <Tag tone={out.level ? 'sky' : 'emerald'}>{out.level ? 'level' : 'ahead'}</Tag>;
  // No single card helps, but runner-runner still can: that is not dead.
  const dry = out.clean.length === 0 && out.chop.length === 0;
  const dead = dry && won === 0 && chopped === 0;
  return (
    <div>
      <div className="text-[11px] text-slate-400">
        <span className="tnum text-lg font-semibold text-white">{out.clean.length}</span> outs
        {out.chop.length > 0 && (
          <span className="text-slate-500">
            {' '}
            · <span className="tnum">{out.chop.length}</span> chop
          </span>
        )}
      </div>
      {out.clean.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {out.clean.map((c) => (
            <CardFace key={c} card={c} size="xs" />
          ))}
        </div>
      )}
      {out.chop.length > 0 && (
        <div className="mt-1">
          <div className="text-[9px] uppercase tracking-wide text-slate-600">chop</div>
          <div className="mt-0.5 flex flex-wrap gap-1 opacity-80">
            {out.chop.map((c) => (
              <CardFace key={c} card={c} size="xs" />
            ))}
          </div>
        </div>
      )}
      {dead && <div className="text-[11px] text-rose-300/80">drawing dead to win</div>}
      {dry && !dead && won === 0 && (
        <div className="text-[11px] text-amber-300/80">only a chop is live</div>
      )}
      {dry && !dead && won > 0 && (
        <div className="text-[11px] text-slate-500">needs runner-runner</div>
      )}
    </div>
  );
}
