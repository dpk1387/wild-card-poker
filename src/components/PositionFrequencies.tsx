import { useEffect } from 'react';
import { THREE_BET_CUT, type Cell, type Open, type Seat, type SeatDepth } from '../data/ranges';
import type { ThreeBetTable } from '../data/presetLoad';
import { SEATS, combosOf, pctOf } from '../data/hands';
import { cx } from './ui';

const JAM = 0;
const RAISE = 1;
const CALL = 2;
const FOLD = 3;

const TINT = ['#7A2226', '#CE524A', '#5AA469', '#3D729E'];

type Row = { seat: string; f: Cell };

/** Frequencies of each action for one seat, as shares of all 1,326 combos. */
function seatShares(cell: SeatDepth | undefined, mixed: boolean): Cell | undefined {
  if (!cell) return undefined;
  const out: Cell = [0, 0, 0, 0];
  for (const [name, pure] of Object.entries(cell.pure)) {
    const c = combosOf(name);
    const m = mixed ? cell.mix[name] : undefined;
    if (m) {
      for (let i = 0; i < 4; i++) out[i] += m[i] * c;
    } else {
      // Pure view: the single highest-EV action; folding is 0 and a ban is a huge negative.
      let best = FOLD;
      for (const i of [JAM, RAISE, CALL]) if (pure[i] > pure[best]) best = i;
      out[best] += c;
    }
  }
  return out.map((v) => v / 1326) as Cell;
}

export function PositionFrequencies({
  depth,
  kind,
  opener,
  rfi,
  threeBet,
  size,
  onClose,
}: {
  depth: number;
  kind: 'rfi' | '3bet';
  opener?: Open;
  rfi: Record<Seat, Record<string, SeatDepth>>;
  threeBet: ThreeBetTable;
  size: number;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const depthKey = String(depth);
  const isThree = kind === '3bet';
  const eq3 = isThree && opener ? threeBet[opener]?.[depthKey] : undefined;

  // The 3-bet table is keyed by the opener only: the hero's own seat never
  // enters the number, so there is one column for all nine seats.
  const threeShares = (): Row[] => {
    if (!eq3) return [];
    const names = Object.keys(eq3);
    const order = names.slice().sort((a, b) => eq3[b] - eq3[a]);
    const out: Cell = [0, 0, 0, 0];
    let combos = 0;
    for (const n of order) {
      combos += combosOf(n);
      const share = combos / 1326;
      const bet = share <= THREE_BET_CUT.bet ? 1 : 0;
      const call = share > THREE_BET_CUT.bet && share <= THREE_BET_CUT.call ? 1 : 0;
      out[bet ? RAISE : call ? CALL : FOLD] += combosOf(n);
    }
    return [{ seat: 'Any seat', f: out.map((v) => v / 1326) as Cell }];
  };

  const rows = (mixed: boolean): Row[] =>
    isThree
      ? threeShares()
      : SEATS.flatMap((s: Seat) => {
          const f = seatShares(rfi[s]?.[depthKey], mixed);
          return f ? [{ seat: s, f }] : [];
        });

  // The charts always print the all-in column for RFI, so the summary does too
  // (it reads 0 when the shove is not offered at this depth).
  const heads: Array<{ label: string; tint: string }> = [
    ...(isThree ? [] : [{ label: 'All-in', tint: TINT[0] }]),
    { label: isThree ? '3-bet' : `Raise ${size}`, tint: TINT[1] },
    { label: isThree ? 'Call' : 'Call / Check', tint: TINT[2] },
    { label: 'Fold', tint: TINT[3] },
  ];
  const idx = isThree ? [RAISE, CALL, FOLD] : [JAM, RAISE, CALL, FOLD];

  const table = (mixed: boolean, title: string, hint: string) => (
    <div>
      <div className="mb-1.5 flex items-baseline gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">{title}</h4>
        <span className="text-[11px] text-slate-500">{hint}</span>
      </div>
      <div className="overflow-hidden rounded-lg border border-[#2f353d]">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-[#15181d] text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-2 py-1.5 text-left font-semibold">{isThree ? 'Facing' : 'Position'}</th>
              {heads.map((h) => (
                <th key={h.label} className="px-2 py-1.5 text-right font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm" style={{ background: h.tint }} />
                    {h.label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows(mixed).map((r) => (
              <tr key={r.seat} className="border-t border-[#2a2f37]">
                <td className="px-2 py-1.5 text-left text-slate-300">{r.seat}</td>
                {idx.map((i) => (
                  <td
                    key={i}
                    className={cx('px-2 py-1.5 text-right', r.f[i] > 0 ? 'text-slate-200' : 'text-slate-600')}
                  >
                    {r.f[i] > 0 ? pctOf(r.f[i]) : '\u2014'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center" onMouseDown={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-[#363c45] bg-[#1a1e24] p-4 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              {isThree ? `Facing a ${opener} open` : 'First-in ranges'} · {depth} deep
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
              {isThree
                ? 'The 3-bet chart is set by the seat that opened, so every hero seat reads the same row.'
                : 'Every seat solved at this stack depth. Shares are of all 1,326 combos, so each row adds up to 100%.'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-[#2a2f37] hover:text-slate-200"
          >
            Esc
          </button>
        </div>
        <div className="space-y-4">
          {table(false, 'Pure', 'the single best action for each hand')}
          {table(true, 'Mixed', 'the solver\u2019s average strategy')}
        </div>
      </div>
    </div>
  );
}
