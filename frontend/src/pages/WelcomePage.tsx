import { ArrowRight, BookOpen, Globe, MonitorSmartphone, Sparkles, Trophy, Users } from "lucide-react";
import type { HeroInfo } from "../types/game";

interface WelcomePageProps {
  heroes: HeroInfo[];
  onStartLocal: () => void;
  onStartOnline: () => void;
  onOpenRules: () => void;
}

export function WelcomePage({
  heroes,
  onStartLocal,
  onStartOnline,
  onOpenRules,
}: WelcomePageProps) {
  return (
    <main className="mx-auto max-w-5xl px-3.5 py-6 sm:px-6 sm:py-12">
      {/* Smoked charcoal & burgundy cinema hero card */}
      <section className="cinema-stage-bg animate-fade-up overflow-hidden rounded-[28px] p-6 text-white shadow-xl sm:p-10 lg:p-12">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#ECEFF4]/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-200 backdrop-blur-sm sm:text-[11px]">
              <Sparkles className="h-3 w-3 text-amber-300" />
              <span>2–20 Players · Single or Multi-Hero</span>
            </div>

            <h1 className="mt-4 text-3xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
              Telugu Movie{" "}
              <span className="bg-gradient-to-r from-amber-200 via-rose-200 to-amber-300 bg-clip-text text-transparent">
                Auction
              </span>
            </h1>

            <p className="mt-3.5 text-sm leading-relaxed text-zinc-200/90 sm:text-base">
              Bid with 25 auction points across iconic Telugu films. Secret grades stay sealed until the final gavel — build the highest-scoring lineup of five to win.
            </p>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onStartOnline}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-700 to-amber-700 px-6 text-sm font-bold text-white shadow-lg shadow-rose-950/40 transition hover:from-rose-600 hover:to-amber-600 active:scale-[0.98]"
              >
                <span>Start Game</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onOpenRules}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-white/20 bg-[#ECEFF4]/10 px-5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-[#ECEFF4]/15 active:scale-[0.98]"
              >
                <BookOpen className="h-4 w-4 text-amber-300" />
                <span>Game Rules</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 lg:w-[270px] lg:grid-cols-1">
            {[
              { icon: Users, label: "Room Size", value: "2–20" },
              { icon: Sparkles, label: "Bid Timer", value: "20s / 30s" },
              { icon: Trophy, label: "Max Score", value: "500 pts" },
            ].map(({ icon: Icon, label, value }) => (
              <div
                key={label}
                className="rounded-2xl border border-white/10 bg-[#ECEFF4]/[0.07] px-3.5 py-3 backdrop-blur-sm lg:flex lg:items-center lg:justify-between"
              >
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                  <Icon className="h-3.5 w-3.5 text-amber-300" />
                  <span className="truncate">{label}</span>
                </div>
                <p className="mt-1 font-mono text-sm font-bold text-white lg:mt-0">
                  {value}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Mode cards */}
      <section className="mt-5 grid gap-3.5 sm:mt-6 sm:grid-cols-2 sm:gap-5">
        <button
          type="button"
          onClick={onStartOnline}
          className="card-elevated group flex flex-col items-start rounded-3xl p-5 text-left transition hover:-translate-y-0.5 hover:border-rose-400/70 active:scale-[0.99] sm:p-6"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-200/70 text-rose-800 transition group-hover:bg-rose-800 group-hover:text-white">
            <Globe className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-extrabold tracking-tight text-zinc-900">
            Online Multiplayer
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
            Share a room code with up to 20 friends. 3+ player rooms use live open bidding with a 20-second going-once clock.
          </p>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-rose-800">
            Create or join room <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={onStartLocal}
          className="card-elevated group flex flex-col items-start rounded-3xl p-5 text-left transition hover:-translate-y-0.5 hover:border-emerald-400/70 active:scale-[0.99] sm:p-6"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-200/70 text-emerald-800 transition group-hover:bg-emerald-700 group-hover:text-white">
            <MonitorSmartphone className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-extrabold tracking-tight text-zinc-900">
            Local Multiplayer
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
            Share one phone, tablet, or laptop. Play 2-player turn-based or 3–20 player open bidding right from the couch.
          </p>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
            Play on this device <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
          </span>
        </button>
      </section>

      {/* Hero roster strip */}
      <section className="card-elevated mt-5 rounded-3xl p-4 sm:mt-6 sm:p-5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-600 sm:text-[11px]">
          Featured Catalogues · {heroes.length} Heroes · 310 Entries (303 Unique Films)
        </p>
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {heroes.map((hero) => (
            <span
              key={hero.id}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-zinc-400/50 bg-[#E1E5EC] px-3 py-1.5 text-xs font-semibold text-zinc-800"
            >
              <span>{hero.name}</span>
              <span className="font-mono text-[10px] text-rose-700">
                {hero.movie_count}
              </span>
            </span>
          ))}
        </div>
      </section>
    </main>
  );
}
