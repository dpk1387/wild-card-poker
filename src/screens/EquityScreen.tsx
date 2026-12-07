import { use, useState } from 'react';
import { ATC_COMBOS, ATC_TRIALS } from '../data/atc';
import { labelForKey, presetLabel, resolvePreset } from '../data/presetMeta';
import { loadPreset } from '../data/presetLoad';
import { OPENS, type Depth, type Seat } from '../data/ranges';
import { useSettings } from '../settings';
import { RANKS, SEATS, combosOf, handName, pctOf } from '../data/hands';
import { Panel, Segmented, cx } from '../components/ui';

type Vs = 'atc' | 'range';

/** Colours run maroon → steel blue → green, so worse is redder and the whole grid is comparable. */
function heat(frac: number): string {
  const stops: Array<[number, [number, number, number]]> = [
    [0, [122, 34, 38]],
    [0.5, [61, 114, 158]],
    [1, [46, 122, 84]],
  ];
  const t = Math.min(1, Math.max(0, (frac - 0.32) / (0.84 - 0.32)));
  const k = t <= 0.5 ? 0 : 1;
  const [p, a] = stops[k];
  const [, b] = stops[k + 1];
  const u = (t - p) / 0.5;
  const mix = a.map((v, i) => Math.round(v + (b[i] - v) * u));
  return `rgb(${mix[0]} ${mix[1]} ${mix[2]})`;
}

const GRID = RANKS.map((_, i) => RANKS.map((__, j) => handName(i, j)));

