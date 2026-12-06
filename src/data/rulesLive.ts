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

export type RuleDocId = 'full' | 'core' | 'plo' | 's10' | 's10b';

const FILES: Record<Exclude<RuleDocId, 'full'>, string> = {
  core: 'wild_poker_rules.txt',
  plo: 'wild_plo_rules.txt',
  s10: 'wild_rules_section10.txt',
  s10b: 'wild_rules_section10_2_3.txt',
};

/**
 * The master rulebook lives at the repository root as "Game Rules.md", so the
 * owner can edit it in GitHub and every client picks the change up on reload.
 */
const ROOT = RAW_BASE.replace(/\/src\/data\/rules$/, '');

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
    const all: RuleDocId[] = ['full', ...ids];
    Promise.all(
      all.map(async (id) => {
        const file = id === 'full' ? 'Game%20Rules.md' : FILES[id as Exclude<RuleDocId, 'full'>];
        const url = id === 'full' ? `${ROOT}/${file}` : `${RAW_BASE}/${file}`;
        const res = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
        const body = await res.text();
        // A GitHub error page is HTML, and a missing file is short: refuse both.
        if (body.length < 200 || /^\s*</.test(body)) throw new Error(`${file}: not a rulebook`);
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
