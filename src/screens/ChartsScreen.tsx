import { useMemo, useState } from 'react';
import { RANGES, type Cell, type EqKey, type Seat } from '../data/ranges';
import { Segmented, cx } from '../components/ui';

type Action = 'fold' | 'call' | 'raise';

const SWATCH = {
  fold: '#3D729E',
  call: '#5AA469',
  raise: '#CE524A',
  raiseLarge: '#A53732',
  jam: '#7A2226',
  out: '#1C1E22',
} as const;

const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const SEATS: Seat[] = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

function handName(i: number, j: number): string {
  if (i === j) return RANKS[i] + RANKS[j];
  return j > i ? `${RANKS[i]}${RANKS[j]}s` : `${RANKS[j]}${RANKS[i]}o`;
}

function combosOf(name: string): number {
  if (name.length === 2) return 6;
  return name.endsWith('s') ? 4 : 12;
}

/** fold / call / raise, whichever has the highest EV (folding is 0). */
function decide(cell: Cell): { action: Action; ev: number } {
  let action: Action = 'fold';
  let ev = cell[0];
  if (cell[1] > ev) [action, ev] = ['call', cell[1]];
  if (cell[2] > ev) [action, ev] = ['raise', cell[2]];
  return { action, ev };
}

/** A banned action is stored as a huge negative EV; show nothing instead. */
const BANNED = -1e6;
const fmt = (v: number) => (v < BANNED ? '\u2014' : v.toFixed(2));
/** Whole-percent label for a frequency. */
const pctInt = (v: number) => `${Math.round(100 * v)}%`;

type Mode = 'pure' | 'mixed';

