import { SeatOuts } from '../engine/outs';
import { CardFace } from './CardView';
import { Tag } from './ui';

export function OutsCell({
  out,
  ready,
  boardLen,
  won,
  chopped,
}: {
  out?: SeatOuts;
  ready: boolean;
  boardLen: number;
  won: number;
  chopped: number;
}) {
  if (!ready) return <span className="text-[11px] leading-snug text-slate-600">Pin every hand to count outs</span>;
  if (!out) return <span className="text-[11px] text-slate-600">{boardLen < 3 ? 'Deal the flop' : '\u2014'}</span>;
  if (out.note) return <span className="text-[11px] leading-snug text-slate-600">{out.note}</span>;

  const chopList =
    out.chop.length > 0 ? (
      <div className="mt-1">
        <div className="text-[9px] uppercase tracking-wide text-slate-600">chop</div>
        <div className="mt-0.5 flex flex-wrap gap-1 opacity-80">
          {out.chop.map((c) => (
            <CardFace key={c} card={c} size="xs" />
          ))}
        </div>
      </div>
    ) : null;

  // Level: the seat already shares the pot, so the outs worth naming are the
  // ones that take it outright.
  if (out.level) {
    return (
      <div>
        <Tag tone="sky">level</Tag>
        {out.clean.length > 0 ? (
          <>
            <div className="mt-1.5 text-[11px] text-slate-400">
              <span className="tnum text-lg font-semibold text-white">{out.clean.length}</span> winning outs
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {out.clean.map((c) => (
                <CardFace key={c} card={c} size="xs" />
              ))}
            </div>
          </>
        ) : (
          <div className="mt-1 text-[11px] text-slate-500">no card takes the pot alone</div>
        )}
        {chopList}
      </div>
    );
  }

  if (!out.behind) return <Tag tone="emerald">ahead</Tag>;
  // No single card helps, but runner-runner still can: that is not dead.
  const dry = out.clean.length === 0 && out.chop.length === 0;
  const dead = dry && won === 0 && chopped === 0;
  return (
    <div>
      <div className="text-[11px] text-slate-400">
        <span className="tnum text-lg font-semibold text-white">{out.clean.length}</span> outs
        {out.chop.length > 0 && (
          <span className="text-slate-500">
            {' '}
            · <span className="tnum">{out.chop.length}</span> chop
          </span>
        )}
      </div>
      {out.clean.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {out.clean.map((c) => (
            <CardFace key={c} card={c} size="xs" />
          ))}
        </div>
      )}
      {chopList}
      {dead && <div className="text-[11px] text-rose-300/80">drawing dead to win</div>}
      {dry && !dead && won === 0 && <div className="text-[11px] text-amber-300/80">only a chop is live</div>}
      {dry && !dead && won > 0 && <div className="text-[11px] text-slate-500">needs runner-runner</div>}
    </div>
  );
}
