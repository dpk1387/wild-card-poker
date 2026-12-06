/// <reference lib="webworker" />
import { simulate, SimSpec } from '../engine/equity';

self.onmessage = (ev: MessageEvent) => {
  const { id, spec } = ev.data as { id: number; spec: SimSpec };
  const res = simulate(spec, (p) => {
    (self as unknown as Worker).postMessage({ type: 'progress', id, partial: { ...p, heroView: null } });
    return true;
  });
  (self as unknown as Worker).postMessage({ type: 'done', id, partial: { ...res, heroView: null } });
};
