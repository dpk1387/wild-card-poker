// Display preferences and house rules. These are the only things this app
// keeps in the browser.

import { ReactNode, createContext, useContext, useEffect, useState } from 'react';
import { DEFAULT_RULES, GameRules, readRules } from './engine/rules';

export type DeckColors = 'two' | 'four';

type Settings = {
  deck: DeckColors;
  setDeck: (d: DeckColors) => void;
  rules: GameRules;
  setRules: (r: GameRules) => void;
};

const SettingsCtx = createContext<Settings>({
  deck: 'two',
  setDeck: () => {},
  rules: DEFAULT_RULES,
  setRules: () => {},
});

const KEY = 'wild-card-poker.deck';
const RULES_KEY = 'wild-card-poker.rules';

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [deck, setDeck] = useState<DeckColors>(() => {
    try {
      return window.localStorage.getItem(KEY) === 'four' ? 'four' : 'two';
    } catch {
      return 'two';
    }
  });

  const [rules, setRules] = useState<GameRules>(() => {
    try {
      return readRules(window.localStorage.getItem(RULES_KEY));
    } catch {
      return { ...DEFAULT_RULES };
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, deck);
    } catch {
      // Storage blocked: the choice lasts for this visit only.
    }
  }, [deck]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RULES_KEY, JSON.stringify(rules));
    } catch {
      // Storage blocked: the choice lasts for this visit only.
    }
  }, [rules]);

  return (
    <SettingsCtx.Provider value={{ deck, setDeck, rules, setRules }}>{children}</SettingsCtx.Provider>
  );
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
