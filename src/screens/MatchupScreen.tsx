import { useEffect, useRef, useState } from 'react';
import { RANKS, combosOf, handName, pctOf } from '../data/hands';
import { ruleKey } from '../engine/rules';
import { matchupOf, pairGroupCount, type BlockerRow } from '../engine/headsup';
import { useSettings } from '../settings';
import { Panel, Segmented, Tag, cx } from '../components/ui';

const GRID = RANKS.map((_, i) => RANKS.map((__, j) => handName(i, j)));
const NAMES = GRID.flat();
const BOARDS = 3000;
const SAVED_RULES: Record<string, string> = {
  forbidden: 'king-wild-four-wild-natural-1-quads1-forbidden',
  allowed: 'king-wild-four-wild-natural-1-quads1-allowed',
};
/** Bundled dataset per five-of-a-kind setting (the forbidden one is the 2,000-board re-solve). */
const SAVED_FILE: Record<string, string> = {
  forbidden: '/headsup/solved_forbidden.json',
  allowed: '/headsup/solved.json',
};
const LOCAL_PREFIX = 'wild-card-poker.headsup.v4.';

/** Suit-blocker breakdowns are cheap enough to solve live, per hovered hand. */
const BLOCKER_BOARDS = 300;
const BLOCKER_CACHE = new Map<string, BlockerRow[]>();
interface SavedData { version: number; boards: number; out: Record<string, number[]>; }

interface Cell {
  share: number;
  win: number;
  loss: number;
  chop: number;
  combos: number;
  live: number;
  boards: number;
}

const pct1 = (frac: number): string => `${(100 * frac).toFixed(1)}%`;

const WIN = '#2E7A54';
const CHOP = '#3D729E';
const LOSS = '#7A2226';
const TRIO_KEYS: Array<['win' | 'chop' | 'loss', string]> = [
  ['win', WIN],
  ['chop', CHOP],
  ['loss', LOSS],
];

/** Where the blocked combos went: a combo sharing a card with yours cannot be dealt. */
function blockerNote(cell: Cell): string {
  const dead = cell.combos - cell.live;
  if (!cell.combos) return 'No combo of this hand can be dealt alongside yours.';
  if (!dead) return `All ${cell.combos} of its combos are live: nothing in your hand blocks it.`;
  const live = cell.live === 1 ? '1 of its combos is live' : `${cell.live} of its ${cell.combos} combos are live`;
  if (dead === 1) return `${live}; the last one shares a card with your hand and cannot be dealt.`;
  return `${live}; the other ${dead} share a card with your hand and cannot be dealt.`;
}

/** Full-range maroon → brick → steel → teal → green scale. Shared with the Equity tab so both grids use one gradient. */
export function heat(frac: number): string {
  const stops: Array<[number, [number, number, number]]> = [
    [0, [122, 34, 38]],
    [0.25, [165, 55, 50]],
    [0.5, [61, 114, 158]],
    [0.75, [55, 145, 128]],
    [1, [46, 122, 84]],
  ];
  const value = Math.min(1, Math.max(0, frac));
  let i = 0;
  while (i < stops.length - 2 && value > stops[i + 1][0]) i++;
  const [aStop, a] = stops[i];
  const [bStop, b] = stops[i + 1];
  const t = (value - aStop) / (bStop - aStop);
  const mix = a.map((v, channel) => Math.round(v + (b[channel] - v) * t));
  return `rgb(${mix[0]} ${mix[1]} ${mix[2]})`;
}

/** One computed column, keyed by the rules, the ladder and the hand. */
const CACHE = new Map<string, Array<Cell | null>>();
const CACHE_MAX = 24;

