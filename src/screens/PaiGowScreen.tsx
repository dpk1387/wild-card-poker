import { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  act,
  deal,
  evalSplit,
  readPaiGowBet,
  type PaiGowAction,
  type PaiGowResult,
  type PaiGowState,
} from '../engine/paiGow';
import { CASINO_MAX_BET, CASINO_MIN_BET, compareLow2, low2Label, money } from '../engine/casino';
import { compareHands, handName, wildNotes } from '../engine/naming';
import { BANKROLL_START, REBUY_AMOUNT, useBankroll } from '../bankroll';
import { CardFace } from '../components/CardView';
import { BetCircle, BetInputCircle, CardBack, chipBad, Felt, GameHeader, HandBlock, HandCards, ResultPanel, signed, Slot } from '../components/casinoUi';
import { Btn, cx, Stat } from '../components/ui';

const place = (n: number) => (n > 0 ? 'win' : n < 0 ? 'lose' : 'tie');

/** One dedicated spot on the felt (the front two or the back five). */
function Spot({
  title,
  tone,
  cards,
  slots,
  size,
  label,
  hint,
  onCardClick,
}: {
  title: string;
  tone: 'amber' | 'sky';
  cards: number[];
  slots: number;
  size: 'sm' | 'md';
  label?: string;
  hint?: string;
  onCardClick?: (pos: number) => void;
}) {
  const ring = tone === 'amber' ? 'border-amber-400/50 bg-amber-400/[0.07]' : 'border-sky-400/40 bg-sky-400/[0.06]';
  const head = tone === 'amber' ? 'text-amber-300/90' : 'text-sky-300/90';
  return (
    <div className={cx('flex flex-col items-center gap-1.5 rounded-xl border px-3 py-2', ring)}>
      <div className={cx('text-[10px] font-bold uppercase tracking-widest', head)}>{title}</div>
      <div className="flex min-h-[3.5rem] items-center gap-1">
        {Array.from({ length: slots }, (_, k) =>
          k < cards.length ? (
            <CardFace
              key={k}
              card={cards[k]}
              size={size}
              onClick={onCardClick ? () => onCardClick(k) : undefined}
              title={onCardClick ? 'Click to send back to your hand' : undefined}
            />
          ) : (
            <Slot key={k} size={size} />
          ),
        )}
      </div>
      {label && <div className="text-xs font-semibold text-slate-100">{label}</div>}
      {hint && <div className="text-[10px] text-emerald-100/45">{hint}</div>}
    </div>
  );
}

