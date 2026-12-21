import { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  act,
  C4_ACES_UP_PAY,
  c4PlayRange,
  C4_SUPER_PAY,
  deal,
  readCrazy4Bet,
  type Crazy4Action,
  type Crazy4State,
} from '../engine/crazy4';
import { best4of5, CASINO_MAX_BET, CASINO_MIN_BET, CASINO_SIDE_MAX, money, SMALL_LABELS, smallHandName, smallWildNotes, type SmallHand } from '../engine/casino';
import { CATEGORY_LABELS } from '../engine/evaluate';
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
  MiniPay,
  ResultPanel,
  signed,
  SmallHandCards,
  Slot,
} from '../components/casinoUi';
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
  const [anteText, setAnteText] = useState(String(CASINO_MIN_BET));
  const [sideText, setSideText] = useState('');
  const [playText, setPlayText] = useState('');

  const { ante, side, error: betError } = readCrazy4Bet(anteText, sideText, bankroll);
  const dealt = !!st && st.phase !== 'done';
  const canDeal = betError === null && !dealt;

  const start = () => {
    if (!canDeal || dealt) return;
    setBankroll((b) => b - (2 * ante + side));
    setSt(deal(Math.random, { ante, side }));
    setPlayText(String(ante));
    setHands((h) => h + 1);
  };

  const apply = (a: Crazy4Action) => {
    if (!st || st.phase === 'done') return;
    if (a.type === 'play' && a.amount > bankroll) return;
    const next = act(st, a);
    if (next === st) return;
    if (a.type === 'play') setBankroll((b) => b - a.amount);
    setSt(next);
    if (next.phase === 'done' && next.result) {
      // Ante, Super Bonus, Aces Up and any Play come back with their winnings: stakes + net.
      setBankroll((b) => b + 2 * next.ante + next.side + next.play + next.result!.net);
    }
  };

  const done = st?.phase === 'done';
  const r = st?.result;
  const range = st && !done ? c4PlayRange(st.player, st.ante) : null;
  const canPlay3x = !!range && range.max === 3 * st!.ante;
  const typedPlay = playText.trim() === '' ? NaN : Number(playText);
  const playValid = !!range && Number.isInteger(typedPlay) && typedPlay >= range.min && typedPlay <= range.max;
  const playAmount = playValid ? typedPlay : (range?.min ?? 0);

  // Keyboard: P plays the max (3x with a pair of aces or better, else 1x), 1/2/3 play that multiple, F folds, Enter deals. Ignored while typing in a bet circle.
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
      const rng = c4PlayRange(st.player, st.ante);
      if (k === 'p') apply({ type: 'play', amount: rng.max });
      else if (k === '1' || k === '2' || k === '3') {
        const amount = st.ante * Number(k);
        if (amount >= rng.min && amount <= rng.max) apply({ type: 'play', amount });
      } else if (k === 'f') apply({ type: 'fold' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Your best four of the five while you decide.
  const live = useMemo(() => (st && !done ? best4of5(st.player) : null), [st, done]);
  const liveEligible = useMemo(() => (st && !done ? c4PlayRange(st.player, st.ante).max > st.ante : false), [st, done]);

  const status = !st
    ? canDeal
      ? 'Type the Ante and, if you want it, the Aces Up side bet right in their circles, then press Deal.'
      : 'The bankroll cannot cover the smallest Ante and Super Bonus. Rebuy to keep playing.'
    : done
      ? r!.folded
        ? 'You folded. The Ante and the Super Bonus are lost.'
        : !r!.dealerQualified
          ? `The dealer does not qualify (${smallHandName(r!.dealerHand)}; a king high or better is needed). The Ante pushes and the Play bet wins even money.`
          : r!.outcome === 'player'
            ? 'You win. The dealer qualified, so the Ante and Play both pay even money.'
            : r!.outcome === 'dealer'
              ? 'The dealer wins. The dealer qualified, so the Ante and Play both lose.'
              : 'A chop. The Ante and Play push.'
      : liveEligible
        ? `Your best four are ${smallHandName(live!.hand)}: play any amount from ${money(st!.ante)} to ${money(3 * st!.ante)} — type it in the Play circle, or press 1, 2, 3 for 1x, 2x, 3x, P for the max — or fold.`
        : `Your best four are ${smallHandName(live!.hand)}: Play is exactly 1x the Ante (${money(st!.ante)}) — press Enter in the Play circle, 1 or P — or fold. Only a pair of aces or better lets you play 3x.`;

  return (
    <div className="space-y-4">
      <GameHeader
        onBack={onBack}
        title="Wild Card Crazy 4 Poker"
        sub={
          <>
            Equal Ante and Super Bonus bets, five cards each, best four count, and an optional Aces Up side bet. Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)}; Aces Up up to {money(CASINO_SIDE_MAX)}.
          </>
        }
        bankroll={bankroll}
        canPlay={bankroll >= 2 * CASINO_MIN_BET}
        onRebuy={() => setBankroll((b) => b + REBUY_AMOUNT)}
      />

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

        {/* Ante and Super Bonus on top, Play directly below them; Aces Up beside them. */}
        <div className="flex w-full flex-wrap items-start justify-center gap-x-6 gap-y-3">
          <div className="flex flex-col items-center gap-2">
            <div className="flex items-start justify-center gap-3">
              {!dealt ? (
                <BetInputCircle
                  label="Ante"
                  value={anteText}
                  onChange={setAnteText}
                  invalid={chipBad(anteText, CASINO_MIN_BET, CASINO_MAX_BET)}
                  hint="Ante, typed in; the Super Bonus matches it"
                  onEnter={start}
                />
              ) : (
                <BetCircle label="Ante" stake={st!.ante} result={done && r ? r.ante : undefined} />
              )}
              <BetCircle
                label="Super Bonus"
                stake={st?.ante ?? 0}
                result={done && r ? r.superBonus : undefined}
                sub={!st ? 'matches the Ante' : undefined}
              />
            </div>
            {dealt ? (
              <BetInputCircle
                label="Play"
                value={playText}
                onChange={setPlayText}
                placeholder={String(st!.ante)}
                invalid={playText !== '' && !playValid}
                hint={`Play from ${money(range!.min)} to ${money(range!.max)}`}
                sub={liveEligible ? '1x to 3x the Ante' : '1x the Ante'}
                onEnter={() => playValid && apply({ type: 'play', amount: playAmount })}
              />
            ) : (
              <BetCircle label="Play" stake={done && r ? r.play : 0} result={done && r ? (r.folded ? undefined : r.play) : undefined} sub={!st ? 'typed in after the deal' : undefined} />
            )}
          </div>

          <div className="flex flex-col items-center gap-2">
            {!dealt ? (
              <BetInputCircle
                label="Aces Up"
                value={sideText}
                onChange={setSideText}
                placeholder="Off"
                invalid={chipBad(sideText, CASINO_MIN_BET, CASINO_SIDE_MAX, true)}
                hint="Optional Aces Up side bet, typed in; leave empty for off"
              />
            ) : (
              <BetCircle label="Aces Up" stake={st!.side} result={done && r ? r.side : undefined} />
            )}
            <MiniPay
              title="Aces Up pays"
              lines={groupedPayLines(C4_ACES_UP_PAY, CATEGORY_LABELS, { 1: 'Natural pair of aces' })}
              notes={[{ label: 'Wild pair, lower pair, high card', value: 'loses' }]}
            />
          </div>
        </div>

        <div className="w-full max-w-xs">
          <MiniPay title="Super Bonus pays (your best four)" lines={groupedPayLines(C4_SUPER_PAY, LABELS)} notes={[{ label: 'Any other hand', value: 'no pay' }]} />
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
                disabled={!playValid || playAmount > bankroll}
                onClick={() => apply({ type: 'play', amount: playAmount })}
                title={
                  !playValid
                    ? `Type a whole Play amount from ${money(range!.min)} to ${money(range!.max)}`
                    : playAmount > bankroll
                      ? 'Not enough bankroll for this Play bet'
                      : `Play ${money(playAmount)} (Enter in the Play circle)`
                }
              >
                Play {playValid ? money(playAmount) : '—'} (Enter)
              </Btn>
              <Btn
                variant="subtle"
                disabled={st!.ante > bankroll}
                onClick={() => apply({ type: 'play', amount: st!.ante })}
                title="Play 1x the Ante (1)"
              >
                1x (1)
              </Btn>
              <Btn
                variant="subtle"
                disabled={!canPlay3x || 2 * st!.ante > bankroll}
                onClick={() => apply({ type: 'play', amount: 2 * st!.ante })}
                title={canPlay3x ? 'Play 2x the Ante (2)' : '2x needs a pair of aces or better in your best four'}
              >
                2x (2)
              </Btn>
              <Btn
                variant="subtle"
                disabled={!canPlay3x || 3 * st!.ante > bankroll}
                onClick={() => apply({ type: 'play', amount: 3 * st!.ante })}
                title={canPlay3x ? 'Play 3x the Ante — the max (3 or P)' : '3x needs a pair of aces or better in your best four'}
              >
                Max (3 / P)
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
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Ante" value={signed(r.ante)} tone={r.ante > 0 ? 'win' : r.ante < 0 ? 'lose' : 'tie'} sub={!r.folded && !r.dealerQualified ? 'dealer did not qualify: push' : undefined} />
            <Stat label="Play" value={r.folded ? '—' : signed(r.play)} tone={r.play > 0 ? 'win' : r.play < 0 ? 'lose' : 'tie'} sub={r.folded ? 'not bet' : `${(r.play / st.ante).toFixed(2).replace(/\.00$/, '')}x the Ante`} />
            <Stat
              label="Super Bonus"
              value={signed(r.superBonus)}
              tone={r.superBonus > 0 ? 'win' : r.superBonus < 0 ? 'lose' : 'tie'}
              sub={r.superPay > 0 ? `${r.superPay} to 1` : r.superBonus === 0 ? 'push' : 'no pay'}
            />
            <Stat
              label="Aces Up"
              value={st.side === 0 ? 'off' : signed(r.side)}
              tone={r.side > 0 ? 'win' : r.side < 0 ? 'lose' : 'tie'}
              sub={r.sidePay > 0 ? `${r.sidePay} to 1` : st.side > 0 ? 'no pay' : undefined}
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
            <li>• Type the Ante {money(CASINO_MIN_BET)}&ndash;{money(CASINO_MAX_BET)} right in its circle; the Super Bonus always matches it. Aces Up is optional, {money(CASINO_MIN_BET)}&ndash;{money(CASINO_SIDE_MAX)}, left empty for off. Enter deals.</li>
            <li>• You and the dealer each get five cards; the best four of the five count and the fifth is left out (dimmed once the hand is over).</li>
            <li>• Play is 1x the Ante, and with a pair of aces or better in your best four you may play any whole amount from 1x up to 3x. Type the amount in the Play circle and press Enter, or use the keys: 1, 2 or 3 for that multiple, P for the max. Fold (F) gives up the Ante and the Super Bonus.</li>
            <li>• Four-card hands rank four of a kind, straight flush, three of a kind, flush, straight, two pair, pair, high card. A royal flush is the top straight flush.</li>
            <li>• The dealer qualifies with king high or better. If the dealer does not qualify, the Ante pushes and the Play bet wins even money. If the dealer qualifies, the better hand wins both the Ante and Play even money and a tie pushes.</li>
            <li>• The Super Bonus pays on your best four: four of a kind 1 to 1, straight flush 10 to 1. Any other hand does not pay; it pushes, unless the dealer qualified and beat you, in which case it loses.</li>
            <li>• Aces Up is paid on your five cards alone, fold or win: a natural pair of aces 1 to 1; two pair, three of a kind, straight and full house 2 to 1; flush 4 to 1; four of a kind 8 to 1; straight flush 40 to 1; royal flush 100 to 1. A pair made with a wild or a lower pair does not pay.</li>
          </ul>
        </section>
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">Bankroll</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            You start with {money(BANKROLL_START)} chips. Ante, Super Bonus and Aces Up are taken from the bankroll at the deal, and a Play bet when you press
            it. If the bankroll drops below the {money(2 * CASINO_MIN_BET)} needed for a minimum Ante and Super Bonus, Rebuy adds {money(REBUY_AMOUNT)} chips.
            The bankroll is kept in this browser only.
          </p>
        </section>
      </div>
    </div>
  );
}
