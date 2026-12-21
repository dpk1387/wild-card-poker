import {
  BookOpen,
  ChartColumn,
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
import { useSettings } from '../settings';

type Tile = { id: string; title: string; desc: string; icon: LucideIcon };
type Group = { title: string; tiles: Tile[] };

const GROUPS: Group[] = [
  {
    title: 'Equity',
    tiles: [
      {
        id: 'table',
        title: 'Table',
        desc: "Set hole cards and a board, add up to eight seats, and see every seat's best wild hand and your equity.",
        icon: Table2,
      },
      {
        id: 'equity',
        title: 'Equity',
        desc: 'Win, chop and lose equity for a starting hand against any two cards, an opening range or 2–8 players.',
        icon: Percent,
      },
    ],
  },
  {
    title: 'Charts',
    tiles: [
      {
        id: 'charts',
        title: 'Charts',
        desc: 'Pre-flop ranges by seat and stack depth: what opens, what three-bets, what calls and what folds.',
        icon: ChartColumn,
      },
    ],
  },
  {
    title: 'Casino games',
    tiles: [
      {
        id: 'casino',
        title: 'Ultimate Texas Hold’em',
        desc: 'The house game with paytables and rules rebuilt for the wild deck. First of the casino games.',
        icon: Dices,
      },
    ],
  },
  {
    title: 'Help',
    tiles: [
      {
        id: 'lab',
        title: 'Hand lab',
        desc: 'Rank any five to nine cards, see what each wild became, and load the rulebook replays.',
        icon: GraduationCap,
      },
      {
        id: 'rules',
        title: 'Rules',
        desc: 'The official rulebook with a section finder, plus the Hold’em, PLO and Super Hold’em cuts.',
        icon: BookOpen,
      },
    ],
  },
  {
    title: 'More tools',
    tiles: [
      {
        id: 'showdown',
        title: 'Showdown',
        desc: 'One board, up to six hands, compared the way the rulebook does it.',
        icon: Swords,
      },
      {
        id: 'odds',
        title: 'Odds',
        desc: 'Exhaustive five- and seven-card deal frequencies, natural against wild-assisted.',
        icon: ListOrdered,
      },
      {
        id: 'matchup',
        title: 'Heads-up',
        desc: 'How starting hands stand against each other, in Hold’em and Super Hold’em.',
        icon: Scale,
      },
    ],
  },
  {
    title: 'Settings',
    tiles: [
      {
        id: 'settings',
        title: 'Settings',
        desc: 'Deck colours and the house rules: wild 2s to 5s, the quads cap and five of a kind.',
        icon: Settings,
      },
    ],
  },
];

export default function HomeScreen({ go }: { go: (id: string) => void }) {
  const settings = useSettings();
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-400">
        Hold’em with wild 2s, 3s, 4s and 5s. Pick a section — every calculator runs in your browser under the rulebook’s wild rules and your current{' '}
        <button onClick={() => go('settings')} className="text-amber-300 underline decoration-amber-500/50 underline-offset-2 hover:text-amber-200">
          settings
        </button>
        .{' '}
        <span className="text-slate-500">
          Deck: {settings.deck === 'four' ? 'four colour' : 'two colour'} · wild 2s {settings.rules.two === 'ace' ? 'can be aces' : settings.rules.two === 'king' ? 'stop at kings' : 'are natural'}.
        </span>
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title} className="rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-3">
            <h2 className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g.title}</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {g.tiles.map((t) => (
                <button
                  key={t.id}
                  onClick={() => go(t.id)}
                  className={`group flex items-start gap-3 rounded-lg border border-amber-500/40 bg-[#1e2227] p-3.5 text-left transition hover:border-amber-400/70 hover:bg-[#242a30] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                    g.tiles.length === 1 ? 'sm:col-span-2' : ''
                  }`}
                >
                  <t.icon className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-100">{t.title}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-slate-400">{t.desc}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
