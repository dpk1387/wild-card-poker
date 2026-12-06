import { useEffect, useMemo, useRef, useState } from 'react';
import { Card, cardToString } from '../engine/cards';
import { Aggregate, RunHandle, isExact, runEquity } from '../engine/equityPool';
import { bestHand, setLadder, CATEGORY_LABELS } from '../engine/evaluate';
import { handName, wildNotes } from '../engine/naming';
import { CardFace, CardSlot } from '../components/CardView';
import { CardPicker } from '../components/CardPicker';
import { Bar, Btn, NumField, Panel, Segmented, Stat, Tag, cx, pct } from '../components/ui';

type Slot = { zone: 'hero' | 'board' | 'known'; a: number; b?: number };

export default function TableScreen() {
  const [hero, setHero] = useState<Array<Card | null>>([null, null]);
  const [board, setBoard] = useState<Array<Card | null>>([null, null, null, null, null]);
  const [players, setPlayers] = useState(2);
  const [trials, setTrials] = useState(10000);
  const [fhOverFlush, setFhOverFlush] = useState(true);
  const [known, setKnown] = useState<Array<Array<Card | null>>>([
    [null, null],
    [null, null],
    [null, null],
  ]);
  const [pick, setPick] = useState<Slot | null>(null);
  const [agg, setAgg] = useState<Aggregate | null>(null);
  const [running, setRunning] = useState(false);
  const runRef = useRef<RunHandle | null>(null);

  const boardCards = useMemo(() => board.filter((c): c is Card => c !== null), [board]);
  const heroComplete = hero[0] !== null && hero[1] !== null;
  const knownHands = useMemo(
    () =>
      known
        .slice(0, Math.max(0, players - 1))
        .filter((h): h is [Card, Card] => h[0] !== null && h[1] !== null),
    [known, players],
  );

  const used = useMemo(() => {
    const s = new Set<Card>();
    for (const c of hero) if (c !== null) s.add(c);
    for (const c of boardCards) s.add(c);
    for (const h of known) for (const c of h) if (c !== null) s.add(c);
    return s;
  }, [hero, boardCards, known]);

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
        {
          hero: hero as [Card, Card],
          board: boardCards,
          players,
          known: knownHands,
          trials,
          fhOverFlush,
        },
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
  }, [hero, boardCards, players, trials, fhOverFlush, knownHands, heroComplete]);

  const heroView = useMemo(() => {
    if (!heroComplete || boardCards.length !== 5) return null;
    setLadder(fhOverFlush);
    const cards = [hero[0] as Card, hero[1] as Card, ...boardCards];
    return bestHand(cards, 7, 0b0000011, false);
  }, [hero, boardCards, heroComplete, fhOverFlush]);

  const exact = isExact({ board: boardCards, players, known: knownHands });
  const equity = agg && agg.trials > 0 ? (agg.win + agg.tie / 2) / agg.trials : 0;
  const margin = agg && agg.trials > 0 ? 1.96 * Math.sqrt(Math.max(0, equity * (1 - equity)) / agg.trials) : 0;
  const cmd = [
    'wild_equity',
    `-h ${heroComplete ? (hero as Card[]).map(cardToString).join('') : 'AhKh'}`,
    boardCards.length ? `-b ${boardCards.map(cardToString).join('')}` : '',
    players > 2 ? `-n ${players}` : '',
    ...knownHands.map((h) => `-o ${h.map(cardToString).join('')}`),
    fhOverFlush ? '' : '-c',
    exact ? '' : `-t ${trials}`,
  ]
    .filter(Boolean)
    .join(' ');

  const hist = agg && agg.trials > 0 ? agg.hist.map((n, i) => ({ i, n, share: n / agg.trials })) : [];
  const histSorted = hist.filter((h) => h.n > 0).sort((a, b) => b.share - a.share);

  const clearBoardFrom = (i: number) => setBoard((b) => b.map((c, j) => (j >= i ? null : c)));

  const place = (slot: Slot, card: Card) => {
    if (slot.zone === 'hero') {
      setHero((h) => {
        const n = [...h];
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
      setKnown((k) => {
        const n = k.map((h) => [...h]);
        n[slot.a][slot.b ?? 0] = card;
        return n;
      });
    }
    setPick(null);
  };

  const dealRandom = () => {
    const deck = Array.from({ length: 52 }, (_, i) => i).filter((c) => !used.has(c));
    for (let i = 0; i < deck.length; i++) {
      const j = i + Math.floor(Math.random() * (deck.length - i));
      const t = deck[i];
      deck[i] = deck[j];
      deck[j] = t;
    }
    let k = 0;
    setHero((h) => h.map(() => deck[k++]) as Card[]);
    setBoard((b) => b.map((_, i) => (i < 3 ? deck[k++] : null)));
    setKnown(() => [
      [null, null],
      [null, null],
      [null, null],
    ]);
  };

  const cardAt = (i: number) => board[i];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <Panel
          title="Your hand"
          hint="Two hole cards. Wild ranks are printed cards; the engine decides what each can become."
          right={<Tag tone="amber">all-in equity</Tag>}
        >
          <div className="flex flex-wrap items-end gap-6">
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Hole cards</div>
              <div className="flex gap-2">
                {[0, 1].map((i) => (
                  <CardSlot
                    key={i}
                    size="lg"
                    card={hero[i]}
                    selected={pick?.zone === 'hero' && pick.a === i}
                    onClick={() => setPick({ zone: 'hero', a: i })}
                    onClear={() =>
                      setHero((h) => {
                        const n = [...h];
                        n[i] = null;
                        return n;
                      })
                    }
                  />
                ))}
              </div>
            </div>
            <div className="h-16 w-px bg-[#2a2f37]" />
            <div>
              <div className="mb-1.5 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Board
                <span className="font-normal normal-case tracking-normal text-slate-600">flop · turn · river</span>
              </div>
              <div className="flex items-end gap-2">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className={cx(i === 3 && 'ml-2')}>
                    <CardSlot
                      size="md"
                      card={cardAt(i)}
                      selected={pick?.zone === 'board' && pick.a === i}
                      onClick={() => {
                        if (i > 0 && cardAt(i - 1) === null && board.filter(Boolean).length < i) return;
                        setPick({ zone: 'board', a: i });
                      }}
                      onClear={() => clearBoardFrom(i)}
                    />
                    <div className="mt-1 text-center text-[9px] uppercase tracking-wide text-slate-600">
                      {['flop', 'flop', 'flop', 'turn', 'river'][i]}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#2a2f37] pt-3">
            <Btn size="sm" onClick={dealRandom}>
              Deal random
            </Btn>
            <Btn
              size="sm"
              variant="ghost"
              onClick={() => {
                setHero([null, null]);
                setBoard([null, null, null, null, null]);
                setAgg(null);
              }}
            >
              Clear
            </Btn>
            <div className="ml-auto flex flex-wrap items-center gap-3">
              <NumField label="Players" value={players} min={2} max={9} onChange={(n) => setPlayers(Math.max(2, Math.min(9, Math.round(n))))} width="w-16" />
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

        <Panel
          title="Equity"
          hint="Win, chop and lose against the rest of the table, with their unseen hands dealt at random."
          right={
            <div className="flex items-center gap-2">
              {exact && <Tag tone="sky">exact</Tag>}
              {running && <Tag tone="amber">running</Tag>}
            </div>
          }
        >
          {!heroComplete && <p className="py-6 text-center text-sm text-slate-500">Pick two hole cards and the equity appears here, live.</p>}
          {heroComplete && agg?.error && <p className="py-4 text-sm text-rose-300">{agg.error}</p>}
          {heroComplete && agg && !agg.error && (
            <>
              <div className="mb-4 flex items-end justify-between gap-4">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Equity</div>
                  <div className="tnum text-4xl font-semibold leading-none text-white">
                    {(equity * 100).toFixed(2)}
                    <span className="ml-1 text-xl text-slate-500">%</span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {agg.trials.toLocaleString()} trials · {agg.ms} ms
                    {!exact && ` · ±${(margin * 100).toFixed(2)} pts`}
                    {exact && ' · every opposing hand counted'}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Win" value={pct(agg.win / agg.trials, 1)} tone="win" />
                  <Stat label="Chop" value={pct(agg.tie / agg.trials, 1)} tone="tie" />
                  <Stat label="Lose" value={pct(agg.lose / agg.trials, 1)} tone="lose" />
                </div>
              </div>
              <div className="flex h-3 overflow-hidden rounded-full bg-[#2a2f37]">
                <div className="bg-emerald-500 transition-[width] duration-300" style={{ width: `${(agg.win / agg.trials) * 100}%` }} />
                <div className="bg-amber-400 transition-[width] duration-300" style={{ width: `${(agg.tie / agg.trials) * 100}%` }} />
                <div className="bg-rose-600 transition-[width] duration-300" style={{ width: `${(agg.lose / agg.trials) * 100}%` }} />
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                Equity counts a chop as half a win. {fhOverFlush ? 'Full house outranks a flush here.' : 'Flush outranks a full house here.'} Wild count breaks ties
                inside a category before card strength does.
              </p>
            </>
          )}
        </Panel>

        {heroView && (
          <Panel title="Your best five right now" hint="Chosen by the showdown order: category, then fewest wilds, then strength, then kickers.">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex gap-2">
                {heroView.final.map((c, i) => (
                  <CardFace
                    key={i}
                    card={c}
                    size="md"
                    wild={heroView.wildFlags[i]}
                    printed={heroView.wildFlags[i] ? heroView.printed[i] : undefined}
                  />
                ))}
              </div>
              <div className="min-w-[180px]">
                <div className="text-lg font-semibold text-white">{handName(heroView)}</div>
                <div className="text-xs text-slate-400">
                  {heroView.wilds === 0 ? 'no wilds used' : `${heroView.wilds} wild${heroView.wilds === 1 ? '' : 's'} used`}
                </div>
                {wildNotes(heroView).length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-[11px] text-amber-300/90">
                    {wildNotes(heroView).map((n) => (
                      <li key={n.slot}>• {n.text}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Panel>
        )}
      </div>

      <div className="space-y-4">
        <Panel title="Makeup" hint="Which hand the hero actually holds when the money goes in.">
          {histSorted.length === 0 && <p className="text-xs text-slate-500">No sample yet.</p>}
          <div className="space-y-2">
            {histSorted.map((h) => (
              <Bar
                key={h.i}
                pct={h.share * 100}
                tone={h.i >= 9 ? 'amber' : h.i >= 6 ? 'emerald' : 'sky'}
                label={
                  <>
                    <span className="text-slate-300">{CATEGORY_LABELS[h.i]}</span>
                    <span className="tnum text-slate-400">{pct(h.share, 1)}</span>
                  </>
                }
              />
            ))}
          </div>
        </Panel>

        <Panel title="Opponents" hint="Leave a seat blank and it is dealt at random.">
          <div className="space-y-3">
            {Array.from({ length: Math.max(0, Math.min(3, players - 1)) }, (_, i) => (
              <div key={i}>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Villain {i + 1}</div>
                <div className="flex gap-2">
                  {[0, 1].map((j) => (
                    <CardSlot
                      key={j}
                      size="sm"
                      card={known[i][j]}
                      selected={pick?.zone === 'known' && pick.a === i && pick.b === j}
                      onClick={() => setPick({ zone: 'known', a: i, b: j })}
                      onClear={() =>
                        setKnown((k) => {
                          const n = k.map((h) => [...h]);
                          n[i][j] = null;
                          return n;
                        })
                      }
                    />
                  ))}
                </div>
              </div>
            ))}
            {players > 4 && <p className="text-[11px] text-slate-600">Only the first three opponents can be pinned; the rest stay random.</p>}
          </div>
        </Panel>

        <Panel title="Same question, native tool">
          <p className="mb-2 text-[11px] leading-relaxed text-slate-500">
            Every number here can be reproduced with the calculator that shipped with the rulebook.
          </p>
          <code className="block break-words rounded-md border border-[#2a2f37] bg-[#121417] px-2.5 py-2 text-[11px] leading-relaxed text-emerald-300">{cmd}</code>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
            The native tool is still on the printed ladder; add -c only when you want flush above full house.
          </p>
        </Panel>
      </div>

      {pick && <CardPicker used={used} title="Pick a card" onPick={(c) => place(pick, c)} onClose={() => setPick(null)} />}
    </div>
  );
}
