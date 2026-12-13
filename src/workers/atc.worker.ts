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
      const cell = classVsField(job.names[i], job.opponents, job.trialsPerCombo, job.rules, job.fhOverFlush, job.seed + i * 7919);
      port.postMessage({ type: 'cell', id: job.id, index: i, cell });
    }
    if (i < Math.min(job.end, stopAt ?? job.end)) setTimeout(tick, 0);
    else port.postMessage({ type: 'done', id: job.id });
  };
  tick();
};
