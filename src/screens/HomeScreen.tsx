import {
  BookOpen,
  ChartColumn,
  ChevronRight,
  Dices,
  GraduationCap,
  ListOrdered,
  Percent,
  Scale,
  Settings,
  Swords,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import { CardFace } from '../components/CardView';
import { makeCard } from '../engine/cards';
import { useSettings } from '../settings';

type Link = { id: string; title: string; desc: string; icon: LucideIcon };
type Column = { title: string; links: Link[] };

const COLUMNS: Column[] = [
  {
    title: 'Play',
    links: [
      { id: 'table', title: 'Table', desc: 'Hole cards, a board and up to eight seats, with every best wild hand and your equity.', icon: Table2 },
      { id: 'casino', title: 'Casino games', desc: 'House games with paytables built for the wild deck: Wild Card Ultimate Texas Hold’em, Three Card Poker, Let It Ride, Pai Gow Poker, Mississippi Stud and Crazy 4 Poker.', icon: Dices },
    ],
  },
  {
    title: 'Study',
    links: [
      { id: 'equity', title: 'Equity', desc: 'Win, chop and lose equity for any starting hand against a range or 2–8 players.', icon: Percent },
      { id: 'charts', title: 'Charts', desc: 'Pre-flop ranges by seat and stack depth: opens, three-bets, calls and folds.', icon: ChartColumn },
      { id: 'lab', title: 'Hand lab', desc: 'Rank any five to nine cards, see what each wild became, and replay the rulebook examples.', icon: GraduationCap },
      { id: 'rules', title: 'Rules', desc: 'The official rulebook with a section finder, plus the Hold’em, PLO and Super Hold’em cuts.', icon: BookOpen },
    ],
  },
  {
    title: 'More tools',
    links: [
      { id: 'showdown', title: 'Showdown', desc: 'One board, up to six hands, compared the way the rulebook does it.', icon: Swords },
      { id: 'odds', title: 'Odds', desc: 'Exhaustive five- and seven-card deal frequencies, natural against wild-assisted.', icon: ListOrdered },
      { id: 'matchup', title: 'Heads-up', desc: 'How starting hands stand against each other, in Hold’em and Super Hold’em.', icon: Scale },
      { id: 'settings', title: 'Settings', desc: 'Deck colours and house rules: wild 2s to 5s, the quads cap and five of a kind.', icon: Settings },
    ],
  },
];

const HERO_CARDS = [makeCard(2, 3), makeCard(3, 2), makeCard(4, 1), makeCard(5, 0)];

export default function HomeScreen({ go }: { go: (id: string) => void }) {
  const settings = useSettings();
  return (
    <div className="space-y-10 pb-4 pt-2">
      {/* Hero */}
      <section className="flex flex-col items-start gap-8 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <h1 className="text-4xl font-bold leading-[1.05] tracking-tight text-white sm:text-5xl">
            Wild Card Poker
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slate-400">
            Texas Hold&rsquo;em with wild 2s, 3s, 4s and 5s. One deck, one rulebook, and every calculator, chart and house game on the same rules.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={() => go('table')}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-950/40 transition hover:bg-emerald-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Table2 size={18} /> Open the table
            </button>
            <button
              onClick={() => go('casino')}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 px-5 py-3 text-sm font-semibold text-amber-200 transition hover:border-amber-400/80 hover:bg-amber-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <Dices size={18} /> Casino games
            </button>
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Under your current{' '}
            <button onClick={() => go('settings')} className="text-amber-300 underline decoration-amber-500/50 underline-offset-2 hover:text-amber-200">
              settings
            </button>
            : {settings.deck === 'four' ? 'four colour deck' : 'two colour deck'} &middot; wild 2s{' '}
            {settings.rules.two === 'ace' ? 'may be aces' : settings.rules.two === 'king' ? 'stop at kings' : 'are natural'} &middot; 3s{' '}
            {settings.rules.three === 'natural' ? 'natural' : settings.rules.three === 'uncounted' ? 'change suit, uncounted' : 'change suit'} &middot; 4s{' '}
            {settings.rules.four === 'natural' ? 'natural' : settings.rules.four === 'four' ? 'bug to straights and flushes' : 'bug, may be aces'}.
          </p>
        </div>

        {/* A fanned wild key: the four wild ranks */}
        <div className="relative mx-auto flex h-52 w-64 shrink-0 items-center justify-center md:mr-8" aria-hidden>
          {HERO_CARDS.map((c, i) => (
            <div
              key={i}
              className="absolute transition-transform duration-300"
              style={{ transform: `translateX(${(i - 1.5) * 38}px) rotate(${(i - 1.5) * 9}deg)`, zIndex: i }}
            >
              <CardFace card={c} size="lg" wild printed={c} />
            </div>
          ))}
        </div>
      </section>

      {/* The directory: the home page links to every page */}
      <section className="grid gap-x-10 gap-y-8 border-t border-[#2a2f37] pt-8 lg:grid-cols-3">
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{col.title}</h2>
            <ul className="mt-2 divide-y divide-[#232830]">
              {col.links.map((l) => (
                <li key={l.id}>
                  <button
                    onClick={() => go(l.id)}
                    className="group flex w-full items-start gap-3 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                  >
                    <l.icon size={18} className="mt-0.5 shrink-0 text-emerald-400/80 transition group-hover:text-emerald-300" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-100 transition group-hover:text-white">{l.title}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-slate-500">{l.desc}</span>
                    </span>
                    <ChevronRight size={16} className="mt-0.5 shrink-0 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-slate-300" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
