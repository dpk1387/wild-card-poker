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
import { CATEGORY_LABELS } from '../engine/evaluate';
import { handName, wildNotes } from '../engine/naming';
import { BANKROLL_START, REBUY_AMOUNT, useBankroll } from '../bankroll';
import { CardFace } from '../components/CardView';
import {
  BetCircle,
  BetInputCircle,
  chipBad,
  Felt,
  GameHeader,
  groupedPayLines,
  HandBlock,
  HandCards,
  MiniPay,
  ResultPanel,
  signed,
  Slot,
} from '../components/casinoUi';
import { Btn, Stat } from '../components/ui';

const BOARD_CAPTIONS = ['Card 1', 'Card 2'];
const SPOT_LABELS = ['Bet 1', 'Bet 2', '$'];

export default function LetItRideScreen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<LirState | null>(null);
  const [bankroll, setBankroll] = useBankroll();
  const [hands, setHands] = useState(0);
  const [betText, setBetText] = useState(String(CASINO_MIN_BET));

  const { bet, error: betError } = readLirBet(betText, bankroll);
  const canDeal = betError === null && !(st && st.phase !== 'done');
  const dealt = !!st && st.phase !== 'done';

  const start = () => {
    if (!canDeal || dealt) return;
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

  // Keyboard: R rides, P pulls the current bet back, Enter deals. Ignored while typing in a bet circle.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (!st || st.phase === 'done') {
        if (k === 'enter' && canDeal) start();
        return;
      }
      if (k === 'r') apply({ type: 'ride' });
      else if (k === 'p') apply({ type: 'pull' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const done = st?.phase === 'done';
  const r = st?.result;
  // Spot 1 is pulled by the first decision, spot 2 by the second; the $ spot always rides.
  const liveStake = (i: number) => (st && i >= st.pulled ? st.bet : 0);
  const nextSpot = st?.phase === 'first' ? 'Bet 1' : 'Bet 2';

  const status = !st
    ? canDeal
      ? `Type the bet right in a circle; it goes on all three spots. Then press Deal.`
      : 'The bankroll cannot cover three minimum bets. Rebuy to keep playing.'
    : done
      ? r!.pay > 0
        ? `Your hand pays ${r!.pay} to 1 on each of the ${r!.live} bet${r!.live === 1 ? '' : 's'} still up.`
        : `Your hand does not pay. The ${r!.live} bet${r!.live === 1 ? '' : 's'} still up lose${r!.live === 1 ? 's' : ''}.`
      : st!.phase === 'first'
        ? 'Your three cards are out. Card 1 is about to be turned: let Bet 1 ride (R), or pull Bet 1 back (P). The $ bet always rides.'
        : 'Card 1 is out. Card 2 is about to be turned: let Bet 2 ride (R), or pull Bet 2 back (P). The $ bet always rides.';

  const payLines = groupedPayLines(LIR_PAY, CATEGORY_LABELS, {
    1: LIR_PAIR_FLOOR === 12 ? 'Natural pair, queens or better' : 'Natural pair',
  });

  return (
    <div className="space-y-4">
      <GameHeader
        onBack={onBack}
        title="Wild Card Let It Ride"
        sub={
          <>
            Three equal bets (Bet 1, Bet 2 and $), three hole cards and two community cards. Bet {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)} on each spot.
          </>
        }
        bankroll={bankroll}
        canPlay={bankroll >= 3 * CASINO_MIN_BET}
        onRebuy={() => setBankroll((b) => b + REBUY_AMOUNT)}
      />

      <Felt>
        <div className="flex flex-wrap items-start justify-center gap-x-2.5 gap-y-2">
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="flex flex-col items-center gap-1">
              {st && i < st.board.length ? <CardFace card={st.board[i]} size="md" /> : <Slot />}
              <span className="text-[9px] font-semibold uppercase tracking-wider text-emerald-100/45">
                {BOARD_CAPTIONS[i]}
                {st && st.phase !== 'done' && i === st.board.length ? ' — decides ' + nextSpot : ''}
              </span>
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
          <div className="flex flex-wrap items-start justify-center gap-2">
            {SPOT_LABELS.map((label, i) =>
              !dealt ? (
                <BetInputCircle
                  key={label}
                  label={label}
                  value={betText}
                  onChange={setBetText}
                  invalid={chipBad(betText, CASINO_MIN_BET, CASINO_MAX_BET)}
                  hint={`Bet per spot, typed in; the same amount goes on all three spots${label === '$' ? '. The $ bet always rides.' : '.'}`}
                  onEnter={start}
                />
              ) : (
                <BetCircle
                  key={label}
                  label={label}
                  stake={liveStake(i)}
                  result={done && r ? r.bets[i] : undefined}
                />
              ),
            )}
          </div>
          <div className="w-full max-w-sm">
            <MiniPay title="Pays per live bet" lines={payLines} notes={[{ label: 'Wild pair, lower natural pair', value: 'loses' }]} />
          </div>
        </div>
      </Felt>

      {betError && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-2.5 text-[12px] text-rose-200">{betError}</div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-4 py-3">
        <p className="text-xs text-slate-300">{status}</p>
        <div className="flex flex-wrap items-center gap-2">
          {!dealt ? (
            <Btn variant="primary" onClick={start} disabled={!canDeal}>
              <ChevronRight size={16} /> {st ? 'Deal next hand' : 'Deal'}
            </Btn>
          ) : (
            <>
              <Btn variant="primary" onClick={() => apply({ type: 'ride' })} title={`Keep ${nextSpot} up and turn the next card (R)`}>
                Let it ride (R)
              </Btn>
              <Btn variant="subtle" onClick={() => apply({ type: 'pull' })} title={`Take ${nextSpot} back before the card is turned (P)`}>
                Pull {nextSpot} back (P)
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
                    ? 'Bet 1 was pulled back before the first card, so it was returned whole.'
                    : 'Bet 1 and Bet 2 were pulled back, so both were returned whole. The $ bet always rides.'}{' '}
                {r.pay > 0 ? `Each live bet paid ${r.pay} to 1.` : 'The live bets lost.'}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {SPOT_LABELS.map((label, i) => (
              <Stat
                key={label}
                label={label}
                value={i < r.pulled ? 'pulled' : signed(r.bets[i])}
                tone={i < r.pulled ? 'tie' : r.bets[i] > 0 ? 'win' : 'lose'}
                sub={`${money(st.bet)} stake`}
              />
            ))}
            <Stat label="Net" value={signed(r.net)} tone={r.net > 0 ? 'win' : r.net < 0 ? 'lose' : 'tie'} />
          </div>
        </ResultPanel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">How it plays</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
            <li>• Put the same bet on all three spots: Bet 1, Bet 2 and $. Type it in any circle and it goes on all three.</li>
            <li>• You get three cards and two community cards, turned one at a time.</li>
            <li>• Before Card 1 is turned you decide on Bet 1; before Card 2 is turned you decide on Bet 2. Let the bet ride (R) or pull that bet back (P). The $ bet always rides.</li>
            <li>• Your best five of your three cards plus the two community cards is paid under the wild rules.</li>
            <li>• Pairs pay only when they are natural, and only queens or better: a pair made with a wild 2, 3, 4 or 5 pays nothing, and neither does a natural pair below queens.</li>
            <li>• Natural pair queens or better, two pair, three of a kind, straight, flush and full house pay 1 to 1; four of a kind 2 to 1; straight flush 10 to 1; royal flush 20 to 1. All of them pay natural or made with wilds.</li>
            <li>• A hand that does not pay loses each bet still up; pulled bets are returned whole. Enter deals the next hand.</li>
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
