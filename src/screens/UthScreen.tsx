import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { bestHand, CATEGORY_LABELS, type HandView } from '../engine/evaluate';
import { handName, wildNotes } from '../engine/naming';
import {
  act,
  deal,
  legalPlays,
  UTH_BLIND_PAY,
  UTH_RULES,
  UTH_TRIPS_PAY,
  type UthAction,
  type UthResult,
  type UthState,
} from '../engine/uth';
import { CardFace, type CardSize } from '../components/CardView';
import { Btn, cx, Panel, Segmented, Stat, Tag } from '../components/ui';

const BACK_SIZE: Record<CardSize, string> = {
  xs: 'h-8 w-6 rounded-[3px]',
  sm: 'h-11 w-8 rounded-[4px]',
  md: 'h-14 w-10 rounded-md',
  lg: 'h-[4.75rem] w-[3.4rem] rounded-lg',
};

function CardBack({ size = 'md' }: { size?: CardSize }) {
  return (
    <div
      title="Dealer hole card"
      className={cx('shrink-0 border border-[#3b424c] bg-[repeating-linear-gradient(45deg,#2a2f37_0_4px,#22272f_4px_8px)]', BACK_SIZE[size])}
    />
  );
}

function HoleSlot() {
  return <div className={cx('shrink-0 border border-dashed border-[#3b424c] bg-[#15181d]', BACK_SIZE.md)} />;
}

function HandCards({ view, size = 'md' }: { view: HandView; size?: CardSize }) {
  return (
    <div className="flex gap-1">
      {view.final.map((c, k) => (
        <CardFace key={k} card={c} size={size} wild={view.wildFlags[k]} printed={view.wildFlags[k] ? view.printed[k] : undefined} />
      ))}
    </div>
  );
}

const units = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `${n}` : '0');

function PayTable({ title, hint, table, floor }: { title: string; hint: string; table: typeof UTH_BLIND_PAY; floor: string }) {
  return (
    <div>
      <div className="text-xs font-semibold text-slate-200">{title}</div>
      <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{hint}</p>
      <div className="mt-2 space-y-1">
        {table.map((r) => (
          <div key={r.cat} className="flex items-center justify-between rounded-md bg-[#15181d] px-2 py-1 text-xs">
            <span className="text-slate-300">{CATEGORY_LABELS[r.cat]}</span>
            <span className="tnum font-semibold text-emerald-300">{r.pay} to 1</span>
          </div>
        ))}
        <div className="flex items-center justify-between rounded-md bg-[#15181d] px-2 py-1 text-xs">
          <span className="text-slate-400">{floor}</span>
          <span className="tnum text-slate-400">loses</span>
        </div>
      </div>
    </div>
  );
}

