import { useMemo, useState } from 'react';
import { FIVE, NO_WILD_IN_7, SEVEN, SUPER, TOTAL_5, TOTAL_7, oneIn } from '../data/counts';
import { Panel, Segmented, Stat, cx, pct } from '../components/ui';

const NOTES: Record<string, string> = {
  'Royal flush': 'A royal is reachable by a 3 only when the suit is already there; a wild 2 or 5 can supply the missing rank.',
  'Straight flush': 'The 4 bug is what makes this reachable without a straight-up suited run.',
  'Five of a kind': 'Impossible naturally with one deck. Every single one needs a wild card.',
  'Four of a kind': 'Wild-heavy: a pair plus two wilds is the cheap route, which is why quads are capped at one wild.',
  'Full house': 'Still mostly natural, but a wild pair on a paired board gets there for free.',
  Flush: 'The 3s are the flush engine here: three suit wilds plus two suited cards makes a flush.',
  Straight: 'The easiest category for a lone bug to reach, and the one that eats most of the wild budget.',
  'Three of a kind': 'A wild 5 on a paired board is the cheapest trip in the game.',
  'Two pair': 'Mostly natural. Wilds rarely help, because a better category is usually available.',
  'One pair': 'The wilds have almost no reason to show up here.',
  'High card': 'A wild card always improves a high-card hand, so this column is 100% natural by construction.',
};

