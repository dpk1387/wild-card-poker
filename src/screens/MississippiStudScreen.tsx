import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  act,
  deal,
  MS_PAY,
  MS_THREE_PAY,
  readMsBet,
  type MsAction,
  type MsState,
} from '../engine/mississippiStud';
import { CASINO_MAX_BET, CASINO_MIN_BET, CASINO_SIDE_MAX, money, SMALL_LABELS } from '../engine/casino';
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
  payLines,
  ResultPanel,
  signed,
  Slot,
  SmallHandCards,
} from '../components/casinoUi';
import { Btn, Stat } from '../components/ui';

const STREETS = ['3rd street', '4th street', '5th street'];
const LABELS3 = SMALL_LABELS[3];

export default function MississippiStudScreen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<MsState | null>(null);
  const [bankroll, setBankroll] = useBankroll();
  const [hands, setHands] = useState(0);
  const [anteText, setAnteText] = useState(String(CASINO_MIN_BET));
  const [bonusText, setBonusText] = useState('');
  const [streetText, setStreetText] = useState('');

  const { ante, bonus, error: betError } = readMsBet(anteText, bonusText, bankroll);
  const dealt = !!st && st.phase !== 'done';
  const canDeal = betError === null && !dealt;

  const start = () => {
    if (!canDeal || dealt) return;
    setBankroll((b) => b - (ante + bonus));
    setSt(deal(Math.random, { ante, bonus }));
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
      // Every chip staked comes back with its winnings: wagered + main net + the 3 Card Bonus stake + its net.
      const r = next.result;
      setBankroll((b) => b + r.wagered + r.net + r.bonus + r.bonusNet);
    }
  };

  // Keyboard: 1, 2, 3 bet that multiple; F folds; Enter deals. Ignored while typing in a bet circle.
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
      if (k === '1' || k === '2' || k === '3') apply({ type: 'bet', mult: Number(k) as 1 | 2 | 3 });
      else if (k === 'f') apply({ type: 'fold' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const done = st?.phase === 'done';
  const r = st?.result;
  const streetIdx = st && !done ? (st.phase === 'third' ? 0 : st.phase === 'fourth' ? 1 : 2) : -1;
  // Each new street starts with an empty bet circle.
  const phaseKey = st?.phase ?? 'none';
  useEffect(() => setStreetText(''), [phaseKey]);

  // A typed street bet must be exactly 1x, 2x or 3x the Ante and covered by the bankroll.
  const streetMult = ((): 0 | 1 | 2 | 3 => {
    const n = Number(streetText);
    if (!st || done || streetText.trim() === '' || !Number.isInteger(n)) return 0;
    const m = n / st.ante;
    return m === 1 || m === 2 || m === 3 ? (m as 1 | 2 | 3) : 0;
  })();
  const streetAffordable = !!st && streetMult > 0 && st.ante * streetMult <= bankroll;
  const totalNet = r ? r.net + r.bonusNet : 0;

  const status = !st
    ? canDeal
      ? 'Type the Ante and, if you want it, the 3 Card Bonus right in their circles, then press Deal.'
      : 'The bankroll cannot cover the smallest bet. Rebuy to keep playing.'
    : done
      ? r!.folded
        ? `You folded. Everything staked is lost${r!.bonusNet < 0 ? ', including the 3 Card Bonus unless it had already been paid on 3rd street' : ''}.`
        : r!.pay > 0
          ? `Your hand paid ${r!.pay} to 1 on the Ante and on every raise.`
          : r!.pay === 0
            ? 'A push: the Ante and every raise come back.'
            : 'Your hand did not pay: the Ante and every raise are lost.'
      : `The ${STREETS[streetIdx]} card is next: bet 1x, 2x or 3x the Ante, or fold.`;

  // Net of one raise in chips, once settled.
  const raiseNet = (raise: number): number | undefined => {
    if (!done || !r) return undefined;
    return r.folded || r.pay < 0 ? -raise : raise * r.pay;
  };

  const circle = (i: number) => {
    const raise = r?.raises[i] ?? 0;
    const live = st && !done && st.bets[i] !== undefined ? st.bets[i] * st.ante : 0;
    if (i === streetIdx && st && !done) {
      return (
        <BetInputCircle
          key={i}
          label={STREETS[i]}
          value={streetText}
          onChange={setStreetText}
          placeholder={String(st.ante)}
          invalid={streetText.trim() !== '' && !(streetMult > 0 && streetAffordable)}
          hint={`Type 1x, 2x or 3x the Ante (${money(st.ante)}, ${money(st.ante * 2)} or ${money(st.ante * 3)})`}
          sub={st.ante * 3 <= bankroll ? '1x to 3x the Ante' : '1x or 2x the Ante'}
          onEnter={() => { if (streetMult !== 0 && streetAffordable) apply({ type: 'bet', mult: streetMult }); }}
        />
      );
    }
    return (
      <BetCircle
        key={i}
        label={STREETS[i]}
        stake={done ? raise : live}
        result={done && raise > 0 ? raiseNet(raise) : undefined}
        sub={!done && live === 0 ? (i === streetIdx ? 'next' : undefined) : undefined}
      />
    );
  };

  return (
    <div className="space-y-4">
      <GameHeader
        onBack={onBack}
        title="Wild Card Mississippi Stud"
        sub={
          <>
            One Ante, an optional 3 Card Bonus and three betting streets. Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}; 3 Card Bonus up to {money(CASINO_SIDE_MAX)}.
          </>
        }
        bankroll={bankroll}
        canPlay={bankroll >= CASINO_MIN_BET}
        onRebuy={() => setBankroll((b) => b + REBUY_AMOUNT)}
      />

      <Felt>
        <div className="flex flex-wrap items-start justify-center gap-x-2.5 gap-y-2">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex flex-col items-center gap-1">
              {st && i < st.board.length ? <CardFace card={st.board[i]} size="md" /> : <Slot />}
              <span className="text-[9px] font-semibold uppercase tracking-wider text-emerald-100/45">{STREETS[i]}</span>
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

        {/* Top row: Ante and, to its right, the 3 Card Bonus, each beside its paytable. */}
        <div className="flex w-full flex-wrap items-start justify-center gap-x-4 gap-y-3">
          {!dealt ? (
            <>
              <BetInputCircle
                label="Ante"
                value={anteText}
                onChange={setAnteText}
                invalid={chipBad(anteText, CASINO_MIN_BET, CASINO_MAX_BET)}
                hint="Ante, typed in"
                onEnter={start}
              />
              <div className="self-center">
                <MiniPay title="Pays per unit wagered" lines={payLines(MS_PAY)} notes={[{ label: 'High card or any pair', value: 'loses' }]} />
              </div>
              <BetInputCircle
                label="3 Card Bonus"
                value={bonusText}
                onChange={setBonusText}
                placeholder="Off"
                invalid={chipBad(bonusText, CASINO_MIN_BET, CASINO_SIDE_MAX, true)}
                hint="Optional 3 Card Bonus bet, typed in; leave empty for off"
              />
              <div className="self-center">
                <MiniPay
                  title="3 Card Bonus pays"
                  lines={groupedPayLines(MS_THREE_PAY, LABELS3, { 1: 'Natural pair' })}
                  notes={[{ label: 'Wild pair, high card', value: 'loses' }]}
                />
              </div>
            </>
          ) : (
            <>
              <BetCircle label="Ante" stake={st!.ante} result={done && r ? r.ante * r.pay : undefined} />
              <div className="self-center">
                <MiniPay title="Pays per unit wagered" lines={payLines(MS_PAY)} notes={[{ label: 'High card or any pair', value: 'loses' }]} />
              </div>
              <BetCircle
                label="3 Card Bonus"
                stake={st!.bonus}
                result={done && r ? r.bonusNet : st!.bonusSettled ? st!.bonusSettled.net : undefined}
                sub={!done && !st!.bonusSettled && st!.bonus > 0 ? 'decided on 3rd street' : undefined}
              />
              <div className="self-center">
                <MiniPay
                  title="3 Card Bonus pays"
                  lines={groupedPayLines(MS_THREE_PAY, LABELS3, { 1: 'Natural pair' })}
                  notes={[{ label: 'Wild pair, high card', value: 'loses' }]}
                />
              </div>
            </>
          )}
        </div>

        {/* The three streets in one horizontal line beneath the Ante and 3 Card Bonus. */}
        <div className="flex w-full flex-col items-center gap-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">Betting streets</div>
          <div className="flex items-start justify-center gap-2">
            {[0, 1, 2].map(circle)}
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
              {([1, 2, 3] as const).map((m) => {
                const stake = st!.ante * m;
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
        <ResultPanel net={totalNet} subtitle={`Hand ${hands} this session.`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <HandBlock title="Your hand" name={handName(r.hand)} cards={<HandCards view={r.hand} />} notes={wildNotes(r.hand).map((n) => n.text)} />
            <div className="text-[11px] leading-relaxed text-slate-400">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Bets</div>
              <p className="mt-1">
                Ante {money(st.ante)}
                {r.raises.length > 0
                  ? `, then ${r.raises.map((x, i) => `${STREETS[i]} ${money(x)}`).join(', ')}`
                  : ', folded before raising a single street'}.
                {r.folded ? ' Folded: all of it is lost.' : r.pay > 0 ? ` Paid ${r.pay} to 1.` : r.pay === 0 ? ' Pushed.' : ' No pay.'}
              </p>
              {st.bonus > 0 && (
                <p className="mt-1">
                  3 Card Bonus {money(st.bonus)}:{' '}
                  {r.bonusHand
                    ? r.bonusPay > 0
                      ? `paid ${r.bonusPay} to 1.`
                      : 'no pay.'
                    : 'forfeited, folded before the 3rd street card.'}
                </p>
              )}
            </div>
          </div>
          {r.bonusHand && (
            <HandBlock
              title={`3 Card Bonus — ${r.bonusPay > 0 ? `${r.bonusPay} to 1` : 'no pay'}`}
              name={LABELS3[r.bonusHand.cat] ?? 'Hand'}
              cards={<SmallHandCards hand={r.bonusHand} size="xs" />}
            />
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <Stat label="Ante" value={signed(r.folded || r.pay < 0 ? -r.ante : r.ante * r.pay)} tone={r.folded || r.pay < 0 ? 'lose' : r.pay > 0 ? 'win' : 'tie'} />
            {[0, 1, 2].map((i) => (
              <Stat
                key={i}
                label={STREETS[i]}
                value={i < r.raises.length ? signed(r.folded || r.pay < 0 ? -r.raises[i] : r.raises[i] * r.pay) : '—'}
                tone={i < r.raises.length ? (r.folded || r.pay < 0 ? 'lose' : r.pay > 0 ? 'win' : 'tie') : 'default'}
                sub={i < r.raises.length ? `${money(r.raises[i])} bet` : 'not bet'}
              />
            ))}
            <Stat
              label="3 Card Bonus"
              value={st.bonus === 0 ? 'off' : signed(r.bonusNet)}
              tone={r.bonusNet > 0 ? 'win' : r.bonusNet < 0 ? 'lose' : 'tie'}
              sub={r.bonusPay > 0 ? `${r.bonusPay} to 1` : st.bonus > 0 ? 'no pay' : undefined}
            />
          </div>
        </ResultPanel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">How it plays</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
            <li>• Type the Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)} and, if you want it, the 3 Card Bonus {money(CASINO_MIN_BET)}&ndash;{money(CASINO_SIDE_MAX)} right in their circles; leave the bonus empty for off. Enter deals.</li>
            <li>• You get two hole cards. Three community cards are turned one at a time: the 3rd street, 4th street and 5th street.</li>
            <li>• Before each street card is turned, type 1x, 2x or 3x the Ante in that street&rsquo;s circle and press Enter, use the buttons or the keys 1, 2 and 3, or fold (F). The Ante and every raise are paid together on your final five cards.</li>
            <li>• Your hand is your two hole cards plus the three community cards, played under the rulebook&rsquo;s standing wild rules.</li>
            <li>• Two pair, three of a kind, straight, flush and full house pay 1 to 1; four of a kind 2 to 1; straight flush 10 to 1; royal flush 25 to 1. With this wild deck a high card or any pair pays nothing and loses instead.</li>
            <li>• The 3 Card Bonus is paid on your two hole cards plus the 3rd street card: natural pair, straight or flush 1 to 1; three of a kind 3 to 1; straight flush 8 to 1. A wild pair or high card does not pay. It settles on 3rd street; folding before that card is turned forfeits it, and a later fold does not take back a paid bonus.</li>
          </ul>
        </section>
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">Bankroll</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            You start with {money(BANKROLL_START)} chips. The Ante and 3 Card Bonus are taken at the deal and each raise when you press it; everything staked
            comes back with its winnings when the hand is settled. If the bankroll drops below the {money(CASINO_MIN_BET)} table minimum, Rebuy adds{' '}
            {money(REBUY_AMOUNT)} chips. The bankroll is kept in this browser only.
          </p>
        </section>
      </div>
    </div>
  );
}
