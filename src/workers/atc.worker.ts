/// <reference lib="webworker" />
import { classVsField } from '../engine/equity';
import { GameRules } from '../engine/rules';

interface Job {
  id: number;
  names: string[];
  start: number;
  end: number;
  opponents: number;
  trialsPerCombo: number;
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
  const job = ev.data as Job;
  const port = self as unknown as Worker;
  stopAt = null;
  let i = job.start;
  const tick = () => {
    const stop = Math.min(job.end, stopAt ?? job.end, i + 1);
    for (; i < stop; i++) {
      // Same seed for every square (common random numbers): each combo index replays the
      // same opponent/board streams across squares, so noise is shared and comparisons between squares stay stable.
      const cell = classVsField(job.names[i], job.opponents, job.trialsPerCombo, job.rules, job.fhOverFlush, job.seed);
      port.postMessage({ type: 'cell', id: job.id, index: i, cell });
    }
    if (i < Math.min(job.end, stopAt ?? job.end)) setTimeout(tick, 0);
    else port.postMessage({ type: 'done', id: job.id });
  };
  tick();
};
