// Display preferences. The deck colour is the only setting so far, and the
// only thing this app keeps in the browser.

import { ReactNode, createContext, useContext, useEffect, useState } from 'react';

export type DeckColors = 'two' | 'four';

type Settings = {
  deck: DeckColors;
  setDeck: (d: DeckColors) => void;
};

const SettingsCtx = createContext<Settings>({ deck: 'two', setDeck: () => {} });

const KEY = 'wild-card-poker.deck';

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [deck, setDeck] = useState<DeckColors>(() => {
    try {
      return window.localStorage.getItem(KEY) === 'four' ? 'four' : 'two';
    } catch {
      return 'two';
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, deck);
    } catch {
      // Storage blocked: the choice lasts for this visit only.
    }
  }, [deck]);

  return <SettingsCtx.Provider value={{ deck, setDeck }}>{children}</SettingsCtx.Provider>;
}

export const useSettings = (): Settings => useContext(SettingsCtx);

/** Suit colour classes for a card face, under the chosen deck. */
export function suitInk(suit: number, deck: DeckColors): string {
  if (deck === 'two') return suit === 1 || suit === 2 ? 'text-rose-600' : 'text-slate-900';
  // Four colour: spades black, hearts red, diamonds blue, clubs green.
  if (suit === 0) return 'text-emerald-600';
  if (suit === 1) return 'text-sky-600';
  if (suit === 2) return 'text-rose-600';
  return 'text-slate-900';
}
