/// <reference lib="webworker" />
import { blockerBreakdown, cellEquity } from '../engine/headsup';
import { GameRules } from '../engine/rules';

interface Job {
  id: number;
  hero: string;
  names: string[];
  start: number;
  end: number;
  boards: number;
  rules: GameRules;
  fhOverFlush: boolean;
  seed: number;
}

let stopAt: number | null = null;

self.onmessage = (ev: MessageEvent) => {
  if (ev.data?.type === 'cut') {
    stopAt = ev.data.end;
    return;
  }
  if (ev.data?.type === 'blockers') {
    const job = ev.data as {
      id: number; hero: string; rival: string; boards: number;
      rules: GameRules; fhOverFlush: boolean; seed: number;
    };
    const rows = blockerBreakdown(job.hero, job.rival, job.boards, job.rules, job.fhOverFlush, job.seed);
    (self as unknown as Worker).postMessage({ type: 'blockers-done', id: job.id, hero: job.hero, rival: job.rival, rows });
    return;
  }
  const job = ev.data as Job;
  const port = self as unknown as Worker;
  stopAt = null;
  let i = job.start;
  const tick = () => {
    const stop = Math.min(job.end, stopAt ?? job.end, i + 2);
    for (; i < stop; i++) {
      const cell = cellEquity(job.names[i], job.hero, job.boards, job.rules, job.fhOverFlush, job.seed + i * 7919);
      port.postMessage({
        type: 'cell',
        id: job.id,
        index: i,
        cell: {
          share: cell.share,
          win: cell.win,
          loss: cell.loss,
          chop: cell.chop,
          combos: cell.combos,
          live: cell.live,
          boards: cell.boards,
        },
      });
    }
    if (i < Math.min(job.end, stopAt ?? job.end)) setTimeout(tick, 0);
    else port.postMessage({ type: 'done', id: job.id });
  };
  tick();
};
