import { ReactNode } from 'react';

export const cx = (...parts: Array<string | false | null | undefined>): string => parts.filter(Boolean).join(' ');

export function Panel({
  children,
  className,
  title,
  hint,
  right,
}: {
  children: ReactNode;
  className?: string;
  title?: ReactNode;
  hint?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <section className={cx('rounded-xl border border-[#2a2f37] bg-[#1a1e24]', className)}>
      {(title || right) && (
        <header className="flex items-start justify-between gap-3 border-b border-[#2a2f37] px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-slate-100">{title}</h2>
            {hint && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{hint}</p>}
          </div>
          {right}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

type BtnProps = {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'subtle';
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
  title?: string;
  type?: 'button' | 'submit';
};

export function Btn({ children, onClick, variant = 'subtle', size = 'md', disabled, className, title, type = 'button' }: BtnProps) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60';
  const sizes = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm';
  const variants = {
    primary: 'bg-emerald-600 text-white hover:bg-emerald-500',
    subtle: 'border border-[#363c45] bg-[#2a2f37] text-slate-200 hover:bg-[#363c45]',
    ghost: 'text-slate-300 hover:bg-[#2a2f37]',
    danger: 'border border-rose-900/60 bg-rose-950/40 text-rose-200 hover:bg-rose-900/40',
  }[variant];
  return (
    <button type={type} title={title} onClick={onClick} disabled={disabled} className={cx(base, sizes, variants, className)}>
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  className,
}: {
  options: Array<{ value: T; label: ReactNode; title?: string }>;
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cx('inline-flex rounded-lg border border-[#363c45] bg-[#15181d] p-0.5', className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
            value === o.value ? 'bg-[#3a4442] text-emerald-200' : 'text-slate-400 hover:text-slate-200',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub, tone = 'default' }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'default' | 'win' | 'lose' | 'tie' | 'accent' }) {
  const toneCls = {
    default: 'text-slate-100',
    win: 'text-emerald-300',
    lose: 'text-rose-300',
    tie: 'text-amber-300',
    accent: 'text-white',
  }[tone];
  return (
    <div className="rounded-lg border border-[#2a2f37] bg-[#15181d] px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className={cx('tnum mt-0.5 text-lg font-semibold leading-tight', toneCls)}>{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}

export function Bar({ pct, tone = 'emerald', label }: { pct: number; tone?: 'emerald' | 'rose' | 'amber' | 'sky'; label?: ReactNode }) {
  const colours = {
    emerald: 'bg-emerald-500',
    rose: 'bg-rose-500',
    amber: 'bg-amber-400',
    sky: 'bg-sky-500',
  }[tone];
  return (
    <div>
      {label && <div className="mb-1 flex items-baseline justify-between text-[11px] text-slate-400">{label}</div>}
      <div className="h-2 overflow-hidden rounded-full bg-[#2a2f37]">
        <div className={cx('h-full rounded-full transition-[width] duration-300', colours)} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </div>
    </div>
  );
}

export function Tag({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'amber' | 'emerald' | 'rose' | 'sky' }) {
  const cls = {
    slate: 'border-[#363c45] bg-[#22272f] text-slate-300',
    amber: 'border-amber-700/50 bg-amber-500/10 text-amber-300',
    emerald: 'border-emerald-800/60 bg-emerald-500/10 text-emerald-300',
    rose: 'border-rose-900/60 bg-rose-500/10 text-rose-300',
    sky: 'border-sky-800/60 bg-sky-500/10 text-sky-300',
  }[tone];
  return <span className={cx('tnum inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide', cls)}>{children}</span>;
}

export function NumField({
  value,
  onChange,
  min,
  max,
  step = 1,
  width = 'w-20',
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  width?: string;
  label?: string;
}) {
  return (
    <label className="inline-flex items-center gap-2 text-xs text-slate-400">
      {label}
      <input
        type="number"
        value={Number.isFinite(value) ? value : ''}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
        className={cx('tnum rounded-md border border-[#363c45] bg-[#15181d] px-2 py-1 text-sm text-slate-100 focus:border-emerald-600 focus:outline-none', width)}
      />
    </label>
  );
}

export function pct(x: number, digits = 1): string {
  return `${(x * 100).toFixed(digits)}%`;
}
