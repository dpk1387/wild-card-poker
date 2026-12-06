import { useMemo, useRef, useState } from 'react';
import core from '../data/rules/wild_poker_rules.txt?raw';
import plo from '../data/rules/wild_plo_rules.txt?raw';
import section10 from '../data/rules/wild_rules_section10.txt?raw';
import section10b from '../data/rules/wild_rules_section10_2_3.txt?raw';
import { Panel, Btn, cx } from '../components/ui';
import { useLiveRules, type RuleDocId } from '../data/rulesLive';

interface Doc {
  id: RuleDocId;
  name: string;
  blurb: string;
  text: string;
}

const DOCS: Doc[] = [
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

export default function RulesScreen() {
  const [docId, setDocId] = useState<RuleDocId>('core');
  const [q, setQ] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const live = useLiveRules();
  const docs = DOCS.map((d) => (live.text[d.id] ? { ...d, text: live.text[d.id]! } : d));
  const doc = docs.find((d) => d.id === docId)!;
  const blocks = useMemo(() => split(doc.text), [doc.text]);
  const toc = blocks.filter((b) => b.head);

  const filtered = q.trim()
    ? toc.filter((b) => `${b.number} ${b.head}`.toLowerCase().includes(q.trim().toLowerCase()))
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
                  'w-full rounded-lg border px-3 py-2 text-left transition',
                  docId === d.id ? 'border-emerald-800/70 bg-emerald-500/5' : 'border-transparent hover:bg-[#22272f]',
                )}
              >
                <div className={cx('text-sm font-medium', docId === d.id ? 'text-emerald-200' : 'text-slate-200')}>{d.name}</div>
                <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{d.blurb}</div>
              </button>
            ))}
          </div>
        </Panel>

        <Panel title="Contents">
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
          These are the delivered documents, unedited. They print flush above full house; your own copy flips that, and the calculators here default to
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
                  <h3 className="mt-5 mb-1 text-[13px] font-semibold tracking-wide text-emerald-300">
                    <span className="tnum mr-2 text-emerald-600">{b.number}</span>
                    {b.head}
                  </h3>
                )}
                <pre className="whitespace-pre-wrap break-words font-sans text-[12px] leading-[1.65] text-slate-300">{b.body.join('\n').replace(/^\n+|\n+$/g, '')}</pre>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
