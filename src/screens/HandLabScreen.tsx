import { useMemo, useState } from 'react';
import { Card, RANK_CHARS, SUIT_GLYPHS, isWildRank, orderHole, parseCards, rankOf, suitOf } from '../engine/cards';
import { bestHand, bestPLO, bestSuper, setLadder } from '../engine/evaluate';
import { useSettings } from '../settings';
import { handName, nameOfHand, tiebreakRanks, wildNotes } from '../engine/naming';
import { PRESETS } from '../data/presets';
import { CardFace, CardSlot } from '../components/CardView';
import { CardPicker } from '../components/CardPicker';
import { Btn, Panel, Segmented, Tag, cx } from '../components/ui';

type Mode = 'nlh' | 'super' | 'plo' | 'five';

/** Hole slots are 0-3, board slots 4-8, so switching mode never moves a card. */
const HOLE_SLOTS: Record<Mode, number[]> = { nlh: [0, 1], super: [0, 1, 2], plo: [0, 1, 2, 3], five: [] };
const BOARD_SLOTS: Record<Mode, number[]> = {
  nlh: [4, 5, 6, 7, 8],
  super: [4, 5, 6, 7, 8],
  plo: [4, 5, 6, 7, 8],
  five: [0, 1, 2, 3, 4],
};
/** PLO adaptation: two wilds and one bug, not the three and two of the core game. */
const PLO_WILD_CAP = 2;
const PLO_BUG_CAP = 1;

export default function HandLabScreen() {
  const { rules } = useSettings();
  const [mode, setMode] = useState<Mode>('nlh');
  const [cards, setCards] = useState<Array<Card | null>>(Array(9).fill(null));
  const [pick, setPick] = useState<number | null>(null);
  const [fhOverFlush, setFhOverFlush] = useState(true);

  const holeSlots = HOLE_SLOTS[mode];
  const boardSlots = BOARD_SLOTS[mode];
  const holeCards = holeSlots.map((i) => cards[i]).filter((c): c is Card => c !== null && c !== undefined);
  const boardCards = boardSlots.map((i) => cards[i]).filter((c): c is Card => c !== null && c !== undefined);
  const filled = [...holeCards, ...boardCards];

  const evaluate = (noWild: boolean): ReturnType<typeof bestHand> => {
    setLadder(fhOverFlush);
    if (mode === 'plo') {
      if (holeCards.length < 2 || boardCards.length < 3) return null;
      return bestPLO(holeCards, boardCards, noWild, PLO_WILD_CAP, PLO_BUG_CAP, rules);
    }
    if (mode === 'super') {
      if (holeCards.length < 1 || boardCards.length < 2) return null;
      return bestSuper(holeCards, boardCards, noWild, rules.superWilds, 1, rules);
    }
    if (filled.length < 5) return null;
    const holeMask = mode === 'five' ? (1 << filled.length) - 1 : 0b0000011;
    return bestHand(filled, filled.length, holeMask, noWild, 3, 2, rules);
  };

  const view = useMemo(
    () => evaluate(false),
    [mode, holeCards.join(), boardCards.join(), fhOverFlush, rules],
  );
  const naturalView = useMemo(
    () => (view && view.wilds > 0 ? evaluate(true) : null),
    [mode, holeCards.join(), boardCards.join(), fhOverFlush, view, rules],
  );

  const setAt = (i: number, c: Card | null) =>
    setCards((prev) => {
      const n = prev.map((x, j) => (j === i ? c : x));
      return n;
    });

  const used = new Set(filled);

  const loadPreset = (cardsStr: string) => {
    const parsed = parseCards(cardsStr) ?? [];
    const next: Array<Card | null> = Array(9).fill(null);
    const holeCount = holeSlots.length;
    for (let i = 0; i < holeCount; i++) next[holeSlots[i]] = parsed[i] ?? null;
    // Presets list the hole cards first, then the board.
    for (let i = 0; i < boardSlots.length; i++) next[boardSlots[i]] = parsed[holeCount + i] ?? null;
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
    const next: Array<Card | null> = Array(9).fill(null);
    let k = 0;
    // Dealt hole cards read high to low.
    const hole = orderHole(holeSlots.map(() => deck[k++]));
    holeSlots.forEach((slot, i) => (next[slot] = hole[i]));
    for (const i of boardSlots) next[i] = deck[k++];
    setCards(next);
  };

  const printedRow = view ? view.final.map((c, i) => ({ final: c, printed: view.printed[i], wild: view.wildFlags[i], i })) : [];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <Panel
          title="Hand lab"
          hint={
            mode === 'nlh'
              ? 'Seven cards: the first two are hole cards, the next five the board. At least one hole card must play.'
              : mode === 'super'
                ? "Super Hold'em: three hole cards and five board cards. One, two or all three hole cards play, with at most one wild and one bug."
                : mode === 'plo'
                ? 'PLO: four hole cards and five board cards. Exactly two hole cards and three board cards play, with at most two wilds and one bug.'
                : 'Any five cards, ranked on their own.'
          }
          right={
            <div className="flex items-center gap-2">
              <Segmented
                value={mode}
                onChange={(v) => {
                  setMode(v as Mode);
                  setPick(null);
                  setCards(Array(9).fill(null));
                }}
                options={[
                  { value: 'nlh', label: "Hold'em", title: 'Seven cards, two of them hole cards' },
                  { value: 'super', label: "Super Hold'em", title: 'Three hole cards; one, two or all three play' },
                  { value: 'plo', label: 'PLO', title: 'Four hole cards and a five-card board; two and three play' },
                  { value: 'five', label: '5 cards', title: 'Any five cards, ranked on their own' },
                ]}
              />
            </div>
          }
        >
          <div className="space-y-4">
            {holeSlots.length > 0 && (
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Hole cards</div>
                <div className="flex flex-wrap gap-2">
                  {holeSlots.map((i) => (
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
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{mode === 'five' ? 'Cards' : 'Board'}</div>
              <div className="flex flex-wrap gap-2">
                {boardSlots.map((i) => (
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
              <Btn size="sm" variant="ghost" onClick={() => setCards(Array(9).fill(null))}>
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
                  {mode === 'plo' && (
                    <div className="mt-1 text-[11px] text-slate-500">Exactly two hole cards and three board cards.</div>
                  )}
                  {mode === 'super' && (
                    <div className="mt-1 text-[11px] text-slate-500">One, two or all three hole cards play.</div>
                  )}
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
                      <CardFace card={c} size="sm" wild={isWildRank(rankOf(c), rules.six)} />
                      <span className={cx('text-[9px] uppercase tracking-wide', isWildRank(rankOf(c), rules.six) ? 'text-amber-400' : 'text-slate-600')}>
                        {['2', '3', '4', '5'].includes(RANK_CHARS[rankOf(c) - 2]) ? 'wild rank' : ''}
                        {!isWildRank(rankOf(c), rules.six) ? RANK_CHARS[rankOf(c) - 2] + SUIT_GLYPHS[suitOf(c)] : ''}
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
          title={
            holeSlots.includes(pick)
              ? `Hole card ${holeSlots.indexOf(pick) + 1}`
              : mode === 'five'
                ? `Card ${boardSlots.indexOf(pick) + 1}`
                : `Board card ${boardSlots.indexOf(pick) + 1}`
          }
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