export default function MatchupScreen() {
  const { rules } = useSettings();
  const [fhOverFlush, setFhOverFlush] = useState(true);
  const [hero, setHero] = useState('AA');
  const [cells, setCells] = useState<Array<Cell | null>>(() => new Array(169).fill(null));
  const [hover, setHover] = useState<string | null>(null);
  const [showMatchupList, setShowMatchupList] = useState(false);
  const [copiedMatchupList, setCopiedMatchupList] = useState(false);
  const [blockerRows, setBlockerRows] = useState<BlockerRow[] | null>(null);
  const [blockerFor, setBlockerFor] = useState<string | null>(null);
  const blockerWorker = useRef<Worker | null>(null);
  const rk = `${ruleKey(rules)}|${fhOverFlush ? 'fh' : 'fl'}|${hero}`;

  useEffect(() => {
    const hit = CACHE.get(rk);
    if (hit) {
      setCells(hit.slice());
      return;
    }
    const out: Array<Cell | null> = new Array(169).fill(null);
    const canUseSaved = ruleKey(rules) === SAVED_RULES[rules.fiveKind] && fhOverFlush;
    let cancelled = false;
    const heroIndex = NAMES.indexOf(hero);
    if (canUseSaved) {
      try {
        const local = window.localStorage.getItem(LOCAL_PREFIX + rules.fiveKind + '.' + hero);
        if (local) {
          const parsed = JSON.parse(local) as Array<Cell | null>;
          if (parsed.length === 169) { CACHE.set(rk, parsed); setCells(parsed); return () => { cancelled = true; }; }
        }
      } catch { /* use the bundled seed or calculate */ }
      fetch(SAVED_FILE[rules.fiveKind]).then((response) => response.json() as Promise<SavedData>).then((saved) => {
        if (cancelled) return;
        for (let rival = 0; rival < 169; rival++) {
          const low = Math.min(heroIndex, rival), high = Math.max(heroIndex, rival);
          const row = saved.out[`${low},${high}`];
          if (!row) continue;
          const [share, win, chop, loss, , , boards] = row;
          const meta = matchupOf(hero, NAMES[rival]);
          // Stored rows are from the lower-indexed hand's side. The grid
          // reads every number from the rival's side, so invert exactly
          // when your hand is the lower-indexed one.
          out[rival] = heroIndex <= rival
            ? { share: 1 - share, win: loss, loss: win, chop, combos: meta.combos, live: meta.live, boards }
            : { share, win, loss, chop, combos: meta.combos, live: meta.live, boards };
        }
        if (out.some((cell) => cell === null)) {
          // Saved data is partial: show what we have and solve the rest live.
          setCells(out.slice());
          runWorkers();
          return;
        }
        CACHE.set(rk, out.slice());
        setCells(out.slice());
      }).catch(() => { if (!cancelled) runWorkers(); });
    }
    setCells(out.slice());

    const workers: Worker[] = [];
    let workersStarted = false;
    // Live solving only runs when there is no complete saved row: spawning
    // it alongside the saved data made every square flip from the saved
    // value to the freshly solved one, one worker block at a time.
    function runWorkers() {
      if (workersStarted || cancelled) return;
      workersStarted = true;
    const n = Math.max(1, Math.min(4, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4));
    const seed0 = (Math.random() * 0xffffffff) >>> 0;
    // Estimate each square's cost before assigning contiguous blocks. The
    // work in a cell is pair groups x boards, and each board's evaluation
    // gets slower with wild cards in either hand. Measured evaluator time
    // relative to an ordinary rank: 2 ~= 3.3x, 3 ~= 2.2x, 4 ~= 3.1x and
    // 5 ~= 3.6x, so on a base of 100 each wild rank adds 230/120/210/260;
    // a hand holding two wild ranks multiplies their option counts, which
    // costs extra. Later blocks contain more low-rank/wild classes (and
    // more pair groups) and therefore receive fewer squares. The estimate
    // only sets the starting split: a finished worker steals one square at
    // a time below, which self-corrects any modelling error.
    const wildWeights: Record<string, number> = { '2': 230, '3': 120, '4': 210, '5': 260 };
    const handWildCost = (name: string) => {
      const ranks = [...name].filter((rank) => wildWeights[rank] !== undefined);
      return ranks.reduce((cost, rank) => cost + wildWeights[rank], 0) + (ranks.length === 2 ? 150 : 0);
    };
    const heroWildCost = handWildCost(hero);
    const squareCost = (name: string) =>
      pairGroupCount(hero, name) * (100 + heroWildCost + handWildCost(name));
    const costs = NAMES.map(squareCost);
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
        CACHE.set(rk, out.slice());
        try { window.localStorage.setItem(LOCAL_PREFIX + rules.fiveKind + '.' + hero, JSON.stringify(out)); } catch { /* storage is optional */ }
        if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value as string);
      }
    };
    const assign = (worker: Worker, start: number, end: number) => {
      if (start >= end) return complete();
      worker.postMessage({ id: nextJob++, hero, names: NAMES, start, end, boards: BOARDS, rules, fhOverFlush, seed: seed0 + start * 104729 });
    };
    // A finished worker takes the last unstarted square of an unfinished
    // block (one at a time, so the split converges on equal remaining work
    // regardless of how rough the cost estimate was) and the owner is cut
    // down to stop before it. Squares already reported done are never
    // stolen: `next` tracks the owner's first unprocessed square.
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

    for (let w = 0; w < n; w++) {
      const worker = new Worker(new URL('../workers/headsup.worker.ts', import.meta.url), { type: 'module' });
      workers.push(worker);
      blocks[w].active = true;
      blocks[w].worker = worker;
      const block = blocks[w];
      worker.onmessage = (ev: MessageEvent) => {
        if (cancelled) return;
        const msg = ev.data as { type: string; index?: number; id?: number; cell?: Cell };
        if (msg.type === 'cell' && msg.index !== undefined && msg.cell) {
          out[msg.index] = msg.cell;
          if (msg.index >= block.next && msg.index < block.end) block.next = msg.index + 1;
          setCells(out.slice());
        } else if (msg.type === 'done') {
          block.active = false;
          if (!stealOne(worker, w)) complete();
        }
      };
      worker.onerror = () => { cancelled = true; worker.terminate(); };
      assign(worker, block.start, block.end);
    }
    }
    if (!canUseSaved) runWorkers();

    return () => {
      cancelled = true;
      for (const w of workers) w.terminate();
    };
    // rk carries the rules, the ladder and the hand; `rules` itself is not compared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rk]);

  const rival = hover ?? hero;
  const blockerKey = `${rk}|${rival}`;
  useEffect(() => {
    const cached = BLOCKER_CACHE.get(blockerKey);
    if (cached) { setBlockerRows(cached); setBlockerFor(rival); return; }
    setBlockerRows(null);
    setBlockerFor(rival);
    const timer = window.setTimeout(() => {
      if (!blockerWorker.current) {
        blockerWorker.current = new Worker(new URL('../workers/headsup.worker.ts', import.meta.url), { type: 'module' });
      }
      const worker = blockerWorker.current;
      let seed = 2166136261;
      for (let i = 0; i < blockerKey.length; i++) seed = ((seed ^ blockerKey.charCodeAt(i)) * 16777619) >>> 0;
      worker.onmessage = (ev: MessageEvent) => {
        if (ev.data?.type !== 'blockers-done' || ev.data.hero !== hero || ev.data.rival !== rival) return;
        BLOCKER_CACHE.set(blockerKey, ev.data.rows);
        if (BLOCKER_CACHE.size > 48) BLOCKER_CACHE.delete(BLOCKER_CACHE.keys().next().value as string);
        setBlockerRows(ev.data.rows);
        setBlockerFor(rival);
      };
      worker.postMessage({ type: 'blockers', id: Date.now(), hero, rival, boards: BLOCKER_BOARDS, rules, fhOverFlush, seed });
    }, 200);
    return () => window.clearTimeout(timer);
    // rk carries the rules, the ladder and the hand; `rules` itself is not compared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockerKey]);
  useEffect(() => () => { blockerWorker.current?.terminate(); blockerWorker.current = null; }, []);

  const filled = cells.reduce<number>((n, v) => n + (v === null ? 0 : 1), 0);
  const ready = filled === 169;
  const known = cells.filter((v): v is Cell => v !== null).map((v) => v.share);
  const best = known.length ? Math.max(...known) : 1;
  const worst = known.length ? Math.min(...known) : 0;
  const bestHand = ready ? NAMES[cells.findIndex((v) => v?.share === best)] : '';
  const worstHand = ready ? NAMES[cells.findIndex((v) => v?.share === worst)] : '';
  const heroCell = ready ? cells[NAMES.indexOf(hero)] : null;
  const hoverCell = hover ? cells[NAMES.indexOf(hover)] : null;
  const cell = hoverCell ?? heroCell;
  const matchupList = cells
    .map((matchup, index) => matchup ? `${NAMES[index]}: win ${pct1(matchup.win)}, split ${pct1(matchup.chop)}, loss ${pct1(matchup.loss)} (vs ${hero})` : `${NAMES[index]}: solving`)
    .join('\n');

  const copyMatchupList = async () => {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(`${hero} matchups\n${matchupList}`);
      setCopiedMatchupList(true);
      window.setTimeout(() => setCopiedMatchupList(false), 1800);
    } catch {
      setCopiedMatchupList(false);
    }
  };

  const heroName = () => (hero.length === 2 ? `pocket ${hero[0]}s` : hero.endsWith('s') ? 'suited' : 'offsuit');

  return (
    <div className="space-y-4">
      <Panel
        title="Heads-up matchups"
        hint="Every starting hand against the one you pick, both all in before the flop, five cards to come. Each square averages over every pairing of the two hands’ real combos — a combo that shares a card with yours is blocked and dropped — and over boards. It reads as the win share plus half the chops."
        right={
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Ladder</span>
            <Segmented<'fh' | 'fl'>
              options={[
                { value: 'fh', label: 'FH > flush', title: 'Full house beats a flush' },
                { value: 'fl', label: 'Flush > FH', title: 'A flush beats a full house' },
              ]}
              value={fhOverFlush ? 'fh' : 'fl'}
              onChange={(v) => {
                setFhOverFlush(v === 'fh');
                setHover(null);
              }}
            />
          </div>
        }
      >
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <label className="block">
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Your hand</span>
            <select
              value={hero}
              onChange={(e) => {
                setHero(e.target.value);
                setHover(null);
              }}
              className="w-40 rounded-md border border-[#363c45] bg-[#15181d] px-2 py-1.5 text-sm text-slate-100 focus:border-emerald-600 focus:outline-none"
            >
              {NAMES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-2 pb-1">
            <Tag>{combosOf(hero)} combos</Tag>
            <Tag tone="slate">{heroName()}</Tag>
          </div>
          <div className="ml-auto text-[11px] tabular-nums text-slate-500">
            {ready ? (
              <span className="text-slate-400">
                {BOARDS.toLocaleString('en-US')} boards a square · {169 * BOARDS} boards in all
              </span>
            ) : (
              <span>
                Solving… {filled} of 169 squares
                <span className="ml-2 inline-block h-1.5 w-24 overflow-hidden rounded-full bg-[#2a2f37] align-middle">
                  <span
                    className="block h-full bg-emerald-500 transition-[width] duration-200"
                    style={{ width: `${(100 * filled) / 169}%` }}
                  />
                </span>
              </span>
            )}
          </div>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_255px]">
        <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
          <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-[3px]">
            {GRID.map((row, i) =>
              row.map((name, j) => {
                const eq = cells[i * 13 + j];
                const mine = name === hero;
                return (
                  <button
                    key={`${i}-${j}`}
                    type="button"
                    onClick={() => {
                      setHero(name);
                      setHover(null);
                    }}
                    onMouseEnter={() => setHover(name)}
                    title={
                      eq === null
                        ? `${name} vs ${hero} — solving`
                        : `${name} vs ${hero}\n${pct1(eq.win)} ${name} · ${pct1(eq.chop)} split · ${pct1(eq.loss)} ${hero}\n${eq.live} of ${eq.combos} combos live; click to make ${name} your hand`
                    }
                    className={cx(
                      'flex aspect-square cursor-pointer flex-col items-center justify-center rounded-[3px] text-[10px] font-semibold leading-none tracking-tight transition-shadow',
                      hover === name ? 'ring-1 ring-white/80' : '',
                      mine ? 'ring-2 ring-emerald-400' : '',
                    )}
                    style={{
                      background: eq === null ? '#1C1E22' : heat(eq.share),
                      color: eq === null ? '#5a6572' : '#f4f6f8',
                      textShadow: '0 1px 1px rgba(0,0,0,0.35)',
                    }}
                  >
                    <span>{name}</span>
                    <span className="mt-0.5 text-[9px] font-normal opacity-85 tabular-nums">
                      {eq === null ? '—' : `${Math.round(100 * eq.share)}%`}
                    </span>
                  </button>
                );
              }),
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <span className="whitespace-nowrap">
              vs <span className="text-slate-200">{hero}</span>
            </span>
            {ready && (
              <span className="whitespace-nowrap text-slate-500">
                best <span className="text-slate-300">{bestHand}</span> {pctOf(best)} · worst{' '}
                <span className="text-slate-300">{worstHand}</span> {pctOf(worst)}
              </span>
            )}
            <span className="text-slate-500">Click a square to switch your hand.</span>
          </div>
          <div className="mt-3 rounded-lg border border-[#2a2f37] bg-[#111418] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-200">Copy matchup results</div>
                <div className="text-[10px] text-slate-500">List every matchup for {hero} with win, split, and loss percentages.</div>
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={!ready} onClick={() => setShowMatchupList((visible) => !visible)} className="rounded-md border border-[#3b434e] px-2 py-1 text-[10px] font-semibold text-slate-200 disabled:cursor-not-allowed disabled:opacity-40">
                  {showMatchupList ? 'Hide list' : 'Show list'}
                </button>
                <button type="button" disabled={!ready} onClick={copyMatchupList} className="rounded-md bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">
                  {copiedMatchupList ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            {showMatchupList && ready && (
              <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap border-t border-[#242a31] pt-3 text-[11px] leading-relaxed tabular-nums text-slate-300">{matchupList}</pre>
            )}
          </div>
        </div>

                  <div className="space-y-3 self-start lg:sticky lg:top-3 lg:max-h-[calc(100vh-1.5rem)] lg:overflow-y-auto lg:pr-0.5">
          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
            <div className="mb-1 flex items-baseline justify-between">
              <span className="text-xs font-semibold text-slate-200">{hover ?? hero}</span>
              <span className="text-[10px] text-slate-500">{combosOf(hover ?? hero)} combos</span>
            </div>
            {cell ? (
              <>
                <div className="mt-1 grid grid-cols-3 gap-1">
                  {TRIO_KEYS.map(([key, color]) => {
                    const label = key === 'win' ? (hover ?? hero) : key === 'chop' ? 'Split' : hero;
                    return (
                      <div key={key} className="rounded-md bg-[#1b1f25] px-1 py-1.5 text-center">
                        <div className="text-sm font-semibold tabular-nums" style={{ color }}>
                          {pct1(cell[key])}
                        </div>
                        <div className="text-[9px] font-semibold tracking-wider text-slate-500">{label}</div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-[#242a31]">
                  <div style={{ width: `${100 * cell.win}%`, background: WIN }} />
                  <div style={{ width: `${100 * cell.chop}%`, background: CHOP }} />
                  <div style={{ width: `${100 * cell.loss}%`, background: LOSS }} />
                </div>
                <div className="mt-2 text-[10px] leading-relaxed text-slate-500">
                  {cell.boards.toLocaleString('en-US')} boards: {hover ?? hero} versus {hero}. Equity is the compared hand&rsquo;s
                  share plus half the splits.
                </div>
                <div className="mt-1 text-[10px] leading-relaxed text-slate-500">{blockerNote(cell)}</div>
              </>
            ) : (
              <div className="text-[11px] leading-relaxed text-slate-500">
                Move over a square to read that hand&rsquo;s win, chop and loss against {hero}.
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
            <div className="mb-1 flex items-baseline justify-between">
              <span className="text-xs font-semibold text-slate-200">Equity by suit blockers</span>
              <span className="text-[10px] text-slate-500">vs {hero}</span>
            </div>
            <div className="mb-2 text-[10px] text-slate-500">{rival} equity by which of your suits they block. Suited and offsuit patterns stay separate.</div>
            {blockerRows && blockerFor === rival ? (
              <div className="space-y-2">
                {blockerRows.map((row) => {
                  const total = blockerRows.reduce((sum, r) => sum + r.weight, 0);
                  return (
                    <div key={row.label}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] text-slate-300">{row.label}</span>
                        <span className="text-[11px] font-semibold tabular-nums" style={{ color: heat(row.share) }}>{pct1(row.share)}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded bg-[#232830]">
                          <div className="h-full rounded" style={{ width: `${Math.round(row.share * 100)}%`, background: heat(row.share) }} />
                        </div>
                        <span className="text-[9px] tabular-nums text-slate-500">{total ? Math.round((row.weight / total) * 100) : 0}% of deals</span>
                      </div>
                    </div>
                  );
                })}
                <div className="pt-1 text-[9px] text-slate-500">
                  {BLOCKER_BOARDS.toLocaleString()} boards per suit pattern, solved live for the hovered hand.
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500">Solving for {rival}…</div>
            )}
          </div>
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
              <span>0%</span>
              <span>25%</span>
              <span>50%</span>
              <span>75%</span>
              <span>100%</span>
            </div>
            <div className="mt-2 border-t border-[#242a31] pt-2 text-[10px] leading-relaxed text-slate-500">
              Only cards held by neither hand are dealt: your aces cannot show up in the other hand, which is why the combos it blocks are left out of the average.
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