export default function EquityScreen() {
  const { rules } = useSettings();
  const { key, exact } = resolvePreset(rules);
  const preset = use(loadPreset(key));
  const atc = preset.atc;
  const label = labelForKey(key);
  const presetName = label;
  const THREE_BET = preset.threeBet;
  const RANGES = preset.rfi;
  const [vs, setVs] = useState<Vs>('atc');
  const [open, setOpen] = useState<Seat>('SB');
  const [depth, setDepth] = useState<Depth>(100);
  const [hover, setHover] = useState<string | null>(null);

  const depthKey = String(depth);
  const opens = OPENS.filter((o) => THREE_BET[o]?.[depthKey]);
  const openNow = opens.includes(open) ? open : opens[0];
  const rangeEq = openNow ? THREE_BET[openNow]?.[depthKey] : undefined;

  /** Shares of 1 for every class, or undefined where there is no number. */
  const eqOf = (name: string): number | undefined => {
    if (vs === 'atc') {
      const v = atc[name];
      return v === undefined ? undefined : v / 100;
    }
    return rangeEq?.[name];
  };

  const values = GRID.flat().map(eqOf).filter((v): v is number => v !== undefined);
  const lo = values.length ? Math.min(...values) : 0;
  const hi = values.length ? Math.max(...values) : 1;
  const loHand = GRID.flat().find((n) => eqOf(n) === lo) ?? '';
  const hiHand = GRID.flat().find((n) => eqOf(n) === hi) ?? '';
  const hoverEquity = hover ? eqOf(hover) : undefined;

  // The shape of the ATC grid moves with the wild-2 setting, so the note does too.
  const fourNote =
    rules.four === 'ace'
      ? ' 4s can be aces, so aces are no longer capped by the 2s setting alone.'
      : rules.four === 'natural'
        ? ' 4s natural removes the bug: A4 no longer reaches a straight or flush it could not hold, and 44 is a plain pair.'
        : '';
  const threeNote =
    rules.three === 'uncounted'
      ? ' A 3 that changes suit no longer counts as wild, so 33 sits with the ordinary pairs.'
      : rules.three === 'natural'
        ? ' 3s natural removes the third wild rank: 33 is an ordinary pair and only 2s and 5s lift the scale.'
        : '';
  const fiveNatural = rules.five === 'natural';
  const capNote = rules.quadsCap ? ', though the quads cap pulls the wild pairs back towards the field' : '';
  const atcNote =
    (rules.two === 'natural'
      ? fiveNatural
        ? 'With 2s and 5s natural there is no free rank at all: aces lead, and 22 and 55 are ordinary pairs.'
        : 'With 2s natural there is no free rank upgrade: aces lead, 55 is the one wild pair, and 22 is an ordinary pair.'
      : fiveNatural
        ? `Only the 2s are wild here: every 2 starts near the top and 22 is the strongest hand in the game${capNote || ' because a pair of wild 2s already makes quads or better'}, while a 5 is just a 5 and 55 sits among the ordinary pairs.`
        : `The wild ranks dominate this scale: every 2 and 5 starts near the top, and 22 is the strongest hand in the game${rules.quadsCap ? ', though the quads cap pulls the wild pairs back towards the field' : ' because a pair of wilds already makes quads or better'}.`) +
    threeNote +
    fourNote;

  const caption =
    vs === 'atc'
      ? `Each square is that starting hand against one random hand (any two cards), heads-up, five cards to come. ${atcNote}`
      : `Each square is that starting hand against the range ${openNow ?? '—'} opens with at ${depth} deep, from the same solve the Charts tab uses.`;

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Vs</div>
            <Segmented<Vs>
              options={[
                { value: 'atc', label: 'ATC', title: 'Against any two cards: a random hand' },
                { value: 'range', label: 'Range', title: 'Against the range a seat opens with' },
              ]}
              value={vs}
              onChange={(v) => {
                setVs(v);
                setHover(null);
              }}
            />
          </div>
          {vs === 'range' && (
            <>
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">vs</div>
                <Segmented<Seat>
                  options={SEATS.map((s) => ({
                    value: s,
                    label: opens.includes(s) ? s : <span className="opacity-40">{s}</span>,
                    title: opens.includes(s) ? `${s} opened` : `${s} has no solve at this depth`,
                  }))}
                  value={openNow ?? '—'}
                  onChange={(s) => {
                    if (!opens.includes(s)) return;
                    setOpen(s);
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
                    title: `${d} antes behind`,
                  }))}
                  value={depth}
                  onChange={(d) => {
                    setDepth(d);
                    setHover(null);
                  }}
                />
              </div>
            </>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          <span className="rounded bg-[#242a31] px-2 py-0.5 font-medium text-slate-300">
            {exact ? 'Solved with ' : 'Showing '}
            {label}
          </span>
          {!exact && (
            <span className="text-amber-300/80">
              Your settings ({presetLabel(rules)}) have no solve of their own yet, so these numbers belong to the
              closest combination that does, {presetName}.
            </span>
          )}
        </div>
        <div className="mt-2 text-[11px] leading-relaxed text-slate-500">
          {caption}
          {vs === 'atc'
            ? ` ${ATC_TRIALS.toLocaleString('en-US')} trials for each of the ${ATC_COMBOS.toLocaleString('en-US')} combos, averaged into the 169 classes: read these as whole percents.`
            : ' Your seat does not move the number: it is a property of the vs range, and the seats behind the open have folded.'}
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_255px]">
        <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
          <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-[3px]">
            {GRID.map((row, i) =>
              row.map((name, j) => {
                const eq = eqOf(name);
                return (
                  <div
                    key={`${i}-${j}`}
                    onMouseEnter={() => setHover(name)}
                    title={
                      eq === undefined
                        ? name
                        : `${name} — ${pctOf(eq)} equity\n${combosOf(name)} combos`
                    }
                    className={cx(
                      'flex aspect-square cursor-default flex-col items-center justify-center rounded-[3px] text-[10px] font-semibold leading-none tracking-tight',
                      hover === name ? 'ring-1 ring-white/80' : '',
                    )}
                    style={{
                      background: eq === undefined ? '#1C1E22' : heat(eq),
                      color: eq === undefined ? '#5a6572' : '#f4f6f8',
                      textShadow: '0 1px 1px rgba(0,0,0,0.35)',
                    }}
                  >
                    <span>{name}</span>
                    <span className="mt-0.5 text-[9px] font-normal opacity-85 tabular-nums">
                      {eq === undefined ? '—' : `${Math.round(100 * eq)}%`}
                    </span>
                  </div>
                );
              }),
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <span className="whitespace-nowrap">
              {vs === 'atc' ? 'vs any two cards' : `vs ${openNow ?? '—'} · ${depth}`}
            </span>
            <span className="whitespace-nowrap text-slate-500">
              best <span className="text-slate-300">{hiHand}</span> {pctOf(hi)} · worst{' '}
              <span className="text-slate-300">{loHand}</span> {pctOf(lo)}
            </span>
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
            <div className="mb-2 text-xs font-semibold text-slate-200">Equity scale</div>
            <div className="h-2.5 w-full overflow-hidden rounded-full">
              <div
                className="h-full w-full"
                style={{
                  background: `linear-gradient(90deg, ${heat(0.32)}, ${heat(0.5)}, ${heat(0.58)}, ${heat(0.7)}, ${heat(0.84)})`,
                }}
              />
            </div>
            <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-500">
              <span>32%</span>
              <span>58%</span>
              <span>84%</span>
            </div>
            <div className="mt-2 border-t border-[#242a31] pt-2 text-[10px] leading-relaxed text-slate-500">
              {vs === 'atc'
                ? atcNote
                : 'Against a real opening range the floor rises: the weakest offsuit hands sit in the thirties and forties, and the wild pairs still tower over everything else.'}
            </div>
          </div>

          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
            <div className="mb-1 flex items-baseline justify-between">
              <span className="text-xs font-semibold text-slate-200">{hover ?? 'Hover a hand'}</span>
              {hover && <span className="text-[10px] text-slate-500">{combosOf(hover)} combos</span>}
            </div>
            {hover && hoverEquity !== undefined ? (
              <>
                <div className="text-lg font-semibold tabular-nums text-slate-100">{pctOf(hoverEquity)}</div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#242a31]">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${100 * hoverEquity}%`, background: heat(hoverEquity) }}
                  />
                </div>
                <div className="mt-2 text-[10px] leading-relaxed text-slate-500">
                  {vs === 'atc'
                    ? 'Equity against one random hand, both hands played to showdown.'
                    : `Equity against everything ${openNow ?? '—'} opens with at ${depth} deep, played to showdown.`}
                </div>
              </>
            ) : (
              <div className="text-[11px] text-slate-500">
                {hover ? 'No number for this hand.' : 'Move over a square to read its equity.'}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3 text-[10px] leading-relaxed text-slate-500">
            Equity is the share of the pot a hand wins at showdown, chops included, with no betting. It is not the same
            as the EV bars on the Charts tab: a hand can win less than half the time and still be worth raising,
            because the betting takes the pot away from hands that would have got there.
          </div>
        </div>
      </div>
    </div>
  );
}
