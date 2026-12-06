import { useEffect, useMemo, useRef, useState } from 'react';
import { Card, cardToString } from '../engine/cards';
import { Aggregate, RunHandle, isExact, runEquity, seatEquity } from '../engine/equityPool';
import { SeatStats } from '../engine/equity';
import { bestHand, setLadder, CATEGORY_LABELS } from '../engine/evaluate';
import { handName, wildCountLabel } from '../engine/naming';
import { SeatOuts, computeOuts } from '../engine/outs';
import { CardFace, CardSlot } from '../components/CardView';
import { CardPicker } from '../components/CardPicker';
import { CardInput } from '../components/CardInput';
import { Btn, NumField, Panel, Segmented, Stat, Tag, cx, pct } from '../components/ui';

type Slot = { zone: 'hero' | 'board' | 'known'; a: number; b?: number };
type Hole = [Card | null, Card | null];

const MAX_SEATS = 9;
const blankKnown = (): Hole[] => Array.from({ length: MAX_SEATS - 1 }, () => [null, null] as Hole);
const toneOf = (cat: number): 'amber' | 'emerald' | 'sky' => (cat >= 9 ? 'amber' : cat >= 6 ? 'emerald' : 'sky');

export default function TableScreen() {
  const [hero, setHero] = useState<Hole>([null, null]);
  const [board, setBoard] = useState<Array<Card | null>>([null, null, null, null, null]);
  const [players, setPlayers] = useState(2);
  const [trials, setTrials] = useState(10000);
  const [fhOverFlush, setFhOverFlush] = useState(true);
  const [known, setKnown] = useState<Hole[]>(blankKnown);
  const [pick, setPick] = useState<Slot | null>(null);
  const [agg, setAgg] = useState<Aggregate | null>(null);
  const [running, setRunning] = useState(false);
  const runRef = useRef<RunHandle | null>(null);

  const boardCards = useMemo(() => board.filter((c): c is Card => c !== null), [board]);
  const heroComplete = hero[0] !== null && hero[1] !== null;

  // Pinned hands only count as a run of complete seats from the top: a gap is
  // dealt at random, so hands below it would sit in the wrong seats.
  const pinned = useMemo(() => {
    const out: Array<[Card, Card]> = [];
    for (let i = 0; i < players - 1; i++) {
      const h = known[i];
      if (!h || h[0] === null || h[1] === null) break;
      out.push([h[0], h[1]]);
    }
    return out;
  }, [known, players]);
  const everyHandPinned = heroComplete && pinned.length === players - 1;
  const gapAfter = useMemo(() => {
    for (let i = 0; i < players - 1; i++) {
      const h = known[i];
      if (!h || h[0] === null || h[1] === null) return i;
    }
    return -1;
  }, [known, players]);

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
        { hero: hero as [Card, Card], board: boardCards, players, known: pinned, trials, fhOverFlush },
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
  }, [hero, boardCards, players, trials, fhOverFlush, pinned, heroComplete]);

  const seats = agg?.seats ?? [];
  const heroStats = seats[0];
  const equity = seatEquity(heroStats);
  const margin = heroStats && agg && agg.trials > 0 ? 1.96 * Math.sqrt(Math.max(0, equity * (1 - equity)) / agg.trials) : 0;
  const exact = isExact({ board: boardCards, players, known: pinned });

  /** The best five each seat holds right now, once five cards are out. */
  const seatViews = useMemo(() => {
    setLadder(fhOverFlush);
    return Array.from({ length: players }, (_, i) => {
      const hole: Hole = i === 0 ? hero : known[i - 1] ?? [null, null];
      if (hole[0] === null || hole[1] === null) return null;
      const cards = [hole[0], hole[1], ...boardCards];
      if (cards.length < 5) return null;
      return bestHand(cards, cards.length, 0b0000011, false);
    });
  }, [hero, known, boardCards, players, fhOverFlush]);

  const outs = useMemo(() => {
    if (!everyHandPinned || boardCards.length < 3) return null;
    return computeOuts([hero as [Card, Card], ...pinned], boardCards, fhOverFlush);
  }, [everyHandPinned, hero, pinned, boardCards, fhOverFlush]);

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

  const setHeroCards = (cards: Card[]) => {
    setHero([cards[0] ?? null, cards[1] ?? null]);
  };
  const setBoardCards = (cards: Card[]) => {
    setBoard([0, 1, 2, 3, 4].map((i) => cards[i] ?? null));
  };
  const setKnownCards = (i: number, cards: Card[]) => {
    setKnown((k) => k.map((h, j) => (j === i ? ([cards[0] ?? null, cards[1] ?? null] as Hole) : h)));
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
      setKnown((k) => k.map((h, j) => (j !== slot.a ? h : (h.map((c, q) => (q === (slot.b ?? 0) ? card : c)) as Hole))));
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

  const dealRandom = () => {
    const cards = draw(7, used);
    setHero([cards[0], cards[1]]);
    setBoard([cards[2], cards[3], cards[4], null, null]);
    setKnown(blankKnown());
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
    const cur: Hole = i === 0 ? hero : known[i - 1] ?? [null, null];
    const [a, b] = draw(2, without(cur[0], cur[1]));
    const hole: Hole = [a, b];
    if (i === 0) setHero(hole);
    else setKnown((k) => k.map((h, j) => (j === i - 1 ? hole : h)));
  };

  const boardLabels = ['flop', 'flop', 'flop', 'turn', 'river'];
  const columns = 'grid gap-3 lg:grid-cols-[130px_minmax(0,1fr)_170px_216px] lg:gap-4';

  return (
    <div className="space-y-4">
      <Panel
        title="Table"
        hint="One row per hand: board on top, then a row for each seat. Hole cards or type them."
        right={
          <div className="flex items-center gap-2">
            {exact && <Tag tone="sky">exact</Tag>}
            {running && <Tag tone="amber">running</Tag>}
          </div>
        }
      >
        <div className="overflow-x-auto">
          <div className="min-w-[880px]">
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
              const hist = stats && t > 0 ? stats.hist.map((n, c) => ({ c, share: n / t })).sort((a, b) => b.share - a.share) : [];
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
                    <div className="flex items-start gap-2">
                      <div className="flex gap-2">
                      {[0, 1].map((j) => (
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
                      <Btn size="sm" variant="ghost" onClick={() => dealSeat(i)} title="Deal two random cards for this seat">
                        Deal
                      </Btn>
                    </div>
                    <CardInput
                      cards={hole}
                      max={2}
                      used={without(...hole)}
                      onSet={(cards) => (isHero ? setHeroCards(cards) : setKnownCards(i - 1, cards))}
                      placeholder={isHero ? 'As Kh' : 'Ks Qd'}
                      className="max-w-[120px]"
                    />
                  </div>

                  {/* equity and result */}
                  <div>
                    {isHero ? (
                      <>
                        {!heroComplete && <p className="py-4 text-sm text-slate-500">Pick two hole cards and the equity appears here, live.</p>}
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
                            <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-[#2a2f37]">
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
                        <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-[#2a2f37]">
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
                        <span className="text-slate-600">{hole[0] !== null && hole[1] !== null ? 'Board not out yet' : 'Unseen hand'}</span>
                      )}
                    </div>
                  </div>

                  {/* outs */}
                  <div>
                    <OutsCell out={out} ready={!!everyHandPinned} boardLen={boardCards.length} />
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
          <Btn size="sm" onClick={dealRandom}>
            Deal random
          </Btn>
          <Btn
            size="sm"
            variant="ghost"
            onClick={() => {
              setHero([null, null]);
              setBoard([null, null, null, null, null]);
              setKnown(blankKnown());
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
        <code className="block break-words rounded-md border border-[#2a2f37] bg-[#121417] px-2.5 py-2 text-[11px] leading-relaxed text-emerald-300">{cmd}</code>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
          The native tool is still on the printed ladder; add -c only when you want flush above full house. Outs are worked out in the page: one card, every hand, no further cards.
        </p>
      </Panel>

      {pick && <CardPicker used={used} title="Pick a card" onPick={(c) => place(pick, c)} onClose={() => setPick(null)} />}
    </div>
  );
}

function OutsCell({ out, ready, boardLen }: { out?: SeatOuts; ready: boolean; boardLen: number }) {
  if (!ready) return <span className="text-[11px] leading-snug text-slate-600">Pin every hand to count outs</span>;
  if (!out) return <span className="text-[11px] text-slate-600">{boardLen < 3 ? 'Deal the flop' : '—'}</span>;
  if (out.note) return <span className="text-[11px] leading-snug text-slate-600">{out.note}</span>;
  if (!out.behind) return <Tag tone={out.level ? 'sky' : 'emerald'}>{out.level ? 'level' : 'ahead'}</Tag>;
  const dead = out.clean.length === 0 && out.chop.length === 0;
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
      {!dead && out.clean.length === 0 && (
        <div className="text-[11px] text-amber-300/80">only a chop is live</div>
      )}
    </div>
  );
}
