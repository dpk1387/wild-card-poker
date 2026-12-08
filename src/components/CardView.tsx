import { Card, RANK_CHARS, SUIT_GLYPHS, isWildRank, rankOf, suitOf } from '../engine/cards';
import { suitInk, useSettings } from '../settings';
import { cx } from './ui';

export type CardSize = 'xs' | 'sm' | 'md' | 'lg';

/** On a card face the ten is printed "10"; anywhere else it is written "T". */
const faceRank = (rank: number) => (rank === 10 ? '10' : RANK_CHARS[rank - 2]);

const SIZES: Record<CardSize, { box: string; corner: string; pip: string; ribbon: string }> = {
  xs: { box: 'h-8 w-6 rounded-[3px]', corner: 'text-[9px]', pip: 'text-[10px]', ribbon: 'text-[7px] px-0.5' },
  sm: { box: 'h-11 w-8 rounded-[4px]', corner: 'text-[11px]', pip: 'text-sm', ribbon: 'text-[8px] px-0.5' },
  md: { box: 'h-14 w-10 rounded-md', corner: 'text-sm', pip: 'text-lg', ribbon: 'text-[9px] px-1' },
  lg: { box: 'h-[4.75rem] w-[3.4rem] rounded-lg', corner: 'text-base', pip: 'text-2xl', ribbon: 'text-[10px] px-1' },
};

export function CardFace({
  card,
  size = 'md',
  wild,
  printed,
  selected,
  dim,
  onClick,
  className,
  title,
}: {
  card: Card;
  size?: CardSize;
  /** Renders the amber wild ring. */
  wild?: boolean;
  /** Shows the printed card in a ribbon, when the face shows a wild's stand-in. */
  printed?: Card | null;
  selected?: boolean;
  dim?: boolean;
  onClick?: () => void;
  className?: string;
  title?: string;
}) {
  const s = SIZES[size];
  const rank = rankOf(card);
  const suit = suitOf(card);
  const ink = suitInk(suit, useSettings().deck);
  const label = `${RANK_CHARS[rank - 2]}${SUIT_GLYPHS[suit]}`;
  return (
    <button
      type="button"
      title={title ?? (printed !== undefined && printed !== null ? `${label} (printed ${RANK_CHARS[rankOf(printed) - 2]}${SUIT_GLYPHS[suitOf(printed)]})` : label)}
      onClick={onClick}
      disabled={!onClick}
      className={cx(
        'relative flex shrink-0 select-none flex-col items-center justify-center border bg-white leading-none shadow-sm transition',
        s.box,
        ink,
        wild ? 'border-transparent ring-2 ring-amber-400 ring-offset-1 ring-offset-[#1a1e24]' : 'border-black/20',
        selected && 'ring-2 ring-emerald-400 ring-offset-1 ring-offset-[#1a1e24]',
        dim && 'opacity-40 saturate-50',
        onClick && 'hover:-translate-y-0.5 hover:shadow-md',
        !onClick && 'cursor-default',
        className,
      )}
    >
      <span className={cx('tnum absolute left-[3px] top-[2px] font-bold', s.corner)}>{faceRank(rank)}</span>
      <span className={cx('suit-glyph', s.pip)}>{SUIT_GLYPHS[suit]}</span>
      {printed !== undefined && printed !== null && (
        <span className={cx('tnum absolute -bottom-[7px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-400 font-bold text-slate-900 shadow', s.ribbon)}>
          was {faceRank(rankOf(printed))}
          <span className="suit-glyph">{SUIT_GLYPHS[suitOf(printed)]}</span>
        </span>
      )}
    </button>
  );
}

export function CardSlot({
  card,
  size = 'md',
  onClick,
  onClear,
  wild,
  printed,
  label,
  selected,
}: {
  card?: Card | null;
  size?: CardSize;
  onClick?: () => void;
  onClear?: () => void;
  wild?: boolean;
  printed?: Card | null;
  label?: string;
  selected?: boolean;
}) {
  const s = SIZES[size];
  if (card !== null && card !== undefined) {
    return (
      <div className="group relative">
        <CardFace card={card} size={size} wild={wild} printed={printed} onClick={onClick} selected={selected} />
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            title="Clear"
            className="absolute -right-1.5 -top-1.5 hidden h-4 w-4 items-center justify-center rounded-full bg-[#363c45] text-[10px] leading-none text-slate-300 hover:bg-rose-600 hover:text-white group-hover:flex"
          >
            ×
          </button>
        )}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      title={label ?? 'Pick a card'}
      className={cx(
        'flex shrink-0 items-center justify-center border border-dashed border-[#3b424c] bg-[#15181d] text-lg text-slate-600 transition hover:border-emerald-700 hover:text-emerald-500',
        s.box,
      )}
    >
      +
    </button>
  );
}

export function MiniCards({ cards, size = 'xs' }: { cards: Card[]; size?: CardSize }) {
  const { rules } = useSettings();
  return (
    <span className="inline-flex gap-1">
      {cards.map((c, i) => (
        <CardFace key={i} card={c} size={size} wild={isWildRank(rankOf(c), rules.six)} />
      ))}
    </span>
  );
}
