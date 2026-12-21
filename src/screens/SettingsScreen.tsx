import { ArrowLeft, RotateCcw } from 'lucide-react';
import { CardFace } from '../components/CardView';
import { Btn, Panel, Segmented } from '../components/ui';
import { makeCard } from '../engine/cards';
import { DEFAULT_RULES } from '../engine/rules';
import { useSettings } from '../settings';

export default function SettingsScreen({ onHome }: { onHome: () => void }) {
  const settings = useSettings();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Btn size="sm" variant="ghost" onClick={onHome}>
          <ArrowLeft size={14} /> Home
        </Btn>
        <div>
          <h1 className="text-lg font-semibold leading-tight">Settings</h1>
          <p className="text-xs text-slate-500">Display and house rules. They are kept in this browser and apply wherever a hand is ranked.</p>
        </div>
        <Btn
          size="sm"
          variant="subtle"
          className="ml-auto"
          title="Back to two-colour deck and the default house rules"
          onClick={() => {
            settings.setDeck('two');
            settings.setRules({ ...DEFAULT_RULES });
          }}
        >
          <RotateCcw size={14} /> Reset to defaults
        </Btn>
      </div>

      <Panel title="Deck" hint="Four colour paints diamonds blue and clubs green.">
        <div className="flex flex-wrap items-center gap-4">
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
      </Panel>

      <Panel title="Wild cards" hint="Which ranks are wild and how far each one may go.">
        <div className="space-y-4">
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
        </div>
      </Panel>

      <Panel title="Caps and ladders" hint="How many wilds a hand may use, and which hand categories exist.">
        <div className="space-y-4">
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
              <div className="text-xs font-semibold text-slate-200">Super Hold&rsquo;em</div>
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
        </div>
      </Panel>

      <p className="text-[11px] leading-snug text-slate-600">
        The rank and cap choices apply wherever a hand is ranked. The deal-frequency tables on the Odds tab are fixed counts and always describe the default
        rules. The casino games keep their own fixed house rules, so these settings do not change them.
      </p>
    </div>
  );
}