export default function UthScreen({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<UthState | null>(null);
  const [trips, setTrips] = useState(true);
  const [session, setSession] = useState({ hands: 0, net: 0, wins: 0, best: 0 });

  const start = () => setSt(deal(Math.random, { trips }));

  const apply = (a: UthAction) => {
    if (!st || st.phase === 'done') return;
    const next = act(st, a);
    if (next === st) return;
    setSt(next);
    if (next.phase === 'done' && next.result) {
      const r = next.result;
      setSession((s) => ({ hands: s.hands + 1, net: s.net + r.net, wins: s.wins + (r.net > 0 ? 1 : 0), best: Math.max(s.best, r.net) }));
    }
  };

  // Your best hand once the flop is out; bestHand needs at least five cards.
  const live = useMemo(
    () => (st && st.phase !== 'done' && st.board.length >= 3 ? bestHand([...st.player, ...st.board], 2 + st.board.length, 0b11, false, 3, 2, UTH_RULES) : null),
    [st],
  );

  const done = st?.phase === 'done';
  const r: UthResult | undefined = st?.result;
  const plays = st ? legalPlays(st) : [];
  const bet = st ? st.ante : 1;

  const status = !st
    ? 'Press Deal to start a hand.'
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
              ? 'You win. The dealer opened, so the ante and blind are in play.'
              : 'You win the Play bet. The dealer did not open, so the ante and blind push.'
            : r!.outcome === 'dealer'
              ? r!.dealerQualified
                ? 'The dealer wins the main bets, and opened, so ante, blind and play all lose.'
                : 'The dealer has the better hand but did not open: only the Play bet loses.'
              : 'A chop. Every main bet pushes.') +
        (r!.trips > 0 ? ' Your Trips bet paid on your seven cards.' : '');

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
              The house game: fixed paytables and the rulebook&rsquo;s standing wild rules. One unit ante, one unit blind.
            </p>
          </div>
        </div>
        <Segmented
          value={trips ? 'on' : 'off'}
          onChange={(v) => setTrips(v === 'on')}
          options={[
            { value: 'on', label: 'Trips bet on', title: 'One extra unit on the Trips side bet (applies to the next deal)' },
            { value: 'off', label: 'No Trips bet', title: 'Skip the Trips side bet on the next deal' },
          ]}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Panel>
            <div className="space-y-3">
              {/* Dealer */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-14 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Dealer</div>
                <div className="flex gap-1">
                  {st ? (
                    done ? (
                      st.dealer.map((c, i) => <CardFace key={i} card={c} size="md" />)
                    ) : (
                      <>
                        <CardBack />
                        <CardBack />
                      </>
                    )
                  ) : (
                    <>
                      <HoleSlot />
                      <HoleSlot />
                    </>
                  )}
                </div>
                {done && r && (
                  <div>
                    <div className={cx('text-xs font-semibold', r.outcome === 'dealer' ? 'text-rose-200' : 'text-slate-300')}>{handName(r.dealerHand)}</div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <Tag tone={r.dealerQualified ? 'amber' : 'slate'}>{r.dealerQualified ? 'Opens' : 'Does not open'}</Tag>
                      <span className="text-[10px] text-slate-500">{r.dealerHand.wilds === 0 ? 'natural' : `${r.dealerHand.wilds} wild`}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Board */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-14 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Board</div>
                <div className="flex gap-1">
                  {Array.from({ length: 5 }, (_, i) =>
                    st && i < st.board.length ? <CardFace key={i} card={st.board[i]} size="md" /> : <HoleSlot key={i} />,
                  )}
                </div>
                {!st || !done ? (
                  <span className="text-[11px] text-slate-500">
                    {st ? `${st.board.length} of 5 dealt` : 'Press Deal to start'}
                  </span>
                ) : null}
              </div>

              {/* Player */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-14 text-[11px] font-semibold uppercase tracking-wider text-slate-500">You</div>
                <div className="flex gap-1">
                  {st ? (
                    st.player.map((c, i) => <CardFace key={i} card={c} size="md" />)
                  ) : (
                    <>
                      <HoleSlot />
                      <HoleSlot />
                    </>
                  )}
                </div>
                {live && (
                  <div>
                    <div className="text-xs font-semibold text-emerald-200">{handName(live)}</div>
                    <div className="text-[10px] text-slate-500">
                      {live.wilds === 0 ? 'natural' : `${live.wilds} wild${live.wilds === 1 ? '' : 's'}`} &middot; best five of the cards shown
                    </div>
                  </div>
                )}
              </div>

              <div className="h-px bg-[#2a2f37]" />
              <p className="text-xs text-slate-400">{status}</p>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2">
                {!st || done ? (
                  <Btn variant="primary" onClick={start}>
                    <ChevronRight size={16} /> {st ? 'Deal next hand' : 'Deal'}
                  </Btn>
                ) : (
                  <>
                    {plays.map((m) => (
                      <Btn key={m} variant={m === plays[0] || plays.length === 1 ? 'primary' : 'subtle'} onClick={() => apply({ type: 'play', mult: m })}>
                        Play {m}x ({m * bet})
                      </Btn>
                    ))}
                    {st.phase !== 'river' && (
                      <Btn variant="subtle" onClick={() => apply({ type: 'check' })} title={st.phase === 'preflop' ? 'See the flop, then decide again' : 'See the turn and river, then decide again'}>
                        Check
                      </Btn>
                    )}
                    {st.phase === 'river' && (
                      <Btn variant="danger" onClick={() => apply({ type: 'fold' })} title="Give up the ante and blind; the Trips bet, if any, still stands">
                        Fold
                      </Btn>
                    )}
                  </>
                )}
              </div>
            </div>
          </Panel>

          {done && r && (
            <Panel title="Result" right={<Tag tone={r.net > 0 ? 'emerald' : r.net < 0 ? 'rose' : 'amber'}>{units(r.net)} units</Tag>}>
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Your hand</div>
                    <div className="mt-1 text-sm font-semibold text-slate-100">{handName(r.playerHand)}</div>
                    <div className="mt-1">
                      <HandCards view={r.playerHand} size="sm" />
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
                      <HandCards view={r.dealerHand} size="sm" />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Stat label="Ante" value={units(r.ante)} tone={r.ante > 0 ? 'win' : r.ante < 0 ? 'lose' : 'tie'} />
                  <Stat
                    label="Blind"
                    value={units(r.blind)}
                    tone={r.blind > 0 ? 'win' : r.blind < 0 ? 'lose' : 'tie'}
                    sub={r.blindPay > 0 ? `${r.blindPay} to 1` : r.blind === 0 ? 'push' : undefined}
                  />
                  <Stat label="Play" value={r.play === 0 ? '—' : units(r.play)} tone={r.play > 0 ? 'win' : r.play < 0 ? 'lose' : 'tie'} sub={r.folded ? 'not bet' : undefined} />
                  <Stat
                    label="Trips"
                    value={r.trips === 0 ? 'off' : units(r.trips)}
                    tone={r.trips > 0 ? 'win' : r.trips < 0 ? 'lose' : 'tie'}
                    sub={r.tripsPay > 0 ? `${r.tripsPay} to 1` : undefined}
                  />
                </div>
              </div>
            </Panel>
          )}
        </div>

        <div className="space-y-4">
          <Panel title="Session">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Hands" value={session.hands} />
              <Stat label="Net" value={units(session.net)} tone={session.net > 0 ? 'win' : session.net < 0 ? 'lose' : 'tie'} />
              <Stat label="Winning hands" value={session.wins} />
              <Stat label="Best hand" value={units(session.best)} />
            </div>
          </Panel>

          <Panel title="Paytables" hint="Fixed by the house; the wild rules below decide which hand you have.">
            <div className="space-y-4">
              <PayTable
                title="Blind"
                hint="A winning Blind pays only from four of a kind up; any other win pushes it."
                table={UTH_BLIND_PAY}
                floor="Any other win"
              />
              <PayTable
                title="Trips side bet"
                hint="Pays on your seven cards whether you win, lose or fold. A chop is not a win, so any other hand loses."
                table={UTH_TRIPS_PAY}
                floor="Anything else"
              />
            </div>
          </Panel>

          <Panel title="How it plays">
            <ul className="space-y-1.5 text-[11px] leading-relaxed text-slate-400">
              <li>• Post one unit on Ante and one on Blind, and optionally one on Trips.</li>
              <li>• Pre-flop: check, or Play 3x or 4x the ante to run out the whole board.</li>
              <li>• After the flop, if you checked: Play 2x the ante or check again.</li>
              <li>• After the river, if you checked twice: Play 1x the ante or fold.</li>
              <li>• The dealer opens with three of a kind or better. A pair does not open: then Ante and Blind push and only the Play bet is decided.</li>
              <li>• Both sides play their best five of seven under the rulebook: wild 2s and 3s, bug 4s, 5s copying a rank, at most three wilds and two bugs, and the quads cap.</li>
              <li>• On a tie every bet pushes except Trips, which loses.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
