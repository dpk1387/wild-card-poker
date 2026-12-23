import { useEffect, useState } from 'react';
import { ATC_COMBOS, ATC_TRIALS } from '../data/atc';
import { presetLabel, resolveDataset } from '../data/presetMeta';
import { usePreset } from '../data/presetLoad';
import { OPENS, type Depth, type Seat } from '../data/ranges';
import { useSettings } from '../settings';
import { RANKS, SEATS, combosOf, handName, pctOf } from '../data/hands';
import type { FieldCell } from '../engine/equity';
import { ruleKey } from '../engine/rules';
import { Btn, Panel, Segmented, cx } from '../components/ui';
import { heat } from './MatchupScreen';

type Vs = 'atc' | 'range' | 'field';

const NAMES = RANKS.flatMap((_, i) => RANKS.map((__, j) => handName(i, j)));
/** Trials per concrete combo in a live Vs N solve: 8,000-24,000 boards stand behind a class. */
const TRIALS_PER_COMBO = 2000;
/** Solved Vs N grids, keyed by the rules and the opponent count, kept for the session. */
const FIELD_CACHE = new Map<string, Array<FieldCell | null>>();
const FIELD_LOCAL_PREFIX = 'wild-card-poker.atceq.v3.';
/** Gradient stretch for Vs N: equity is measured against the equal share 1/(opp+1), so x2.4 of fair is the top colour. */
const fieldHeat = (eq: number, opp: number): string => heat(Math.min(1, (eq * (opp + 1)) / 2.4));
const pct1 = (frac: number): string => `${(100 * frac).toFixed(1)}%`;

const GRID = RANKS.map((_, i) => RANKS.map((__, j) => handName(i, j)));

