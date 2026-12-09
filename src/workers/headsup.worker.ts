/// <reference lib="webworker" />
import { cellEquity } from '../engine/headsup';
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

self.onmessage = (ev: MessageEvent) => {
  const job = ev.data as Job;
  const port = self as unknown as Worker;
  let i = job.start;
  const tick = () => {
    const stop = Math.min(job.end, i + 2);
    for (; i < stop; i++) {
      const cell = cellEquity(job.names[i], job.hero, job.boards, job.rules, job.fhOverFlush, job.seed + i * 7919);
      port.postMessage({ type: 'cell', id: job.id, index: i, share: cell.share });
    }
    if (i < job.end) setTimeout(tick, 0);
    else port.postMessage({ type: 'done', id: job.id });
  };
  tick();
};
