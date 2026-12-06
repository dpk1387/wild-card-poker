import { useMemo, useRef, useState, type ReactElement } from 'react';
import core from '../data/rules/wild_poker_rules.txt?raw';
import plo from '../data/rules/wild_plo_rules.txt?raw';
import section10 from '../data/rules/wild_rules_section10.txt?raw';
import section10b from '../data/rules/wild_rules_section10_2_3.txt?raw';
import master from '../../Game Rules.md?raw';
import { Panel, Btn, cx } from '../components/ui';
import { useLiveRules, type RuleDocId } from '../data/rulesLive';

interface Doc {
  id: RuleDocId;
  name: string;
  blurb: string;
  text: string;
  /** The master rulebook is markdown; the delivered documents are plain text. */
  md?: boolean;
}

const DOCS: Doc[] = [
  {
    id: 'full',
    name: 'Official rulebook',
    blurb: 'The master document. Edit Game Rules.md in the repository and this tab follows.',
    text: master,
    md: true,
  },
  { id: 'core', name: "Hold'em", blurb: 'Sections 1 to 9: the whole game, showdown order and edge cases.', text: core },
  { id: 's10', name: 'Section 10.1', blurb: 'Omaha, 2 + 3 from nine cards, plus five- and six-card Omaha.', text: section10 },
  { id: 's10b', name: 'Sections 10.2-10.4', blurb: 'Super Hold\u2019em, seven-card stud, and what a variant has to keep.', text: section10b },
  { id: 'plo', name: 'PLO standalone', blurb: 'The original nine-section PLO rulebook, before it was folded into 10.1.', text: plo },
];

interface Block {
  key: string;
  head: string | null;
  number: string | null;
  body: string[];
}

const HEAD = /^\s*(\d+(?:\.\d+)+)\s+(\S.*)$/;

function split(text: string): Block[] {
  const blocks: Block[] = [];
  let cur: Block = { key: 'pre', head: null, number: null, body: [] };
  for (const line of text.split('\n')) {
    const m = HEAD.exec(line);
    if (m && m[2] === m[2].toUpperCase()) {
      if (cur.body.some((l) => l.trim()) || cur.head) blocks.push(cur);
      cur = { key: `h${m[1]}`, head: m[2].trim(), number: m[1], body: [] };
    } else {
      cur.body.push(line);
    }
  }
  blocks.push(cur);
  return blocks;
}

