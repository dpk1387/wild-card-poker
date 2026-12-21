// Shared pieces of the Wild Card casino tables: the felt, cards, betting
// circles, paytables, typed bet fields and the bankroll panel.

import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { CATEGORY_LABELS, type HandView } from '../engine/evaluate';
import { money, type PayRow, type SmallHand } from '../engine/casino';
import { REBUY_AMOUNT } from '../bankroll';
import { CardFace, type CardSize } from './CardView';
import { Btn, cx, Tag } from './ui';

export const signed = (n: number) => (n > 0 ? `+${money(n)}` : n < 0 ? `-${money(n)}` : '0');

const BACK_SIZE: Record<CardSize, string> = {
  xs: 'h-8 w-6 rounded-[3px]',
  sm: 'h-11 w-8 rounded-[4px]',
  md: 'h-14 w-10 rounded-md',
  lg: 'h-[4.75rem] w-[3.4rem] rounded-lg',
};

export function CardBack({ size = 'md' }: { size?: CardSize }) {
  return (
    <div
      className={cx(
        'shrink-0 border border-[#3b424c] bg-[repeating-linear-gradient(45deg,#2a2f37_0_4px,#22272f_4px_8px)] shadow-md',
        BACK_SIZE[size],
      )}
    />
  );
}

export function Slot({ size = 'md' }: { size?: CardSize }) {
  return <div className={cx('shrink-0 border border-dashed border-white/20 bg-black/20', BACK_SIZE[size])} />;
}

/** The cards of a five-card hand as the evaluator read them. */
export function HandCards({ view, size = 'sm' }: { view: HandView; size?: CardSize }) {
  return (
    <div className="flex gap-1">
      {view.final.map((c, k) => (
        <CardFace key={k} card={c} size={size} wild={view.wildFlags[k]} printed={view.wildFlags[k] ? view.printed[k] : undefined} />
      ))}
    </div>
  );
}

/** The cards of a three- or four-card hand as the evaluator read them. */
export function SmallHandCards({ hand, size = 'sm' }: { hand: SmallHand; size?: CardSize }) {
  return (
    <div className="flex gap-1">
      {hand.final.map((c, k) => (
        <CardFace key={k} card={c} size={size} wild={hand.wildFlags[k]} printed={hand.wildFlags[k] ? hand.printed[k] : undefined} />
      ))}
    </div>
  );
}

export interface PayLine {
  label: string;
  value: string;
}

/** Paytable lines from a PayRow table and a category-label map. */
export function payLines(table: PayRow[], labels: Record<number, string> = CATEGORY_LABELS): PayLine[] {
  return table.map((r) => ({ label: labels[r.cat] ?? String(r.cat), value: `${r.pay} to 1` }));
}

