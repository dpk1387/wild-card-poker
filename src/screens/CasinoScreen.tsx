import { ChevronRight, CircleDot, Dices, Layers, Spade, Table2, type LucideIcon } from 'lucide-react';

type GameId = 'uth' | 'threeCard' | 'letItRide' | 'paiGow' | 'mississippiStud' | 'crazy4';

interface Game {
  id: GameId;
  name: string;
  icon: LucideIcon;
  text: string;
}

const GAMES: Game[] = [
  {
    id: 'uth',
    name: 'Wild Card Ultimate Texas Hold’em',
    icon: Dices,
    text: 'Ante, Blind and an optional Quads side bet. The dealer must qualify with three of a kind; the Blind pays only from quads up; the Quads side bet pays on quads, straight flush and royal. Bankroll 10,000, table limits 100–10,000 (Quads bet up to 2,500).',
  },
  {
    id: 'threeCard',
    name: 'Wild Card Three Card Poker',
    icon: Spade,
    text: 'Ante and Play against the dealer’s three cards, plus a Pair Plus side bet. Pair Plus pays a natural pair only; the dealer qualifies with a natural pair or better. Ante 100–10,000, Pair Plus up to 2,500.',
  },
  {
    id: 'letItRide',
    name: 'Wild Card Let It Ride',
    icon: Layers,
    text: 'Three cards in your hand and two community cards, two chances to pull a bet back. Pairs pay only when natural; trips, two pair and quads pay even when wild. Bet 100–10,000.',
  },
  {
    id: 'paiGow',
    name: 'Wild Card Pai Gow Poker',
    icon: Table2,
    text: 'Seven cards each, split into a two-card front and a five-card back. Win both hands outright to be paid even money; one each or a tie pushes. Ante 100–10,000.',
  },
  {
    id: 'mississippiStud',
    name: 'Wild Card Mississippi Stud',
    icon: CircleDot,
    text: 'Two hole cards and three community cards turned one at a time, with a 1x, 2x or 3x bet before each. Two pair through full house pay 1 to 1, quads 2 to 1, straight flush 10 to 1, royal 25 to 1; any pair with this wild deck pays nothing. Ante 100–10,000.',
  },
  {
    id: 'crazy4',
    name: 'Wild Card Crazy 4 Poker',
    icon: Dices,
    text: 'Equal Ante and Super Bonus bets; the best four of your five cards count against the dealer’s. Play 1x, or 3x with a pair of aces or better; the dealer qualifies with king high or better. Super Bonus pays quads 1 to 1 and straight flush 10 to 1. Ante 100–10,000.',
  },
];

export default function CasinoScreen({ onPlay }: { onPlay: (id: GameId) => void }) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold leading-tight">Casino games</h1>
        <p className="text-xs text-slate-500">
          House games played with the wild deck: fixed paytables and house rules built around the wild abilities of the 2s, 3s, 4s and 5s. Your casino bankroll and the table games live here.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {GAMES.map((g) => (
          <button
            key={g.id}
            onClick={() => onPlay(g.id)}
            className="group flex items-start gap-3 rounded-lg border border-amber-500/40 bg-[#1e2227] p-4 text-left transition hover:border-amber-400/70 hover:bg-[#242a30] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
          >
            <g.icon className="mt-0.5 h-6 w-6 shrink-0 text-amber-400" />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-100">{g.name}</span>
              <span className="mt-1 block text-[11px] leading-snug text-slate-400">{g.text}</span>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
                Play <ChevronRight size={14} className="transition group-hover:translate-x-0.5" />
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
