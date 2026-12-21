import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { bestHand, CATEGORY_LABELS, type HandView } from '../engine/evaluate';
import { handName, wildNotes } from '../engine/naming';
import {
  act,
  deal,
  legalPlays,
  UTH_BLIND_PAY,
  UTH_MAX_BET,
  UTH_MIN_BET,
  UTH_QUADS_MAX,
  UTH_QUADS_PAY,
  UTH_RULES,
  readUthBet,
  type UthAction,
  type UthPayRow,
  type UthResult,
  type UthState,
} from '../engine/uth';
import { BANKROLL_START, REBUY_AMOUNT, useBankroll } from '../bankroll';
import { CardFace, type CardSize } from '../components/CardView';
import { Btn, cx, Stat, Tag } from '../components/ui';

const BACK_SIZE: Record<CardSize, string> = {
  xs: 'h-8 w-6 rounded-[3px]',
  sm: 'h-11 w-8 rounded-[4px]',
  md: 'h-14 w-10 rounded-md',
  lg: 'h-[4.75rem] w-[3.4rem] rounded-lg',
};

const BOARD_CAPTIONS = ['Flop', 'Flop', 'Flop', 'Turn', 'River'];

const money = (n: number) => Math.abs(n).toLocaleString('en-US');
const signed = (n: number) => (n > 0 ? `+${money(n)}` : n < 0 ? `-${money(n)}` : '0');


function CardBack() {
  return (
    <div
      title="Dealer hole card"
      className={cx(
        'shrink-0 border border-[#3b424c] bg-[repeating-linear-gradient(45deg,#2a2f37_0_4px,#22272f_4px_8px)] shadow-md',
        BACK_SIZE.md,
      )}
    />
  );
}

function Slot() {
  return <div className={cx('shrink-0 border border-dashed border-white/20 bg-black/20', BACK_SIZE.md)} />;
}

function HandCards({ view }: { view: HandView }) {
  return (
    <div className="flex gap-1">
      {view.final.map((c, k) => (
        <CardFace key={k} card={c} size="sm" wild={view.wildFlags[k]} printed={view.wildFlags[k] ? view.printed[k] : undefined} />
      ))}
    </div>
  );
}

