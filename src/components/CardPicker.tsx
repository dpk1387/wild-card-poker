import { useEffect } from 'react';
import { Card, RANK_CHARS, SUIT_GLYPHS, makeCard } from '../engine/cards';
import { cx } from './ui';

const SUIT_ORDER = [3, 2, 1, 0];

export function CardPicker({
  used,
  onPick,
  onClose,
  title = 'Pick a card',
}: {
  used: Set<Card>;
  onPick: (c: Card) => void;
  onClose: () => void;
  title?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center" onMouseDown={onClose}>
      <div
        className="w-full max-w-xl rounded-xl border border-[#363c45] bg-[#1a1e24] p-4 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          <button onClick={onClose} className="rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-[#2a2f37] hover:text-slate-200">
            Esc
          </button>
        </div>
        <div className="space-y-1.5">
          {SUIT_ORDER.map((suit) => (
            <div key={suit} className="flex items-center gap-1.5">
              <span className={cx('suit-glyph w-4 text-center text-base', suit === 1 || suit === 2 ? 'text-rose-500' : 'text-slate-300')}>
                {SUIT_GLYPHS[suit]}
              </span>
              {Array.from({ length: 13 }, (_, i) => {
                const rank = i + 2;
                const card = makeCard(rank, suit);
                const dead = used.has(card);
                return (
                  <button
                    key={rank}
                    disabled={dead}
                    onClick={() => onPick(card)}
                    className={cx(
                      'tnum h-9 flex-1 rounded-md border text-xs font-semibold transition',
                      dead
                        ? 'cursor-not-allowed border-[#232830] bg-[#15181d] text-slate-700'
                        : 'border-[#363c45] bg-[#2a2f37] text-slate-100 hover:border-emerald-600 hover:bg-[#363c45]',
                      rank === 2 && !dead && 'text-amber-300',
                    )}
                  >
                    {RANK_CHARS[i]}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
          Wild ranks 2, 3, 4 and 5 are highlighted. Pick the card exactly as printed; the engine decides what it may become.
        </p>
      </div>
    </div>
  );
}
