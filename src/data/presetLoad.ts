import { useEffect, useState, use } from 'react';
import type { RangeData } from './ranges';
import type { AtcTable } from './atc';

export type ThreeBetTable = Record<string, Record<string, Record<string, number>>>;

export interface PresetData {
  rfi: RangeData;
  threeBet: ThreeBetTable;
  atc: AtcTable;
}

// Each solve is about a megabyte, so the grids are fetched when a tab needs
// them instead of shipping all 54 in the bundle.
const cache = new Map<string, Promise<PresetData>>();

export const FALLBACK_KEY = 'king_wild_four_flat';

async function fetchPreset(key: string): Promise<PresetData> {
  const r = await fetch(`${import.meta.env.BASE_URL}presets/${key}.json`);
  if (r.ok) {
    // In dev an unknown path answers with index.html, which is not JSON: a
    // rejected promise here would take the whole tab down.
    try {
      return (await r.json()) as PresetData;
    } catch {
      // fall through to the default solve
    }
  }
  // A missing file must never blank the tab: the default solve still draws.
  if (key !== FALLBACK_KEY) return loadPreset(FALLBACK_KEY);
  throw new Error(`no solved ranges for ${key} (${r.status})`);
}

export function loadPreset(key: string): Promise<PresetData> {
  let p = cache.get(key);
  if (!p) {
    p = fetchPreset(key);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** Suspends on the dataset for one key and survives a key change (a fresh
 *  promise during an update would make `use` throw). */
export function usePreset(key: string): PresetData {
  const [pending, setPending] = useState(() => loadPreset(key));
  useEffect(() => {
    setPending(loadPreset(key));
  }, [key]);
  return use(pending);
}