export default function PaiGowScreen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<PaiGowState | null>(null);
  const [bankroll, setBankroll] = useBankroll();
  const [hands, setHands] = useState(0);
  const [betText, setBetText] = useState(String(CASINO_MIN_BET));
  // Indices of the two cards sent to the Front spot, in the order picked.
  const [sel, setSel] = useState<number[]>([]);

  const { ante, error: betError } = readPaiGowBet(betText, bankroll);
  const dealt = !!st && st.phase !== 'done';
  const canDeal = betError === null && !dealt;

  const start = () => {
    if (!canDeal || dealt) return;
    setBankroll((b) => b - ante);
    setSt(deal(Math.random, { ante }));
    setSel([]);
    setHands((h) => h + 1);
  };

  // Clicking a card in the hand sends it into the Front spot; clicking a Front card sends it back.
  const toFront = (i: number) => {
    if (!st || st.phase === 'done') return;
    setSel((cur) => (cur.includes(i) || cur.length >= 2 ? cur : [...cur, i]));
  };
  const fromFront = (pos: number) => {
    if (!st || st.phase === 'done') return;
    setSel((cur) => cur.filter((_, k) => k !== pos));
  };

  const canSet = sel.length === 2;
  const apply = (a: PaiGowAction) => {
    if (!st || st.phase === 'done') return;
    const next = act(st, a);
    if (next === st) return;
    setSt(next);
    if (next.phase === 'done' && next.result) {
      // The Ante comes back with its winnings: ante + net.
      setBankroll((b) => b + next.ante + next.result!.net);
    }
  };

  const done = st?.phase === 'done';
  const r: PaiGowResult | undefined = st?.result;

  // Preview of the split while the spots are filled.
  const preview = useMemo(() => {
    if (!st || done || sel.length !== 2) return null;
    return evalSplit(st.player, [sel[0], sel[1]]);
  }, [st, done, sel]);

  // Keyboard: Enter sets the hand once the front spot holds two cards.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key !== 'Enter') return;
      if (!st || st.phase === 'done') {
        if (canDeal) start();
        return;
      }
      if (sel.length === 2) {
        const p = evalSplit(st.player, [sel[0], sel[1]]);
        if (p.legal) apply({ type: 'set', frontIdx: [sel[0], sel[1]] });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const frontCards = sel.map((i) => st!.player[i]);
  const backCards = st && !done ? st.player.filter((_, i) => !sel.includes(i)) : [];
  const playerFrontIdx: number[] = done && r ? r.player.frontIdx : sel;
  const dealerFrontIdx: number[] = done && r ? r.dealer.frontIdx : [];

  const status = !st
    ? canDeal
      ? 'Type the Ante right in its circle, press Deal, then click two cards into the Front spot. The other five go to the Back spot.'
      : 'The bankroll cannot cover the table minimum. Rebuy to keep playing.'
    : done
      ? r!.outcome === 'player'
        ? 'You win both hands. The Ante pays even money.'
        : r!.outcome === 'dealer'
          ? 'The dealer wins both hands. The Ante is paid to the dealer.'
          : 'One hand each (or a tie): the Ante pushes. Ties go to the dealer, so you must win both hands outright.'
      : sel.length === 0
        ? 'Click a card to send it to the Front spot (two cards). The other five play in the Back spot. The front must rank lower than, or equal to, the back.'
        : sel.length === 1
          ? 'Click one more card to send it to the Front spot.'
          : !preview
            ? ''
            : !preview.legal
              ? `Your front (${low2Label(preview.front)}) would be higher than your back (${handName(preview.back)}). Click a Front card to send it back and pick another.`
              : `Front ${low2Label(preview.front)} and back ${handName(preview.back)}: ready to set. Press Enter in the Front spot or click Set hand.`;

  const frontPlace = r ? place(compareLow2(r.player.front, r.dealer.front)) : '';
  const backPlace = r ? place(compareHands(r.player.back, r.dealer.back)) : '';

  return (
    <div className="space-y-4">
      <GameHeader
        onBack={onBack}
        title="Wild Card Pai Gow Poker"
        sub={
          <>
            Seven cards each, split into a two-card front and a five-card back, all under the wild rules. Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}.
          </>
        }
        bankroll={bankroll}
        canPlay={bankroll >= CASINO_MIN_BET}
        onRebuy={() => setBankroll((b) => b + REBUY_AMOUNT)}
      />

      <Felt>
        {/* Dealer */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex flex-wrap justify-center gap-1">
            {st ? done ? (
              st.dealer.map((c, i) => (
                <CardFace key={i} card={c} size="sm" selected={dealerFrontIdx.includes(i)} dim={!dealerFrontIdx.includes(i)} />
              ))
            ) : (
              Array.from({ length: 7 }, (_, i) => <CardBack key={i} size="sm" />)
            ) : (
              Array.from({ length: 7 }, (_, i) => <Slot key={i} size="sm" />)
            )}
          </div>
          <div className="text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">Dealer</div>
            {done && r && (
              <div className="mt-0.5 flex flex-wrap items-center justify-center gap-2">
                <span className="text-xs font-semibold text-slate-100">
                  Front {low2Label(r.dealer.front)} &middot; Back {handName(r.dealer.back)}
                </span>
                <span className="text-[10px] text-emerald-100/50">front two highlighted</span>
              </div>
            )}
          </div>
        </div>

        {/* Your seven cards; while deciding, the ones not yet in a spot stay here */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex flex-wrap justify-center gap-1">
            {st ? st.player.map((c, i) => {
              const inFront = playerFrontIdx.includes(i);
              // While deciding, a card sent to the Front spot is shown only in that spot.
              if (!done && inFront) return null;
              const inRow = !done && st.phase !== 'done';
              return (
                <CardFace
                  key={i}
                  card={c}
                  size="sm"
                  selected={inFront}
                  dim={done && !inFront}
                  onClick={inRow ? () => toFront(i) : undefined}
                  title={inRow ? 'Click to send this card to the Front spot' : undefined}
                />
              );
            }) : (
              Array.from({ length: 7 }, (_, i) => <Slot key={i} size="sm" />)
            )}
          </div>
          <div className="text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">You</div>
            {!done && st && <div className="mt-0.5 text-[10px] text-emerald-100/50">click two cards to move them into the Front spot</div>}
            {done && r && (
              <div className="mt-0.5 flex flex-wrap items-center justify-center gap-2">
                <span className="text-xs font-semibold text-slate-100">
                  Front {low2Label(r.player.front)} &middot; Back {handName(r.player.back)}
                </span>
                <span className="text-[10px] text-emerald-100/50">front two highlighted</span>
              </div>
            )}
          </div>
        </div>

        {/* Dedicated Front and Back spots */}
        <div className={cx('flex w-full flex-wrap items-start justify-center', done && 'mt-1')}>
          {!done ? (
            <div className="flex flex-wrap items-start justify-center gap-3">
              <Spot
                title="Front spot · 2 cards"
                tone="amber"
                cards={frontCards}
                slots={2}
                size="sm"
                label={preview ? low2Label(preview.front) : undefined}
                hint={frontCards.length > 0 ? 'click a card to send it back' : 'pair or high card'}
                onCardClick={fromFront}
              />
              <Spot
                title="Back spot · 5 cards"
                tone="sky"
                cards={backCards}
                slots={5}
                size="sm"
                label={preview ? handName(preview.back) : undefined}
                hint="the other five play here"
              />
            </div>
          ) : (
            r && (
              <div className="flex flex-wrap items-start justify-center gap-3">
                <Spot
                  title="Your front"
                  tone="amber"
                  cards={r.player.front.final}
                  slots={2}
                  size="sm"
                  label={`${low2Label(r.player.front)} — ${frontPlace}`}
                />
                <Spot
                  title="Your back"
                  tone="sky"
                  cards={r.player.back.final}
                  slots={5}
                  size="sm"
                  label={`${handName(r.player.back)} — ${backPlace}`}
                />
              </div>
            )
          )}
        </div>

        <div className="mt-1 flex w-full flex-col items-center gap-3">
          {!dealt ? (
            <BetInputCircle
              label="Ante"
              value={betText}
              onChange={setBetText}
              invalid={chipBad(betText, CASINO_MIN_BET, CASINO_MAX_BET)}
              hint={`Ante ${money(CASINO_MIN_BET)} to ${money(CASINO_MAX_BET)}, typed in; a win pays even money`}
              sub="press Enter to deal"
              onEnter={start}
            />
          ) : (
            <BetCircle label="Ante" stake={st!.ante} result={done && r ? r.ante : undefined} sub={!done ? 'in play' : undefined} />
          )}
          {betError && <p className="text-[11px] text-rose-300">{betError}</p>}
          <div className="grid w-full max-w-lg gap-1.5 text-[11px] text-emerald-100/60 sm:grid-cols-3">
            <div className="rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-center">
              <span className="font-semibold text-amber-200/80">Front:</span> 2 cards, pair or high card
            </div>
            <div className="rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-center">
              <span className="font-semibold text-amber-200/80">Back:</span> 5 cards, best hand
            </div>
            <div className="rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-center">
              <span className="font-semibold text-amber-200/80">Win:</span> both hands outright
            </div>
          </div>
        </div>
      </Felt>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-4 py-3">
        <p className="text-xs text-slate-300">{status}</p>
        <div className="flex flex-wrap items-center gap-2">
          {!dealt ? (
            <Btn variant="primary" onClick={start} disabled={!canDeal}>
              <ChevronRight size={16} /> {st ? 'Deal next hand' : 'Deal'}
            </Btn>
          ) : (
            <Btn
              variant="primary"
              disabled={!canSet || !preview?.legal}
              onClick={() => apply({ type: 'set', frontIdx: [sel[0], sel[1]] })}
              title={!canSet ? 'Click two cards into the Front spot first' : !preview?.legal ? 'The front would be higher than the back' : 'Set the hand and reveal the dealer (Enter)'}
            >
              Set hand (Enter)
            </Btn>
          )}
        </div>
      </div>

      {done && r && st && (
        <ResultPanel net={r.net} subtitle={`Hand ${hands} this session.`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Your split</div>
              <HandBlock
                title={`Front — ${frontPlace}`}
                name={low2Label(r.player.front)}
                cards={
                  <div className="flex gap-1">
                    {r.player.front.final.map((c, k) => (
                      <CardFace key={k} card={c} size="sm" wild={r.player.front.wildFlags[k]} printed={r.player.front.wildFlags[k] ? r.player.front.printed[k] : undefined} />
                    ))}
                  </div>
                }
              />
              <HandBlock title={`Back — ${backPlace}`} name={handName(r.player.back)} cards={<HandCards view={r.player.back} />} notes={wildNotes(r.player.back).map((n) => n.text)} />
            </div>
            <div className="space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Dealer’s split (house way)</div>
              <HandBlock
                title={`Front — ${frontPlace === 'win' ? 'lose' : frontPlace === 'lose' ? 'win' : 'tie'}`}
                name={low2Label(r.dealer.front)}
                cards={
                  <div className="flex gap-1">
                    {r.dealer.front.final.map((c, k) => (
                      <CardFace key={k} card={c} size="sm" wild={r.dealer.front.wildFlags[k]} printed={r.dealer.front.wildFlags[k] ? r.dealer.front.printed[k] : undefined} />
                    ))}
                  </div>
                }
              />
              <HandBlock title={`Back — ${backPlace === 'win' ? 'lose' : backPlace === 'lose' ? 'win' : 'tie'}`} name={handName(r.dealer.back)} cards={<HandCards view={r.dealer.back} />} notes={wildNotes(r.dealer.back).map((n) => n.text)} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Front" value={frontPlace} tone={frontPlace === 'win' ? 'win' : frontPlace === 'lose' ? 'lose' : 'tie'} sub={low2Label(r.player.front)} />
            <Stat label="Back" value={backPlace} tone={backPlace === 'win' ? 'win' : backPlace === 'lose' ? 'lose' : 'tie'} sub={handName(r.player.back)} />
            <Stat label="Ante" value={signed(r.ante)} tone={r.ante > 0 ? 'win' : r.ante < 0 ? 'lose' : 'tie'} sub={r.outcome === 'push' ? 'push' : r.outcome === 'player' ? 'paid even money' : 'lost'} />
          </div>
        </ResultPanel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">How it plays</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
            <li>• Type the Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)} right in its circle and press Enter to deal. You and the dealer each get seven cards.</li>
            <li>• Click two of your cards to move them into the Front spot on the felt; the other five fill the Back spot. Click a card in the Front spot to send it back and pick another. The front may hold a pair or high card and must rank lower than, or equal to, the back five-card hand, or the split is not allowed.</li>
            <li>• Both hands are played under the rulebook&rsquo;s standing wild rules. A two-card front uses a wild 2, 3, 4 or 5 only to make a pair; with no pair it plays as printed.</li>
            <li>• The dealer sets by a simple house way: the strongest legal front hand that its back hand can still beat.</li>
            <li>• Your front is compared with the dealer&rsquo;s front and your back with the dealer&rsquo;s back. Win both and the Ante pays even money. Win one and lose one (or tie either) and the Ante pushes. Lose both and the Ante is lost.</li>
            <li>• Ties go to the dealer. Five-card hands compare by category, then fewer wild cards, then the rulebook tiebreak; two-card hands by pair over high card, then higher cards, then fewer wilds.</li>
          </ul>
        </section>
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">Bankroll</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            You start with {money(BANKROLL_START)} chips. The Ante is taken from the bankroll at the deal and comes back with its winnings when the hand is
            settled. If the bankroll drops below the {money(CASINO_MIN_BET)} table minimum, Rebuy adds {money(REBUY_AMOUNT)} chips. The bankroll is kept in this
            browser only.
          </p>
        </section>
      </div>
    </div>
  );
}
