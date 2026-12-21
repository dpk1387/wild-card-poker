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
import { BetCircle, BetInput, CardBack, Felt, GameHeader, HandBlock, HandCards, ResultPanel, signed, Slot } from '../components/casinoUi';
import { Btn, Stat } from '../components/ui';

const place = (n: number) => (n > 0 ? 'win' : n < 0 ? 'lose' : 'tie');

export default function PaiGowScreen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<PaiGowState | null>(null);
  const [bankroll, setBankroll] = useBankroll();
  const [hands, setHands] = useState(0);
  const [betText, setBetText] = useState(String(CASINO_MIN_BET));
  const [sel, setSel] = useState<number[]>([]);

  const { ante, error: betError } = readPaiGowBet(betText, bankroll);
  const canDeal = betError === null;

  const start = () => {
    if (!canDeal) return;
    setBankroll((b) => b - ante);
    setSt(deal(Math.random, { ante }));
    setSel([]);
    setHands((h) => h + 1);
  };

  const toggle = (i: number) => {
    if (!st || st.phase === 'done') return;
    setSel((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : cur.length < 2 ? [...cur, i] : [cur[1], i]));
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

  // Keyboard: Enter sets the hand once two cards are chosen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !st || st.phase === 'done') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key === 'Enter' && sel.length === 2) apply({ type: 'set', frontIdx: [sel[0], sel[1]] });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const done = st?.phase === 'done';
  const r: PaiGowResult | undefined = st?.result;

  // Preview of the split the chosen two cards make while you decide.
  const preview = useMemo(() => {
    if (!st || done || sel.length !== 2) return null;
    return evalSplit(st.player, [sel[0], sel[1]]);
  }, [st, done, sel]);

  // Front-card indices once the hand is set.
  const playerFrontIdx: number[] = done && r ? r.player.frontIdx : sel;
  const dealerFrontIdx: number[] = done && r ? r.dealer.frontIdx : [];

  const status = !st
    ? canDeal
      ? 'Enter the Ante, press Deal, then pick the two cards to play in front.'
      : 'The bankroll is below the 100 table minimum. Rebuy to keep playing.'
    : !done
      ? sel.length === 0
        ? 'Pick two of your seven cards for the front hand. The other five play in back. The front must be lower than, or equal to, the back.'
        : sel.length === 1
          ? 'Pick one more card for the front hand.'
          : preview && !preview.legal
            ? `Your front (${low2Label(preview.front)}) would be higher than your back (${handName(preview.back)}). Pick two other cards.`
            : preview
              ? `Front ${low2Label(preview.front)} and back ${handName(preview.back)}: ready to set.`
              : ''
      : r!.outcome === 'player'
        ? 'You win both hands. The Ante pays even money.'
        : r!.outcome === 'dealer'
          ? 'The dealer wins both hands. The Ante is lost.'
          : 'One hand each (or a tie): the Ante pushes. Ties go to the dealer, so you must win both hands outright.';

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

      {(!st || done) && (
        <div className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-4 py-3">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <BetInput label="Ante" value={betText} onChange={setBetText} min={CASINO_MIN_BET} max={CASINO_MAX_BET} invalid={!!betError} />
            <span className="pb-1 text-[11px] text-slate-500">Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}; a win pays even money.</span>
          </div>
          {betError && <p className="mt-2 text-[11px] text-rose-300">{betError}</p>}
        </div>
      )}

      <Felt>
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

        <div className="flex flex-col items-center gap-1.5">
          <div className="flex flex-wrap justify-center gap-1">
            {st ? st.player.map((c, i) => (
              <CardFace
                key={i}
                card={c}
                size="sm"
                selected={playerFrontIdx.includes(i)}
                dim={done && !playerFrontIdx.includes(i)}
                onClick={done ? undefined : () => toggle(i)}
                title={done ? undefined : playerFrontIdx.includes(i) ? 'Played in front — click to take out' : 'Click to play in front'}
              />
            )) : (
              Array.from({ length: 7 }, (_, i) => <Slot key={i} size="sm" />)
            )}
          </div>
          <div className="text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">You</div>
            {!done && st && (
              <div className="mt-0.5 text-[10px] text-emerald-100/50">click two cards for the front hand</div>
            )}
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

        {preview && (
          <div className="rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-center text-[11px] text-emerald-100/80">
            Front: <span className="font-semibold text-slate-100">{low2Label(preview.front)}</span>
            <span className="mx-2 text-emerald-100/30">|</span>
            Back: <span className="font-semibold text-slate-100">{handName(preview.back)}</span>
            {!preview.legal && <div className="mt-0.5 text-rose-300">The front cannot be higher than the back.</div>}
          </div>
        )}

        <div className="mt-1 flex w-full flex-col items-center gap-3">
          <BetCircle label="Ante" stake={st?.ante ?? 0} result={done && r ? r.ante : undefined} />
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
          {!st || done ? (
            <Btn variant="primary" onClick={start} disabled={!canDeal}>
              <ChevronRight size={16} /> {st ? 'Deal next hand' : 'Deal'}
            </Btn>
          ) : (
            <Btn
              variant="primary"
              disabled={!canSet || !preview?.legal}
              onClick={() => apply({ type: 'set', frontIdx: [sel[0], sel[1]] })}
              title={!canSet ? 'Pick two cards for the front hand first' : !preview?.legal ? 'The front would be higher than the back' : 'Set the hand and reveal the dealer (Enter)'}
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
            <li>• Post an Ante. You and the dealer each get seven cards.</li>
            <li>• Click two of your cards to play in the front hand; the other five play in back. The front may hold a pair or high card and must rank lower than, or equal to, the back five-card hand, or the split is not allowed.</li>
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
