import { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  act,
  C4_SUPER_PAY,
  c4Eligible,
  c4MaxMult,
  deal,
  readCrazy4Bet,
  type Crazy4Action,
  type Crazy4State,
} from '../engine/crazy4';
import { best4of5, CASINO_MAX_BET, CASINO_MIN_BET, money, SMALL_LABELS, smallHandName, smallWildNotes, type SmallHand } from '../engine/casino';
import { BANKROLL_START, REBUY_AMOUNT, useBankroll } from '../bankroll';
import { CardFace } from '../components/CardView';
import { BetCircle, BetInput, CardBack, Felt, GameHeader, HandBlock, MiniPay, payLines, ResultPanel, signed, SmallHandCards, Slot } from '../components/casinoUi';
import { Btn, cx, Stat } from '../components/ui';

const LABELS = SMALL_LABELS[4];
const notesOf = (h: SmallHand) => smallWildNotes(h).map((n) => n.text);

/** Shows five cards, with the one that is left out of the best four dimmed. */
function FiveWithDiscard({ cards, discard, size = 'md' }: { cards: number[]; discard?: number; size?: 'sm' | 'md' }) {
  return (
    <div className="flex gap-1.5">
      {cards.map((c, i) => (
        <CardFace key={i} card={c} size={size} dim={discard !== undefined && i === discard} selected={discard !== undefined && i !== discard} />
      ))}
    </div>
  );
}

