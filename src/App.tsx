import { useEffect, useState } from 'react';
import TableScreen from './screens/TableScreen';
import HandLabScreen from './screens/HandLabScreen';
import ShowdownScreen from './screens/ShowdownScreen';
import OddsScreen from './screens/OddsScreen';
import RulesScreen from './screens/RulesScreen';
import ChartsScreen from './screens/ChartsScreen';
import { CardFace } from './components/CardView';
import { makeCard } from './engine/cards';
import { Segmented, cx } from './components/ui';
import { useSettings } from './settings';

const TABS = [
  { id: 'table', label: 'Table', el: <TableScreen /> },
  { id: 'lab', label: 'Hand lab', el: <HandLabScreen /> },
  { id: 'showdown', label: 'Showdown', el: <ShowdownScreen /> },
  { id: 'odds', label: 'Odds', el: <OddsScreen /> },
  { id: 'charts', label: 'Charts', el: <ChartsScreen /> },
  { id: 'rules', label: 'Rules', el: <RulesScreen /> },
] as const;

/** The wild key follows the house rules: the 2 and 4 lines depend on them. */
function wildHelp(rules: { twoAsAce: boolean; fourAsAce: boolean }) {
  return [
    {
      rank: 2,
      text: rules.twoAsAce
        ? 'Changes rank only. A wild 2 may stand for the ace while the setting is on.'
        : 'Changes rank only. Never an ace.',
    },
    { rank: 3, text: 'Changes suit only. Three of them make a flush.' },
    {
      rank: 4,
      text: rules.fourAsAce
        ? 'A bug: rank or suit, and it may become the ace at any time while the setting is on.'
        : 'A bug: a 4 unless it completes a straight, flush or straight flush.',
    },
    { rank: 5, text: 'Copies the rank of any card in the hand or on the board.' },
  ];
}

export default function App() {
  const [tab, setTab] = useState<string>(() => {
    const h = window.location.hash.replace('#', '');
    return TABS.some((t) => t.id === h) ? h : 'table';
  });
  const [showWild, setShowWild] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const settings = useSettings();

  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.replace('#', '');
      if (TABS.some((t) => t.id === h)) setTab(h);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = (id: string) => {
    setTab(id);
    window.location.hash = id;
  };

  const current = TABS.find((t) => t.id === tab) ?? TABS[0];

  useEffect(() => {
    document.title = `Wild Card Poker — ${current.label}`;
  }, [current.label]);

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
          {TABS.map((t) => (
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
              onClick={() => setShowSettings((v) => !v)}
              title="Display settings"
              className={cx(
                'rounded-lg px-2.5 py-1.5 text-[11px] transition',
                showSettings ? 'bg-[#2a2f37] text-slate-200' : 'text-slate-500 hover:text-slate-300',
              )}
            >
              Settings
            </button>
          </div>
        </nav>

        {showSettings && (
          <div className="space-y-3 rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-3 py-3">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <div className="text-xs font-semibold text-slate-200">Deck colour</div>
                <div className="text-[11px] leading-snug text-slate-500">Four colour paints diamonds blue and clubs green.</div>
              </div>
              <Segmented
                value={settings.deck}
                onChange={(v) => settings.setDeck(v === 'four' ? 'four' : 'two')}
                options={[
                  { value: 'two', label: '2 colour', title: 'Red and black' },
                  { value: 'four', label: '4 colour', title: 'Spades black, hearts red, diamonds blue, clubs green' },
                ]}
              />
              <div className="ml-auto flex items-center gap-2">
                <CardFace card={makeCard(14, 3)} size="sm" />
                <CardFace card={makeCard(13, 2)} size="sm" />
                <CardFace card={makeCard(12, 1)} size="sm" />
                <CardFace card={makeCard(11, 0)} size="sm" />
              </div>
            </div>

            <div className="h-px bg-[#2a2f37]" />

            <div className="flex flex-wrap items-center gap-4">
              <div className="w-56">
                <div className="text-xs font-semibold text-slate-200">Wild 2s</div>
                <div className="text-[11px] leading-snug text-slate-500">
                  {settings.rules.twoAsAce
                    ? 'A wild 2 may stand for an ace, so four or five aces become possible.'
                    : 'A wild 2 stops at a king and may never be an ace.'}
                </div>
              </div>
              <Segmented
                value={settings.rules.twoAsAce ? 'aces' : 'king'}
                onChange={(v) => settings.setRules({ ...settings.rules, twoAsAce: v === 'aces' })}
                options={[
                  { value: 'king', label: '2s not aces', title: 'The default: a wild 2 represents 3 through king' },
                  { value: 'aces', label: '2s can be aces', title: 'A wild 2 may represent the ace' },
                ]}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="w-56">
                <div className="text-xs font-semibold text-slate-200">Wild 4s</div>
                <div className="text-[11px] leading-snug text-slate-500">
                  {settings.rules.fourAsAce
                    ? 'A 4 may become an ace even when it completes no straight or flush.'
                    : 'A 4 changes rank only to complete a straight, flush or straight flush.'}
                </div>
              </div>
              <Segmented
                value={settings.rules.fourAsAce ? 'aces' : 'four'}
                onChange={(v) => settings.setRules({ ...settings.rules, fourAsAce: v === 'aces' })}
                options={[
                  { value: 'four', label: '4 stays a 4', title: 'The bug rule: rank or suit, not both, and only to complete' },
                  { value: 'aces', label: '4s can be aces', title: 'A 4 may become an ace at any time, like the pai gow bug' },
                ]}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="w-56">
                <div className="text-xs font-semibold text-slate-200">Super Hold'em</div>
                <div className="text-[11px] leading-snug text-slate-500">Wild cap for the three-hole-card game.</div>
              </div>
              <Segmented
                value={String(settings.rules.superWilds)}
                onChange={(v) => settings.setRules({ ...settings.rules, superWilds: v === '2' ? 2 : 1 })}
                options={[
                  { value: '1', label: 'Max 1 wild', title: 'The 10.2 default' },
                  { value: '2', label: 'Max 2 wilds', title: 'Two wilds, at most one of them a bug' },
                ]}
              />
            </div>

            <div className="text-[11px] leading-snug text-slate-600">
              The 2 and 4 choices apply wherever a hand is ranked. The deal-frequency tables on the Odds tab are
              fixed counts and always describe the default rules.
            </div>
          </div>
        )}

        {showWild && (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {wildHelp(settings.rules).map((w) => (
              <div key={w.rank} className="flex items-start gap-2.5 rounded-xl border border-[#2a2f37] bg-[#1a1e24] px-3 py-2.5">
                <div className="pt-0.5">
                  <CardFace card={makeCard(w.rank, w.rank % 4 === 0 ? 0 : 3)} size="xs" wild printed={makeCard(w.rank, w.rank % 4 === 0 ? 0 : 3)} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-200">{w.rank}s</div>
                  <div className="text-[11px] leading-snug text-slate-500">{w.text}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        <main>{current.el}</main>

        <footer className="pb-2 pt-1 text-[11px] leading-relaxed text-slate-600">
          Hand evaluation, the wild assignment search and the equity loop all run in your browser on the same rules the C++ counter used. Nothing leaves the
          page, and the only things kept in this browser are your display and rule settings.
        </footer>
      </div>
    </div>
  );
}
