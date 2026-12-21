// The casino bankroll. It lives in this browser only, like the settings.

import { useEffect, useState } from 'react';

export const BANKROLL_START = 10_000;
export const REBUY_AMOUNT = 10_000;
const KEY = 'wild-card-poker.bankroll';

function load(): number {
  try {
    const raw = window.localStorage.getItem(KEY);
    const n = raw === null ? NaN : Number(raw);
    return Number.isInteger(n) && n >= 0 ? n : BANKROLL_START;
  } catch {
    return BANKROLL_START;
  }
}

export function useBankroll() {
  const [bankroll, setBankroll] = useState<number>(load);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, String(bankroll));
    } catch {
      // Storage blocked: the bankroll lasts for this visit only.
    }
  }, [bankroll]);

  return [bankroll, setBankroll] as const;
}
