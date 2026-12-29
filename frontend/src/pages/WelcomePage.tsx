import { ArrowRight, BookOpen, Globe, MonitorSmartphone } from "lucide-react";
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
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-14">
      {/* Restraint-first editorial hero */}
      <section className="cinema-stage-bg animate-fade-up rounded-3xl px-6 py-8 sm:px-10 sm:py-12">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C9A24B]">
            Private Auction Platform · 2–20 Players
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#F4F3EF] sm:text-5xl sm:leading-[1.08]">
            Telugu Movie Auction
          </h1>
          <p className="mt-3.5 max-w-xl text-sm leading-relaxed text-[#B4B2AC] sm:text-base">
            Bid with 25 auction points across iconic Telugu cinema. Secret grades stay sealed until the final gavel—build the highest-scoring lineup to win.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={onStartOnline}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#C9A24B] px-6 text-sm font-bold text-[#11100B] transition hover:bg-[#D8B767] active:scale-[0.98]"
            >
              <span>Enter Multiplayer</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#2E2E39] bg-[#1A1A22] px-5 text-sm font-semibold text-[#E5E3DD] transition hover:border-[#3E3E4D] hover:bg-[#20202A] active:scale-[0.98]"
            >
              <BookOpen className="h-4 w-4 text-[#C9A24B]" />
              <span>Game Rules</span>
            </button>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-3 gap-3 border-t border-[#24242E] pt-6 sm:max-w-lg">
          <div>
            <p className="font-mono text-lg font-bold text-[#F4F3EF] sm:text-xl">25</p>
            <p className="text-[11px] text-[#7F7E79]">Starting Purse</p>
          </div>
          <div>
            <p className="font-mono text-lg font-bold text-[#F4F3EF] sm:text-xl">5</p>
            <p className="text-[11px] text-[#7F7E79]">Movies Max</p>
          </div>
          <div>
            <p className="font-mono text-lg font-bold text-[#C9A24B] sm:text-xl">500</p>
            <p className="text-[11px] text-[#7F7E79]">Max Score</p>
          </div>
        </div>
      </section>

      {/* Exactly two primary categories: Local Play & Multiplayer */}
      <section className="mt-6 grid gap-4 sm:grid-cols-2 sm:gap-5">
        <button
          type="button"
          onClick={onStartLocal}
          style={{ animationDelay: "60ms" }}
          className="card-elevated animate-fade-up group flex flex-col items-start rounded-2xl p-6 text-left hover:border-emerald-500/45 active:scale-[0.99]"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
            <MonitorSmartphone className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold tracking-tight text-[#F4F3EF]">
            Local Play
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#9C9A94]">
            Play locally with friends on one shared device. Supports 2-player sequential or 3–20 player open bidding.
          </p>
          <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            Start local game
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={onStartOnline}
          style={{ animationDelay: "120ms" }}
          className="card-elevated animate-fade-up group flex flex-col items-start rounded-2xl p-6 text-left hover:border-[#C9A24B]/55 active:scale-[0.99]"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#C9A24B]/30 bg-[#C9A24B]/12 text-[#D8B767]">
            <Globe className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold tracking-tight text-[#F4F3EF]">
            Multiplayer
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#9C9A94]">
            Create a room or join an existing room. Choose between <span className="text-[#E5E3DD]">Classic Auction</span> and <span className="text-[#E5E3DD]">Open Auction</span> inside the lobby.
          </p>
          <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#DFC072]">
            Create or join room
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </button>
      </section>

      {/* Catalogue strip */}
      <section
        style={{ animationDelay: "180ms" }}
        className="card-elevated animate-fade-up mt-6 rounded-2xl p-4 sm:p-5"
      >
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#7F7E79]">
          Authoritative Catalogue · {heroes.length} Heroes · 310 Entries (303 Unique Films)
        </p>
        <div className="no-scrollbar mt-3 flex touch-pan-x gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {heroes.map((hero) => (
            <span
              key={hero.id}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#26262F] bg-[#1B1B22] px-3 py-1 text-xs font-medium text-[#D6D4CE]"
            >
              <span>{hero.name}</span>
              <span className="font-mono text-[10px] text-[#C9A24B]">
                {hero.movie_count}
              </span>
            </span>
          ))}
        </div>
      </section>
    </main>
  );
}
