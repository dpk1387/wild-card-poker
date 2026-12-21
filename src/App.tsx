import { useEffect, useState } from 'react';
import HomeScreen from './screens/HomeScreen';
import TableScreen from './screens/TableScreen';
import HandLabScreen from './screens/HandLabScreen';
import ShowdownScreen from './screens/ShowdownScreen';
import OddsScreen from './screens/OddsScreen';
import RulesScreen from './screens/RulesScreen';
import ChartsScreen from './screens/ChartsScreen';
import EquityScreen from './screens/EquityScreen';
import MatchupScreen from './screens/MatchupScreen';
import CasinoScreen from './screens/CasinoScreen';
import UthScreen from './screens/UthScreen';
import SettingsScreen from './screens/SettingsScreen';
import { CardFace } from './components/CardView';
import { makeCard } from './engine/cards';
import { cx } from './components/ui';
import { useSettings } from './settings';
import type { GameRules } from './engine/rules';
import type { FiveMode, FourMode, ThreeMode, TwoMode } from './engine/rules';

// The suit each wild rank is drawn with in the key: 2s 3h 4d 5c.
const KEY_SUIT: Record<number, number> = { 2: 3, 3: 2, 4: 1, 5: 0, 6: 3 };

// `nav: false` routes are reached from the home tiles, not the top bar.
const ROUTES = [
  { id: 'home', label: 'Home', nav: true },
  { id: 'table', label: 'Table', nav: true },
  { id: 'lab', label: 'Hand lab', nav: true },
  { id: 'showdown', label: 'Showdown', nav: true },
  { id: 'odds', label: 'Odds', nav: true },
  { id: 'charts', label: 'Charts', nav: true },
  { id: 'equity', label: 'Equity', nav: true },
  { id: 'matchup', label: 'Heads-up', nav: true },
  { id: 'rules', label: 'Rules', nav: true },
  { id: 'casino', label: 'Casino', nav: true },
  { id: 'uth', label: 'Ultimate Texas Hold’em', nav: false },
  { id: 'settings', label: 'Settings', nav: false },
] as const;

function routeFromHash(): string | null {
  const h = window.location.hash.replace('#', '');
  return ROUTES.some((r) => r.id === h) ? h : null;
}

const TWO_TEXT: Record<TwoMode, string> = {
  ace: 'Changes rank only. A wild 2 may stand for the ace while the setting is on.',
  king: 'Changes rank only. Never an ace.',
  natural: 'Not wild: a 2 is only ever a 2.',
};
const THREE_TEXT: Record<ThreeMode, string> = {
  wild: 'Changes suit only.',
  uncounted: 'Changes suit only, and the change does not count towards the three-wild limit.',
  natural: 'Not wild: a 3 is only ever a 3.',
};
const FOUR_TEXT: Record<FourMode, string> = {
  ace: 'A bug: rank or suit, and it may become the ace at any time while the setting is on.',
  four: 'A bug: a 4 unless it completes a straight, flush or straight flush.',
  natural: 'Not wild: a 4 is only ever a 4.',
};
const FIVE_TEXT: Record<FiveMode, string> = {
  wild: 'Copies the rank of any card in the hand or on the board.',
  natural: 'Not wild: a 5 is only ever a 5.',
};

/** The wild key follows the house rules: every rank line depends on them. */
function wildHelp(rules: GameRules) {
  return [
    { rank: 2, text: TWO_TEXT[rules.two], off: rules.two === 'natural' },
    { rank: 3, text: THREE_TEXT[rules.three], off: rules.three === 'natural' },
    { rank: 4, text: FOUR_TEXT[rules.four], off: rules.four === 'natural' },
    { rank: 5, text: FIVE_TEXT[rules.five], off: rules.five === 'natural' },
  ];
}