export default function ChartsScreen() {
  const [eq, setEq] = useState<EqKey>('limp');
  const [seat, setSeat] = useState<Seat>('UTG');
  const [mode, setMode] = useState<Mode>('mixed');
  const [hover, setHover] = useState<string | null>(null);

  const equilibrium = RANGES.equilibria[eq];
  const range = equilibrium.seats[seat];
  const size = range?.size ?? 6;
  const raiseColour = size >= 10 ? SWATCH.raiseLarge : SWATCH.raise;
  const raiseLabel = `Raise ${size}`;

  const grid = useMemo(() => {
    const rows: Array<Array<{ name: string; cell?: Cell }>> = [];
    for (let i = 0; i < 13; i++) {
      const row = [];
      for (let j = 0; j < 13; j++) {
        const name = handName(i, j);
        row.push({ name, cell: range?.cells[name] });
      }
      rows.push(row);
    }
    return rows;
  }, [range]);

  /** The frequency mix of one hand; a seat solved before this column existed has none. */
  const mixOf = (name: string): Cell | undefined => range?.mix?.[name];

  // Pure counts each hand once, at its best action. Mixed adds up the
  // frequencies instead, so a hand that folds 30% and calls 70% adds 0.3 and
  // 0.7 of its combos: the two totals still sum to the same 1,326.
  const summary = useMemo(() => {
    const by: Record<Action, number> = { fold: 0, call: 0, raise: 0 };
    if (range)
      for (const [name, cell] of Object.entries(range.cells)) {
        const m = range.mix?.[name];
        if (mode === 'mixed' && m) {
          by.fold += m[0] * combosOf(name);
          by.call += m[1] * combosOf(name);
          by.raise += m[2] * combosOf(name);
        } else by[decide(cell).action] += combosOf(name);
      }
    return by;
  }, [range, mode]);

  const pct = (n: number) => ((100 * n) / 1326).toFixed(1);
  const combos = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
  /** A three-way split of the cell, left to right: fold, call, raise. */
  const mixGradient = (m: Cell) => {
    const a = Math.max(0, Math.min(100, m[0] * 100));
    const b = Math.min(100, a + Math.max(0, m[1] * 100));
    return `linear-gradient(to right, ${SWATCH.fold} 0% ${a}%, ${SWATCH.call} ${a}% ${b}%, ${raiseColour} ${b}% 100%)`;
  };
  const hovered = hover && range ? range.cells[hover] : undefined;
  const hoverMix = hover && range ? range.mix?.[hover] : undefined;
  const actionWord = (a: Action) => (a === 'raise' ? raiseLabel : a === 'fold' ? 'Fold' : 'Call');

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-4">
        <div className="mb-2 text-sm font-semibold text-slate-200">Preflop charts — 9-max NLH, ante game</div>
        <p className="mb-3 text-xs leading-relaxed text-slate-400">
          Solved for a {RANGES.pot}-unit starting pot (one ante each plus a button ante), 100 units deep, in two
          views: <span className="text-slate-300">Pure</span> gives each hand the one action with the highest EV,{' '}
          <span className="text-slate-300">Mixed</span> gives the frequency of each action from the solver's
          average strategy. Raise sizes are in antes: <span className="text-slate-300">Raise {size}</span>{' '}
          is {(size / RANGES.pot).toFixed(1)}× the starting pot. Every share counts real combos, not one vote per
          one of the 169 classes: a pair is 6 of the 1,326 combos, a suited hand 4, an offsuit hand 12.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<EqKey>
            options={[
              { value: 'limp', label: 'Limp equilibrium', title: RANGES.equilibria.limp.note },
              { value: 'raise', label: 'Raise-or-fold equilibrium', title: RANGES.equilibria.raise.note },
            ]}
            value={eq}
            onChange={setEq}
          />
          <Segmented<Mode>
            options={[
              { value: 'pure', label: 'Pure', title: 'One action per hand: the highest-EV one. Where the EVs tie, which action a hand gets is arbitrary.' },
              { value: 'mixed', label: 'Mixed', title: 'Frequency of each action, from the solver\u2019s average strategy' },
            ]}
            value={mode}
            onChange={setMode}
          />
          <Segmented<Seat>
            options={SEATS.map((s) => ({
              value: s,
              label: equilibrium.seats[s] ? s : <span className="opacity-40">{s}</span>,
              title: equilibrium.seats[s] ? s : `${s} is not solved yet`,
            }))}
            value={seat}
            onChange={(s) => {
              setSeat(s);
              setHover(null);
            }}
          />
        </div>
        <div className="mt-2 text-[11px] text-slate-500">{equilibrium.note}</div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_255px]">
        <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
          <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-[3px]">
            {grid.map((row, i) =>
              row.map(({ name, cell }, j) => {
                const d = cell ? decide(cell) : null;
                const mix = cell ? mixOf(name) : undefined;
                const showMix = mode === 'mixed' && mix !== undefined;
                const bg = !cell
                  ? SWATCH.out
                  : showMix
                    ? mixGradient(mix!)
                    : d!.action === 'fold'
                      ? SWATCH.fold
                      : d!.action === 'call'
                        ? SWATCH.call
                        : raiseColour;
                return (
                  <div
                    key={`${i}-${j}`}
                    onMouseEnter={() => setHover(name)}
                    title={
                      cell
                        ? showMix
                          ? `${name} — fold ${pctInt(mix![0])} · call ${pctInt(mix![1])} · raise ${pctInt(mix![2])}` +
                            `\nAverage strategy; best single action ${actionWord(d!.action)} (EV ${fmt(d!.ev)})`
                          : `${name} — ${actionWord(d!.action)} (EV ${fmt(d!.ev)})` +
                            `\nFold ${fmt(cell[0])} · Call ${fmt(cell[1])} · ${raiseLabel} ${fmt(cell[2])}`
                        : name
                    }
                    className={cx(
                      'flex aspect-square cursor-default items-center justify-center rounded-[3px] text-[10px] font-semibold leading-none tracking-tight',
                      hover === name ? 'ring-1 ring-white/80' : '',
                    )}
                    style={{
                      background: bg,
                      color: cell ? '#f4f6f8' : '#5a6572',
                      textShadow: '0 1px 1px rgba(0,0,0,0.35)',
                    }}
                  >
                    {name}
                  </div>
                );
              }),
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
            <span className="whitespace-nowrap text-slate-400">{seat}</span>
            <span className="whitespace-nowrap">Fold {pct(summary.fold)}%</span>
            <span className="whitespace-nowrap">Call {pct(summary.call)}%</span>
            <span className="whitespace-nowrap">{raiseLabel} {pct(summary.raise)}%</span>
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
            <div className="mb-2 text-xs font-semibold text-slate-200">Key</div>
            <ul className="space-y-1.5 text-[11px]">
              <li className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-[2px]" style={{ background: SWATCH.fold }} />
                <span className="flex-1 whitespace-nowrap text-slate-300">Fold</span>
                <span className="whitespace-nowrap tabular-nums text-slate-500">
                  {pct(summary.fold)}% <span className="text-slate-600">· {combos(summary.fold)}</span>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-[2px]" style={{ background: SWATCH.call }} />
                <span className="flex-1 whitespace-nowrap text-slate-300">Call / Check</span>
                <span className="whitespace-nowrap tabular-nums text-slate-500">
                  {pct(summary.call)}% <span className="text-slate-600">· {combos(summary.call)}</span>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-[2px]" style={{ background: raiseColour }} />
                <span className="flex-1 whitespace-nowrap text-slate-300">{raiseLabel}</span>
                <span className="whitespace-nowrap tabular-nums text-slate-500">
                  {pct(summary.raise)}% <span className="text-slate-600">· {combos(summary.raise)}</span>
                </span>
              </li>
              <li className="flex items-center gap-2 opacity-70">
                <span className="h-3 w-3 shrink-0 rounded-[2px]" style={{ background: SWATCH.jam }} />
                <span className="flex-1 whitespace-nowrap text-slate-400">All-in / Jam</span>
                <span className="whitespace-nowrap text-[10px] text-slate-500">never best</span>
              </li>
              <li className="flex items-center gap-2 opacity-70">
                <span className="h-3 w-3 shrink-0 rounded-[2px] border border-[#363c45]" style={{ background: SWATCH.out }} />
                <span className="flex-1 whitespace-nowrap text-slate-400">Out of range</span>
                <span className="whitespace-nowrap text-[10px] text-slate-500">no data</span>
              </li>
            </ul>
            <div className="mt-2 border-t border-[#242a31] pt-2 text-[10px] leading-relaxed text-slate-500">
              {mode === 'mixed'
                ? 'Mixed paints each hand with its frequency split, left to right: fold, call, raise. A hand only mixes when the EV gap between its actions is inside the sampling noise, so a thin red or blue edge on a green cell means that hand is nearly a coin flip.'
                : 'One colour, one action: the highest-EV choice. Where fold, call and raise are within noise of each other (most of the limped chart) that pick is close to a coin flip, so read the Mixed view for the stable answer.'}{' '}
              Raising past 1× pot and jamming are never the best size here: 100 units deep they need almost the
              whole field to fold, and it does not. Every seat is solved at the same fixed size, so the seats
              compare directly. The late seats open narrower because a raise earns little where the ante pot
              already pays: the button and the blinds are last to act preflop, so a raise from them mostly
              grows a pot they were getting a full share of for one ante, and their fold equity is close to
              nothing with the blinds closing so cheaply.
            </div>
          </div>

          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
            <div className="mb-1 text-xs font-semibold text-slate-200">{hover ?? 'Hover a hand'}</div>
            {hovered ? (
              mode === 'mixed' && hoverMix ? (
                <div className="space-y-1.5 text-[11px] tabular-nums">
                  {(
                    [
                      ['Fold', hoverMix[0], SWATCH.fold],
                      ['Call / Check', hoverMix[1], SWATCH.call],
                      [raiseLabel, hoverMix[2], raiseColour],
                    ] as const
                  ).map(([label, v, colour]) => (
                    <div key={label}>
                      <div className="flex justify-between text-slate-400">
                        <span>{label}</span>
                        <span>{pctInt(v)}</span>
                      </div>
                      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[#242a31]">
                        <div className="h-full rounded-full" style={{ width: `${100 * v}%`, background: colour }} />
                      </div>
                    </div>
                  ))}
                  <div className="pt-1 text-[10px] leading-relaxed text-slate-600">
                    {combosOf(hover ?? '')} combos · best single action {actionWord(decide(hovered).action)} (
                    {fmt(decide(hovered).ev)})
                  </div>
                </div>
              ) : (
              <div className="space-y-0.5 text-[11px] tabular-nums">
                <div className="text-slate-300">
                  {actionWord(decide(hovered).action)}{' '}
                  <span className="text-slate-500">({fmt(decide(hovered).ev)})</span>
                </div>
                <div className="pt-1 text-slate-500">Fold {fmt(hovered[0])}</div>
                <div className="text-slate-500">Call {fmt(hovered[1])}</div>
                <div className="text-slate-500">
                  {raiseLabel} {fmt(hovered[2])}
                </div>
                <div className="pt-1 text-[10px] text-slate-600">{combosOf(hover ?? '')} combos</div>
              </div>
              )
            ) : (
              <div className="text-[11px] text-slate-500">EVs for each action appear here.</div>
            )}
          </div>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">
        Two calibrations of one model, not two answers to the same question. <span className="text-slate-400">Limp</span>{' '}
        lets everyone limp: the field then defends so wide that an open-raise mostly builds a pot the raiser owns
        1/9 of, so limping almost everything is stable and raising shrinks to a narrow denial range.{' '}
        <span className="text-slate-400">Raise-or-fold</span> bans limping, so every hand that plays pays to play,
        and the range is wide but nothing is free. Neither split is a claim about your table — how often the
        players behind raise moves the call column a lot; the ordering of hands barely moves at all.
      </p>
    </div>
  );
}
