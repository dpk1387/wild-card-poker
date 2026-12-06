import { useMemo, useState } from 'react';
import { Card, RANK_CHARS, SUIT_GLYPHS, isWildRank, parseCards, rankOf, suitOf } from '../engine/cards';
import { bestHand, setLadder } from '../engine/evaluate';
import { handName, nameOfHand, tiebreakRanks, wildNotes } from '../engine/naming';
import { PRESETS } from '../data/presets';
import { CardFace, CardSlot } from '../components/CardView';
import { CardPicker } from '../components/CardPicker';
import { Btn, Panel, Segmented, Tag, cx } from '../components/ui';

export default function HandLabScreen() {
  const [wide, setWide] = useState(true);
  const [cards, setCards] = useState<Array<Card | null>>(Array(5).fill(null));
  const [pick, setPick] = useState<number | null>(null);
  const [fhOverFlush, setFhOverFlush] = useState(true);

  const size = wide ? 7 : 5;
  const filled = cards.slice(0, size).filter((c): c is Card => c !== null);

  const view = useMemo(() => {
    setLadder(fhOverFlush);
    if (filled.length < 5) return null;
    const holeMask = wide ? 0b0000011 : (1 << filled.length) - 1;
    return bestHand(filled, filled.length, holeMask, false);
  }, [filled, wide, fhOverFlush]);

  const naturalView = useMemo(() => {
    if (filled.length < 5 || !view || view.wilds === 0) return null;
    setLadder(fhOverFlush);
    const holeMask = wide ? 0b0000011 : (1 << filled.length) - 1;
    return bestHand(filled, filled.length, holeMask, true);
  }, [filled, wide, view, fhOverFlush]);

  const setAt = (i: number, c: Card | null) =>
    setCards((prev) => {
      const n = prev.map((x, j) => (j === i ? c : x));
      return n;
    });

  const used = new Set(filled);

  const loadPreset = (cardsStr: string) => {
    const parsed = parseCards(cardsStr) ?? [];
    const next: Array<Card | null> = Array(size).fill(null);
    for (let i = 0; i < Math.min(parsed.length, size); i++) next[i] = parsed[i];
    setCards(next);
  };

  const deal = () => {
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 0; i < deck.length; i++) {
      const j = i + Math.floor(Math.random() * (deck.length - i));
      const t = deck[i];
      deck[i] = deck[j];
      deck[j] = t;
    }
    setCards(deck.slice(0, size));
  };

  const printedRow = view ? view.final.map((c, i) => ({ final: c, printed: view.printed[i], wild: view.wildFlags[i], i })) : [];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <Panel
          title="Hand lab"
          hint={wide ? 'Seven cards: the first two are hole cards, the next five the board.' : 'Any five cards, ranked on their own.'}
          right={
            <div className="flex items-center gap-2">
              <Segmented
                value={wide ? 7 : 5}
                onChange={(v) => {
                  const n = Number(v);
                  setWide(n === 7);
                  setCards((c) => Array(n).fill(null).map((_, i) => c[i] ?? null));
                }}
                options={[
                  { value: 7, label: '7 cards' },
                  { value: 5, label: '5 cards' },
                ]}
              />
            </div>
          }
        >
          <div className="space-y-4">
            {wide && (
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Hole cards</div>
                <div className="flex gap-2">
                  {[0, 1].map((i) => (
                    <CardSlot
                      key={i}
                      size="lg"
                      card={cards[i]}
                      onClick={() => setPick(i)}
                      onClear={() => setAt(i, null)}
                      selected={pick === i}
                    />
                  ))}
                </div>
              </div>
            )}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{wide ? 'Board' : 'Cards'}</div>
              <div className="flex flex-wrap gap-2">
                {(wide ? [2, 3, 4, 5, 6] : [0, 1, 2, 3, 4]).map((i) => (
                  <CardSlot
                    key={i}
                    size="lg"
                    card={cards[i]}
                    onClick={() => setPick(i)}
                    onClear={() => setAt(i, null)}
                    selected={pick === i}
                  />
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-[#2a2f37] pt-3">
              <Btn size="sm" onClick={deal}>
                Deal random
              </Btn>
              <Btn size="sm" variant="ghost" onClick={() => setCards(Array(size).fill(null))}>
                Clear
              </Btn>
              <div className="ml-auto">
                <Segmented
                  value={fhOverFlush ? 'fh' : 'fl'}
                  onChange={(v) => setFhOverFlush(v === 'fh')}
                  options={[
                    { value: 'fh', label: 'FH > flush' },
                    { value: 'fl', label: 'Flush > FH' },
                  ]}
                />
              </div>
            </div>
          </div>
        </Panel>

        <Panel
          title="Result"
          right={view ? <Tag tone={view.wilds > 0 ? 'amber' : 'emerald'}>{view.wilds > 0 ? `${view.wilds} wild${view.wilds === 1 ? '' : 's'}` : 'natural'}</Tag> : null}
        >
          {filled.length < 5 && <p className="py-8 text-center text-sm text-slate-500">Fill at least five cards.</p>}
          {view && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end gap-6">
                <div>
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Best five</div>
                  <div className="card-in flex gap-2">
                    {printedRow.map((p) => (
                      <CardFace key={p.i} card={p.final} size="lg" wild={p.wild} printed={p.wild ? p.printed : undefined} />
                    ))}
                  </div>
                </div>
                <div className="min-w-[200px]">
                  <div className="text-2xl font-semibold leading-tight text-white">{handName(view)}</div>
                  <div className="mt-1 text-xs text-slate-400">
                    {view.wilds === 0 ? 'Made with no wild cards.' : `${view.wilds} wild card${view.wilds === 1 ? '' : 's'} did the work.`}
                  </div>
                  <div className="tnum mt-2 text-[11px] text-slate-500">
                    Tiebreak: {tiebreakRanks(view.tb).map((r, i) => `${RANK_CHARS[r - 2]}${i < 4 ? ' ' : ''}`).join('')}
                  </div>
                </div>
              </div>

              {wildNotes(view).length > 0 && (
                <div className="rounded-lg border border-amber-900/40 bg-amber-500/5 p-3">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-amber-400">What the wilds became</div>
                  <ul className="space-y-0.5 text-xs text-amber-100/80">
                    {wildNotes(view).map((n) => (
                      <li key={n.slot}>• {n.text}</li>
                    ))}
                  </ul>
                </div>
              )}

              {naturalView && (
                <div className="rounded-lg border border-[#2a2f37] bg-[#15181d] p-3 text-xs text-slate-400">
                  <span className="text-slate-500">Without any wild card the same cards make</span>{' '}
                  <span className="font-semibold text-slate-200">{nameOfHand(naturalView.cat, naturalView.final)}</span>
                  <span className="text-slate-500">
                    {' '}
                    ({naturalView.cat >= view.cat && view.wilds > 0 ? 'the wilds added nothing' : 'the wilds are what lift it'})
                  </span>
                </div>
              )}

              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">All {filled.length} cards</div>
                <div className="flex flex-wrap gap-1.5">
                  {filled.map((c, i) => (
                    <div key={i} className="flex flex-col items-center gap-1">
                      <CardFace card={c} size="sm" wild={isWildRank(rankOf(c))} />
                      <span className={cx('text-[9px] uppercase tracking-wide', isWildRank(rankOf(c)) ? 'text-amber-400' : 'text-slate-600')}>
                        {['2', '3', '4', '5'].includes(RANK_CHARS[rankOf(c) - 2]) ? 'wild rank' : ''}
                        {!isWildRank(rankOf(c)) ? RANK_CHARS[rankOf(c) - 2] + SUIT_GLYPHS[suitOf(c)] : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </Panel>
      </div>

      <div className="space-y-4">
        <Panel title="Rulebook replays" hint="Each one loads the exact cards from the rulebook so you can check the text against the engine.">
          <div className="space-y-3">
            {[...new Set(PRESETS.map((p) => p.group))].map((group) => (
              <div key={group}>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{group}</div>
                <div className="space-y-1">
                  {PRESETS.filter((p) => p.group === group).map((p) => (
                    <button
                      key={p.label}
                      onClick={() => loadPreset(p.cards)}
                      className="w-full rounded-md border border-transparent px-2 py-1.5 text-left text-xs text-slate-300 transition hover:border-[#363c45] hover:bg-[#22272f]"
                    >
                      <div className="font-medium text-slate-200">{p.label}</div>
                      <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{p.note}</div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {pick !== null && (
        <CardPicker
          used={used}
          title={pick < 2 && wide ? 'Hole card' : wide ? `Board card ${pick - 1}` : `Card ${pick + 1}`}
          onPick={(c) => {
            setAt(pick, c);
            setPick(null);
          }}
          onClose={() => setPick(null)}
        />
      )}
    </div>
  );
}