export default function Crazy4Screen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<Crazy4State | null>(null);
  const [bankroll, setBankroll] = useBankroll();
  const [hands, setHands] = useState(0);
  const [betText, setBetText] = useState(String(CASINO_MIN_BET));

  const { ante, error: betError } = readCrazy4Bet(betText, bankroll);
  const canDeal = betError === null;

  const start = () => {
    if (!canDeal) return;
    setBankroll((b) => b - 2 * ante);
    setSt(deal(Math.random, { ante }));
    setHands((h) => h + 1);
  };

  const apply = (a: Crazy4Action) => {
    if (!st || st.phase === 'done') return;
    if (a.type === 'play' && st.ante * a.mult > bankroll) return;
    const next = act(st, a);
    if (next === st) return;
    if (a.type === 'play') setBankroll((b) => b - st.ante * a.mult);
    setSt(next);
    if (next.phase === 'done' && next.result) {
      // Ante, Super Bonus and any Play come back with their winnings: stakes + net.
      setBankroll((b) => b + 2 * next.ante + next.play + next.result!.net);
    }
  };

  // Keyboard: P plays 1x, M plays 3x when allowed, F folds. Ignored while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !st || st.phase === 'done') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === 'p') apply({ type: 'play', mult: 1 });
      else if (k === 'm' && c4MaxMult(st.player) === 3) apply({ type: 'play', mult: 3 });
      else if (k === 'f') apply({ type: 'fold' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const done = st?.phase === 'done';
  const r = st?.result;

  // Your best four of the five while you decide.
  const live = useMemo(() => (st && !done ? best4of5(st.player) : null), [st, done]);
  const liveEligible = useMemo(() => (st && !done ? c4Eligible(live!.hand) : false), [st, done, live]);

  const status = !st
    ? canDeal
      ? 'Enter the Ante, then press Deal. The same amount goes on the Super Bonus.'
      : 'The bankroll cannot cover the smallest Ante and Super Bonus. Rebuy to keep playing.'
    : !done
      ? liveEligible
        ? `Your best four are ${smallHandName(live!.hand)}: you may play up to 3x the Ante, or fold.`
        : `Your best four are ${smallHandName(live!.hand)}: Play is exactly 1x the Ante, or fold. Only a pair of aces or better lets you play 3x.`
      : r!.folded
        ? 'You folded. The Ante and the Super Bonus are lost.'
        : !r!.dealerQualified
          ? `The dealer does not qualify (${smallHandName(r!.dealerHand)}; a king high or better is needed). The Ante pushes and the Play bet wins even money.`
          : r!.outcome === 'player'
            ? 'You win. The dealer qualified, so the Ante and Play both pay even money.'
            : r!.outcome === 'dealer'
              ? 'The dealer wins. The dealer qualified, so the Ante and Play both lose.'
              : 'A chop. The Ante and Play push.';

  return (
    <div className="space-y-4">
      <GameHeader
        onBack={onBack}
        title="Wild Card Crazy 4 Poker"
        sub={
          <>
            Equal Ante and Super Bonus bets, five cards each, best four count. Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}.
          </>
        }
        bankroll={bankroll}
        canPlay={bankroll >= 2 * CASINO_MIN_BET}
        onRebuy={() => setBankroll((b) => b + REBUY_AMOUNT)}
      />

      {(!st || done) && (
        <div className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-4 py-3">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <BetInput label="Ante" value={betText} onChange={setBetText} min={CASINO_MIN_BET} max={CASINO_MAX_BET} invalid={!!betError} />
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Super Bonus</span>
              <span className="tnum py-1 text-sm text-slate-300">{betError ? '—' : money(ante)}</span>
              <span className="text-[10px] text-slate-500">matches the ante</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total at stake</span>
              <span className="tnum py-1 text-sm text-slate-300">{betError ? '—' : money(2 * ante)}</span>
              <span className="text-[10px] text-slate-500">before any Play bet</span>
            </div>
            <span className="pb-1 text-[11px] text-slate-500">Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}; the Super Bonus always matches it.</span>
          </div>
          {betError && <p className="mt-2 text-[11px] text-rose-300">{betError}</p>}
        </div>
      )}

      <Felt>
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex gap-1.5">
            {st ? done ? <FiveWithDiscard cards={st.dealer} discard={r?.dealerDiscard} /> : (
              <>
                <CardBack />
                <CardBack />
                <CardBack />
                <CardBack />
                <CardBack />
              </>
            ) : (
              <>
                <Slot />
                <Slot />
                <Slot />
                <Slot />
                <Slot />
              </>
            )}
          </div>
          <div className="text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">Dealer</div>
            {done && r ? (
              <div className="mt-0.5 flex flex-wrap items-center justify-center gap-2">
                <span className={cx('text-xs font-semibold', r.outcome === 'dealer' ? 'text-rose-200' : 'text-slate-100')}>
                  {smallHandName(r.dealerHand)}
                </span>
                <span className="text-[10px] text-emerald-100/50">
                  {r.dealerQualified ? 'qualifies (king high or better)' : 'does not qualify'} &middot; discarded card dimmed
                </span>
              </div>
            ) : (
              <div className="text-[10px] text-emerald-100/40">qualifies with king high or better</div>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div className="flex gap-1.5">
            {st ? done ? <FiveWithDiscard cards={st.player} discard={r?.playerDiscard} /> : st.player.map((c, i) => <CardFace key={i} card={c} size="md" />) : (
              <>
                <Slot />
                <Slot />
                <Slot />
                <Slot />
                <Slot />
              </>
            )}
          </div>
          <div className="text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">You</div>
            {(live || (done && r)) && (
              <div className="mt-0.5">
                <span className="text-xs font-semibold text-emerald-200">
                  {smallHandName(live ? live.hand : r!.playerHand)}
                </span>
                <span className="ml-2 text-[10px] text-emerald-100/50">
                  {live ? `best four of your five; card ${live.discard + 1} left out` : 'best four; discarded card dimmed'}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-1 grid w-full max-w-xl grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3">
          <div className="justify-self-center">
            <BetCircle label="Super Bonus" stake={st?.ante ?? 0} result={done && r ? r.superBonus : undefined} />
          </div>
          <MiniPay title="Super Bonus pays" lines={payLines(C4_SUPER_PAY, LABELS)} notes={[{ label: 'Any other hand', value: 'no pay' }]} />

          <div className="justify-self-center">
            <BetCircle label="Ante" stake={st?.ante ?? 0} result={done && r ? r.ante : undefined} />
          </div>
          <div className="justify-self-start">
            <BetCircle label="Play" stake={st?.play ?? 0} result={done && r ? (r.folded ? undefined : r.play) : undefined} />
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
            <>
              <Btn
                variant="primary"
                disabled={st.ante > bankroll}
                onClick={() => apply({ type: 'play', mult: 1 })}
                title={st.ante > bankroll ? 'Not enough bankroll for this Play bet' : 'Play exactly 1x the Ante (P)'}
              >
                Play 1x ({money(st.ante)}) (P)
              </Btn>
              <Btn
                variant="subtle"
                disabled={!liveEligible || 3 * st.ante > bankroll}
                onClick={() => apply({ type: 'play', mult: 3 })}
                title={!liveEligible ? '3x Play needs a pair of aces or better in your best four' : 3 * st.ante > bankroll ? 'Not enough bankroll for this Play bet' : 'Play 3x the Ante (M)'}
              >
                Play 3x ({money(3 * st.ante)}) (M)
              </Btn>
              <Btn variant="danger" onClick={() => apply({ type: 'fold' })} title="Give up the Ante and the Super Bonus (F)">
                Fold (F)
              </Btn>
            </>
          )}
        </div>
      </div>

      {done && r && st && (
        <ResultPanel net={r.net} subtitle={`Hand ${hands} this session.`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <HandBlock title="Your hand (best four)" name={smallHandName(r.playerHand)} cards={<SmallHandCards hand={r.playerHand} />} notes={notesOf(r.playerHand)} />
            <HandBlock
              title={`Dealer’s hand (best four) — ${r.dealerQualified ? 'qualifies' : 'does not qualify'}`}
              name={smallHandName(r.dealerHand)}
              cards={<SmallHandCards hand={r.dealerHand} />}
              notes={notesOf(r.dealerHand)}
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Ante" value={signed(r.ante)} tone={r.ante > 0 ? 'win' : r.ante < 0 ? 'lose' : 'tie'} sub={!r.folded && !r.dealerQualified ? 'dealer did not qualify: push' : undefined} />
            <Stat label="Play" value={r.folded ? '—' : signed(r.play)} tone={r.play > 0 ? 'win' : r.play < 0 ? 'lose' : 'tie'} sub={r.folded ? 'not bet' : undefined} />
            <Stat
              label="Super Bonus"
              value={signed(r.superBonus)}
              tone={r.superBonus > 0 ? 'win' : r.superBonus < 0 ? 'lose' : 'tie'}
              sub={r.superPay > 0 ? `${r.superPay} to 1` : r.superBonus === 0 ? 'push' : 'no pay'}
            />
          </div>
          {!r.folded && (
            <p className="text-[11px] leading-relaxed text-slate-500">
              {r.superPay > 0
                ? `Your best four qualified for the Super Bonus (${smallHandName(r.playerHand)}) and it paid ${r.superPay} to 1.`
                : r.dealerQualified && r.outcome === 'dealer'
                  ? 'Your best four did not qualify for the Super Bonus, so it loses to the dealer’s qualified winning hand.'
                  : 'Your best four did not qualify for the Super Bonus, so it pushes.'}
            </p>
          )}
        </ResultPanel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">How it plays</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
            <li>• Put equal bets on the Ante and the Super Bonus. You and the dealer each get five cards; the best four of the five count and the fifth is left out (dimmed once the hand is over).</li>
            <li>• Play (P) is exactly 1x the Ante. With a pair of aces or better in your best four you may instead play 3x (M). Fold (F) gives up the Ante and the Super Bonus.</li>
            <li>• Four-card hands rank four of a kind, straight flush, three of a kind, flush, straight, two pair, pair, high card. A royal flush is the top straight flush.</li>
            <li>• The dealer qualifies with king high or better. If the dealer does not qualify, the Ante pushes and the Play bet wins even money. If the dealer qualifies, the better hand wins both the Ante and Play even money and a tie pushes.</li>
            <li>• The Super Bonus pays on your best four: four of a kind 1 to 1, straight flush 10 to 1. Any other hand does not pay; it pushes, unless the dealer qualified and beat you, in which case it loses.</li>
            <li>• Ties go to the higher hand only: equal hands push. Wild 2s to 5s play under the rulebook&rsquo;s standing wild rules.</li>
          </ul>
        </section>
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">Bankroll</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            You start with {money(BANKROLL_START)} chips. Ante and Super Bonus are taken from the bankroll at the deal, and a Play bet when you press it. If the
            bankroll drops below the {money(2 * CASINO_MIN_BET)} needed for a minimum Ante and Super Bonus, Rebuy adds {money(REBUY_AMOUNT)} chips. The bankroll
            is kept in this browser only.
          </p>
        </section>
      </div>
    </div>
  );
}
