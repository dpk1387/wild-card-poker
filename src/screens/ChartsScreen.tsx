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

export default function ChartsScreen() {
  const [eq, setEq] = useState<EqKey>('limp');
  const [seat, setSeat] = useState<Seat>('UTG');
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

  const summary = useMemo(() => {
    const by: Record<Action, number> = { fold: 0, call: 0, raise: 0 };
    if (range) for (const [name, cell] of Object.entries(range.cells)) by[decide(cell).action] += combosOf(name);
    return by;
  }, [range]);

  const pct = (n: number) => ((100 * n) / 1326).toFixed(1);
  const combos = (n: number) => n.toLocaleString('en-US');
  const hovered = hover && range ? range.cells[hover] : undefined;
  const actionWord = (a: Action) => (a === 'raise' ? raiseLabel : a === 'fold' ? 'Fold' : 'Call');

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-4">
        <div className="mb-2 text-sm font-semibold text-slate-200">Preflop charts — 9-max NLH, ante game</div>
        <p className="mb-3 text-xs leading-relaxed text-slate-400">
          Solved for a {RANGES.pot}-unit starting pot (one ante each plus a button ante), 100 units deep, with
          unmixed (pure) strategies. Raise sizes are in antes: <span className="text-slate-300">Raise {size}</span>{' '}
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
                const bg = !cell ? SWATCH.out : d!.action === 'fold' ? SWATCH.fold : d!.action === 'call' ? SWATCH.call : raiseColour;
                return (
                  <div
                    key={`${i}-${j}`}
                    onMouseEnter={() => setHover(name)}
                    title={
                      cell
                        ? `${name} — ${actionWord(d!.action)} (EV ${fmt(d!.ev)})` +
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
