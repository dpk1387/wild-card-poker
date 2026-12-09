import { useEffect, useState } from 'react';
import { RANKS, combosOf, handName, pctOf } from '../data/hands';
import { ruleKey } from '../engine/rules';
import { useSettings } from '../settings';
import { Panel, Segmented, Tag, cx } from '../components/ui';

const GRID = RANKS.map((_, i) => RANKS.map((__, j) => handName(i, j)));
const NAMES = GRID.flat();
const BOARDS = 1200;

/** Colours run maroon → steel blue → green, the same scale the Equity tab uses. */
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

/** One computed column, keyed by the rules, the ladder and the hand. */
const CACHE = new Map<string, Array<number | null>>();
const CACHE_MAX = 24;

export default function MatchupScreen() {
  const { rules } = useSettings();
  const [fhOverFlush, setFhOverFlush] = useState(true);
  const [hero, setHero] = useState('AA');
  const [cells, setCells] = useState<Array<number | null>>(() => new Array(169).fill(null));
  const [hover, setHover] = useState<string | null>(null);
  const rk = `${ruleKey(rules)}|${fhOverFlush ? 'fh' : 'fl'}|${hero}`;

  useEffect(() => {
    const hit = CACHE.get(rk);
    if (hit) {
      setCells(hit.slice());
      return;
    }
    const out: Array<number | null> = new Array(169).fill(null);
    setCells(out.slice());

    const n = Math.max(1, Math.min(4, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4));
    const chunk = Math.ceil(169 / n);
    const seed0 = (Math.random() * 0xffffffff) >>> 0;
    const workers: Worker[] = [];
    let done = 0;
    let cancelled = false;

    for (let w = 0; w < n; w++) {
      const start = w * chunk;
      const end = Math.min(169, start + chunk);
      if (start >= end) continue;
      const worker = new Worker(new URL('../workers/headsup.worker.ts', import.meta.url), { type: 'module' });
      workers.push(worker);
      worker.onmessage = (ev: MessageEvent) => {
        if (cancelled) return;
        const msg = ev.data as { type: string; index?: number; share?: number };
        if (msg.type === 'cell' && msg.index !== undefined && msg.share !== undefined) {
          out[msg.index] = msg.share;
          setCells(out.slice());
        } else if (msg.type === 'done') {
          done++;
          if (done === workers.length) {
            CACHE.set(rk, out.slice());
            if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value as string);
          }
        }
      };
      worker.onerror = () => {
        cancelled = true;
      };
      worker.postMessage({
        id: w,
        hero,
        names: NAMES,
        start,
        end,
        boards: BOARDS,
        rules,
        fhOverFlush,
        seed: seed0 + w * 104729,
      });
    }

    return () => {
      cancelled = true;
      for (const w of workers) w.terminate();
    };
    // rk carries the rules, the ladder and the hand; `rules` itself is not compared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rk]);

  const filled = cells.reduce<number>((n, v) => n + (v === null ? 0 : 1), 0);
  const ready = filled === 169;
  const known = cells.filter((v): v is number => v !== null);
  const best = known.length ? Math.max(...known) : 1;
  const worst = known.length ? Math.min(...known) : 0;
  const bestHand = ready ? NAMES[cells.findIndex((v) => v === best)] : '';
  const worstHand = ready ? NAMES[cells.findIndex((v) => v === worst)] : '';
  const hoverEq = hover ? cells[NAMES.indexOf(hover)] : null;
  const heroName = () => (hero.length === 2 ? `pocket ${hero[0]}s` : hero.endsWith('s') ? 'suited' : 'offsuit');

  return (
    <div className="space-y-4">
      <Panel
        title="Heads-up matchups"
        hint="Every starting hand against the one you pick, both all in before the flop, five cards to come. Each square is an average over the real combos of both hands and over boards; suits that share a card with yours are left out."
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
                        : `${name} vs ${hero} — ${pctOf(eq)} equity\n${combosOf(name)} combos; click to make ${name} your hand`
                    }
                    className={cx(
                      'flex aspect-square cursor-pointer flex-col items-center justify-center rounded-[3px] text-[10px] font-semibold leading-none tracking-tight transition-shadow',
                      hover === name ? 'ring-1 ring-white/80' : '',
                      mine ? 'ring-2 ring-emerald-400' : '',
                    )}
                    style={{
                      background: eq === null ? '#1C1E22' : heat(eq),
                      color: eq === null ? '#5a6572' : '#f4f6f8',
                      textShadow: '0 1px 1px rgba(0,0,0,0.35)',
                    }}
                  >
                    <span>{name}</span>
                    <span className="mt-0.5 text-[9px] font-normal opacity-85 tabular-nums">
                      {eq === null ? '—' : `${Math.round(100 * eq)}%`}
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
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3">
            <div className="mb-1 flex items-baseline justify-between">
              <span className="text-xs font-semibold text-slate-200">{hover ?? hero}</span>
              <span className="text-[10px] text-slate-500">{combosOf(hover ?? hero)} combos</span>
            </div>
            {hover && hoverEq !== null && hoverEq !== undefined ? (
              <>
                <div className="text-lg font-semibold tabular-nums text-slate-100">{pctOf(hoverEq)}</div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#242a31]">
                  <div className="h-full rounded-full" style={{ width: `${100 * hoverEq}%`, background: heat(hoverEq) }} />
                </div>
                <div className="mt-2 text-[10px] leading-relaxed text-slate-500">
                  {hover} wins this share of the pot against {hero} at showdown, chops split.
                </div>
              </>
            ) : (
              <div className="text-[11px] leading-relaxed text-slate-500">
                Move over a square to read that hand&rsquo;s equity against {hero}.
              </div>
            )}
          </div>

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
              Only cards held by neither hand are dealt: your aces cannot show up in the other hand.
            </div>
          </div>

          <div className="rounded-xl border border-[#2a2f37] bg-[#15181d] p-3 text-[10px] leading-relaxed text-slate-500">
            Read the numbers as whole percents. Since the same hand against itself chops nearly every board, the
            diagonal sits at 50%, and every square below it is the mirror of one above.
          </div>
        </div>
      </div>
    </div>
  );
}