export default function EquityScreen() {
  const { rules } = useSettings();
  const { key, exact, name: presetName } = resolveDataset(rules);
  const preset = usePreset(key);
  const atc = preset.atc;
  const THREE_BET = preset.threeBet;
  const RANGES = preset.rfi;
  const [vs, setVs] = useState<Vs>('atc');
  const [opp, setOpp] = useState(2);
  const [fieldCells, setFieldCells] = useState<Array<FieldCell | null>>(() => new Array(169).fill(null));
  const [showFieldList, setShowFieldList] = useState(false);
  const [copiedFieldList, setCopiedFieldList] = useState(false);
  const [open, setOpen] = useState<Seat>('SB');
  const [depth, setDepth] = useState<Depth>(100);
  const [hover, setHover] = useState<string | null>(null);

  const depthKey = String(depth);
  const opens = OPENS.filter((o) => THREE_BET[o]?.[depthKey]);
  const openNow = opens.includes(open) ? open : opens[0];
  const rangeEq = openNow ? THREE_BET[openNow]?.[depthKey] : undefined;


  const fieldKey = `${ruleKey(rules)}|fh|vs${opp}`;
  const fieldFilled = fieldCells.reduce<number>((n, v) => n + (v === null ? 0 : 1), 0);
  const fieldReady = vs === 'field' && fieldFilled === 169;
  const fieldHover = hover ? fieldCells[NAMES.indexOf(hover)] : null;
  const fieldText = fieldReady
    ? [`Equity vs ${opp} random hands (ATC):`, ...NAMES.map((name, i) => {
        const c = fieldCells[i] as FieldCell;
        return `${name}: win ${pct1(c.win)}, split ${pct1(c.chop)}, loss ${pct1(c.loss)}, equity ${pct1(c.share)} (vs ${opp} random hands)`;
      })].join('\n')
    : '';

  // Live Vs N solve: blank grid, four workers fill it square by square, wild
  // classes cost more so the starting blocks are weighted and a finished
  // worker steals one square at a time, mirroring the Heads-up tab.
  useEffect(() => {
    if (vs !== 'field') return;
    const cached = FIELD_CACHE.get(fieldKey);
    if (cached) {
      setFieldCells(cached.slice());
      return;
    }
    try {
      const raw = window.localStorage.getItem(FIELD_LOCAL_PREFIX + fieldKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Array<[number, number, number, number, number]>;
        if (Array.isArray(parsed) && parsed.length === 169 && parsed.every((r) => Array.isArray(r) && r.every((v) => Number.isFinite(v)))) {
          const restored = parsed.map(([share, win, chop, loss, trials]) => ({ share, win, chop, loss, trials }));
          FIELD_CACHE.set(fieldKey, restored);
          setFieldCells(restored.slice());
          return;
        }
      }
    } catch { /* storage is optional */ }

    let cancelled = false;
    const liveWorkers: Worker[] = [];
    const startLive = () => {
    const out: Array<FieldCell | null> = new Array(169).fill(null);
    setFieldCells(out.slice());
    const n = Math.max(1, Math.min(4, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4));
    const wildWeights: Record<string, number> = { '2': 230, '3': 120, '4': 210, '5': 260 };
    const handWildCost = (name: string) => {
      const ranks = [...name].filter((rank) => wildWeights[rank] !== undefined);
      return ranks.reduce((cost, rank) => cost + wildWeights[rank], 0) + (ranks.length === 2 ? 150 : 0);
    };
    const costs = NAMES.map((name) => combosOf(name) * (100 + handWildCost(name)));
    const totalCost = costs.reduce((sum, cost) => sum + cost, 0);
    const targetCost = totalCost / n;
    const blocks = [] as Array<{ start: number; end: number; next: number; active: boolean; worker: Worker | null }>;
    let blockStart = 0;
    let accumulated = 0;
    for (let w = 0; w < n; w++) {
      const remainingBlocks = n - w;
      const target = w === n - 1 ? totalCost : targetCost * (w + 1);
      while (blockStart < 169 - (remainingBlocks - 1) && accumulated + costs[blockStart] <= target) {
        accumulated += costs[blockStart++];
      }
      const start = w === 0 ? 0 : blocks[w - 1].end;
      blocks.push({ start, end: blockStart, next: start, active: false, worker: null });
    }
    blocks[n - 1].end = 169;
    let finishedWorkers = 0;
    let nextJob = 0;
    const complete = () => {
      finishedWorkers++;
      if (finishedWorkers === workers.length) {
        FIELD_CACHE.set(fieldKey, out.slice());
        try {
          window.localStorage.setItem(FIELD_LOCAL_PREFIX + fieldKey, JSON.stringify(out.map((c) => (c ? [c.share, c.win, c.chop, c.loss, c.trials] : null))));
        } catch { /* storage is optional */ }
      }
    };
    const assign = (worker: Worker, start: number, end: number) => {
      if (start >= end) return complete();
      worker.postMessage({ id: nextJob++, names: NAMES, start, end, opponents: opp, trialsPerCombo: TRIALS_PER_COMBO, rules, fhOverFlush: true, seed: 987654321 + opp * 1000003 });
    };
    const stealOne = (worker: Worker, thief: number) => {
      for (let other = 0; other < blocks.length; other++) {
        const block = blocks[other];
        if (other === thief || !block.active || block.end - block.next < 2) continue;
        const stolen = block.end - 1;
        const owner = block.worker;
        block.end = stolen;
        if (owner) owner.postMessage({ type: 'cut', end: stolen });
        assign(worker, stolen, stolen + 1);
        return true;
      }
      return false;
    };
    const workers = liveWorkers;
    for (let w = 0; w < n; w++) {
      const worker = new Worker(new URL('../workers/atc.worker.ts', import.meta.url), { type: 'module' });
      workers.push(worker);
      blocks[w].active = true;
      blocks[w].worker = worker;
      const block = blocks[w];
      worker.onmessage = (ev: MessageEvent) => {
        if (cancelled) return;
        const msg = ev.data as { type: string; index?: number; cell?: FieldCell };
        if (msg.type === 'cell' && msg.index !== undefined && msg.cell) {
          out[msg.index] = msg.cell;
          if (msg.index >= block.next && msg.index < block.end) block.next = msg.index + 1;
          setFieldCells(out.slice());
        } else if (msg.type === 'done') {
          block.active = false;
          if (!stealOne(worker, w)) complete();
        }
      };
      worker.onerror = () => { cancelled = true; worker.terminate(); };
      assign(worker, block.start, block.end);
    }
    };
    // Pre-solved grids ship for the default rules; the file's key must match
    // the current settings exactly, otherwise fall back to the live solve.
    if (opp >= 2 && opp <= 8) {
      fetch(`/field/vs${opp}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled) return;
          const rows = data && data.key === fieldKey && Array.isArray(data.cells) && data.cells.length === 169 ? data.cells : null;
          if (!rows || !rows.every((r: unknown) => Array.isArray(r) && r.every((v) => Number.isFinite(v)))) { startLive(); return; }
          const restored = rows.map(([share, win, chop, loss, trials]: [number, number, number, number, number]) => ({ share, win, chop, loss, trials }));
          FIELD_CACHE.set(fieldKey, restored);
          try { window.localStorage.setItem(FIELD_LOCAL_PREFIX + fieldKey, JSON.stringify(rows)); } catch { /* storage is optional */ }
          setFieldCells(restored.slice());
        })
        .catch(() => { if (!cancelled) startLive(); });
    } else {
      startLive();
    }
    return () => {
      cancelled = true;
      for (const w of liveWorkers) w.terminate();
    };
    // fieldKey carries the rules and the opponent count; `rules`/`opp` are not compared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vs, fieldKey]);

  /** Shares of 1 for every class, or undefined where there is no number. */
  const eqOf = (name: string): number | undefined => {
    if (vs === 'field') return fieldCells[NAMES.indexOf(name)]?.share;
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

  // The grid's shape depends on which ranks are wild, so the note is read off the rules
  // rather than written per combination.
  const wild = [
    rules.two !== 'natural' ? 2 : null,
    rules.three !== 'natural' ? 3 : null,
    rules.four !== 'natural' ? 4 : null,
    rules.five !== 'natural' ? 5 : null,
  ].filter((r): r is number => r !== null);
  const wildName = wild.map((r) => `${r}s`);
  const wildNote = wildName.length
    ? `Wild in this game: ${wildName.slice(0, -1).join(', ')}${wildName.length > 1 ? ' and ' : ''}${wildName[wildName.length - 1]}.`
    : 'No rank is wild in this game: every hand is a plain short-deck holding.';
  const capNote =
    rules.quadsCap && wild.length
      ? ' The quads cap (rule 9.1) lets a single wild stand for only one card of the four.'
      : '';
  const atcNote = wildNote + capNote;

  const caption =
    vs === 'field'
      ? `Each square is that starting hand against ${opp} random hands (any two cards each), five cards to come, solved under your current settings: ${atcNote}`
      : vs === 'atc'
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
                { value: 'field', label: 'Vs N players', title: 'Against 2-8 random hands; pick the count on the right' },
              ]}
              value={vs}
              onChange={(v) => {
                setVs(v);
                setHover(null);
              }}
            />
          </div>
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Vs players (ATC)</div>
            <Segmented<number>
              options={[2, 3, 4, 5, 6, 7, 8].map((k) => ({
                value: k,
                label: `Vs ${k}`,
                title: `Equity against ${k} random hands`,
              }))}
              value={vs === 'field' ? opp : -1}
              onChange={(k) => {
                setOpp(k);
                setVs('field');
                setHover(null);
                setShowFieldList(false);
                setCopiedFieldList(false);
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
        {vs !== 'field' && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          <span className="rounded bg-[#242a31] px-2 py-0.5 font-medium text-slate-300">
            {exact ? 'Solved with ' : 'Showing '}
            {presetName}
          </span>
          {!exact && (
            <span className="text-amber-300/80">
              Your settings ({presetLabel(rules)}) have no solve of their own yet, so these numbers belong to the
              closest combination that does, {presetName}.
            </span>
          )}
        </div>
        )}
        <div className="mt-2 text-[11px] leading-relaxed text-slate-500">
          {caption}
          {vs === 'field'
            ? ` Solved ahead of time for the default rules; under other settings it solves live in your browser: ${TRIALS_PER_COMBO.toLocaleString('en-US')} trials for each of the ${ATC_COMBOS.toLocaleString('en-US')} combos against ${opp} random hands, averaged into the 169 classes (${(4 * TRIALS_PER_COMBO).toLocaleString('en-US')}-${(12 * TRIALS_PER_COMBO).toLocaleString('en-US')} boards behind a square): read these as whole percents.${fieldFilled === 169 ? '' : ' The grid fills as it solves and the result is kept for next time.'}`
            : vs === 'atc'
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
                        : vs === 'field' && fieldCells[NAMES.indexOf(name)]
                          ? `${name} — ${pctOf(eq)} equity vs ${opp} random hands\nwin ${pct1(fieldCells[NAMES.indexOf(name)]!.win)} · split ${pct1(fieldCells[NAMES.indexOf(name)]!.chop)} · loss ${pct1(fieldCells[NAMES.indexOf(name)]!.loss)}\n${combosOf(name)} combos, ${fieldCells[NAMES.indexOf(name)]!.trials.toLocaleString('en-US')} boards`
                          : `${name} — ${pctOf(eq)} equity\n${combosOf(name)} combos`
                    }
                    className={cx(
                      'flex aspect-square cursor-default flex-col items-center justify-center rounded-[3px] text-[10px] font-semibold leading-none tracking-tight',
                      hover === name ? 'ring-1 ring-white/80' : '',
                    )}
                    style={{
                      background: eq === undefined ? '#1C1E22' : vs === 'field' ? fieldHeat(eq, opp) : heat(eq),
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
              {vs === 'field' ? `vs ${opp} random hands` : vs === 'atc' ? 'vs any two cards' : `vs ${openNow ?? '—'} · ${depth}`}
            </span>
            <span className="whitespace-nowrap text-slate-500">
              {vs === 'field' && fieldFilled < 169
                ? `solving… ${fieldFilled} of 169 squares`
                : values.length
                  ? (<>best <span className="text-slate-300">{hiHand}</span> {pctOf(hi)} · worst <span className="text-slate-300">{loHand}</span> {pctOf(lo)}</>)
                  : ''}
            </span>
          </div>

          {vs === 'field' && (
            <div className="mt-3 border-t border-[#242a31] pt-3">
              <div className="flex items-center gap-2">
                <Btn
                  size="sm"
                  disabled={!fieldReady}
                  onClick={() => setShowFieldList((v) => !v)}
                >
                  {showFieldList ? 'Hide list' : 'Show list'}
                </Btn>
                <Btn
                  size="sm"
                  disabled={!fieldReady}
                  onClick={() => {
                    if (!fieldReady) return;
                    void navigator.clipboard?.writeText(fieldText).then(
                      () => setCopiedFieldList(true),
                      () => setCopiedFieldList(false),
                    );
                  }}
                >
                  {copiedFieldList ? 'Copied' : 'Copy equity results'}
                </Btn>
                <span className="text-[10px] text-slate-500">
                  {fieldReady
                    ? `169 classes vs ${opp} random hands, win / split / loss / equity per line.`
                    : `solving… ${fieldFilled} of 169 squares`}
                </span>
              </div>
              {showFieldList && fieldReady && (
                <textarea
                  readOnly
                  value={fieldText}
                  rows={10}
                  className="mt-2 w-full rounded-md border border-[#363c45] bg-[#0f1216] p-2 font-mono text-[10px] leading-relaxed text-slate-300"
                />
              )}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
            <div className="mb-2 text-xs font-semibold text-slate-200">Equity scale</div>
            <div className="h-2.5 w-full overflow-hidden rounded-full">
              <div
                className="h-full w-full"
                style={{
                  background: `linear-gradient(90deg, ${heat(0)}, ${heat(0.25)}, ${heat(0.5)}, ${heat(0.75)}, ${heat(1)})`,
                }}
              />
            </div>
            <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-500">
              {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                <span key={t}>
                  {vs === 'field'
                    ? `${Math.round((t * 240) / (opp + 1))}%`
                    : `${100 * t}%`}
                </span>
              ))}
            </div>
            <div className="mt-2 border-t border-[#242a31] pt-2 text-[10px] leading-relaxed text-slate-500">
              {vs === 'field'
                ? `Against ${opp} random hands an equal share is only ${Number((100 / (opp + 1)).toFixed(1))}% of the pot, so the scale is stretched to that range: the top colour is the best hand in the game, not a certain win. ${atcNote}`
                : vs === 'atc'
                  ? atcNote
                  : 'Against a real opening range the floor rises: even the weakest offsuit hands sit in the thirties and forties.'}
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
                    style={{ width: `${100 * hoverEquity}%`, background: vs === 'field' ? fieldHeat(hoverEquity, opp) : heat(hoverEquity) }}
                  />
                </div>
                <div className="mt-2 text-[10px] leading-relaxed text-slate-500">
                  {vs === 'field'
                    ? `Equity against ${opp} random hands, played to showdown.${fieldHover ? ` Win ${pct1(fieldHover.win)} · split ${pct1(fieldHover.chop)} · loss ${pct1(fieldHover.loss)}, over ${fieldHover.trials.toLocaleString('en-US')} boards for this class.` : ''}`
                    : vs === 'atc'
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
