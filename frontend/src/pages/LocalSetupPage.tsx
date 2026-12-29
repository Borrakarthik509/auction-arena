import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckSquare, Info, Loader2, Plus, Trash2 } from "lucide-react";
import { HeroCard } from "../components/HeroCard";
import type { AuctionMode, HeroInfo, HeroMode } from "../types/game";

interface LocalSetupPageProps {
  heroes: HeroInfo[];
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onStart: (config: {
    players: Array<{ name: string }>;
    hero_mode: HeroMode;
    selected_hero_ids: string[];
    auction_mode: AuctionMode;
  }) => void;
}

const MAX_LOCAL_PLAYERS = 20;

export function LocalSetupPage({
  heroes,
  loading,
  error,
  onBack,
  onStart,
}: LocalSetupPageProps) {
  const [playerNames, setPlayerNames] = useState<string[]>(["Player 1", "Player 2"]);
  const [heroMode, setHeroMode] = useState<HeroMode>("single");
  const [singleHero, setSingleHero] = useState<string>(heroes[0]?.id ?? "prabhas");
  const [multiHeroes, setMultiHeroes] = useState<string[]>(
    heroes.length >= 2 ? [heroes[0].id, heroes[1].id] : ["prabhas", "allu-arjun"],
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const selectedHeroIds = heroMode === "single" ? [singleHero] : multiHeroes;
  const neededMovies = playerNames.length * 5;
  const approxPool = heroes
    .filter((h) => selectedHeroIds.includes(h.id))
    .reduce((sum, h) => sum + h.movie_count, 0);

  const addPlayer = () => {
    if (playerNames.length >= MAX_LOCAL_PLAYERS) return;
    const next = [...playerNames, `Player ${playerNames.length + 1}`];
    setPlayerNames(next);
    if (next.length * 5 >= 20 && heroMode === "single") {
      setHeroMode("multi");
    }
  };

  const removePlayer = (index: number) => {
    if (playerNames.length <= 2) return;
    setPlayerNames(playerNames.filter((_, i) => i !== index));
  };

  const toggleMultiHero = (heroId: string) => {
    setMultiHeroes((prev) =>
      prev.includes(heroId) ? prev.filter((id) => id !== heroId) : [...prev, heroId],
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = playerNames.map((n) => n.trim());
    if (cleaned.some((n) => !n)) {
      setValidationError("Every player must enter a name.");
      return;
    }
    if (heroMode === "single" && !singleHero) {
      setValidationError("Select a hero for this match.");
      return;
    }
    if (heroMode === "multi" && multiHeroes.length < 2) {
      setValidationError("Select at least 2 heroes in Multi-Hero mode.");
      return;
    }
    if (approxPool <= neededMovies) {
      setValidationError(
        `${playerNames.length} players require strictly more than ${neededMovies} movies (at least ${neededMovies + 1}) — add more heroes or switch to Multi-Hero mode.`,
      );
      return;
    }
    setValidationError(null);
    onStart({
      players: cleaned.map((name) => ({ name })),
      hero_mode: heroMode,
      selected_hero_ids: selectedHeroIds,
      auction_mode: "classic",
    });
  };

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#9C9A94] transition hover:text-[#F4F3EF]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      <div className="mt-4 animate-fade-up">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-400">
          Local Play
        </p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#F4F3EF] sm:text-3xl">
          Set up your game
        </h2>
        <p className="mt-1.5 text-sm text-[#9C9A94]">
          Add 2 to 20 players on one shared device. Choose a single hero or combine multiple heroes into one deduplicated pool.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5">
        {/* Players */}
        <section className="card-elevated rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#F4F3EF]">
                Players ({playerNames.length} / {MAX_LOCAL_PLAYERS})
              </h3>
              <p className="mt-0.5 text-xs text-[#7F7E79]">
                25 pts purse · 5 movies each · {neededMovies} unique movies auctioned
              </p>
            </div>
            <button
              type="button"
              disabled={playerNames.length >= MAX_LOCAL_PLAYERS}
              onClick={addPlayer}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#2F2F3B] bg-[#1C1C24] px-3 text-xs font-semibold text-[#F4F3EF] transition hover:border-emerald-500/45 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-400" />
              Add Player
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {playerNames.map((name, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-6 shrink-0 font-mono text-xs font-semibold text-[#7F7E79]">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  maxLength={32}
                  value={name}
                  onChange={(e) =>
                    setPlayerNames((prev) =>
                      prev.map((val, i) => (i === idx ? e.target.value : val)),
                    )
                  }
                  placeholder={`Player ${idx + 1}`}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-[#2C2C36] bg-[#111115] px-3 text-sm font-medium text-[#F4F3EF] placeholder:text-[#5F5E5B] focus:border-emerald-500/60 focus:outline-none"
                />
                {playerNames.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removePlayer(idx)}
                    aria-label={`Remove player ${idx + 1}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2C2C36] text-[#7F7E79] transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Hero pool */}
        <section className="card-elevated rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#26262F] bg-[#111115] p-1">
              <button
                type="button"
                onClick={() => setHeroMode("single")}
                className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition ${
                  heroMode === "single"
                    ? "bg-[#22222B] text-[#F4F3EF]"
                    : "text-[#7F7E79] hover:text-[#D6D4CE]"
                }`}
              >
                Single Hero
              </button>
              <button
                type="button"
                onClick={() => setHeroMode("multi")}
                className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition ${
                  heroMode === "multi"
                    ? "bg-[#22222B] text-[#F4F3EF]"
                    : "text-[#7F7E79] hover:text-[#D6D4CE]"
                }`}
              >
                Multi-Hero
              </button>
            </div>

            <div className="flex items-center gap-2">
              {heroMode === "multi" && (
                <button
                  type="button"
                  onClick={() => setMultiHeroes(heroes.map((h) => h.id))}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#2C2C36] bg-[#1A1A22] px-2.5 text-[11px] font-semibold text-[#D6D4CE] transition hover:border-[#C9A24B]/45 hover:text-[#F4F3EF]"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-[#C9A24B]" />
                  All {heroes.length}
                </button>
              )}
              <span
                className={`rounded-full border px-3 py-1 font-mono text-[11px] font-medium ${
                  approxPool > neededMovies
                    ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                }`}
              >
                ~{approxPool} films · need &gt; {neededMovies}
              </span>
            </div>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {heroes.map((hero) => (
              <HeroCard
                key={hero.id}
                hero={hero}
                selected={
                  heroMode === "single"
                    ? singleHero === hero.id
                    : multiHeroes.includes(hero.id)
                }
                accent="emerald"
                onSelect={(id) =>
                  heroMode === "single" ? setSingleHero(id) : toggleMultiHero(id)
                }
              />
            ))}
          </div>
        </section>

        <div className="flex items-center gap-2 rounded-xl border border-[#26262F] bg-[#141419] px-4 py-3 text-xs text-[#9C9A94]">
          <Info className="h-4 w-4 shrink-0 text-[#C9A24B]" />
          <span>
            Shared films across heroes are deduplicated server-side so no movie appears twice.
          </span>
        </div>

        {(validationError || error) && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-300"
          >
            {validationError || error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading || heroes.length === 0}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#C9A24B] px-7 text-sm font-bold text-[#11100B] transition hover:bg-[#D8B767] active:scale-[0.98] disabled:opacity-50 sm:w-auto"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Preparing Auction…</span>
              </>
            ) : (
              <>
                <span>Start Auction</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </main>
  );
}
