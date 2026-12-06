import { useEffect, useState } from 'react';

/**
 * The Rules tab can read the rulebook straight from the GitHub copy, so an
 * edit made in the GitHub web editor shows up on the next page load with no
 * local pull, no rebuild and no deploy. It needs the repository to be public;
 * when the fetch fails the bundled copy in src/data/rules is used instead.
 *
 * `VITE_RULES_BASE` points the fetch at another public copy of the four .txt
 * files, which keeps this repository private.
 */
export const RAW_BASE =
  (import.meta.env.VITE_RULES_BASE as string | undefined) ??
  'https://raw.githubusercontent.com/dpk1387/wild-card-poker/main/src/data/rules';

export type RuleDocId = 'core' | 'plo' | 's10' | 's10b';

const FILES: Record<RuleDocId, string> = {
  core: 'wild_poker_rules.txt',
  plo: 'wild_plo_rules.txt',
  s10: 'wild_rules_section10.txt',
  s10b: 'wild_rules_section10_2_3.txt',
};

export type LiveState = {
  status: 'loading' | 'live' | 'bundled';
  text: Partial<Record<RuleDocId, string>>;
  error: string | null;
  reload: () => void;
};

export function useLiveRules(): LiveState {
  const [text, setText] = useState<Partial<Record<RuleDocId, string>>>({});
  const [status, setStatus] = useState<'loading' | 'live' | 'bundled'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    setError(null);
    const ids = Object.keys(FILES) as RuleDocId[];
    Promise.all(
      ids.map(async (id) => {
        const res = await fetch(`${RAW_BASE}/${FILES[id]}?v=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`${FILES[id]}: HTTP ${res.status}`);
        const body = await res.text();
        // A GitHub error page is HTML, and a missing file is short: refuse both.
        if (body.length < 200 || /^\s*</.test(body)) throw new Error(`${FILES[id]}: not a rulebook`);
        return [id, body] as [RuleDocId, string];
      }),
    )
      .then((pairs) => {
        if (!alive) return;
        setText(Object.fromEntries(pairs));
        setStatus('live');
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setStatus('bundled');
        setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, [nonce]);

  return { status, text, error, reload: () => setNonce((n) => n + 1) };
}