/** A compact paytable that sits beside its betting circle. */
function MiniPay({ title, table, floor, floorOutcome }: { title: string; table: UthPayRow[]; floor: string; floorOutcome: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-amber-400/25 bg-black/30 px-3 py-2 text-[11px]">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/80">{title}</div>
      <div className="mt-1 space-y-0.5">
        {table.map((r) => (
          <div key={r.cat} className="flex items-center justify-between gap-3">
            <span className="text-slate-300">{CATEGORY_LABELS[r.cat]}</span>
            <span className="tnum font-semibold text-emerald-300">{r.pay} to 1</span>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate-500">{floor}</span>
          <span className="tnum text-slate-500">{floorOutcome}</span>
        </div>
      </div>
    </div>
  );
}

/** A betting circle on the felt: the stake inside, and once settled the result beneath. */
function BetCircle({ label, stake, result }: { label: string; stake: number; result?: number }) {
  const live = stake > 0;
  return (
    <div className="flex w-24 flex-col items-center">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/70">{label}</span>
      <div
        className={cx(
          'mt-1 flex h-16 w-16 items-center justify-center rounded-full border-2 text-[13px] font-bold shadow-[inset_0_2px_8px_rgba(0,0,0,0.6)]',
          live ? 'border-amber-400/80 bg-[#10231a] text-amber-100' : 'border-white/15 bg-black/25 text-slate-500',
        )}
      >
        <span className="tnum">{live ? money(stake) : '—'}</span>
      </div>
      {result !== undefined && stake > 0 && (
        <span className={cx('tnum mt-1 text-[11px] font-semibold', result > 0 ? 'text-emerald-300' : result < 0 ? 'text-rose-300' : 'text-amber-300')}>
          {result === 0 ? 'push' : signed(result)}
        </span>
      )}
      {result === undefined && stake === 0 && <span className="mt-1 text-[10px] text-slate-600">off</span>}
    </div>
  );
}

export default function UthScreen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<UthState | null>(null);
  const [bankroll, setBankroll] = useBankroll();
  const [hands, setHands] = useState(0);
  const [anteText, setAnteText] = useState(String(UTH_MIN_BET));
  const [quadsText, setQuadsText] = useState('');

  const { ante, quads, error: betError } = readUthBet(anteText, quadsText, bankroll);
  const canDeal = betError === null;

  const start = () => {
    if (!canDeal) return;
    setBankroll((b) => b - (2 * ante + quads));
    setSt(deal(Math.random, { ante, quads }));
    setHands((h) => h + 1);
  };

  const apply = (a: UthAction) => {
    if (!st || st.phase === 'done') return;
    const next = act(st, a);
    if (next === st) return;
    if (a.type === 'play' && next.phase === 'done') {
      const play = st.ante * a.mult;
      if (play > bankroll) return;
      setBankroll((b) => b - play);
    }
    setSt(next);
    if (next.phase === 'done' && next.result) {
      // Everything staked comes back with its winnings: stakes + net.
      const back = 2 * next.ante + next.quads + next.play + next.result.net;
      setBankroll((b) => b + back);
    }
  };

  // Keyboard: C checks, F folds. Ignored while a hand cannot take that action.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !st || st.phase === 'done') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === 'c' && st.phase !== 'river') apply({ type: 'check' });
      else if (k === 'f' && st.phase === 'river') apply({ type: 'fold' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Your best hand once the flop is out; bestHand needs at least five cards.
  const live = useMemo(
    () => (st && st.phase !== 'done' && st.board.length >= 3 ? bestHand([...st.player, ...st.board], 2 + st.board.length, 0b11, false, 3, 2, UTH_RULES) : null),
    [st],
  );

  const done = st?.phase === 'done';
  const r: UthResult | undefined = st?.result;

  // Indices into dealer + board of the five cards that make the dealer's hand.
  const dealerUsed = useMemo(() => {
    if (!done || !r || !st) return null;
    const src = [...st.dealer, ...st.board];
    const used = new Set<number>();
    for (const c of r.dealerHand.printed) {
      const i = src.indexOf(c);
      if (i >= 0) used.add(i);
    }
    return used;
  }, [done, r, st]);
  const plays = st ? legalPlays(st) : [];

  const status = !st
    ? canDeal
      ? 'Enter the ante and, if you want it, the Quads side bet, then press Deal.'
      : 'The bankroll is below the 100 table minimum. Rebuy to keep playing.'
    : !done
      ? st.phase === 'preflop'
        ? 'Pre-flop: check, or play 3x or 4x to see the whole board at once.'
        : st.phase === 'flop'
          ? 'Flop: check, or play 2x to see the last two cards at once.'
          : 'No more free cards: play 1x or fold.'
      : (r!.folded
          ? 'You folded. The dealer takes the ante and the blind.'
          : r!.outcome === 'player'
            ? r!.dealerQualified
              ? 'You win. The dealer qualified, so the ante and blind are in play.'
              : 'You win the Play bet. The dealer did not qualify, so the ante and blind push.'
            : r!.outcome === 'dealer'
              ? r!.dealerQualified
                ? 'The dealer wins the main bets, and qualified, so ante, blind and play all lose.'
                : 'The dealer has the better hand but did not qualify: only the Play bet loses.'
              : 'A chop. Every main bet pushes.') +
        (r!.quads > 0 ? ' Your Quads bet paid on your seven cards.' : '');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <Btn size="sm" variant="ghost" onClick={onBack}>
            <ArrowLeft size={14} /> Casino
          </Btn>
          <div>
            <h1 className="text-lg font-semibold leading-tight">Wild Card Ultimate Texas Hold&rsquo;em</h1>
            <p className="text-xs text-slate-500">
              Fixed paytables and the rulebook&rsquo;s standing wild rules. Table limits {money(UTH_MIN_BET)}&ndash;{money(UTH_MAX_BET)} on the ante; Quads side
              bet up to {money(UTH_QUADS_MAX)}.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-3.5 py-1.5 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Bankroll</div>
            <div className="tnum text-lg font-semibold leading-tight text-emerald-300">{money(bankroll)}</div>
          </div>
          {bankroll < 2 * UTH_MIN_BET && (
            <Btn variant="primary" onClick={() => setBankroll((b) => b + REBUY_AMOUNT)} title={`Add ${money(REBUY_AMOUNT)} to the bankroll`}>
              Rebuy +{money(REBUY_AMOUNT)}
            </Btn>
          )}
        </div>
      </div>

      {/* Bet setup: only between hands; the ante and Quads bet are typed in */}
      {(!st || done) && (
        <div className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-4 py-3">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Ante</span>
              <input
                type="number"
                inputMode="numeric"
                min={UTH_MIN_BET}
                max={UTH_MAX_BET}
                step={100}
                value={anteText}
                onChange={(e) => setAnteText(e.target.value)}
                className={cx(
                  'tnum w-32 rounded-md border bg-[#15181d] px-2 py-1 text-sm text-slate-100 focus:outline-none',
                  betError ? 'border-rose-500/60' : 'border-[#363c45] focus:border-emerald-600',
                )}
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Blind</span>
              <span className="tnum py-1 text-sm text-slate-300">{betError ? '—' : money(ante)}</span>
              <span className="text-[10px] text-slate-500">matches the ante</span>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Quads bet</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={UTH_QUADS_MAX}
                step={100}
                placeholder="Off"
                value={quadsText}
                onChange={(e) => setQuadsText(e.target.value)}
                className={cx(
                  'tnum w-32 rounded-md border bg-[#15181d] px-2 py-1 text-sm text-slate-100 focus:outline-none',
                  betError ? 'border-rose-500/60' : 'border-[#363c45] focus:border-emerald-600',
                )}
              />
            </label>
            <span className="pb-1 text-[11px] text-slate-500">
              Ante {money(UTH_MIN_BET)}&ndash;{money(UTH_MAX_BET)}; Quads bet up to {money(UTH_QUADS_MAX)}, or leave it empty.
            </span>
          </div>
          {betError && <p className="mt-2 text-[11px] text-rose-300">{betError}</p>}
        </div>
      )}

      {/* The felt */}
      <div className="relative overflow-hidden rounded-[2.5rem] border-[6px] border-[#4a2f18] bg-[radial-gradient(ellipse_at_center,#1d6b45_0%,#14523a_55%,#0c3827_100%)] px-4 py-6 shadow-[inset_0_0_70px_rgba(0,0,0,0.5)]">
        <div className="pointer-events-none absolute inset-3 rounded-[2rem] border border-emerald-100/10" />
        <div className="relative mx-auto flex max-w-2xl flex-col items-center gap-4">
          {/* Dealer */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex gap-1.5">
              {st ? (
                done ? (
                  st.dealer.map((c, i) => (
                    <CardFace key={i} card={c} size="md" selected={!!dealerUsed?.has(i)} dim={!!dealerUsed && !dealerUsed.has(i)} />
                  ))
                ) : (
                  <>
                    <CardBack />
                    <CardBack />
                  </>
                )
              ) : (
                <>
                  <Slot />
                  <Slot />
                </>
              )}
            </div>
            <div className="text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">Dealer</div>
              {done && r && (
                <div className="mt-0.5 flex flex-wrap items-center justify-center gap-2">
                  <span className={cx('text-xs font-semibold', r.outcome === 'dealer' ? 'text-rose-200' : 'text-slate-100')}>{handName(r.dealerHand)}</span>
                  <span className="text-[10px] text-emerald-100/50">best five highlighted</span>
                </div>
              )}
            </div>
          </div>

          {/* Board: flop, turn, river */}
          <div className="flex flex-wrap items-start justify-center gap-x-1.5 gap-y-2 sm:gap-x-2.5">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex flex-col items-center gap-1">
                {st && i < st.board.length ? (
                  <CardFace card={st.board[i]} size="md" selected={!!dealerUsed?.has(2 + i)} dim={!!dealerUsed && !dealerUsed.has(2 + i)} />
                ) : (
                  <Slot />
                )}
                <span className="text-[9px] font-semibold uppercase tracking-wider text-emerald-100/45">{BOARD_CAPTIONS[i]}</span>
              </div>
            ))}
          </div>

          {/* Player */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex gap-1.5">
              {st ? st.player.map((c, i) => <CardFace key={i} card={c} size="md" />) : (
                <>
                  <Slot />
                  <Slot />
                </>
              )}
            </div>
            <div className="text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100/60">You</div>
              {live && (
                <div className="mt-0.5">
                  <span className="text-xs font-semibold text-emerald-200">{handName(live)}</span>
                  <span className="ml-2 text-[10px] text-emerald-100/50">
                    {live.wilds === 0 ? 'natural' : `${live.wilds} wild`} &middot; best five of the cards shown
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Betting circles and their paytables */}
          <div className="mt-1 grid w-full max-w-xl grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3">
            <div className="justify-self-center">
              <BetCircle label="Quads" stake={st?.quads ?? 0} result={done && r ? r.quads : undefined} />
            </div>
            <MiniPay title="Quads side bet pays" table={UTH_QUADS_PAY} floor="Anything else" floorOutcome="loses" />

            <div className="justify-self-center">
              <BetCircle label="Ante" stake={st?.ante ?? 0} result={done && r ? r.ante : undefined} />
            </div>
            <div className="justify-self-start">
              <BetCircle label="Blind" stake={st?.blind ?? 0} result={done && r ? r.blind : undefined} />
            </div>

            <div className="justify-self-center">
              <BetCircle label="Play" stake={st?.play ?? 0} result={done && r ? (r.folded ? undefined : r.play) : undefined} />
            </div>
            <MiniPay title="Blind pays (winning hand)" table={UTH_BLIND_PAY} floor="Any other win" floorOutcome="pushes" />
          </div>
        </div>
      </div>

      {/* Status and actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-4 py-3">
        <p className="text-xs text-slate-300">{status}</p>
        <div className="flex flex-wrap items-center gap-2">
          {!st || done ? (
            <Btn variant="primary" onClick={start} disabled={!canDeal}>
              <ChevronRight size={16} /> {st ? 'Deal next hand' : 'Deal'}
            </Btn>
          ) : (
            <>
              {plays.map((m) => {
                const stake = st.ante * m;
                return (
                  <Btn
                    key={m}
                    variant={plays.length === 1 || m === plays[0] ? 'primary' : 'subtle'}
                    disabled={stake > bankroll}
                    onClick={() => apply({ type: 'play', mult: m })}
                    title={stake > bankroll ? 'Not enough bankroll for this Play bet' : undefined}
                  >
                    Play {m}x ({money(stake)})
                  </Btn>
                );
              })}
              {st.phase !== 'river' && (
                <Btn
                  variant="subtle"
                  onClick={() => apply({ type: 'check' })}
                  title={st.phase === 'preflop' ? 'See the flop, then decide again (C)' : 'See the turn and river, then decide again (C)'}
                >
                  Check (C)
                </Btn>
              )}
              {st.phase === 'river' && (
                <Btn variant="danger" onClick={() => apply({ type: 'fold' })} title="Give up the ante and blind; the Quads bet, if any, still stands (F)">
                  Fold (F)
                </Btn>
              )}
            </>
          )}
        </div>
      </div>

      {done && r && (
        <div className="rounded-xl border border-[#2a2f37] bg-[#1a1e24]">
          <header className="flex items-start justify-between gap-3 border-b border-[#2a2f37] px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold tracking-wide text-slate-100">Result</h2>
              <p className="mt-0.5 text-xs text-slate-500">Hand {hands} this session.</p>
            </div>
            <Tag tone={r.net > 0 ? 'emerald' : r.net < 0 ? 'rose' : 'amber'}>{signed(r.net)} chips</Tag>
          </header>
          <div className="space-y-3 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Your hand</div>
                <div className="mt-1 text-sm font-semibold text-slate-100">{handName(r.playerHand)}</div>
                <div className="mt-1">
                  <HandCards view={r.playerHand} />
                </div>
                {wildNotes(r.playerHand).length > 0 && (
                  <div className="mt-1 space-y-0.5 text-[10px] leading-tight text-amber-300/80">
                    {wildNotes(r.playerHand).map((n) => (
                      <div key={n.slot}>• {n.text}</div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Dealer&rsquo;s hand</div>
                <div className="mt-1 text-sm font-semibold text-slate-100">{handName(r.dealerHand)}</div>
                <div className="mt-1">
                  <HandCards view={r.dealerHand} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Ante" value={signed(r.ante)} tone={r.ante > 0 ? 'win' : r.ante < 0 ? 'lose' : 'tie'} />
              <Stat
                label="Blind"
                value={signed(r.blind)}
                tone={r.blind > 0 ? 'win' : r.blind < 0 ? 'lose' : 'tie'}
                sub={r.blindPay > 0 ? `${r.blindPay} to 1` : r.blind === 0 ? 'push' : undefined}
              />
              <Stat label="Play" value={r.folded ? '—' : signed(r.play)} tone={r.play > 0 ? 'win' : r.play < 0 ? 'lose' : 'tie'} sub={r.folded ? 'not bet' : undefined} />
              <Stat
                label="Quads"
                value={(st?.quads ?? 0) === 0 ? 'off' : signed(r.quads)}
                tone={r.quads > 0 ? 'win' : r.quads < 0 ? 'lose' : 'tie'}
                sub={r.quadsPay > 0 ? `${r.quadsPay} to 1` : undefined}
              />
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">How it plays</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
            <li>• Post the ante, a matching blind and optionally the Quads side bet (up to {money(UTH_QUADS_MAX)}).</li>
            <li>• Pre-flop: check (C) or Play 3x / 4x the ante to run out the whole board.</li>
            <li>• After the flop, if you checked: Play 2x the ante or check (C) again.</li>
            <li>• After the river, if you checked twice: Play 1x the ante or fold (F).</li>
            <li>• The dealer must qualify with three of a kind or better. A pair does not qualify: then ante and blind push and only the Play bet is decided. Once the hand is over, the dealer&rsquo;s best five cards are highlighted.</li>
            <li>• Both sides play their best five of seven under the rulebook: wild 2s and 3s, bug 4s, 5s copying a rank, at most three wilds and two bugs, and the quads cap.</li>
            <li>• A winning Blind pays only from four of a kind up. The Quads bet pays on your seven cards whether you win, lose or fold; a chop is not a win, so another hand loses it.</li>
          </ul>
        </section>
        <section className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-4">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">Bankroll</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            You start with {money(BANKROLL_START)} chips. Ante {money(UTH_MIN_BET)}&ndash;{money(UTH_MAX_BET)}, the blind matches the ante, and Play is a
            multiple of the ante. Type any Quads bet from 0 to {money(UTH_QUADS_MAX)}, or leave it empty for off. If the bankroll drops below the{' '}
            {money(UTH_MIN_BET)} table minimum, Rebuy adds {money(REBUY_AMOUNT)} chips. The bankroll is kept in this browser only.
          </p>
        </section>
      </div>
    </div>
  );
}
