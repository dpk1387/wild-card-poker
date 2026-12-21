import { ChevronRight, Dices } from 'lucide-react';

export default function CasinoScreen({ onUth }: { onUth: () => void }) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold leading-tight">Casino games</h1>
        <p className="text-xs text-slate-500">
          House games played with the wild deck: fixed paytables and house rules built around the wild abilities of the 2s, 3s, 4s and 5s. Your casino bankroll and the table games live here.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button
          onClick={onUth}
          className="group flex items-start gap-3 rounded-lg border border-amber-500/40 bg-[#1e2227] p-4 text-left transition hover:border-amber-400/70 hover:bg-[#242a30] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
        >
          <Dices className="mt-0.5 h-6 w-6 shrink-0 text-amber-400" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-100">Wild Card Ultimate Texas Hold’em</span>
            <span className="mt-1 block text-[11px] leading-snug text-slate-400">
              Ante, Blind and an optional Quads side bet. The dealer must qualify with three of a kind; the Blind pays only from quads up; the Quads side bet pays on quads, straight flush and royal. Bankroll 10,000, table limits 100–10,000 (Quads bet up to 2,500).
            </span>
            <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
              Play <ChevronRight size={14} className="transition group-hover:translate-x-0.5" />
            </span>
          </span>
        </button>

        <div className="rounded-lg border border-dashed border-[#2a2f37] p-4 text-[11px] leading-snug text-slate-500">
          More casino games will be added here. Each one brings its own modified paytable and house rules that use the wild 2s to 5s.
        </div>
      </div>
    </div>
  );
}
