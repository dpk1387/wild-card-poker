import { Card } from './cards';
import { SeatStats, SimPartial, emptySeats, validate } from './equity';
import { Variant } from './variant';
import { GameRules } from './rules';

export interface RunArgs {
  hero: Card[];
  board: Card[];
  players: number;
  known: Card[][];
  trials: number;
  fhOverFlush: boolean;
  variant: Variant;
  rules: GameRules;
}

export interface Aggregate {
  trials: number;
  /** Index 0 is the hero, then the opponents in seat order. */
  seats: SeatStats[];
  exact: boolean;
  ms: number;
  target: number;
  error?: string;
}

export interface RunHandle {
  cancel: () => void;
}

export function isExact(a: Pick<RunArgs, 'board' | 'players' | 'known'>): boolean {
  return a.board.length === 5 && a.known.length === a.players - 1;
}

/** Equity of one seat: a chop is split between the hands that share it. */
export function seatEquity(s: SeatStats | undefined): number {
  if (!s) return 0;
  const n = s.win + s.tie + s.lose;
  return n > 0 ? s.frac / n : 0;
}

function workerCount(trials: number): number {
  const hw = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
  return Math.max(1, Math.min(4, hw, Math.ceil(trials / 400)));
}

export function runEquity(args: RunArgs, onUpdate: (agg: Aggregate, done: boolean) => void): RunHandle {
  const problem = validate(args);
  if (problem) {
    onUpdate({ trials: 0, seats: [], exact: false, ms: 0, target: args.trials, error: problem }, true);
    return { cancel: () => {} };
  }
  const exact = isExact(args);
  const total = exact ? 1 : args.trials;
  const n = exact ? 1 : Math.max(1, Math.min(workerCount(total), total));
  const workers: Worker[] = [];
  const parts: SimPartial[] = new Array(n);
  let doneCount = 0;
  let cancelled = false;
  const started = Date.now();
  const seed0 = (Math.random() * 0xffffffff) >>> 0;

  const aggregate = (): Aggregate => {
    const seats = emptySeats(args.players);
    const agg: Aggregate = { trials: 0, seats, exact, ms: Date.now() - started, target: total };
    for (const p of parts) {
      if (!p) continue;
      agg.trials += p.trials;
      for (let s = 0; s < seats.length; s++) {
        const src = p.seats[s];
        if (!src) continue;
        seats[s].win += src.win;
        seats[s].tie += src.tie;
        seats[s].lose += src.lose;
        seats[s].frac += src.frac;
        for (let i = 0; i < 11; i++) seats[s].hist[i] += src.hist[i];
      }
    }
    return agg;
  };

  for (let w = 0; w < n; w++) {
    const share = Math.floor(total / n) + (w < total % n ? 1 : 0);
    const worker = new Worker(new URL('../workers/equity.worker.ts', import.meta.url), { type: 'module' });
    workers.push(worker);
    const idx = w;
    worker.onmessage = (ev: MessageEvent) => {
      if (cancelled) return;
      const { type, partial } = ev.data as { type: string; partial: SimPartial };
      parts[idx] = partial;
      if (type === 'done') {
        doneCount++;
        onUpdate(aggregate(), doneCount === workers.length);
        if (doneCount === workers.length) cleanup();
      } else {
        onUpdate(aggregate(), false);
      }
    };
    worker.onerror = () => {
      cancelled = true;
      onUpdate({ ...aggregate(), error: 'The equity worker failed to start.' }, true);
      cleanup();
    };
    worker.postMessage({
      id: w,
      spec: {
        hero: args.hero,
        board: args.board,
        players: args.players,
        known: args.known,
        variant: args.variant,
        rules: args.rules,
        trials: share,
        seed: (seed0 + w * 2654435761) >>> 0,
        fhOverFlush: args.fhOverFlush,
      },
    });
  }
  if (workers.length === 0) onUpdate(aggregate(), true);

  function cleanup() {
    for (const w of workers) w.terminate();
  }

  return {
    cancel: () => {
      cancelled = true;
      cleanup();
    },
  };
}