export default function App() {
  const [tab, setTab] = useState<string>(() => routeFromHash() ?? 'home');
  const [showWild, setShowWild] = useState(true);
  const settings = useSettings();

  useEffect(() => {
    const onHash = () => {
      const h = routeFromHash();
      if (h) setTab(h);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = (id: string) => {
    if (!ROUTES.some((r) => r.id === id)) return;
    setTab(id);
    window.location.hash = id;
  };

  const label = ROUTES.find((r) => r.id === tab)?.label ?? 'Home';

  useEffect(() => {
    document.title = `Wild Card Poker — ${label}`;
  }, [label]);

  const screen = (() => {
    switch (tab) {
      case 'table':
        return <TableScreen />;
      case 'lab':
        return <HandLabScreen />;
      case 'showdown':
        return <ShowdownScreen />;
      case 'odds':
        return <OddsScreen />;
      case 'charts':
        return <ChartsScreen />;
      case 'equity':
        return <EquityScreen />;
      case 'matchup':
        return <MatchupScreen />;
      case 'rules':
        return <RulesScreen />;
      case 'casino':
        return <CasinoScreen onHome={() => go('home')} onUth={() => go('uth')} />;
      case 'uth':
        return <UthScreen onBack={() => go('casino')} />;
      case 'settings':
        return <SettingsScreen onHome={() => go('home')} />;
      default:
        return <HomeScreen go={go} />;
    }
  })();

  return (
    <div className="min-h-screen bg-[#121417] text-white">
      <div className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex -space-x-2">
                <CardFace card={makeCard(14, 3)} size="sm" wild={false} />
                <CardFace card={makeCard(2, 0)} size="sm" wild printed={makeCard(2, 0)} />
                <CardFace card={makeCard(5, 2)} size="sm" wild printed={makeCard(5, 2)} />
              </div>
              <div>
                <h1 className="text-xl font-semibold leading-tight">Wild Card Poker</h1>
                <p className="text-xs text-slate-500">Hold&rsquo;em with wild 2s, 3s, 4s and 5s</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <span className="rounded-full border border-[#2a2f37] bg-[#1a1e24] px-2.5 py-1">2–9 players</span>
            <span className="rounded-full border border-[#2a2f37] bg-[#1a1e24] px-2.5 py-1">max 3 wilds</span>
            <span className="rounded-full border border-[#2a2f37] bg-[#1a1e24] px-2.5 py-1">max 2 bugs</span>
            <span className="hidden rounded-full border border-[#2a2f37] bg-[#1a1e24] px-2.5 py-1 sm:inline">rules v1.0</span>
          </div>
        </header>

        <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-[#2a2f37] bg-[#1a1e24] p-1">
          {ROUTES.filter((r) => r.nav).map((t) => (
            <button
              key={t.id}
              onClick={() => go(t.id)}
              className={cx(
                'rounded-lg px-3.5 py-1.5 text-sm font-medium transition',
                tab === t.id ? 'bg-[#2a2f37] text-white shadow-sm' : 'text-slate-400 hover:bg-[#22272f] hover:text-slate-200',
              )}
            >
              {t.label}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={() => setShowWild((v) => !v)}
              className="rounded-lg px-2.5 py-1.5 text-[11px] text-slate-500 transition hover:text-slate-300"
            >
              {showWild ? 'Hide wild card key' : 'Wild card key'}
            </button>
            <button
              onClick={() => go('settings')}
              title="Display and house-rule settings"
              className={cx(
                'rounded-lg px-2.5 py-1.5 text-[11px] transition',
                tab === 'settings' ? 'bg-[#2a2f37] text-slate-200' : 'text-slate-500 hover:text-slate-300',
              )}
            >
              Settings
            </button>
          </div>
        </nav>

        {showWild && (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {wildHelp(settings.rules).map((w) => (
              <div key={w.rank} className="flex items-start gap-2.5 rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-3 py-2.5">
                <div className="pt-0.5">
                  <CardFace card={makeCard(w.rank, KEY_SUIT[w.rank] ?? 3)} size="xs" wild printed={makeCard(w.rank, KEY_SUIT[w.rank] ?? 3)} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-200">{w.rank}s</div>
                  <div className="text-[11px] leading-snug text-slate-500">{w.text}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        <main>{screen}</main>

        <footer className="pb-2 pt-1 text-[11px] leading-relaxed text-slate-600">
          Hand evaluation, the wild assignment search and the equity loop all run in your browser on the same rules the C++ counter used. Nothing leaves the
          page, and the only things kept in this browser are your display and rule settings.
        </footer>
      </div>
    </div>
  );
}
