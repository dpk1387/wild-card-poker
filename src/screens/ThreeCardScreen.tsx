import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  act,
  deal,
  readThreeCardBet,
  TCP_PAIR_PLUS_NATURAL,
  TCP_PAIR_PLUS_PAY,
  type ThreeCardAction,
  type ThreeCardState,
} from '../engine/threeCard';
import {
  CASINO_MAX_BET,
  CASINO_MIN_BET,
  CASINO_SIDE_MAX,
  money,
  SMALL_LABELS,
  smallHandName,
  smallWildNotes,
  type SmallHand,
} from '../engine/casino';
import { BANKROLL_START, REBUY_AMOUNT, useBankroll } from '../bankroll';
import { CardFace } from '../components/CardView';
import { BetCircle, BetInput, CardBack, Felt, GameHeader, HandBlock, MiniPay, payLines, ResultPanel, signed, SmallHandCards, Slot } from '../components/casinoUi';
import { Btn, cx, Stat } from '../components/ui';

const LABELS = SMALL_LABELS[3];
const notesOf = (h: SmallHand) => smallWildNotes(h).map((n) => n.text);

export default function ThreeCardScreen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<ThreeCardState | null>(null);
  const [bankroll, setBankroll] = useBankroll();
  const [hands, setHands] = useState(0);
  const [anteText, setAnteText] = useState(String(CASINO_MIN_BET));
  const [ppText, setPpText] = useState('');

  const { ante, pairPlus, error: betError } = readThreeCardBet(anteText, ppText, bankroll);
  const canDeal = betError === null;

  const start = () => {
    if (!canDeal) return;
    setBankroll((b) => b - (ante + pairPlus));
    setSt(deal(Math.random, { ante, pairPlus }));
    setHands((h) => h + 1);
  };

  const apply = (a: ThreeCardAction) => {
    if (!st || st.phase === 'done') return;
    if (a.type === 'play' && st.ante > bankroll) return;
    const next = act(st, a);
    if (next === st) return;
    if (a.type === 'play') setBankroll((b) => b - st.ante);
    setSt(next);
    if (next.phase === 'done' && next.result) {
      // Every stake goes back with its winnings: stakes + net.
      const back = next.ante + next.pairPlus + next.play + next.result.net;
      setBankroll((b) => b + back);
    }
  };

  // Keyboard: P plays, F folds. Ignored while typing in a bet field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !st || st.phase === 'done') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === 'p') apply({ type: 'play' });
      else if (k === 'f') apply({ type: 'fold' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const done = st?.phase === 'done';
  const r = st?.result;
  const status = !st
    ? canDeal
      ? 'Enter the Ante and, if you want it, the Pair Plus bet, then press Deal.'
      : 'The bankroll cannot cover the smallest bet. Rebuy to keep playing.'
    : !done
      ? 'Your three cards are out. Play 1x the Ante, or fold and give up the Ante. The Pair Plus bet stays up either way.'
      : r!.folded
        ? 'You folded. The Ante is gone; the Pair Plus bet was paid on your three cards alone.'
        : !r!.dealerQualified
          ? `The dealer does not qualify (${smallHandName(r!.dealerHand)}). The Ante pays even money and the Play bet pushes.`
          : r!.outcome === 'player'
            ? 'You win. The dealer qualified, so the Ante and Play both pay even money.'
            : r!.outcome === 'dealer'
              ? 'The dealer wins. The dealer qualified, so the Ante and Play both lose.'
              : 'A chop. The Ante and Play push.';

  return (
    <div className="space-y-4">
      <GameHeader
        onBack={onBack}
        title="Wild Card Three Card Poker"
        sub={
          <>
            Ante and an optional Pair Plus side bet. Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}; Pair Plus up to {money(CASINO_SIDE_MAX)}.
          </>
        }
        bankroll={bankroll}
        canPlay={bankroll >= CASINO_MIN_BET}
        onRebuy={() => setBankroll((b) => b + REBUY_AMOUNT)}
      />

      {(!st || done) && (
        <div className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-4 py-3">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <BetInput label="Ante" value={anteText} onChange={setAnteText} min={CASINO_MIN_BET} max={CASINO_MAX_BET} invalid={!!betError} />
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Play</span>
              <span className="tnum py-1 text-sm text-slate-300">{betError ? '—' : ante > 0 ? money(ante) : 'off'}</span>
              <span className="text-[10px] text-slate-500">matches the ante</span>
            </div>
            <BetInput label="Pair Plus" value={ppText} onChange={setPpText} min={0} max={CASINO_SIDE_MAX} placeholder="Off" invalid={!!betError} />
            <span className="pb-1 text-[11px] text-slate-500">
              Enter an Ante, a Pair Plus bet, or both; leave a field empty to play without it.
            </span>
          </div>
          {betError && <p className="mt-2 text-[11px] text-rose-300">{betError}</p>}
        </div>
      )}

      <Felt>
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex gap-1.5">
            {st ? (
              done ? (
                st.dealer.map((c, i) => <CardFace key={i} card={c} size="md" />)
              ) : (
                <>
                  <CardBack />
                  <CardBack />
                  <CardBack />
                </>
              )
            ) : (
              <>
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
                <span className="text-[10px] text-emerald-100/50">{r.dealerQualified ? 'qualifies' : 'does not qualify'}</span>
              </div>
            ) : (
              <div className="text-[10px] text-emerald-100/40">qualifies with a natural pair or better</div>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div className="flex gap-1.5">
            {st ? st.player.map((c, i) => <CardFace key={i} card={c} size="md" />) : (
              <>
                <Slot />
                <Slot />
                <Slot />
              </>
            )}
          </div>
          <div className="text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">You</div>
            {st && (
              <div className="mt-0.5 text-[10px] text-emerald-100/50">Pair Plus is paid on these three cards alone</div>
            )}
          </div>
        </div>

        <div className="mt-1 grid w-full max-w-xl grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3">
          <div className="justify-self-center">
            <BetCircle label="Pair Plus" stake={st?.pairPlus ?? 0} result={done && r ? r.pairPlus : undefined} />
          </div>
          <MiniPay
            title="Pair Plus pays"
            lines={[{ label: 'Natural pair', value: `${TCP_PAIR_PLUS_NATURAL} to 1` }, ...payLines(TCP_PAIR_PLUS_PAY, LABELS)]}
            notes={[{ label: 'Wild pair, straight', value: 'loses' }]}
          />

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
                onClick={() => apply({ type: 'play' })}
                title={st.ante > bankroll ? 'Not enough bankroll for this Play bet' : 'Match the Ante with a Play bet of 1x (P)'}
              >
                Play 1x ({money(st.ante)}) (P)
              </Btn>
              <Btn variant="danger" onClick={() => apply({ type: 'fold' })} title="Give up the Ante; the Pair Plus bet, if any, still stands (F)">
                Fold (F)
              </Btn>
            </>
          )}
        </div>
      </div>

      {done && r && st && (
        <ResultPanel net={r.net} subtitle={`Hand ${hands} this session.`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <HandBlock title="Your hand" name={smallHandName(r.playerHand)} cards={<SmallHandCards hand={r.playerHand} />} notes={notesOf(r.playerHand)} />
            <HandBlock
              title="Dealer’s hand"
              name={`${smallHandName(r.dealerHand)} — ${r.dealerQualified ? 'qualifies' : 'does not qualify'}`}
              cards={<SmallHandCards hand={r.dealerHand} />}
              notes={notesOf(r.dealerHand)}
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Ante" value={signed(r.ante)} tone={r.ante > 0 ? 'win' : r.ante < 0 ? 'lose' : 'tie'} />
            <Stat label="Play" value={r.folded ? '—' : signed(r.play)} tone={r.play > 0 ? 'win' : r.play < 0 ? 'lose' : 'tie'} sub={r.folded ? 'not bet' : undefined} />
            <Stat
              label="Pair Plus"
              value={st.pairPlus === 0 ? 'off' : signed(r.pairPlus)}
              tone={r.pairPlus > 0 ? 'win' : r.pairPlus < 0 ? 'lose' : 'tie'}
              sub={r.pairPlusPay > 0 ? `${r.pairPlusPay} to 1` : st.pairPlus > 0 ? 'no pay' : undefined}
            />
          </div>
        </ResultPanel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">How it plays</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
            <li>• Post an Ante, a Pair Plus bet, or both. Both are typed in; Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}, Pair Plus {money(CASINO_MIN_BET)}&ndash;{money(CASINO_SIDE_MAX)}.</li>
            <li>• You and the dealer each get three cards. Play (P) puts up 1x the Ante; fold (F) gives up the Ante.</li>
            <li>• The Pair Plus bet needs a natural pair: a pair made with a wild 2, 3, 4 or 5 pays nothing. Natural pair 1 to 1; flush 2 to 1; three of a kind 2 to 1; straight flush 4 to 1. Straights do not pay; a royal flush is the top straight flush.</li>
            <li>• The dealer qualifies with a natural pair or better: a natural or wild pair, a flush (natural or made with wilds), a straight, three of a kind or a straight flush all qualify.</li>
            <li>• If the dealer does not qualify, the Ante pays even money and the Play bet pushes. If the dealer qualifies, the better hand wins both bets even money and a tie pushes.</li>
            <li>• The Pair Plus bet is paid on your three cards whether you win, lose or fold.</li>
          </ul>
        </section>
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">Bankroll</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            You start with {money(BANKROLL_START)} chips. The Ante and Pair Plus are taken from the bankroll when the hand is dealt, and Play is taken when you
            press it. If the bankroll drops below the {money(CASINO_MIN_BET)} table minimum, Rebuy adds {money(REBUY_AMOUNT)} chips. The bankroll is kept in
            this browser only.
          </p>
        </section>
      </div>
    </div>
  );
}
