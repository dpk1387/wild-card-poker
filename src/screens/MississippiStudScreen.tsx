import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  act,
  deal,
  MS_PAY,
  readMsBet,
  type MsAction,
  type MsState,
} from '../engine/mississippiStud';
import { CASINO_MAX_BET, CASINO_MIN_BET, money } from '../engine/casino';
import { handName, wildNotes } from '../engine/naming';
import { BANKROLL_START, REBUY_AMOUNT, useBankroll } from '../bankroll';
import { CardFace } from '../components/CardView';
import { BetCircle, BetInput, Felt, GameHeader, HandBlock, HandCards, MiniPay, payLines, ResultPanel, signed, Slot } from '../components/casinoUi';
import { Btn, Stat } from '../components/ui';

const BOARD_CAPTIONS = ['3rd card', '4th card', '5th card'];
const ROUND_NAMES = ['3rd card', '4th card', '5th card'];

export default function MississippiStudScreen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<MsState | null>(null);
  const [bankroll, setBankroll] = useBankroll();
  const [hands, setHands] = useState(0);
  const [anteText, setAnteText] = useState(String(CASINO_MIN_BET));

  const { ante, error: betError } = readMsBet(anteText, bankroll);
  const canDeal = betError === null;

  const start = () => {
    if (!canDeal) return;
    setBankroll((b) => b - ante);
    setSt(deal(Math.random, { ante }));
    setHands((h) => h + 1);
  };

  const apply = (a: MsAction) => {
    if (!st || st.phase === 'done') return;
    if (a.type === 'bet' && st.ante * a.mult > bankroll) return;
    const next = act(st, a);
    if (next === st) return;
    if (a.type === 'bet') setBankroll((b) => b - st.ante * a.mult);
    setSt(next);
    if (next.phase === 'done' && next.result) {
      // Every chip staked comes back with its winnings: wagered + net.
      setBankroll((b) => b + next.result!.wagered + next.result!.net);
    }
  };

  // Keyboard: 1, 2, 3 bet that multiple; F folds. Ignored while typing in the bet field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !st || st.phase === 'done') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === '1' || k === '2' || k === '3') apply({ type: 'bet', mult: Number(k) as 1 | 2 | 3 });
      else if (k === 'f') apply({ type: 'fold' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const done = st?.phase === 'done';
  const r = st?.result;
  const round = st && !done ? (st.phase === 'third' ? 0 : st.phase === 'fourth' ? 1 : 2) : -1;

  const status = !st
    ? canDeal
      ? 'Enter the Ante, then press Deal. You will bet again as each community card is turned.'
      : 'The bankroll is below the 100 table minimum. Rebuy to keep playing.'
    : !done
      ? `Ante posted. The ${ROUND_NAMES[round]} is next: bet 1x, 2x or 3x the Ante, or fold.`
      : r!.folded
        ? 'You folded. Everything staked so far is lost.'
        : r!.pay > 0
          ? `Your hand paid ${r!.pay} to 1 on the Ante and on every raise.`
          : r!.pay === 0
            ? 'A push: the Ante and every raise come back.'
            : 'Your hand did not pay: the Ante and every raise are lost.';

  // Net of one raise in chips, once settled.
  const raiseNet = (raise: number): number | undefined => {
    if (!done || !r) return undefined;
    return r.folded || r.pay < 0 ? -raise : raise * r.pay;
  };

  return (
    <div className="space-y-4">
      <GameHeader
        onBack={onBack}
        title="Wild Card Mississippi Stud"
        sub={
          <>
            One Ante and three betting rounds as the community cards are turned. Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}.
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
            <span className="pb-1 text-[11px] text-slate-500">
              Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}. Each of the three raises is 1x, 2x or 3x the Ante.
            </span>
          </div>
          {betError && <p className="mt-2 text-[11px] text-rose-300">{betError}</p>}
        </div>
      )}

      <Felt>
        <div className="flex flex-wrap items-start justify-center gap-x-2.5 gap-y-2">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex flex-col items-center gap-1">
              {st && i < st.board.length ? <CardFace card={st.board[i]} size="md" /> : <Slot />}
              <span className="text-[9px] font-semibold uppercase tracking-wider text-emerald-100/45">{BOARD_CAPTIONS[i]}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div className="flex gap-1.5">
            {st ? st.hole.map((c, i) => <CardFace key={i} card={c} size="md" />) : (
              <>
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
                <span className="text-[10px] text-emerald-100/50">best five of your two cards and the three community cards</span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-1 grid w-full max-w-xl grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3">
          <div className="justify-self-center">
            <BetCircle label="Ante" stake={st?.ante ?? 0} result={done && r ? r.ante * r.pay : undefined} />
          </div>
          <div className="row-span-4 self-center">
            <MiniPay title="Pays per unit wagered" lines={payLines(MS_PAY)} notes={[{ label: 'High card or any pair', value: 'loses' }]} />
          </div>
          {[0, 1, 2].map((i) => {
            const raise = r?.raises[i] ?? 0;
            const live = st && st.bets[i] !== undefined ? st.bets[i] * st.ante : 0;
            return (
              <div key={i} className="justify-self-center">
                <BetCircle label={ROUND_NAMES[i]} stake={done ? raise : live} result={done && raise > 0 ? raiseNet(raise) : undefined} />
              </div>
            );
          })}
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
              {([1, 2, 3] as const).map((m) => {
                const stake = st.ante * m;
                return (
                  <Btn
                    key={m}
                    variant={m === 1 ? 'primary' : 'subtle'}
                    disabled={stake > bankroll}
                    onClick={() => apply({ type: 'bet', mult: m })}
                    title={stake > bankroll ? 'Not enough bankroll for this bet' : `Bet ${m}x the Ante (${m})`}
                  >
                    Bet {m}x ({money(stake)}) ({m})
                  </Btn>
                );
              })}
              <Btn variant="danger" onClick={() => apply({ type: 'fold' })} title="Give up the Ante and every raise made so far (F)">
                Fold (F)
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
                Ante {money(st.ante)}
                {r.raises.length > 0
                  ? `, then ${r.raises.map((x, i) => `${ROUND_NAMES[i]} ${money(x)}`).join(', ')}`
                  : ', folded before raising a single round'}.
                {r.folded ? ' Folded: all of it is lost.' : r.pay > 0 ? ` Paid ${r.pay} to 1.` : r.pay === 0 ? ' Pushed.' : ' No pay.'}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Ante" value={signed(r.folded || r.pay < 0 ? -r.ante : r.ante * r.pay)} tone={r.folded || r.pay < 0 ? 'lose' : r.pay > 0 ? 'win' : 'tie'} />
            {[0, 1, 2].map((i) => (
              <Stat
                key={i}
                label={ROUND_NAMES[i]}
                value={i < r.raises.length ? signed(r.folded || r.pay < 0 ? -r.raises[i] : r.raises[i] * r.pay) : '—'}
                tone={i < r.raises.length ? (r.folded || r.pay < 0 ? 'lose' : r.pay > 0 ? 'win' : 'tie') : 'default'}
                sub={i < r.raises.length ? `${money(r.raises[i])} bet` : 'not bet'}
              />
            ))}
          </div>
        </ResultPanel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">How it plays</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
            <li>• Post an Ante and get two hole cards. Three community cards are turned one at a time.</li>
            <li>• Before each community card is turned, fold (F) or bet 1x (1), 2x (2) or 3x (3) the Ante. The Ante and every raise are paid together on your final five cards.</li>
            <li>• Your hand is your two hole cards plus the three community cards, played under the rulebook&rsquo;s standing wild rules.</li>
            <li>• Two pair, three of a kind, straight, flush and full house pay 1 to 1; four of a kind 2 to 1; straight flush 10 to 1; royal flush 25 to 1.</li>
            <li>• With this wild deck a pair is the commonest made hand, so a high card or any pair &mdash; natural or wild &mdash; pays nothing and loses instead.</li>
            <li>• Folding gives up the Ante and every raise made so far.</li>
          </ul>
        </section>
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">Bankroll</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            You start with {money(BANKROLL_START)} chips. The Ante is taken at the deal and each raise when you press it; everything staked comes back with its
            winnings when the hand is settled. If the bankroll drops below the {money(CASINO_MIN_BET)} table minimum, Rebuy adds {money(REBUY_AMOUNT)} chips. The
            bankroll is kept in this browser only.
          </p>
        </section>
      </div>
    </div>
  );
}
