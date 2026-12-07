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

export function loadPreset(key: string): Promise<PresetData> {
  let p = cache.get(key);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}presets/${key}.json`).then((r) => {
      if (!r.ok) throw new Error(`no solved ranges for ${key} (${r.status})`);
      return r.json() as Promise<PresetData>;
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}
