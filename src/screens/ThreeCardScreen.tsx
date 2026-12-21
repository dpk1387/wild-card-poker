import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  act,
  deal,
  readThreeCardBet,
  sixCardHand,
  TCP_PAIR_PLUS_NATURAL,
  TCP_PAIR_PLUS_PAY,
  TCP_SIX_PAY,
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
import { handName, wildNoteText } from '../engine/naming';
import { BANKROLL_START, REBUY_AMOUNT, useBankroll } from '../bankroll';
import { CardFace } from '../components/CardView';
import {
  BetCircle,
  BetInputCircle,
  CardBack,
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
  SmallHandCards,
  Slot,
} from '../components/casinoUi';
import { Btn, cx, Stat } from '../components/ui';

const LABELS = SMALL_LABELS[3];
const notesOf = (h: SmallHand) => smallWildNotes(h).map((n) => n.text);
const viewNotes = (v: { final: number[]; printed: number[]; wildFlags: boolean[] }) =>
  v.wildFlags.flatMap((w, k) => (w ? [wildNoteText(v.printed[k], v.final[k])] : []));

export default function ThreeCardScreen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<ThreeCardState | null>(null);
  const [bankroll, setBankroll] = useBankroll();
  const [hands, setHands] = useState(0);
  const [anteText, setAnteText] = useState(String(CASINO_MIN_BET));
  const [ppText, setPpText] = useState('');
  const [sixText, setSixText] = useState('');

  const { ante, pairPlus, sixCard, error: betError } = readThreeCardBet(anteText, ppText, sixText, bankroll);
  const canDeal = betError === null;
  const dealt = !!st && st.phase !== 'done';
  const done = st?.phase === 'done';
  const r = st?.result;

  const start = () => {
    if (!canDeal || dealt) return;
    setBankroll((b) => b - (ante + pairPlus + sixCard));
    setSt(deal(Math.random, { ante, pairPlus, sixCard }));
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
      const back = next.ante + next.pairPlus + next.sixCard + next.play + next.result.net;
      setBankroll((b) => b + back);
    }
  };

  // Keyboard: P plays, F folds, Enter deals a new hand. Ignored while typing in a bet circle.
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
      if (k === 'p') apply({ type: 'play' });
      else if (k === 'f') apply({ type: 'fold' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const sixHand = st && done ? sixCardHand(st.player, st.dealer) : null;
  const status = !st
    ? canDeal
      ? 'Type the Ante and, if you want them, the side bets right in their circles, then press Deal.'
      : 'The bankroll cannot cover the smallest bet. Rebuy to keep playing.'
    : done
      ? r!.folded
        ? 'You folded. The Ante is gone; the side bets were paid on the cards alone.'
        : !r!.dealerQualified
          ? `The dealer does not qualify (${smallHandName(r!.dealerHand)}). The Ante pays even money and the Play bet pushes.`
          : r!.outcome === 'player'
            ? 'You win. The dealer qualified, so the Ante and Play both pay even money.'
            : r!.outcome === 'dealer'
              ? 'The dealer wins. The dealer qualified, so the Ante and Play both lose.'
              : 'A chop. The Ante and Play push.'
      : 'Your three cards are out. Play 1x the Ante (P), or fold (F) and give up the Ante. The side bets stay up either way.';

  return (
    <div className="space-y-4">
      <GameHeader
        onBack={onBack}
        title="Wild Card Three Card Poker"
        sub={
          <>
            Ante with optional Pair Plus and 6 Card Bonus side bets. Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}; side bets up to {money(CASINO_SIDE_MAX)} each.
          </>
        }
        bankroll={bankroll}
        canPlay={bankroll >= CASINO_MIN_BET}
        onRebuy={() => setBankroll((b) => b + REBUY_AMOUNT)}
      />

      <Felt>
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex gap-1.5">
            {st && st.ante > 0 ? (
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
            {done && r && st!.ante > 0 ? (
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
            {st && st.ante > 0 ? st.player.map((c, i) => <CardFace key={i} card={c} size="md" />) : (
              <>
                <Slot />
                <Slot />
                <Slot />
              </>
            )}
          </div>
          <div className="text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">You</div>
            {st && st.ante > 0 && (
              <div className="mt-0.5 text-[10px] text-emerald-100/50">Pair Plus is paid on these three cards alone; the 6 Card Bonus adds the dealer’s three</div>
            )}
          </div>
        </div>

        {/* Side-bet row: Pair Plus and, to its right, the 6 Card Bonus, each beside its paytable. */}
        <div className="flex w-full flex-wrap items-start justify-center gap-x-4 gap-y-3">
          {!dealt ? (
            <>
              <BetInputCircle
                label="Pair Plus"
                value={ppText}
                onChange={setPpText}
                placeholder="Off"
                invalid={chipBad(ppText, CASINO_MIN_BET, CASINO_SIDE_MAX, true)}
                hint="Optional Pair Plus bet, typed in; leave empty for off"
              />
              <div className="self-center">
                <MiniPay
                  title="Pair Plus pays"
                  lines={[{ label: 'Natural pair', value: `${TCP_PAIR_PLUS_NATURAL} to 1` }, ...payLines(TCP_PAIR_PLUS_PAY, LABELS)]}
                  notes={[{ label: 'Wild pair, straight', value: 'loses' }]}
                />
              </div>
              <BetInputCircle
                label="6 Card Bonus"
                value={sixText}
                onChange={setSixText}
                placeholder="Off"
                invalid={chipBad(sixText, CASINO_MIN_BET, CASINO_SIDE_MAX, true)}
                hint="Optional 6 Card Bonus bet, typed in; leave empty for off"
              />
              <div className="self-center">
                <MiniPay
                  title="6 Card Bonus pays"
                  lines={groupedPayLines(TCP_SIX_PAY)}
                  notes={[{ label: 'Two pair, pair, high card', value: 'loses' }]}
                />
              </div>
            </>
          ) : (
            <>
              <BetCircle label="Pair Plus" stake={st!.pairPlus} result={done && r ? r.pairPlus : undefined} />
              <div className="self-center">
                <MiniPay
                  title="Pair Plus pays"
                  lines={[{ label: 'Natural pair', value: `${TCP_PAIR_PLUS_NATURAL} to 1` }, ...payLines(TCP_PAIR_PLUS_PAY, LABELS)]}
                  notes={[{ label: 'Wild pair, straight', value: 'loses' }]}
                />
              </div>
              <BetCircle label="6 Card Bonus" stake={st!.sixCard} result={done && r ? r.sixCard : undefined} />
              <div className="self-center">
                <MiniPay
                  title="6 Card Bonus pays"
                  lines={groupedPayLines(TCP_SIX_PAY)}
                  notes={[{ label: 'Two pair, pair, high card', value: 'loses' }]}
                />
              </div>
            </>
          )}
        </div>

        {/* Ante, with the Play bet directly under it. */}
        <div className="flex flex-col items-center justify-center gap-3">
          {!dealt ? (
            <BetInputCircle
              label="Ante"
              value={anteText}
              onChange={setAnteText}
              invalid={chipBad(anteText, CASINO_MIN_BET, CASINO_MAX_BET, true)}
              hint="Ante, typed in; leave empty to play the side bets alone"
              onEnter={start}
            />
          ) : (
            <BetCircle label="Ante" stake={st!.ante} result={done && r ? r.ante : undefined} />
          )}
          <BetCircle label="Play" stake={st?.play ?? 0} result={done && r ? (r.folded ? undefined : r.play) : undefined} sub={!st ? '1x the Ante' : undefined} />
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
              <Btn
                variant="primary"
                disabled={st!.ante > bankroll}
                onClick={() => apply({ type: 'play' })}
                title={st!.ante > bankroll ? 'Not enough bankroll for this Play bet' : 'Match the Ante with a Play bet of 1x (P)'}
              >
                Play 1x ({money(st!.ante)}) (P)
              </Btn>
              <Btn variant="danger" onClick={() => apply({ type: 'fold' })} title="Give up the Ante; the side bets, if any, still stand (F)">
                Fold (F)
              </Btn>
            </>
          )}
        </div>
      </div>

      {done && r && st && (
        <ResultPanel net={r.net} subtitle={`Hand ${hands} this session.`}>
          {st.ante > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <HandBlock title="Your hand" name={smallHandName(r.playerHand)} cards={<SmallHandCards hand={r.playerHand} />} notes={notesOf(r.playerHand)} />
              <HandBlock
                title="Dealer’s hand"
                name={`${smallHandName(r.dealerHand)} — ${r.dealerQualified ? 'qualifies' : 'does not qualify'}`}
                cards={<SmallHandCards hand={r.dealerHand} />}
                notes={notesOf(r.dealerHand)}
              />
            </div>
          )}
          {sixHand && st.sixCard > 0 && (
            <HandBlock
              title={`6 Card Bonus — ${r.sixCardPay > 0 ? `${r.sixCardPay} to 1` : 'no pay'}`}
              name={handName(sixHand)}
              cards={<HandCards view={sixHand} size="xs" />}
              notes={viewNotes(sixHand)}
            />
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Ante" value={st.ante === 0 ? 'off' : signed(r.ante)} tone={r.ante > 0 ? 'win' : r.ante < 0 ? 'lose' : 'tie'} />
            <Stat label="Play" value={r.folded || st.ante === 0 ? '—' : signed(r.play)} tone={r.play > 0 ? 'win' : r.play < 0 ? 'lose' : 'tie'} sub={r.folded ? 'not bet' : undefined} />
            <Stat
              label="Pair Plus"
              value={st.pairPlus === 0 ? 'off' : signed(r.pairPlus)}
              tone={r.pairPlus > 0 ? 'win' : r.pairPlus < 0 ? 'lose' : 'tie'}
              sub={r.pairPlusPay > 0 ? `${r.pairPlusPay} to 1` : st.pairPlus > 0 ? 'no pay' : undefined}
            />
            <Stat
              label="6 Card Bonus"
              value={st.sixCard === 0 ? 'off' : signed(r.sixCard)}
              tone={r.sixCard > 0 ? 'win' : r.sixCard < 0 ? 'lose' : 'tie'}
              sub={r.sixCardPay > 0 ? `${r.sixCardPay} to 1` : st.sixCard > 0 ? 'no pay' : undefined}
            />
          </div>
        </ResultPanel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">How it plays</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
            <li>• Type each bet right in its circle on the felt. Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}; Pair Plus and 6 Card Bonus {money(CASINO_MIN_BET)}&ndash;{money(CASINO_SIDE_MAX)} each, left empty for off. The side bets may be played without an Ante.</li>
            <li>• You and the dealer each get three cards. Play (P) puts up 1x the Ante; fold (F) gives up the Ante. Enter deals the next hand.</li>
            <li>• Pair Plus needs a natural pair: a pair made with a wild pays nothing. Natural pair 1 to 1; flush 2 to 1; three of a kind 2 to 1; straight flush 4 to 1. Straights do not pay.</li>
            <li>• The 6 Card Bonus pays on the best five of your three cards and the dealer’s three: three of a kind 3 to 1; straight or full house 2 to 1; flush 4 to 1; four of a kind 10 to 1; straight flush 50 to 1; royal flush 100 to 1. Two pair, a pair or high card does not pay.</li>
            <li>• The dealer qualifies with a natural pair or better: a natural or wild pair, a flush (natural or made with wilds), a straight, three of a kind or a straight flush all qualify.</li>
            <li>• If the dealer does not qualify, the Ante pays even money and the Play bet pushes. If the dealer qualifies, the better hand wins both bets even money and a tie pushes.</li>
            <li>• Both side bets are paid on the cards alone, whether you win, lose or fold.</li>
          </ul>
        </section>
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">Bankroll</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            You start with {money(BANKROLL_START)} chips. The Ante and both side bets are taken from the bankroll when the hand is dealt, and Play is taken when you
            press it. If the bankroll drops below the {money(CASINO_MIN_BET)} table minimum, Rebuy adds {money(REBUY_AMOUNT)} chips. The bankroll is kept in
            this browser only.
          </p>
        </section>
      </div>
    </div>
  );
}
