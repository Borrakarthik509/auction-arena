import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckSquare, Info, Loader2, Plus, Trash2 } from "lucide-react";
import { HeroCard } from "../components/HeroCard";
import type { HeroInfo, HeroMode } from "../types/game";

interface LocalSetupPageProps {
  heroes: HeroInfo[];
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onStart: (config: {
    players: Array<{ name: string }>;
    hero_mode: HeroMode;
    selected_hero_ids: string[];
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
    });
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5F5C56] transition hover:text-[#141413]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      <div className="mt-4 animate-fade-up">
        <p className="font-mono text-xs font-semibold uppercase tracking-widest text-emerald-800">
          Local Multiplayer
        </p>
        <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#141413] sm:text-3xl">
          Set up your match
        </h2>
        <p className="mt-1.5 text-sm text-[#5F5C56]">
          Add 2 to 20 players. Pick one shared hero or combine multiple heroes (up to all 16) for a 303-film pool.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5">
        {/* Players list */}
        <section className="rounded-2xl border border-[#C4CAD4] bg-[#ECEFF4] p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#141413]">
                Players ({playerNames.length} / {MAX_LOCAL_PLAYERS})
              </h3>
              <p className="mt-0.5 text-xs text-[#5F5C56]">
                25 pts each · 5 movies each · {neededMovies} unique movies auctioned
              </p>
            </div>
            <button
              type="button"
              disabled={playerNames.length >= MAX_LOCAL_PLAYERS}
              onClick={addPlayer}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#B4BBC7] bg-[#E1E5EC] px-3 text-xs font-semibold text-[#141413] transition hover:bg-[#D6DBE3] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Player
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {playerNames.map((name, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-6 shrink-0 font-mono text-xs font-semibold text-[#8E8A82]">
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
                  className="h-10 min-w-0 flex-1 rounded-xl border border-[#B4BBC7] bg-[#E1E5EC] px-3 text-sm font-medium text-[#141413] focus:border-[#0F766E] focus:bg-[#ECEFF4] focus:outline-none"
                />
                {playerNames.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removePlayer(idx)}
                    aria-label={`Remove player ${idx + 1}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C4CAD4] text-[#8E8A82] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Hero mode & picker */}
        <section className="rounded-2xl border border-[#C4CAD4] bg-[#ECEFF4] p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#D6DBE3] p-1">
              <button
                type="button"
                onClick={() => setHeroMode("single")}
                className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition ${
                  heroMode === "single"
                    ? "bg-[#ECEFF4] text-[#141413] shadow-2xs"
                    : "text-[#5F5C56] hover:text-[#141413]"
                }`}
              >
                Single Hero
              </button>
              <button
                type="button"
                onClick={() => setHeroMode("multi")}
                className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition ${
                  heroMode === "multi"
                    ? "bg-[#ECEFF4] text-[#141413] shadow-2xs"
                    : "text-[#5F5C56] hover:text-[#141413]"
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
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#B4BBC7] bg-[#E1E5EC] px-2.5 text-[11px] font-semibold text-[#141413] transition hover:bg-[#D6DBE3]"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  All {heroes.length}
                </button>
              )}
              <span
                className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold ${
                  approxPool > neededMovies
                    ? "bg-[#D6DBE3] text-[#5F5C56]"
                    : "bg-rose-50 text-rose-700"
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
                accent="ink"
                onSelect={(id) =>
                  heroMode === "single" ? setSingleHero(id) : toggleMultiHero(id)
                }
              />
            ))}
          </div>
        </section>

        <div className="flex items-center gap-2 rounded-xl border border-[#C4CAD4] bg-[#ECEFF4] px-4 py-3 text-xs font-medium text-[#5F5C56]">
          <Info className="h-4 w-4 shrink-0 text-[#B45309]" />
          <span>
            Shared films across heroes are automatically deduplicated on the server so no movie appears twice.
          </span>
        </div>

        {(validationError || error) && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
          >
            {validationError || error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading || heroes.length === 0}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-800 to-amber-800 px-7 text-sm font-bold text-white shadow-md transition hover:from-rose-900 hover:to-amber-900 disabled:opacity-50 sm:w-auto"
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
