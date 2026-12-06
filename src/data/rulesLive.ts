import { useEffect, useState } from 'react';

/**
 * The Rules tab can read the rulebook straight from the GitHub copy, so an
 * edit made in the GitHub web editor shows up on the next page load with no
 * local pull, no rebuild and no deploy. It needs the repository to be public;
 * when the fetch fails the bundled copy in src/data/rules is used instead.
 *
 * `VITE_RULES_BASE` points the fetch at another public copy of the rulebook,
 * which keeps this repository private.
 */
export const RAW_BASE =
  (import.meta.env.VITE_RULES_BASE as string | undefined) ??
  'https://raw.githubusercontent.com/dpk1387/wild-card-poker/main/src/data/rules';

/** The master is the only file fetched; the other tabs are slices of it. */
export type RuleDocId = 'full' | 'core' | 's10' | 's10b';

/**
 * The master rulebook lives at the repository root as "Game Rules.md", so the
 * owner can edit it in GitHub and every client picks the change up on reload.
 */
const ROOT = RAW_BASE.replace(/\/src\/data\/rules$/, '');

export type LiveState = {
  status: 'loading' | 'live' | 'bundled';
  /** Only the master rulebook is fetched; see sliceDoc for the other tabs. */
  text: { full?: string };
  error: string | null;
  reload: () => void;
};

export function useLiveRules(): LiveState {
  const [text, setText] = useState<{ full?: string }>({});
  const [status, setStatus] = useState<'loading' | 'live' | 'bundled'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    setError(null);
    const file = 'Game%20Rules.md';
    fetch(`${ROOT}/${file}?v=${Date.now()}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
        const body = await res.text();
        // A GitHub error page is HTML, and a missing file is short: refuse both.
        if (body.length < 200 || /^\s*</.test(body)) throw new Error(`${file}: not a rulebook`);
        return body;
      })
      .then((body) => {
        if (!alive) return;
        setText({ full: body });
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
