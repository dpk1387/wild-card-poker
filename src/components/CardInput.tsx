import { useEffect, useState } from 'react';
import { Card, cardToString, parseCards } from '../engine/cards';
import { cx } from './ui';

/**
 * Type cards instead of clicking them: "As Kh", "AsKh", "10d, 9c".
 * Commits on Enter or when the field loses focus.
 */
export function CardInput({
  cards,
  max,
  used,
  onSet,
  placeholder,
  className,
}: {
  /** The cards this field currently holds, in slot order. */
  cards: Array<Card | null>;
  max: number;
  /** Cards already placed elsewhere, which this field may not take. */
  used: Set<Card>;
  onSet: (cards: Card[]) => void;
  placeholder?: string;
  className?: string;
}) {
  const shown = cards.filter((c): c is Card => c !== null).map(cardToString).join(' ');
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!focused) {
      setText(shown);
      setError(null);
    }
  }, [shown, focused]);

  const commit = (): void => {
    const raw = text.trim();
    if (!raw) {
      setError(null);
      onSet([]);
      return;
    }
    const parsed = parseCards(raw);
    if (!parsed) {
      setError('Not a card list');
      return;
    }
    if (parsed.length > max) {
      setError(`Up to ${max} card${max === 1 ? '' : 's'}`);
      return;
    }
    if (new Set(parsed).size !== parsed.length) {
      setError('Same card twice');
      return;
    }
    if (parsed.some((c) => used.has(c))) {
      setError('Card already on the table');
      return;
    }
    setError(null);
    const current = cards.filter((c): c is Card => c !== null);
    if (current.length === parsed.length && parsed.every((c, i) => c === current[i])) return;
    onSet(parsed);
    setText(parsed.map(cardToString).join(' '));
  };

  // Typing applies on its own after a short pause, so nobody has to know to
  // press Enter or click away.
  useEffect(() => {
    const raw = text.trim();
    if (!raw || raw === shown) return;
    const id = setTimeout(() => commit(), 600);
    return () => clearTimeout(id);
  }, [text, shown]);

  return (
    <div className={className}>
      <input
        value={text}
        spellCheck={false}
        autoComplete="off"
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(null);
        }}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            setText(shown);
            setError(null);
            (e.target as HTMLInputElement).blur();
          }
        }}
        className={cx(
          'mt-1 w-full rounded-md border bg-[#15181d] px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-600 focus:outline-none',
          error ? 'border-rose-700 focus:border-rose-500' : 'border-[#363c45] focus:border-emerald-600',
        )}
      />
      {error && <div className="mt-0.5 text-[10px] leading-tight text-rose-300">{error}</div>}
    </div>
  );
}