/** Undo the backslash escapes a document export leaves behind. */
const unescape = (s: string) => s.replace(/\\([\\`*_{}[\]()#+\-.!>|=~<>])/g, '$1');

const MD_HEAD = /^\*\*(\d+(?:\.\d+)*)\*\*\s*(.*)$/;

/** Split the markdown rulebook on "## " headings and numbered **n.n** clauses. */
function splitMd(text: string): Block[] {
  const blocks: Block[] = [];
  const push = () => {
    if (cur.head || cur.body.some((l) => l.trim())) blocks.push(cur);
  };
  let cur: Block = { key: 'pre', head: null, number: null, body: [] };
  let fence = false;
  for (const line of text.split('\n')) {
    if (line.trimStart().startsWith('```')) fence = !fence;
    if (fence) {
      cur.body.push(line);
      continue;
    }
    const h = /^##\s+(.*)$/.exec(line);
    const n = MD_HEAD.exec(line);
    if (h) {
      push();
      const t = unescape(h[1]).replace(/^\d+\.\s*/, '').trim();
      cur = { key: `h${blocks.length}`, head: t, number: null, body: [] };
    } else if (n && unescape(n[2]).length > 0) {
      push();
      cur = { key: `c${n[1]}`, head: unescape(n[2]).replace(/^\s*[-–]\s*/, ''), number: n[1], body: [] };
    } else {
      cur.body.push(unescape(line));
    }
  }
  push();
  return blocks;
}

/** Bold **spans** and `code`, enough for the rulebook's own markup. */
function inline(line: string, key: number) {
  const parts = line.split(/\*\*|`/);
  if (parts.length === 1) return line;
  return (
    <span key={key}>
      {parts.map((p, i) => {
        if (!p) return null;
        const mode = i % 4;
        if (mode === 1) return <span key={i} className="font-semibold text-slate-100">{p}</span>;
        if (mode === 3)
          return (
            <code key={i} className="rounded bg-[#15181d] px-1 py-0.5 font-mono text-[11px] text-slate-200">
              {p}
            </code>
          );
        return p;
      })}
    </span>
  );
}

const TABLE_SEP = /^\|[\s:|-]+\|$/;

/** One markdown pipe table, header row included. */
function MdTable({ head, rows, k }: { head: string[]; rows: string[][]; k: number }) {
  return (
    <div key={k} className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-[11.5px] leading-snug">
        <thead>
          <tr>
            {head.map((c, i) => (
              <th
                key={i}
                className="border-b border-[#2a2f37] px-2 py-1.5 text-left font-semibold text-slate-200"
              >
                {inline(c, i)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, j) => (
            <tr key={j} className="odd:bg-white/[0.02]">
              {head.map((_, i) => (
                <td key={i} className="border-b border-[#22272e] px-2 py-1.5 text-slate-300">
                  {inline(r[i] ?? '', i)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MdBody({ lines }: { lines: string[] }) {
  const out: ReactElement[] = [];
  const cell = (l: string) =>
    l
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());

  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
    const t = raw.trim();

    if (t.startsWith('```')) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      i++;
      out.push(
        <pre
          key={i}
          className="my-2 overflow-x-auto rounded-md border border-[#2a2f37] bg-[#15181d] p-3 font-mono text-[11.5px] leading-relaxed text-slate-300"
        >
          {code.join('\n')}
        </pre>,
      );
      continue;
    }

    if (!t) {
      i++;
      continue;
    }

    const h = /^(#{1,6})\s+(.*)$/.exec(t);
    if (h) {
      const level = h[1].length;
      out.push(
        <div
          key={i}
          className={cx(
            'mt-3 mb-1 font-semibold text-slate-100',
            level <= 3 ? 'text-[13px] uppercase tracking-wide' : 'text-[12.5px]',
          )}
        >
          {inline(h[2], i)}
        </div>,
      );
      i++;
      continue;
    }

    if (t.startsWith('|') && TABLE_SEP.test((lines[i + 1] ?? '').trim())) {
      const head = cell(t);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cell(lines[i++]));
      out.push(<MdTable key={i} k={i} head={head} rows={rows} />);
      continue;
    }

    const bullet = /^\s*[-*]\s+(.*)$/.exec(raw);
    if (bullet) {
      out.push(
        <div key={i} className="ml-3 flex gap-2 text-[12.5px] leading-[1.7] text-slate-300">
          <span className="text-slate-600">•</span>
          <span>{inline(bullet[1], i)}</span>
        </div>,
      );
      i++;
      continue;
    }

    out.push(
      <p key={i} className="my-1 text-[12.5px] leading-[1.7] text-slate-300">
        {inline(raw, i)}
      </p>,
    );
    i++;
  }
  return <>{out}</>;
}

