import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  act,
  deal,
  LIR_PAIR_FLOOR,
  LIR_PAY,
  readLirBet,
  type LirAction,
  type LirState,
} from '../engine/letItRide';
import { CASINO_MAX_BET, CASINO_MIN_BET, money } from '../engine/casino';
import { handName, wildNotes } from '../engine/naming';
import { BANKROLL_START, REBUY_AMOUNT, useBankroll } from '../bankroll';
import { CardFace } from '../components/CardView';
import { BetCircle, BetInput, Felt, GameHeader, HandBlock, HandCards, MiniPay, payLines, ResultPanel, signed, Slot } from '../components/casinoUi';
import { Btn, Stat } from '../components/ui';

const BOARD_CAPTIONS = ['Card 1', 'Card 2'];

export default function LetItRideScreen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<LirState | null>(null);
  const [bankroll, setBankroll] = useBankroll();
  const [hands, setHands] = useState(0);
  const [betText, setBetText] = useState(String(CASINO_MIN_BET));

  const { bet, error: betError } = readLirBet(betText, bankroll);
  const canDeal = betError === null;

  const start = () => {
    if (!canDeal) return;
    setBankroll((b) => b - 3 * bet);
    setSt(deal(Math.random, { bet }));
    setHands((h) => h + 1);
  };

  const apply = (a: LirAction) => {
    if (!st || st.phase === 'done') return;
    const next = act(st, a);
    if (next === st) return;
    setSt(next);
    if (next.phase === 'done' && next.result) {
      // All three bets were taken at the deal; live bets come back with their winnings, pulled bets come back whole.
      setBankroll((b) => b + 3 * next.bet + next.result!.net);
    }
  };

  // Keyboard: R rides, P pulls back. Ignored while typing in the bet field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !st || st.phase === 'done') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === 'r') apply({ type: 'ride' });
      else if (k === 'p') apply({ type: 'pull' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const done = st?.phase === 'done';
  const r = st?.result;

  const status = !st
    ? canDeal
      ? 'Enter the bet amount, then press Deal. It is placed on all three spots.'
      : 'The bankroll is below the table minimum. Rebuy to keep playing.'
    : !done
      ? st.phase === 'first'
        ? 'Your three cards are out. Let the first bet ride, or pull it back, as the first community card is turned.'
        : 'First community card is out. Let the second bet ride, or pull it back, as the last community card is turned.'
      : r!.pay > 0
        ? `Your hand pays ${r!.pay} to 1 on each of the ${r!.live} bet${r!.live === 1 ? '' : 's'} still up.`
        : r!.pay === 0
          ? `Your hand does not pay. The ${r!.live} bet${r!.live === 1 ? '' : 's'} still up lose${r!.live === 1 ? 's' : ''}.`
          : '';

  const payLabel = LIR_PAIR_FLOOR === 12 ? 'Natural pair, queens or better' : 'Natural pair';

  return (
    <div className="space-y-4">
      <GameHeader
        onBack={onBack}
        title="Wild Card Let It Ride"
        sub={
          <>
            Three equal bets, three hole cards and two community cards. Bet {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)} on each of the three spots.
          </>
        }
        bankroll={bankroll}
        canPlay={bankroll >= 3 * CASINO_MIN_BET}
        onRebuy={() => setBankroll((b) => b + REBUY_AMOUNT)}
      />

      {(!st || done) && (
        <div className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-4 py-3">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <BetInput label="Bet each spot" value={betText} onChange={setBetText} min={CASINO_MIN_BET} max={CASINO_MAX_BET} invalid={!!betError} />
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total at stake</span>
              <span className="tnum py-1 text-sm text-slate-300">{betError ? '—' : money(3 * bet)}</span>
              <span className="text-[10px] text-slate-500">three equal bets</span>
            </div>
            <span className="pb-1 text-[11px] text-slate-500">
              Bet {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)} per spot; the bankroll must cover all three.
            </span>
          </div>
          {betError && <p className="mt-2 text-[11px] text-rose-300">{betError}</p>}
        </div>
      )}

      <Felt>
        <div className="flex flex-wrap items-start justify-center gap-x-2.5 gap-y-2">
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="flex flex-col items-center gap-1">
              {st && i < st.board.length ? <CardFace card={st.board[i]} size="md" /> : <Slot />}
              <span className="text-[9px] font-semibold uppercase tracking-wider text-emerald-100/45">{BOARD_CAPTIONS[i]}</span>
            </div>
          ))}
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
            {done && r && (
              <div className="mt-0.5 flex flex-wrap items-center justify-center gap-2">
                <span className="text-xs font-semibold text-slate-100">{handName(r.hand)}</span>
                <span className="text-[10px] text-emerald-100/50">best five of your five cards</span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-1 flex w-full flex-col items-center gap-3">
          <div className="flex items-center justify-center gap-2">
            <BetCircle label="Bet 1" stake={st ? st.bet : 0} result={done && r ? (r.live >= 1 ? r.perBet : undefined) : undefined} />
            <BetCircle label="Bet 2" stake={st && st.pulled < 2 ? st.bet : 0} result={done && r ? (r.live >= 2 ? r.perBet : undefined) : undefined} />
            <BetCircle label="Bet 3" stake={st && st.pulled < 1 ? st.bet : 0} result={done && r ? (r.live >= 3 ? r.perBet : undefined) : undefined} />
          </div>
          <div className="w-full max-w-sm">
            <MiniPay
              title="Pays per live bet"
              lines={[{ label: payLabel, value: '1 to 1' }, ...payLines(LIR_PAY)]}
              notes={[{ label: 'Natural pair below queens, wild pair', value: 'loses' }]}
            />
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
              <Btn variant="primary" onClick={() => apply({ type: 'ride' })} title="Keep the next bet up and turn the next card (R)">
                Let it ride (R)
              </Btn>
              <Btn variant="subtle" onClick={() => apply({ type: 'pull' })} title="Take the next bet back before the card is turned (P)">
                Pull back (P)
              </Btn>
            </>
          )}
        </div>
      </div>

      {done && r && st && (
        <ResultPanel net={r.net} subtitle={`Hand ${hands} this session.`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <HandBlock title="Your hand" name={handName(r.hand)} cards={<HandCards view={r.hand} />} notes={wildNotes(r.hand).map((n) => n.text)} />
            <div className="text-[11px] leading-relaxed text-slate-400">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Bets</div>
              <p className="mt-1">
                {r.pulled === 0
                  ? 'All three bets rode.'
                  : r.pulled === 1
                    ? 'One bet was pulled back before the first card, so it was returned whole.'
                    : 'Two bets were pulled back, so both were returned whole.'}{' '}
                {r.pay > 0 ? `Each live bet paid ${r.pay} to 1.` : 'The live bets lost.'}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Bets live" value={`${r.live} of 3`} sub={`${money(st.bet)} each`} />
            <Stat label="Per live bet" value={signed(r.perBet)} tone={r.perBet > 0 ? 'win' : 'lose'} sub={r.pay > 0 ? `${r.pay} to 1` : 'no pay'} />
            <Stat label="Pulled back" value={money(r.pulled * st.bet)} tone="tie" sub="returned" />
            <Stat label="Net" value={signed(r.net)} tone={r.net > 0 ? 'win' : r.net < 0 ? 'lose' : 'tie'} />
          </div>
        </ResultPanel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">How it plays</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
            <li>• Put the same bet on all three spots. You get three cards and two community cards, turned one at a time.</li>
            <li>• Before each of the first two community cards is turned, let the next bet ride (R) or pull it back (P). The first bet always stays up.</li>
            <li>• Your best five of your three cards plus the two community cards is paid under the wild rules.</li>
            <li>• Pairs pay only when they are natural, and only queens or better: a pair made with a wild 2, 3, 4 or 5 pays nothing, and neither does a natural pair below queens.</li>
            <li>• Two pair, three of a kind, straight, flush, full house, four of a kind, straight flush and royal flush all pay, natural or made with wilds.</li>
            <li>• The paytable sits on the felt. A hand that does not pay loses each bet still up; pulled bets are returned whole.</li>
          </ul>
        </section>
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">Bankroll</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            You start with {money(BANKROLL_START)} chips. All three bets are taken from the bankroll when the hand is dealt; a pulled bet and any winnings come
            back when the hand is settled. If the bankroll drops below what three minimum bets need, Rebuy adds {money(REBUY_AMOUNT)} chips. The bankroll is kept
            in this browser only.
          </p>
        </section>
      </div>
    </div>
  );
}
