// Re-solve every heads-up square with the exact TypeScript engine the app
// uses in the browser, so the numbers match the live calculator bit for bit.
//
//   npx esbuild tools/resolve_headsup.ts --bundle --platform=node \
//     --format=esm --outfile=tools/resolve_headsup.mjs
//   node tools/resolve_headsup.mjs [out.json] [boards]
//
// Cells are taken in grid order (top row first), so a stopped run still has
// the top rows finished. Progress is appended to <out>.progress.jsonl and a
// rerun skips cells already there. Storage format matches
// public/headsup/solved.json: [share, win, split, loss, 0, 0, boards],
// from the lower index's point of view.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cellEquity } from '../src/engine/headsup';
import { DEFAULT_RULES, type GameRules } from '../src/engine/rules';
import { handName } from '../src/data/hands';

const BOARDS = Number(process.argv[3] ?? process.env.BOARDS ?? 2000);
const OUT = process.argv[2] ?? 'public/headsup/solved_forbidden.json';
const PROGRESS = `${OUT}.progress.jsonl`;
const WORKERS = Number(process.env.WORKERS ?? 40);
const FIVEKIND = (process.env.FIVEKIND ?? 'forbidden') as GameRules['fiveKind'];
const RULES: GameRules = { ...DEFAULT_RULES, fiveKind: FIVEKIND };

if (!isMainThread) {
  const { names } = workerData as { names: string[] };
  parentPort!.on('message', (msg: { k: number }) => {
    const i = (msg.k / 169) | 0;
    const j = msg.k % 169;
    const seed = ((i * 169 + j) * 2654435761) >>> 0;
    const c = cellEquity(names[i], names[j], BOARDS, RULES, true, seed);
    parentPort!.postMessage({
      k: msg.k,
      row: [c.share, c.win, c.chop, c.loss, 0, 0, c.boards],
    });
  });
} else {
  const names: string[] = [];
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) names.push(handName(i, j));
  // Lower triangle only (i <= j); stored from the lower index's perspective.
  const cells: number[] = [];
  for (let i = 0; i < 169; i++) for (let j = i; j < 169; j++) cells.push(i * 169 + j);

  const done = new Map<number, number[]>();
  if (existsSync(PROGRESS)) {
    for (const line of readFileSync(PROGRESS, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const [k, row] = JSON.parse(line) as [number, number[]];
      done.set(k, row);
    }
  }
  const queue = cells.filter((k) => !done.has(k));
  const total = cells.length;
  const top5 = cells.filter((k) => ((k / 169) | 0) < 5);
  const top5Done = () => top5.filter((k) => done.has(k)).length;
  console.log(
    `cells ${total}, already done ${done.size}, remaining ${queue.length} (top-5 rows ${top5Done()}/${top5.length})`,
  );
  console.log(`boards ${BOARDS} per pair group, fiveKind ${FIVEKIND}, workers ${WORKERS}`);

  const t0 = Date.now();
  let next = 0;
  let finished = done.size;
  let lastReport = Date.now();

  const flush = () => {
    const out: Record<string, number[]> = {};
    for (const [k, row] of done) out[`${(k / 169) | 0},${k % 169}`] = row;
    writeFileSync(
      OUT,
      JSON.stringify({ version: 1, boards: BOARDS, fiveKind: FIVEKIND, names, out }),
    );
  };
  flush();

  const workers: Worker[] = [];
  let alive = WORKERS;
  for (let w = 0; w < WORKERS; w++) {
    const wk = new Worker(new URL(import.meta.url), { workerData: { names } });
    workers.push(wk);
    const pump = () => {
      if (next >= queue.length) return;
      wk.postMessage({ k: queue[next++] });
    };
    wk.on('message', (msg: { k: number; row: number[] }) => {
      done.set(msg.k, msg.row);
      appendFileSync(PROGRESS, `${JSON.stringify([msg.k, msg.row])}\n`);
      finished++;
      const now = Date.now();
      if (now - lastReport > 30000) {
        lastReport = now;
        const el = (now - t0) / 1000;
        console.log(
          `done ${finished}/${total} (top-5 rows ${top5Done()}/${top5.length}) ${el.toFixed(0)}s ` +
            `${(((finished - (total - queue.length)) / el) * 60).toFixed(1)} cells/min this run`,
        );
        flush();
      }
      if (finished >= total) {
        flush();
        console.log(`ALLDONE ${finished} cells in ${((Date.now() - t0) / 1000).toFixed(0)}s -> ${OUT}`);
        for (const o of workers) void o.terminate();
        process.exit(0);
      }
      pump();
    });
    wk.on('exit', (code) => {
      if (code !== 0 && finished < total) {
        console.error(`worker exited ${code} at ${finished}/${total}; progress is saved, rerun to resume`);
        process.exit(1);
      }
    });
    pump();
  }
  void alive;
}
