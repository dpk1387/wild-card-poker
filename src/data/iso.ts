// Isolation charts: hero faces 1, 2 or 3 limpers, everyone behind folds. The
// numbers are EV in units (raise 6, call 1, fold 0) for each hand class and
// seat, from the standard-setting solve. They are fetched, not bundled.

/** raise, call, fold — the model has no jam, so three numbers per class. */
export type IsoCell = [number, number, number];

export interface IsoData {
  size: number;
  /** limper count → depth → seat → hand → EV triple */
  limpers: Record<string, Record<string, Record<string, Record<string, IsoCell>>>>;
}

const EMPTY: IsoData = { size: 6, limpers: { '1': {}, '2': {}, '3': {} } };
let cached: Promise<IsoData> | undefined;

export function loadIso(): Promise<IsoData> {
  cached ??= fetch(`${import.meta.env.BASE_URL}presets/iso.json`)
    .then((r) => (r.ok ? (r.json() as Promise<IsoData>) : EMPTY))
    .catch(() => EMPTY);
  return cached;
}
