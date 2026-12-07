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
  if (r.ok) return r.json() as Promise<PresetData>;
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
