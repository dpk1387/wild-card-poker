import { useMemo, useState } from 'react';
import { RANGES, type Cell, type Depth, type Seat } from '../data/ranges';
import { Segmented, cx } from '../components/ui';

/** Index into a Cell, in the order the charts print the actions. */
const JAM = 0;
const RAISE = 1;
const CALL = 2;
const FOLD = 3;
type Action = 'jam' | 'raise' | 'call' | 'fold';

const SWATCH: Record<Action | 'out', string> = {
  jam: '#7A2226',
  raise: '#CE524A',
  call: '#5AA469',
  fold: '#3D729E',
  out: '#1C1E22',
};

const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const SEATS: Seat[] = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const ACTIONS: Action[] = ['jam', 'raise', 'call', 'fold'];

function handName(i: number, j: number): string {
  if (i === j) return RANKS[i] + RANKS[j];
  return j > i ? `${RANKS[i]}${RANKS[j]}s` : `${RANKS[j]}${RANKS[i]}o`;
}

function combosOf(name: string): number {
  if (name.length === 2) return 6;
  return name.endsWith('s') ? 4 : 12;
}

/** The action with the highest EV; folding is 0 and a ban is a huge negative. */
function decide(cell: Cell): { action: Action; ev: number } {
  let action: Action = 'fold';
  let ev = cell[FOLD];
  (['jam', 'raise', 'call'] as const).forEach((a) => {
    const i = a === 'jam' ? JAM : a === 'raise' ? RAISE : CALL;
    if (cell[i] > ev) [action, ev] = [a, cell[i]];
  });
  return { action, ev };
}

/** A banned action is stored as a huge negative EV; show nothing instead. */
const BANNED = -1e6;
const fmt = (v: number) => (v < BANNED ? '\u2014' : v.toFixed(2));
const pctInt = (v: number) => `${Math.round(100 * v)}%`;

type Mode = 'pure' | 'mixed';