export default function OddsScreen() {
  const [mode, setMode] = useState<'seven' | 'five' | 'super'>('seven');
  const seven = mode === 'seven';
  const superMode = mode === 'super';
  const rows = seven ? SEVEN : FIVE;
  const total = seven ? TOTAL_7 : TOTAL_5;
  const sums = useMemo(
    () => rows.reduce((a, r) => ({ natural: a.natural + r.natural, wild: a.wild + r.wild, total: a.total + r.total }), { natural: 0, wild: 0, total: 0 }),
    [rows],
  );

  const dealShare = seven
    ? NO_WILD_IN_7
    : (36 / 52) * (35 / 51) * (34 / 50) * (33 / 49) * (32 / 48);

  const best = [...rows].sort((a, b) => b.total - a.total)[0];
  const rarest = [...rows].sort((a, b) => a.total - b.total)[0];

  return (
    <div className="space-y-4">
      <Panel
        title="Deal frequencies"
        hint={
          superMode
            ? "Super Hold'em (10.2): three hole cards and a five-card board, one, two or all three hole cards play, with at most one wild and one bug."
            : seven
              ? 'Every one of the 133,784,560 seven-card deals, split into natural and wild-assisted.'
              : 'Every one of the 2,598,960 five-card deals.'
        }
        right={
          <Segmented
            value={mode}
            onChange={(v) => setMode(v === 'super' ? 'super' : v === 'five' ? 'five' : 'seven')}
            options={[
              { value: 'seven', label: '7 cards' },
              { value: 'five', label: '5 cards' },
              { value: 'super', label: "Super Hold'em" },
            ]}
          />
        }
      >
        {superMode ? (
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Sample" value="300k–500k" />
            <Stat label="Straight or better" value="73.2%" tone="accent" />
            <Stat label="Most common" value="Straight" />
            <Stat label="Rarest" value="Royal flush" />
          </div>
        ) : (
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Deals" value={total.toLocaleString()} />
            <Stat label="No wild rank" value={pct(dealShare, 1)} tone="accent" />
            <Stat label="Most common" value={best.name} />
            <Stat label="Rarest" value={rarest.name} />
          </div>
        )}

        {superMode && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#2a2f37] text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3 text-left font-semibold">Hand</th>
                  <th className="px-2 py-2 text-right font-semibold">Per player</th>
                  <th className="px-2 py-2 text-right font-semibold">One in</th>
                  <th className="w-[22%] px-2 py-2 text-left font-semibold">Share</th>
                </tr>
              </thead>
              <tbody>
                {SUPER.map((r) => (
                  <tr key={r.name} className="group border-b border-[#232830] align-middle hover:bg-[#20252c]">
                    <td className="py-2 pr-3">
                      <div className="font-medium text-slate-200">{r.name}</div>
                      <div className="hidden text-[10px] leading-relaxed text-slate-600 group-hover:block">{NOTES[r.name]}</div>
                    </td>
                    <td className="tnum px-2 py-2 text-right text-slate-200">{pct(r.share, 3)}</td>
                    <td className="tnum px-2 py-2 text-right text-slate-500">{`1 in ${Math.round(1 / r.share).toLocaleString()}`}</td>
                    <td className="px-2 py-2">
                      <div className="flex h-2 overflow-hidden rounded-full bg-[#2a2f37]">
                        <div className="bg-emerald-600" style={{ width: `${Math.min(100, r.share * 400)}%` }} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="text-[11px] text-slate-500">
                  <td className="py-2 pr-3 font-semibold text-slate-400">Straight or better</td>
                  <td className="tnum px-2 py-2 text-right">73.2%</td>
                  <td />
                  <td />
                </tr>
              </tfoot>
            </table>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
              Sampled per player over 300,000 to 500,000 deals with one bug, at the one-wild cap. Shares are of all deals, not
              just the ones you play, so they will not match a full-ring table's win rates.
            </p>
          </div>
        )}

        {!superMode && (
          <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#2a2f37] text-[10px] uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-3 text-left font-semibold">Hand</th>
                <th className="px-2 py-2 text-right font-semibold">Natural</th>
                <th className="px-2 py-2 text-right font-semibold">Wild</th>
                <th className="px-2 py-2 text-right font-semibold">Total</th>
                <th className="px-2 py-2 text-right font-semibold">%</th>
                <th className="px-2 py-2 text-right font-semibold">One in</th>
                <th className="w-[22%] px-2 py-2 text-left font-semibold">Wild share</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const share = r.total / total;
                const wildShare = r.total ? r.wild / r.total : 0;
                return (
                  <tr key={r.name} className="group border-b border-[#232830] align-middle hover:bg-[#20252c]">
                    <td className="py-2 pr-3">
                      <div className="font-medium text-slate-200">{r.name}</div>
                      <div className="hidden text-[10px] leading-relaxed text-slate-600 group-hover:block">{NOTES[r.name]}</div>
                    </td>
                    <td className="tnum px-2 py-2 text-right text-slate-400">{r.natural.toLocaleString()}</td>
                    <td className={cx('tnum px-2 py-2 text-right', r.wild > 0 ? 'text-amber-300/90' : 'text-slate-700')}>{r.wild.toLocaleString()}</td>
                    <td className="tnum px-2 py-2 text-right text-slate-200">{r.total.toLocaleString()}</td>
                    <td className="tnum px-2 py-2 text-right text-slate-300">{pct(share, 3)}</td>
                    <td className="tnum px-2 py-2 text-right text-slate-500">{oneIn(r.total, total)}</td>
                    <td className="px-2 py-2">
                      <div className="flex h-2 overflow-hidden rounded-full bg-[#2a2f37]">
                        <div className="bg-emerald-600" style={{ width: `${(1 - wildShare) * 100}%` }} />
                        <div className="bg-amber-500" style={{ width: `${wildShare * 100}%` }} />
                      </div>
                      <div className="tnum mt-0.5 text-[9px] text-slate-600">{wildShare === 0 ? 'none' : pct(wildShare, 0)} wild</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="text-[11px] text-slate-500">
                <td className="py-2 pr-3 font-semibold text-slate-400">All hands</td>
                <td className="tnum px-2 py-2 text-right">{sums.natural.toLocaleString()}</td>
                <td className="tnum px-2 py-2 text-right">{sums.wild.toLocaleString()}</td>
                <td className="tnum px-2 py-2 text-right text-slate-300">{sums.total.toLocaleString()}</td>
                <td className="tnum px-2 py-2 text-right">100%</td>
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
          </div>
        )}
      </Panel>

        {superMode && (
          <Panel title="What the third hole card changes">
            <p className="text-xs leading-relaxed text-slate-400">
              The cap drops to one wild and one bug (10.2.3), and 72.8% of hands still use exactly one wild (10.2.5) because you can
              always set the wild aside. Straights lead at 25.7% and two pair falls to 7.1% against 8.0% in seven-card Hold'em: the
              extra hole card buys a better fifth card far more often than it buys a pair.
            </p>
          </Panel>
        )}

        {!superMode && (
          <div className="grid gap-4 md:grid-cols-3">
        <Panel title="Why quads need a cap">
          <p className="text-xs leading-relaxed text-slate-400">
            Four of a kind is {pct(SEVEN[3].wild / SEVEN[3].total, 0)} wild-assisted and makes up {pct(SEVEN[3].total / TOTAL_7, 1)} of all seven-card deals, behind only
            straight, flush and full house. Two wilds plus any pair is enough, so without a cap quads stop meaning anything. Limiting quads to one wild (rule 9.1, on by default) is the single
            most load-bearing rule in the set.
          </p>
        </Panel>
        <Panel title="Why flush and full house are close">
          <p className="text-xs leading-relaxed text-slate-400">
            Straight {pct(SEVEN[6].total / TOTAL_7, 1)}, flush {pct(SEVEN[5].total / TOTAL_7, 1)}, full house {pct(SEVEN[4].total / TOTAL_7, 1)}. The two are
            within a point and a half of each other, which is why the order between them is a house decision and not a law. Flip the toggle on the other tabs and
            watch the two columns trade places.
          </p>
        </Panel>
        <Panel title="Where five of a kind sits">
          <p className="text-xs leading-relaxed text-slate-400">
            {pct(SEVEN[2].total / TOTAL_7, 2)} of deals at the three-wild cap, every one of them wild: rarer than a straight flush ({pct(SEVEN[1].total / TOTAL_7, 2)})
            but six times more common than a royal ({pct(SEVEN[0].total / TOTAL_7, 2)}). Cut the cap to one wild and it falls to 0.06%, below a royal, which is the
            argument for ranking it just under the royal rather than just over quads.
          </p>
        </Panel>
          </div>
        )}
    </div>
  );
}