export default function RulesScreen() {
  const [docId, setDocId] = useState<RuleDocId>('full');
  const [q, setQ] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const live = useLiveRules();
  const docs = DOCS.map((d) => (live.text[d.id] ? { ...d, text: live.text[d.id]! } : d));
  const doc = docs.find((d) => d.id === docId)!;
  const blocks = useMemo(() => (doc.md ? splitMd(doc.text) : split(doc.text)), [doc.text, doc.md]);
  const toc = blocks.filter((b) => b.head);

  const filtered = q.trim()
    ? toc.filter((b) => `${b.number ?? ''} ${b.head}`.toLowerCase().includes(q.trim().toLowerCase()))
    : toc;

  const jump = (key: string) => {
    const el = document.getElementById(`sec-${doc.id}-${key}`);
    const box = scroller.current;
    if (el && box) box.scrollTo({ top: el.offsetTop - box.offsetTop - 8, behavior: 'smooth' });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Panel title="Documents">
          <div className="space-y-1">
            {docs.map((d) => (
              <button
                key={d.id}
                onClick={() => {
                  setDocId(d.id);
                  setQ('');
                  scroller.current?.scrollTo({ top: 0 });
                }}
                className={cx(
                  'block w-full rounded px-2 py-1.5 text-left text-xs leading-snug transition',
                  d.id === docId ? 'bg-emerald-500/10 text-emerald-200' : 'text-slate-400 hover:bg-[#2a2f37] hover:text-slate-100',
                )}
              >
                <div className="font-semibold">{d.name}</div>
                <div className="text-[10.5px] text-slate-500">{d.blurb}</div>
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="Sections">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a section…"
            className="mb-2 w-full rounded-md border border-[#363c45] bg-[#15181d] px-2 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-emerald-700 focus:outline-none"
          />
          <div className="scroll-thin max-h-[46vh] space-y-0.5 overflow-y-auto pr-1">
            {filtered.map((b) => {
              const depth = (b.number ?? '').split('.').length;
              return (
                <button
                  key={b.key}
                  onClick={() => jump(b.key)}
                  className={cx(
                    'block w-full rounded px-1.5 py-1 text-left text-[11px] leading-snug transition hover:bg-[#2a2f37] hover:text-slate-100',
                    depth <= 2 ? 'font-semibold text-slate-300' : 'text-slate-500',
                  )}
                >
                  <span className="tnum mr-1.5 text-slate-600">{b.number}</span>
                  {b.head?.replace(/\.$/, '')}
                </button>
              );
            })}
            {filtered.length === 0 && <p className="px-1 py-2 text-[11px] text-slate-600">Nothing matches.</p>}
          </div>
        </Panel>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2a2f37] bg-[#1a1e24] px-3 py-2">
          <div className="text-[11px] leading-relaxed text-slate-400">
            {live.status === 'live' && (
              <span className="text-emerald-300">Reading the rulebook from GitHub main — edits show up on the next page load.</span>
            )}
            {live.status === 'loading' && <span className="text-slate-500">Checking GitHub for a newer rulebook…</span>}
            {live.status === 'bundled' && (
              <span>
                Showing the copy bundled in this build.{' '}
                {live.error && <span className="text-slate-600">({live.error})</span>}
              </span>
            )}
          </div>
          <Btn size="sm" variant="ghost" onClick={live.reload} title="Fetch the rulebook from GitHub again">
            Reload from GitHub
          </Btn>
        </div>
        <div className="rounded-lg border border-amber-900/40 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-200/80">
          The official rulebook prints flush above full house; your own copy flips that, and the calculators here default to
          <span className="font-semibold text-amber-100"> full house above flush</span>. Switch to the printed order with the toggle on the other tabs.
        </div>
        <div className="rounded-xl border border-[#2a2f37] bg-[#1a1e24]">
          <div ref={scroller} className="scroll-thin relative max-h-[calc(100vh-15rem)] overflow-y-auto p-5">
            <div className="mb-4">
              <h2 className="text-lg font-semibold text-white">{doc.name}</h2>
              <p className="text-xs text-slate-500">{doc.blurb}</p>
            </div>
            {blocks.map((b) => (
              <section key={b.key} id={`sec-${doc.id}-${b.key}`} className="scroll-mt-4">
                {b.head && (
                  <h3
                    className={cx(
                      'mb-1 font-semibold tracking-wide text-emerald-300',
                      b.number ? 'mt-4 text-[12.5px]' : 'mt-6 text-[13px]',
                    )}
                  >
                    {b.number && <span className="tnum mr-2 text-emerald-600">{b.number}</span>}
                    {b.head}
                  </h3>
                )}
                {doc.md ? (
                  <MdBody lines={b.body} />
                ) : (
                  <pre className="whitespace-pre-wrap break-words font-sans text-[12px] leading-[1.65] text-slate-300">
                    {b.body.join('\n').replace(/^\n+|\n+$/g, '')}
                  </pre>
                )}
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