export default function ChartsScreen() {
  const [depth, setDepth] = useState<Depth>(100);
  const [seat, setSeat] = useState<Seat>('UTG');
  const [mode, setMode] = useState<Mode>('mixed');
  const [hover, setHover] = useState<string | null>(null);

  const depthKey = String(depth);
  const range = RANGES.seats[seat]?.[depthKey];
  const size = RANGES.size;
  const pot = RANGES.pot;
  const raiseLabel = `Raise ${size}`;
  const jamOffered = depth <= 50;
  const label: Record<Action, string> = { jam: 'All-in', raise: raiseLabel, call: 'Call / Check', fold: 'Fold' };

  const grid = useMemo(() => {
    const rows: Array<Array<{ name: string; cell?: Cell }>> = [];
    for (let i = 0; i < 13; i++) {
      const row = [];
      for (let j = 0; j < 13; j++) {
        const name = handName(i, j);
        row.push({ name, cell: range?.pure[name] });
      }
      rows.push(row);
    }
    return rows;
  }, [range]);

  const mixOf = (name: string): Cell | undefined => range?.mix[name];

  // Pure counts each hand once, at its best action. Mixed adds up the
  // frequencies, so a hand that folds 30% and calls 70% adds 0.3 and 0.7 of
  // its combos: the two totals still sum to the same 1,326.
  const summary = useMemo(() => {
    const by: Record<Action, number> = { jam: 0, raise: 0, call: 0, fold: 0 };
    if (range)
      for (const [name, cell] of Object.entries(range.pure)) {
        const m = range.mix[name];
        if (mode === 'mixed' && m) ACTIONS.forEach((a, i) => (by[a] += m[i] * combosOf(name)));
        else by[decide(cell).action] += combosOf(name);
      }
    return by;
  }, [range, mode]);

  const pct = (n: number) => ((100 * n) / 1326).toFixed(1);
  const combos = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });

  /** A four-way split of the cell, left to right: jam, raise, call, fold. */
  const mixGradient = (m: Cell) => {
    let at = 0;
    const stops: string[] = [];
    ACTIONS.forEach((a, i) => {
      const next = Math.min(100, at + Math.max(0, m[i] * 100));
      stops.push(`${SWATCH[a]} ${at}% ${next}%`);
      at = next;
    });
    return `linear-gradient(to right, ${stops.join(', ')}, ${SWATCH.fold} ${at}% 100%)`;
  };
  const hovered = hover && range ? range.pure[hover] : undefined;
  const hoverMix = hover && range ? range.mix[hover] : undefined;
  const actionWord = (a: Action) => label[a];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-4">
        <div className="mb-2 text-sm font-semibold text-slate-200">Preflop charts — 9-max NLH, ante game</div>
        <p className="mb-3 text-xs leading-relaxed text-slate-400">
          One equilibrium, solved at each stack depth: a {pot}-unit starting pot (one ante each plus a button ante)
          and {RANGES.depths.join(', ')} units behind. <span className="text-slate-300">Pure</span> gives each hand
          the one action with the highest EV, <span className="text-slate-300">Mixed</span> gives the frequency of
          each action from the solver's average strategy. Every share counts real combos, not one vote per one of
          the 169 classes: a pair is 6 of the 1,326 combos, a suited hand 4, an offsuit hand 12.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Stack depth</div>
            <Segmented<Depth>
              options={RANGES.depths.map((d) => ({
                value: d,
                label: String(d),
                title: `${d} antes behind — ${(d / pot).toFixed(1)}× the starting pot`,
              }))}
              value={depth}
              onChange={(d) => {
                setDepth(d);
                setHover(null);
              }}
            />
          </div>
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
              label: RANGES.seats[s]?.[depthKey] ? s : <span className="opacity-40">{s}</span>,
              title: RANGES.seats[s]?.[depthKey] ? s : `${s} is not solved at this depth`,
            }))}
            value={seat}
            onChange={(s) => {
              setSeat(s);
              setHover(null);
            }}
          />
        </div>
        <div className="mt-2 text-[11px] text-slate-500">
          {jamOffered
            ? `At ${depth} deep the open shove is a real action: ${(depth / pot).toFixed(1)}× the pot.`
            : `At ${depth} deep the open shove is not offered: ${(depth / pot).toFixed(0)}× the pot is a pure bluff, so the chart is jam-free by construction.`}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_255px]">
        <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
          <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-[3px]">
            {grid.map((row, i) =>
              row.map(({ name, cell }, j) => {
                const d = cell ? decide(cell) : null;
                const mix = cell ? mixOf(name) : undefined;
                const showMix = mode === 'mixed' && mix !== undefined;
                const bg = !cell ? SWATCH.out : showMix ? mixGradient(mix!) : SWATCH[d!.action];
                return (
                  <div
                    key={`${i}-${j}`}
                    onMouseEnter={() => setHover(name)}
                    title={
                      cell
                        ? showMix
                          ? `${name} — all-in ${pctInt(mix![JAM])} · raise ${pctInt(mix![RAISE])} · call ${pctInt(mix![CALL])} · fold ${pctInt(mix![FOLD])}` +
                            `\nAverage strategy; best single action ${actionWord(d!.action)} (EV ${fmt(d!.ev)})`
                          : `${name} — ${actionWord(d!.action)} (EV ${fmt(d!.ev)})` +
                            `\nAll-in ${fmt(cell[JAM])} · Raise ${fmt(cell[RAISE])} · Call ${fmt(cell[CALL])} · Fold ${fmt(cell[FOLD])}`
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
            <span className="whitespace-nowrap text-slate-400">
              {seat} · {depth}
            </span>
            {ACTIONS.map((a) => (
              <span key={a} className="whitespace-nowrap">
                {label[a]} {pct(summary[a])}%
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
            <div className="mb-2 text-xs font-semibold text-slate-200">Key</div>
            <ul className="space-y-1.5 text-[11px]">
              {ACTIONS.map((a) => (
                <li key={a} className={cx('flex items-center gap-2', a === 'jam' && !jamOffered ? 'opacity-50' : '')}>
                  <span className="h-3 w-3 shrink-0 rounded-[2px]" style={{ background: SWATCH[a] }} />
                  <span className="flex-1 whitespace-nowrap text-slate-300">{label[a]}</span>
                  <span className="whitespace-nowrap tabular-nums text-slate-500">
                    {a === 'jam' && !jamOffered ? (
                      <span className="text-slate-600">not offered</span>
                    ) : (
                      <>
                        {pct(summary[a])}% <span className="text-slate-600">· {combos(summary[a])}</span>
                      </>
                    )}
                  </span>
                </li>
              ))}
              <li className="flex items-center gap-2 opacity-70">
                <span
                  className="h-3 w-3 shrink-0 rounded-[2px] border border-[#363c45]"
                  style={{ background: SWATCH.out }}
                />
                <span className="flex-1 whitespace-nowrap text-slate-400">Out of range</span>
                <span className="whitespace-nowrap text-[10px] text-slate-500">no data</span>
              </li>
            </ul>
            <div className="mt-2 border-t border-[#242a31] pt-2 text-[10px] leading-relaxed text-slate-500">
              {mode === 'mixed'
                ? 'Mixed paints each hand with its frequency split, left to right: all-in, raise, call, fold. A hand only mixes when the EV gap between its actions is inside the sampling noise.'
                : 'One colour, one action: the highest-EV choice. Where two actions are within noise of each other that pick is close to a coin flip, so read the Mixed view for the stable answer.'}{' '}
              The button and the blinds do not open wider than the seats in front of them: with no post-flop betting a
              raise only builds a pot the last seats already own a full share of.
            </div>
          </div>

          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
            <div className="mb-1 text-xs font-semibold text-slate-200">{hover ?? 'Hover a hand'}</div>
            {hovered ? (
              <>
                <div className="space-y-1.5 text-[11px] tabular-nums">
                  {(mode === 'mixed' && hoverMix
                    ? ACTIONS.map((a, i) => [a, hoverMix[i]] as const)
                    : ACTIONS.map((a, i) => [a, hovered[i]] as const)
                  ).map(([a, v]) => (
                    <div key={a}>
                      <div className="flex justify-between text-slate-400">
                        <span>{label[a]}</span>
                        <span>{mode === 'mixed' && hoverMix ? pctInt(v) : fmt(v)}</span>
                      </div>
                      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[#242a31]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${100 * Math.min(1, Math.max(0, mode === 'mixed' && hoverMix ? v : v / 20))}%`,
                            background: SWATCH[a],
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="pt-1 text-[10px] leading-relaxed text-slate-600">
                  {combosOf(hover ?? '')} combos · best single action {actionWord(decide(hovered).action)} (
                  {fmt(decide(hovered).ev)})
                </div>
              </>
            ) : (
              <div className="text-[11px] text-slate-500">EVs for each action appear here.</div>
            )}
          </div>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">
        One model, nine stack depths. Because nobody can bet after the flop here, an open shove only exists while the
        stack is a few pots deep: at 75 and above it is not offered, and the chart is raise, flat-call or fold. At 50
        and 25 the shove takes over and the raise nearly disappears. These are not claims about your table — how often
        the players behind call moves the call column a lot; the ordering of hands barely moves at all.
      </p>
    </div>
  );
}
