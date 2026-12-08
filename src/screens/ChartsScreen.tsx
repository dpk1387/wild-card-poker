import { use, useMemo, useState } from 'react';
import { OPENS, THREE_BET_CUT, type Cell, type Depth, type Open, type Seat } from '../data/ranges';
import { presetLabel, resolveDataset } from '../data/presetMeta';
import { usePreset } from '../data/presetLoad';
import { loadIso } from '../data/iso';
import { useSettings } from '../settings';
import { SEATS, combosOf, handName, pctOf } from '../data/hands';
import { Btn, Segmented, cx } from '../components/ui';
import { PositionFrequencies } from '../components/PositionFrequencies';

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

const ACTIONS: Action[] = ['jam', 'raise', 'call', 'fold'];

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
/** The jam slot in a 3-bet cell: the model has no 4-bet to price, so it is never offered. */
const BANNED3 = -1e9;
const fmt = (v: number) => (v < BANNED ? '\u2014' : v.toFixed(2));
const pct1 = (v: number) => pctOf(v);

type Mode = 'pure' | 'mixed';
type Kind = 'rfi' | '3bet' | 'iso';

export default function ChartsScreen() {
  const { rules } = useSettings();
  // Every 2s/3s/4s/quads-cap combination has its own solve; it is fetched the
  // first time the tab shows it.
  const { key, exact, name: presetName } = resolveDataset(rules);
  const preset = usePreset(key);
  const iso = use(loadIso());
  const RANGES = preset.rfi;
  const THREE_BET = preset.threeBet;
  const [depth, setDepth] = useState<Depth>(100);
  const [seat, setSeat] = useState<Seat>('UTG');
  const [mode, setMode] = useState<Mode>('mixed');
  const [kind, setKind] = useState<Kind>('rfi');
  const [open, setOpen] = useState<Open>('SB');
  const [limpers, setLimpers] = useState<'1' | '2' | '3'>('1');
  const [hover, setHover] = useState<string | null>(null);
  const [showFreqs, setShowFreqs] = useState(false);

  const depthKey = String(depth);
  /** Every other seat can have opened: any seat may raise, and the hero can act again after it. */
  const opens = OPENS.filter((o) => o !== seat && THREE_BET[o]?.[depthKey]);
  const openNow = opens.includes(open) ? open : opens[0];
  const eq3 = kind === '3bet' && openNow ? THREE_BET[openNow]?.[depthKey] : undefined;
  const range = kind === 'rfi' ? RANGES.seats[seat]?.[depthKey] : undefined;

  // The stored 3-bet table is equity against the opener's range, not a chart:
  // the chart is that ranking cut by combos, exactly as build3bet() cuts it, so
  // the numbers in the app and in the solver can never drift apart.
  const chart3 = useMemo(() => {
    if (!eq3) return undefined;
    const names = Object.keys(eq3);
    const order = names.slice().sort((a, b) => eq3[b] - eq3[a]); // stable: ties keep class order
    const out: Record<string, Cell> = {};
    let combos = 0;
    for (const n of order) {
      combos += combosOf(n);
      const share = combos / 1326;
      const bet = share <= THREE_BET_CUT.bet ? 1 : 0;
      const call = share > THREE_BET_CUT.bet && share <= THREE_BET_CUT.call ? 1 : 0;
      out[n] = [BANNED3, bet, call, bet || call ? 0 : 1];
    }
    return out;
  }, [eq3]);

  // Three limpers need three seats in front of you: SB, BB and UTG never face that.
  const isoNoSeat = kind === 'iso' && limpers === '3' && SEATS.indexOf(seat) < 3;
  // The isolation solve only exists for the default rule set.
  const isoStandard =
    rules.two === 'king' &&
    rules.three === 'wild' &&
    rules.four === 'four' &&
    rules.five === 'wild' &&
    rules.six === 'natural' &&
    rules.quadsCap;
  const isoTable = kind === 'iso' && !isoNoSeat ? iso.limpers[limpers]?.[depthKey]?.[seat] : undefined;
  const isoMap = useMemo(() => {
    if (!isoTable) return undefined;
    const out: Record<string, Cell> = {};
    for (const [name, [r, c, f]] of Object.entries(isoTable)) out[name] = [BANNED3, r, c, f];
    return out;
  }, [isoTable]);

  const pureMap = kind === 'rfi' ? range?.pure : kind === '3bet' ? chart3 : isoMap;
  const mixMap = kind === 'rfi' ? range?.mix : kind === '3bet' ? chart3 : isoMap;
  const size = RANGES.size;
  const pot = RANGES.pot;
  const raiseLabel = `Raise ${size}`;
  const jamOffered = kind === 'rfi' && depth <= 50;
  const shownActions: Action[] = kind === 'rfi' ? ACTIONS : ACTIONS.filter((a) => a !== 'jam');
  const isoSize = iso.size;
  const label: Record<Action, string> = {
    jam: 'All-in',
    raise: kind === '3bet' ? '3-bet' : kind === 'iso' ? `Raise ${isoSize}` : raiseLabel,
    call: kind === '3bet' ? 'Call' : kind === 'iso' ? 'Call' : 'Call / Check',
    fold: 'Fold',
  };

  const grid = useMemo(() => {
    const rows: Array<Array<{ name: string; cell?: Cell }>> = [];
    for (let i = 0; i < 13; i++) {
      const row = [];
      for (let j = 0; j < 13; j++) {
        const name = handName(i, j);
        row.push({ name, cell: pureMap?.[name] });
      }
      rows.push(row);
    }
    return rows;
  }, [pureMap]);

  const mixOf = (name: string): Cell | undefined => mixMap?.[name];

  // Pure counts each hand once, at its best action. Mixed adds up the
  // frequencies, so a hand that folds 30% and calls 70% adds 0.3 and 0.7 of
  // its combos: the two totals still sum to the same 1,326.
  // Only the RFI solve has an average strategy to mix; ISO and 3-bet are EV
  // or equity comparisons, so they always read as pure.
  const useMix = kind === 'rfi' && mode === 'mixed';
  const summary = useMemo(() => {
    const by: Record<Action, number> = { jam: 0, raise: 0, call: 0, fold: 0 };
    if (pureMap)
      for (const [name, cell] of Object.entries(pureMap)) {
        const m = mixMap?.[name];
        if (useMix && m) ACTIONS.forEach((a, i) => (by[a] += m[i] * combosOf(name)));
        else by[decide(cell).action] += combosOf(name);
      }
    return by;
  }, [pureMap, mixMap, useMix]);

  const pct = (n: number) => `${+((100 * n) / 1326).toFixed(1)}`;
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
  const hovered = hover ? pureMap?.[hover] : undefined;
  const hoverMix = hover ? mixMap?.[hover] : undefined;
  const actionWord = (a: Action) => label[a];

  // The 3-bet view has no jam and no mixing, so the hover panel reads
  // raise / call / fold as a plain yes-no list with the equity behind it.
  const isThree = kind === '3bet';
  const hoverRows: Array<[Action, number]> = isThree
    ? ([
        ['raise', RAISE],
        ['call', CALL],
        ['fold', FOLD],
      ] as Array<[Action, number]>).map(([a, i]) => [a, (hovered?.[i] ?? 0) > 0 ? 1 : 0])
    : (useMix && hoverMix
        ? ACTIONS.map((a, i) => [a, hoverMix[i]] as const)
        : ACTIONS.map((a, i) => [a, hovered?.[i] ?? 0] as const)
      ).map(([a, v]) => [a, v] as [Action, number]);
  const hoverText = (v: number) =>
    isThree ? (v > 0 ? 'yes' : '—') : kind === 'iso' ? fmt(v) : useMix && hoverMix ? pct1(v) : fmt(v);
  const hoverFrac = (v: number) =>
    isThree ? v : kind === 'iso' ? Math.min(1, Math.max(0, v / 10)) : useMix && hoverMix ? v : Math.min(1, v / 20);

  return (
    <div className="space-y-4">
      {showFreqs && (
        <PositionFrequencies
          depth={depth}
          kind={kind === '3bet' ? '3bet' : 'rfi'}
          opener={openNow}
          rfi={RANGES.seats}
          threeBet={THREE_BET}
          size={size}
          onClose={() => setShowFreqs(false)}
        />
      )}
      <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-4">
        <div className="mb-2 text-sm font-semibold text-slate-200">
          {kind === 'rfi'
            ? 'Preflop charts — 9-max NLH, ante game'
            : kind === '3bet'
              ? 'Preflop 3-bet charts — 9-max NLH, ante game'
              : 'Isolation charts — 9-max NLH, ante game'}
        </div>
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          <span className="rounded bg-[#242a31] px-2 py-0.5 font-medium text-slate-300">
            {kind === 'iso' ? 'Solved for the standard rules' : `${exact ? 'Solved with ' : 'Showing '}${presetName}`}
          </span>
          {!exact && kind !== 'iso' && (
            <span className="text-amber-300/80">
              Your settings ({presetLabel(rules)}) have no solve of their own yet, so these grids belong to the
              closest combination that does, {presetName}.
            </span>
          )}
        </div>
        {kind === 'iso' && !isoMap && (
          <p className="mb-3 rounded-lg border border-[#5a4a2a] bg-[#2a2416] px-3 py-2 text-xs text-amber-300/90">
            {limpers === '3' && SEATS.indexOf(seat) < 3
              ? `No isolation chart for ${seat} facing three limpers: that needs three seats acting before you, so the chart starts at UTG+2.`
              : `No isolation solve for ${seat} facing ${limpers === '1' ? 'one limper' : limpers === '2' ? 'two limpers' : 'three limpers'} at ${depth} yet.`}
            {!(limpers === '3' && SEATS.indexOf(seat) < 3) && ' Pick a depth that has one.'}
          </p>
        )}
        {kind === 'iso' && !isoStandard && (
          <p className="mb-3 rounded-lg border border-[#5a4a2a] bg-[#2a2416] px-3 py-2 text-xs text-amber-300/90">
            Isolation charts exist only for the standard rules (2s not aces, 3s wild, 4s as 4s, 5s wild, 6s natural,
            quads capped), so these grids ignore your current settings ({presetLabel(rules)}).
          </p>
        )}
        {kind === 'iso' ? (
          <p className="mb-3 text-xs leading-relaxed text-slate-400">
            You are <span className="text-slate-300">{seat}</span> with {limpers === '1' ? 'one limper' : limpers === '2' ? 'two limpers' : 'three limpers'}{' '}
            in front of you; everyone behind has folded. Each limper holds the limp range its own seat solved at this
            depth. Raising costs {isoSize} into a pot of {pot + Number(limpers) * isoSize}, and the limpers call it.
            The chart is an EV comparison, not a frequency cut: a hand raises when raising beats calling, calls when
            calling beats folding, and folds only when the call loses money — which, with nine antes in the pot and one
            unit to call, is rare. There is no all-in column and no mixed view.
          </p>
        ) : kind === 'rfi' ? (
          <p className="mb-3 text-xs leading-relaxed text-slate-400">
            One equilibrium, solved at each stack depth: a {pot}-unit starting pot (one ante each plus a button ante)
            and {RANGES.depths.join(', ')} units behind. <span className="text-slate-300">Pure</span> gives each hand
            the one action with the highest EV, <span className="text-slate-300">Mixed</span> gives the frequency of
            each action from the solver's average strategy. Every share counts real combos, not one vote per one of
            the 169 classes: a pair is 6 of the 1,326 combos, a suited hand 4, an offsuit hand 12.
          </p>
        ) : (
          <p className="mb-3 text-xs leading-relaxed text-slate-400">
            You are <span className="text-slate-300">{seat}</span> facing an open from{' '}
            <span className="text-slate-300">{openNow ?? '—'}</span>, everyone else folded. The opener's range is the
            one it raises with in the RFI solve at this depth. The chart is a ranking, not a solved equilibrium: each
            hand class is ordered by its equity against that range and the order is cut by combos, so the top{' '}
            {(100 * THREE_BET_CUT.bet).toFixed(0)}% of hands 3-bet, the next slice down to{' '}
            {(100 * THREE_BET_CUT.call).toFixed(0)}% calls and the rest folds. There is no all-in column and no
            mixed view, because the model prices neither a 4-bet nor a post-flop bet. In this variant the ranking is
            not standard: hands holding a wild (2, 3, 4 or 5) jump the queue, and a big unpaired hand without one
            ranks below a small wild holding.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Chart</div>
            <Segmented<Kind>
              options={[
                { value: 'rfi', label: 'RFI', title: 'Raise first in: nobody has opened ahead of you' },
                { value: '3bet', label: '3-bet', title: 'Someone opened ahead of you: 3-bet, call or fold' },
                { value: 'iso', label: 'ISO', title: 'Limpers ahead of you: raise to isolate, call or fold' },
              ]}
              value={kind}
              onChange={(k) => {
                setKind(k);
                setHover(null);
              }}
            />
          </div>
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
            {kind !== 'iso' && (
              <Btn size="sm" className="mt-1.5 w-full" onClick={() => setShowFreqs(true)} title="Every position's action frequencies at this stack depth">
                Position summary
              </Btn>
            )}
          </div>
          {kind === 'iso' && (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Limpers</div>
              <Segmented<'1' | '2' | '3'>
                options={[
                  { value: '1', label: '1', title: 'One limper in front of you' },
                  { value: '2', label: '2', title: 'Two limpers in front of you' },
                  { value: '3', label: '3', title: 'Three limpers in front of you (UTG+2 and later)' },
                ]}
                value={limpers}
                onChange={(k) => {
                  setLimpers(k);
                  setHover(null);
                }}
              />
            </div>
          )}
          {kind === 'rfi' ? (
            <Segmented<Mode>
              options={[
                { value: 'pure', label: 'Pure', title: 'One action per hand: the highest-EV one. Where the EVs tie, which action a hand gets is arbitrary.' },
                { value: 'mixed', label: 'Mixed', title: 'Frequency of each action, from the solver\u2019s average strategy' },
              ]}
              value={mode}
              onChange={setMode}
            />
          ) : kind === '3bet' ? (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Open</div>
              <Segmented<Open>
                options={OPENS.map((o) => ({
                  value: o,
                  label: opens.includes(o) ? o : <span className="opacity-40">{o}</span>,
                  title: opens.includes(o) ? `${o} opened` : `You are ${seat}: you cannot face your own open`,
                }))}
                value={openNow ?? 'SB'}
                onChange={(o) => {
                  // A seat cannot face its own open.
                  if (!opens.includes(o)) return;
                  setOpen(o);
                  setHover(null);
                }}
              />
            </div>
          ) : null}
          <div>
            {kind !== 'rfi' && (
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {kind === 'iso' ? 'Your seat' : 'Your seat'}
              </div>
            )}
            <Segmented<Seat>
              options={SEATS.map((s) => ({
                value: s,
                label:
                  kind === 'rfi' ? (RANGES.seats[s]?.[depthKey] ? s : <span className="opacity-40">{s}</span>) : s,
                title:
                  kind === 'rfi'
                    ? RANGES.seats[s]?.[depthKey] ? s : `${s} is not solved at this depth`
                    : kind === 'iso'
                      ? `You are ${s}, facing ${limpers === '1' ? 'one limper' : limpers === '2' ? 'two limpers' : 'three limpers'} in front of you`
                      : `You are ${s}: the chart is set by the opener in the Open row`,
              }))}
              value={seat}
              onChange={(s) => {
                setSeat(s);
                setHover(null);
              }}
            />
          </div>
        </div>
        <div className="mt-2 text-[11px] text-slate-500">
          {kind === 'iso'
            ? `${seat} with ${limpers === '1' ? 'one limper' : limpers === '2' ? 'two limpers' : 'three limpers'} at ${depth} deep — EV of raising ${isoSize}, calling 1 or folding, against the limp ranges those seats solved.`
            : kind === '3bet'
            ? openNow
              ? `${seat} facing a ${openNow} open at ${depth} deep — equity against ${openNow}'s opening range, cut into 3-bet / call / fold. Every seat facing the same open reads the same column.`
              : 'Pick the seat that opened.'
            : jamOffered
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
                const showMix = kind === 'rfi' && mode === 'mixed' && mix !== undefined;
                const bg = !cell ? SWATCH.out : showMix ? mixGradient(mix!) : SWATCH[d!.action];
                return (
                  <div
                    key={`${i}-${j}`}
                    onMouseEnter={() => setHover(name)}
                    title={
                      cell
                        ? kind === '3bet'
                          ? `${name} — ${actionWord(d!.action)} vs ${openNow}'s open` +
                            `\nEquity against that range ${pctOf(eq3![name])}`
                          : showMix
                            ? `${name} — all-in ${pct1(mix![JAM])} · raise ${pct1(mix![RAISE])} · call ${pct1(mix![CALL])} · fold ${pct1(mix![FOLD])}` +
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
              {kind === '3bet' && openNow ? ` · vs ${openNow}` : ''}
            </span>
            {shownActions.map((a) => (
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
              {shownActions.map((a) => (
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
              {kind === 'iso'
                ? 'Colour is the action with the higher EV: raising when it beats calling, calling when calling beats folding. Hover a hand to see the two EVs in units; the wilds are the hands that gain most from the raise.'
                : kind === '3bet'
                ? 'Every class is ordered by its equity against the opener\u2019s range and cut by combos, so it is one band of hands, not a mix: the wilds sort to the top.'
                : useMix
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
                  {hoverRows.map(([a, v]) => (
                    <div key={a}>
                      <div className="flex justify-between text-slate-400">
                        <span>{label[a]}</span>
                        <span>{hoverText(v)}</span>
                      </div>
                      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[#242a31]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${100 * hoverFrac(v)}%`,
                            background: SWATCH[a],
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="pt-1 text-[10px] leading-relaxed text-slate-600">
                  {combosOf(hover ?? '')} combos ·{' '}
                  {kind === '3bet' && eq3 && hover
                    ? `equity ${pctOf(eq3[hover])} vs ${openNow}'s open`
                    : `best single action ${actionWord(decide(hovered).action)} (${fmt(decide(hovered).ev)})`}
                </div>
              </>
            ) : (
              <div className="text-[11px] text-slate-500">
              {kind === '3bet' ? 'The action and its equity appear here.' : 'EVs for each action appear here.'}
            </div>
            )}
          </div>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">
        {kind === 'rfi'
          ? 'One model, nine stack depths. Because nobody can bet after the flop here, an open shove only exists while the stack is a few pots deep: at 75 and above it is not offered, and the chart is raise, call or fold. At 50 and 25 the shove takes over and the raise nearly disappears. These are not claims about your table — how often the players behind call moves the call column a lot; the ordering of hands barely moves at all.'
          : kind === 'iso'
          ? 'The evs are the value of each line with no betting after the flop: raising builds a pot the limpers must defend against, calling keeps it small, and folding is zero. A hand that folds has a call that loses money, so with nine antes in the middle and one unit to call, almost everything continues — the interesting part is which hands prefer to raise, and the wilds dominate that list because the extra equity they add is worth more in a bigger pot. The limpers call with the exact range each of their seats solved at this depth, and the model does not price a raise war after your isolation.'
          : 'Every seat is here, and the hero can be any of the nine: the chart is set by the seat that opened, because the field behind is folded and the model ends at the 3-bet, so the hero\u2019s own position never enters the number. The call band is the widest guess in the model: the solver here prices no post-flop betting, so a call is worth what the hand realises after the flop, and the cut at ' +
            (100 * THREE_BET_CUT.call).toFixed(0) +
            '% of combos stands in for that. Read the 3-bet band as the hands worth taking to war and the call band as the rest that is too strong to fold.'}
      </p>
    </div>
  );
}
