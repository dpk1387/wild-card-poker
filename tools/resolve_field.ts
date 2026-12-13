// Pre-solve the Equity tab's Vs N (ATC field) grids with the exact browser
// engine: classVsField at 2,000 trials per concrete combo, FH > flush, the
// tab's per-opponent seed. Writes public/field/vs<opp>.json in the shape the
// tab's localStorage cache uses: rows of [share, win, chop, loss, trials].
// Usage: node tools/resolve_field.mjs <opp> [out.json]
// Progress appends to /tmp/field_vs<opp>.progress.jsonl so a rerun resumes.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { classVsField } from '../src/engine/equity';
import { DEFAULT_RULES, ruleKey } from '../src/engine/rules';
import { RANKS, handName } from '../src/data/hands';

const NAMES = RANKS.flatMap((_, i) => RANKS.map((__, j) => handName(i, j)));
const TRIALS = 2000;

if (!isMainThread) {
  const { opp } = workerData as { opp: number };
  parentPort!.on('message', (idx: number) => {
    const cell = classVsField(NAMES[idx], opp, TRIALS, DEFAULT_RULES, true, 987654321 + opp * 1000003);
    parentPort!.postMessage([idx, [cell.share, cell.win, cell.chop, cell.loss, cell.trials]]);
  });
} else {
  const opp = Number(process.argv[2]);
  const outPath = process.argv[3] ?? `public/field/vs${opp}.json`;
  const progressPath = `/tmp/field_vs${opp}.progress.jsonl`;
  const key = `${ruleKey(DEFAULT_RULES)}|fh|vs${opp}`;
  const done = new Map<number, [number, number, number, number, number]>();
  if (existsSync(progressPath)) {
    for (const line of readFileSync(progressPath, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const [idx, row] = JSON.parse(line) as [number, [number, number, number, number, number]];
      done.set(idx, row);
    }
  }
  const queue = NAMES.map((_, i) => i).filter((i) => !done.has(i));
  console.log(`vs${opp}: cells 169, already done ${done.size}, remaining ${queue.length} (key ${key})`);
  const t0 = Date.now();
  let finished = done.size;
  await new Promise<void>((resolveAll) => {
    let active = 0;
    const pump = (w: Worker) => {
      const idx = queue.shift();
      if (idx === undefined) {
        active--;
        if (active === 0 && finished === 169) resolveAll();
        return;
      }
      const handler = (msg: [number, [number, number, number, number, number]]) => {
        w.off('message', handler);
        done.set(msg[0], msg[1]);
        appendFileSync(progressPath, `${JSON.stringify(msg)}\n`);
        finished++;
        if (finished % 10 === 0 || finished === 169) {
          console.log(`done ${finished}/169 ${Math.round((Date.now() - t0) / 1000)}s`);
        }
        pump(w);
      };
      w.on('message', handler);
      w.postMessage(idx);
    };
    const nWorkers = Math.max(1, Math.min(Number(process.env.WORKERS ?? 4), queue.length || 1));
    for (let i = 0; i < nWorkers; i++) {
      active++;
      pump(new Worker(fileURLToPath(import.meta.url), { workerData: { opp } }));
    }
    if (queue.length === 0) resolveAll();
  });
  mkdirSync('public/field', { recursive: true });
  const cells = NAMES.map((_, i) => done.get(i));
  writeFileSync(outPath, JSON.stringify({ version: 1, key, opponents: opp, trialsPerCombo: TRIALS, cells }));
  console.log(`ALLDONE vs${opp} 169 cells in ${Math.round((Date.now() - t0) / 1000)}s -> ${outPath}`);
  process.exit(0); // worker threads would otherwise keep the event loop alive
}