/** A compact paytable that sits beside its betting circle. */
export function MiniPay({ title, lines, notes }: { title: string; lines: PayLine[]; notes?: PayLine[] }) {
  return (
    <div className="min-w-0 rounded-xl border border-amber-400/25 bg-black/30 px-3 py-2 text-[11px]">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/80">{title}</div>
      <div className="mt-1 space-y-0.5">
        {lines.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-3">
            <span className="text-slate-300">{r.label}</span>
            <span className="tnum font-semibold text-emerald-300">{r.value}</span>
          </div>
        ))}
        {notes?.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-3">
            <span className="text-slate-500">{r.label}</span>
            <span className="tnum text-slate-500">{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A betting circle on the felt: the stake inside, and once settled the result beneath. */
export function BetCircle({ label, stake, result }: { label: string; stake: number; result?: number }) {
  const live = stake > 0;
  return (
    <div className="flex w-24 flex-col items-center">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/70">{label}</span>
      <div
        className={cx(
          'mt-1 flex h-16 w-16 items-center justify-center rounded-full border-2 text-[13px] font-bold shadow-[inset_0_2px_8px_rgba(0,0,0,0.6)]',
          live ? 'border-amber-400/80 bg-[#10231a] text-amber-100' : 'border-white/15 bg-black/25 text-slate-500',
        )}
      >
        <span className="tnum">{live ? money(stake) : '—'}</span>
      </div>
      {result !== undefined && stake > 0 && (
        <span className={cx('tnum mt-1 text-[11px] font-semibold', result > 0 ? 'text-emerald-300' : result < 0 ? 'text-rose-300' : 'text-amber-300')}>
          {result === 0 ? 'push' : signed(result)}
        </span>
      )}
      {result === undefined && stake === 0 && <span className="mt-1 text-[10px] text-slate-600">off</span>}
    </div>
  );
}

/** The felt: a bordered green table that holds the dealer, board and player rows. */
export function Felt({ children }: { children: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-[2.5rem] border-[6px] border-[#4a2f18] bg-[radial-gradient(ellipse_at_center,#1d6b45_0%,#14523a_55%,#0c3827_100%)] px-4 py-6 shadow-[inset_0_0_70px_rgba(0,0,0,0.5)]">
      <div className="pointer-events-none absolute inset-3 rounded-[2rem] border border-emerald-100/10" />
      <div className="relative mx-auto flex max-w-2xl flex-col items-center gap-4">{children}</div>
    </div>
  );
}

/** A typed chip amount for the bet setup bar. */
export function BetInput({
  label,
  value,
  onChange,
  min,
  max,
  step = 100,
  placeholder,
  invalid,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min: number;
  max: number;
  step?: number;
  placeholder?: string;
  invalid?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cx(
          'tnum w-32 rounded-md border bg-[#15181d] px-2 py-1 text-sm text-slate-100 focus:outline-none',
          invalid ? 'border-rose-500/60' : 'border-[#363c45] focus:border-emerald-600',
        )}
      />
    </label>
  );
}

/** Title block with the back button, plus the bankroll and its Rebuy button. */
export function GameHeader({
  onBack,
  title,
  sub,
  bankroll,
  canPlay,
  onRebuy,
}: {
  onBack: () => void;
  title: string;
  sub: ReactNode;
  bankroll: number;
  canPlay: boolean;
  onRebuy: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-3">
        <Btn size="sm" variant="ghost" onClick={onBack}>
          <ArrowLeft size={14} /> Casino
        </Btn>
        <div>
          <h1 className="text-lg font-semibold leading-tight">{title}</h1>
          <p className="text-xs text-slate-500">{sub}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-3.5 py-1.5 text-right">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Bankroll</div>
          <div className="tnum text-lg font-semibold leading-tight text-emerald-300">{money(bankroll)}</div>
        </div>
        {!canPlay && (
          <Btn variant="primary" onClick={onRebuy} title={`Add ${money(REBUY_AMOUNT)} to the bankroll`}>
            Rebuy +{money(REBUY_AMOUNT)}
          </Btn>
        )}
      </div>
    </div>
  );
}

/** The Result panel that opens after a settled hand. */
export function ResultPanel({ net, subtitle, children }: { net: number; subtitle: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-[#2a2f37] bg-[#1a1e24]">
      <header className="flex items-start justify-between gap-3 border-b border-[#2a2f37] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">Result</h2>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
        <Tag tone={net > 0 ? 'emerald' : net < 0 ? 'rose' : 'amber'}>{signed(net)} chips</Tag>
      </header>
      <div className="space-y-3 p-4">{children}</div>
    </div>
  );
}

/** One hand in the Result panel: the name and the cards, with the wild notes underneath. */
export function HandBlock({
  title,
  name,
  cards,
  notes,
}: {
  title: string;
  name: string;
  cards: ReactNode;
  notes?: string[];
}) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{title}</div>
      <div className="mt-1 text-sm font-semibold text-slate-100">{name}</div>
      <div className="mt-1">{cards}</div>
      {notes && notes.length > 0 && (
        <div className="mt-1 space-y-0.5 text-[10px] leading-tight text-amber-300/80">
          {notes.map((n) => (
            <div key={n}>• {n}</div>
          ))}
        </div>
      )}
    </div>
  );
}
