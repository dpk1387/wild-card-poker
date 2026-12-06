import { useMemo, useState } from 'react';
import { Card } from '../engine/cards';
import { setLadder } from '../engine/evaluate';
import { Variant, evalHole, holeCount } from '../engine/variant';
import { compareHands, explainWin, handName, wildNotes } from '../engine/naming';
import { CardFace, CardSlot } from '../components/CardView';
import { CardPicker } from '../components/CardPicker';
import { Btn, Panel, Segmented, Tag, cx } from '../components/ui';
import { useSettings } from '../settings';

type Pick = { kind: 'board'; a: number } | { kind: 'hand'; a: number; b: number };

export default function ShowdownScreen() {
  const { rules } = useSettings();
  const [variant, setVariant] = useState<Variant>('nlh');
  const holeN = holeCount(variant);
  const [board, setBoard] = useState<Array<Card | null>>([null, null, null, null, null]);
  const [hands, setHands] = useState<Array<Array<Card | null>>>([Array(holeN).fill(null), Array(holeN).fill(null)]);
  const [pick, setPick] = useState<Pick | null>(null);
  const [fhOverFlush, setFhOverFlush] = useState(true);

  const boardCards = board.filter((c): c is Card => c !== null);
  const used = new Set<Card>([...boardCards, ...hands.flat().filter((c): c is Card => c !== null)]);

  const entries = useMemo(() => {
    setLadder(fhOverFlush);
    if (boardCards.length !== 5) return [];
    return hands.map((h, i) => {
      if (h.length !== holeN || h.some((c) => c === null)) return { i, view: null, hole: h };
      const view = evalHole(h as Card[], boardCards, variant, false, rules);
      return { i, view, hole: h };
    });
  }, [hands, boardCards, fhOverFlush, variant, rules]);

  const ready = entries.length > 0 && entries.every((e) => e.view);
  const ranked = ready ? [...entries].sort((a, b) => compareHands(b.view!, a.view!)) : [];
  const leader = ranked[0];
  const chops = ready ? ranked.filter((e) => e.i !== leader.i && compareHands(e.view!, leader.view!) === 0) : [];
  const stateOf = (i: number) => {
    if (!ready) return 'idle';
    if (chops.some((e) => e.i === i)) return 'chop';
    return leader.i === i ? 'win' : 'lose';
  };

  return (
    <div className="space-y-4">
      <Panel
        title="Showdown"
        hint="One board, up to six hands. Shows which five cards each player makes, how many wilds it cost, and why the winner wins."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              value={variant}
              onChange={(v) => {
                const next: Variant = v === 'super' ? 'super' : v === 'plo' ? 'plo' : 'nlh';
                setVariant(next);
                setPick(null);
                setBoard([null, null, null, null, null]);
                setHands([Array(holeCount(next)).fill(null), Array(holeCount(next)).fill(null)]);
              }}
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
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Board</div>
            <div className="flex gap-2">
              {board.map((c, i) => (
                <CardSlot
                  key={i}
                  size="md"
                  card={c}
                  selected={pick?.kind === 'board' && pick.a === i}
                  onClick={() => setPick({ kind: 'board', a: i })}
                  onClear={() => setBoard((b) => b.map((x, j) => (j === i ? null : x)))}
                />
              ))}
            </div>
          </div>
          <Btn
            size="sm"
            className="ml-auto"
            onClick={() => {
              setBoard([null, null, null, null, null]);
              setHands((h) => h.map(() => Array(holeN).fill(null)));
            }}
            variant="ghost"
          >
            Clear
          </Btn>
          <Btn
            size="sm"
            onClick={() => setHands((h) => (h.length >= 6 ? h : [...h, Array(holeN).fill(null)]))}
            disabled={hands.length >= 6}
          >
            Add player
          </Btn>
          <Btn size="sm" variant="ghost" onClick={() => setHands((h) => (h.length <= 2 ? h : h.slice(0, -1)))} disabled={hands.length <= 2}>
            Remove
          </Btn>
        </div>
      </Panel>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {hands.map((h, i) => {
          const e = entries[i];
          const state = stateOf(i);
          return (
            <div
              key={i}
              className={cx(
                'rounded-xl border bg-[#1a1e24] p-3 transition',
                state === 'win' ? 'border-emerald-700/70 shadow-[0_0_0_1px_rgba(16,185,129,0.25)]' : 'border-[#2a2f37]',
              )}
            >
              <div className="mb-2 flex items-center justify-between">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Player {i + 1}</div>
                {state === 'win' && <Tag tone="emerald">winner</Tag>}
                {state === 'chop' && <Tag tone="amber">chop</Tag>}
                {state === 'lose' && <Tag tone="slate">beaten</Tag>}
              </div>
              <div className="flex gap-2">
                {Array.from({ length: holeN }, (_, j) => (
                  <CardSlot
                    key={j}
                    size="md"
                    card={h[j]}
                    selected={pick?.kind === 'hand' && pick.a === i && pick.b === j}
                    onClick={() => setPick({ kind: 'hand', a: i, b: j })}
                    onClear={() =>
                      setHands((prev) =>
                        prev.map((x, k) => (k === i ? x.map((c, l) => (l === j ? null : c)) : x)),
                      )
                    }
                  />
                ))}
              </div>
              {e?.view ? (
                <div className="mt-3">
                  <div className={cx('text-sm font-semibold', state === 'win' || state === 'chop' ? 'text-emerald-200' : 'text-slate-200')}>
                    {handName(e.view)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {e.view.wilds === 0 ? 'natural' : `${e.view.wilds} wild${e.view.wilds === 1 ? '' : 's'}`}
                  </div>
                  <div className="mt-2 flex gap-1">
                    {e.view.final.map((c, k) => (
                      <CardFace key={k} card={c} size="sm" wild={e.view!.wildFlags[k]} printed={e.view!.wildFlags[k] ? e.view!.printed[k] : undefined} />
                    ))}
                  </div>
                  {wildNotes(e.view).length > 0 && (
                    <div className="mt-2 space-y-0.5 text-[10px] leading-relaxed text-amber-300/80">
                      {wildNotes(e.view).map((n) => (
                        <div key={n.slot}>• {n.text}</div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
<p className="mt-3 text-[11px] text-slate-600">
                    {boardCards.length !== 5
                      ? 'Fill the board first.'
                      : holeN === 2
                        ? 'Pick both hole cards.'
                        : holeN === 3
                          ? 'Pick all three hole cards.'
                          : 'Pick all four hole cards.'}
                  </p>
              )}
            </div>
          );
        })}
      </div>

      {ready && (
        <Panel title="Verdict">
          <div className="space-y-2">
            {chops.length > 1 ? (
              <>
                <p className="text-sm text-amber-200">
                  Chop between {chops.map((c) => `player ${c.i + 1}`).join(', ')}.
                </p>
                <p className="text-xs text-slate-400">
                  Same category, same wild count, same five cards. The pot splits evenly and the odd chip goes to the worst seat (rule 7.4).
                </p>
              </>
            ) : (
              <p className="text-sm text-emerald-200">
                Player {leader.i + 1} wins with {handName(leader.view!).toLowerCase()}.
              </p>
            )}
            {ranked.slice(1).map((e) => (
              <p key={e.i} className="text-xs text-slate-400">
                Player {leader.i + 1} over player {e.i + 1}: {explainWin(leader.view!, e.view!)}
                {e.view!.cat === leader.view!.cat && ` (${handName(leader.view!)} against ${handName(e.view!)})`}.
              </p>
            ))}
          </div>
        </Panel>
      )}

      {pick && (
        <CardPicker
          used={used}
          onPick={(c) => {
            if (pick.kind === 'board') setBoard((b) => b.map((x, j) => (j === pick.a ? c : x)));
            else
              setHands((prev) =>
                prev.map((x, k) => (k === pick.a ? x.map((y, l) => (l === pick.b ? c : y)) : x)),
              );
            setPick(null);
          }}
          onClose={() => setPick(null)}
        />
      )}
    </div>
  );
}
