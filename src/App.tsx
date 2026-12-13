import { useEffect, useState } from 'react';
import TableScreen from './screens/TableScreen';
import HandLabScreen from './screens/HandLabScreen';
import ShowdownScreen from './screens/ShowdownScreen';
import OddsScreen from './screens/OddsScreen';
import RulesScreen from './screens/RulesScreen';
import ChartsScreen from './screens/ChartsScreen';
import EquityScreen from './screens/EquityScreen';
import MatchupScreen from './screens/MatchupScreen';
import { CardFace } from './components/CardView';
import { makeCard } from './engine/cards';
import { Segmented, cx } from './components/ui';
import { useSettings } from './settings';
import type { GameRules } from './engine/rules';
import type { FiveMode, FourMode, ThreeMode, TwoMode } from './engine/rules';

// The suit each wild rank is drawn with in the key: 2s 3h 4d 5c.
const KEY_SUIT: Record<number, number> = { 2: 3, 3: 2, 4: 1, 5: 0, 6: 3 };

const TABS = [
  { id: 'table', label: 'Table', el: <TableScreen /> },
  { id: 'lab', label: 'Hand lab', el: <HandLabScreen /> },
  { id: 'showdown', label: 'Showdown', el: <ShowdownScreen /> },
  { id: 'odds', label: 'Odds', el: <OddsScreen /> },
  { id: 'charts', label: 'Charts', el: <ChartsScreen /> },
  { id: 'equity', label: 'Equity', el: <EquityScreen /> },
  { id: 'matchup', label: 'Heads-up', el: <MatchupScreen /> },
  { id: 'rules', label: 'Rules', el: <RulesScreen /> },
] as const;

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

            {(
              [
                {
                  key: 'two' as const,
                  title: 'Wild 2s',
                  options: [
                    { value: 'king', label: '2s not aces', title: 'A wild 2 represents 3 through king' },
                    { value: 'ace', label: '2s can be aces', title: 'A wild 2 may represent the ace' },
                    { value: 'natural', label: '2s natural', title: 'A 2 is never wild; it is only a 2' },
                  ],
                },
                {
                  key: 'three' as const,
                  title: 'Wild 3s',
                  options: [
                    { value: 'wild', label: '3s wild', title: 'A suit change counts as a wild card' },
                    { value: 'uncounted', label: 'Wild 3s not wild', title: 'A 3 may change suit, but the change does not count towards the three-wild limit' },
                    { value: 'natural', label: '3s natural', title: 'A 3 is never wild and never changes suit' },
                  ],
                },
                {
                  key: 'four' as const,
                  title: 'Wild 4s',
                  options: [
                    { value: 'four', label: '4 stays a 4', title: 'The bug rule: rank or suit, not both, and only to complete' },
                    { value: 'ace', label: '4s can be aces', title: 'A 4 may become an ace at any time, like the pai gow bug' },
                    { value: 'natural', label: '4s natural', title: 'A 4 is never a bug; it is only a 4' },
                  ],
                },
                {
                  key: 'five' as const,
                  title: 'Wild 5s',
                  options: [
                    { value: 'wild', label: '5s wild', title: 'A 5 copies the rank of a card in the hand or on the board' },
                    { value: 'natural', label: '5s natural', title: 'A 5 is never wild; it is only a 5' },
                  ],
                },
              ] as const
            ).map((row) => {
              const cur = settings.rules[row.key] as string;
              const option = row.options.find((o) => o.value === cur)!;
              return (
                <div key={row.key} className="flex flex-wrap items-center gap-4">
                  <div className="w-56">
                    <div className="text-xs font-semibold text-slate-200">{row.title}</div>
                    <div className="text-[11px] leading-snug text-slate-500">
                      {settings.rules[row.key] === 'natural'
                        ? 'Off: this rank is played exactly as printed.'
                        : row.key === 'two'
                          ? settings.rules.two === 'ace'
                            ? 'A wild 2 may stand for an ace, so four or five aces become possible.'
                            : 'A wild 2 stops at a king and may never be an ace.'
                          : row.key === 'three'
                            ? settings.rules.three === 'uncounted'
                              ? 'A 3 may change suit, but the change is not counted as a wild card.'
                              : 'A suit change is what makes a 3 wild.'
                            : row.key === 'four'
                              ? settings.rules.four === 'ace'
                                ? 'A 4 may become an ace even when it completes no straight or flush.'
                                : 'A 4 changes rank only to complete a straight, flush or straight flush.'
                                    : 'A 5 copies a rank from the hand or the board.'}
                    </div>
                  </div>
                  <Segmented
                    value={option.value}
                    onChange={(v) => settings.setRules({ ...settings.rules, [row.key]: v })}
                    options={row.options.map((o) => ({ value: o.value, label: o.label, title: o.title }))}
                  />
                </div>
              );
            })}

            <div className="flex flex-wrap items-center gap-4">
              <div className="w-56">
                <div className="text-xs font-semibold text-slate-200">Quads cap</div>
                <div className="text-[11px] leading-snug text-slate-500">
                  {settings.rules.quadsCap
                    ? 'Four of a kind may use at most one wild card (rule 9.1, the default).'
                    : 'Four of a kind may use up to the normal three wilds.'}
                </div>
              </div>
              <Segmented
                value={settings.rules.quadsCap ? 'on' : 'off'}
                onChange={(v) => settings.setRules({ ...settings.rules, quadsCap: v === 'on' })}
                options={[
                  { value: 'off', label: 'Disabled', title: 'No cap: a quad may be made with two or three wilds' },
                  { value: 'on', label: 'Enabled', title: 'Rule 9.1: four of a kind uses at most one wild card' },
                ]}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="w-56">
                <div className="text-xs font-semibold text-slate-200">Five of a kind</div>
                <div className="text-[11px] leading-snug text-slate-500">
                  {settings.rules.fiveKind === 'forbidden'
                    ? 'Forbidden (the default): a five-card rank run falls back to quads, or to a straight flush / royal when the hand also makes one.'
                    : 'Allowed: five of a kind beats quads and loses only to a straight flush or royal.'}
                </div>
              </div>
              <Segmented
                value={settings.rules.fiveKind}
                onChange={(v) => settings.setRules({ ...settings.rules, fiveKind: v === 'allowed' ? 'allowed' : 'forbidden' })}
                options={[
                  { value: 'forbidden', label: 'Forbidden', title: 'Five of a kind does not exist; the hand is read as quads (or straight flush / royal)' },
                  { value: 'allowed', label: 'Allowed', title: 'Five of a kind is a real category below the straight flush' },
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
              The rank and cap choices apply wherever a hand is ranked. The deal-frequency tables on the Odds tab
              are fixed counts and always describe the default rules.
            </div>
          </div>
        )}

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

        <main>{current.el}</main>

        <footer className="pb-2 pt-1 text-[11px] leading-relaxed text-slate-600">
          Hand evaluation, the wild assignment search and the equity loop all run in your browser on the same rules the C++ counter used. Nothing leaves the
          page, and the only things kept in this browser are your display and rule settings.
        </footer>
      </div>
    </div>
  );
}
