import { Home, RotateCcw, Trophy, Scale, Check } from "lucide-react";
import { formatPts, GRADE_BADGE_CLASSES } from "../lib/format";
import type { GameResults, PlayerSlot } from "../types/game";

interface ResultsPageProps {
  results: GameResults;
  myPlayerId?: PlayerSlot | null;
  rematchReady?: boolean;
  opponentRematchReady?: boolean;
  onReplay: () => void;
  onHome: () => void;
}

export function ResultsPage({
  results,
  myPlayerId = null,
  rematchReady = false,
  opponentRematchReady = false,
  onReplay,
  onHome,
}: ResultsPageProps) {
  const standings =
    results.standings && results.standings.length > 0
      ? results.standings
      : Object.keys(results.players);
  const maxScore = results.max_possible_score || 500;
  const maxMovies = Math.max(1, Math.round(maxScore / 100));
  const isOnline = results.mode === "online";
  const isTwoPlayer = standings.length === 2;
  const winnerIds = new Set(
    results.winner_ids && results.winner_ids.length > 0
      ? results.winner_ids
      : results.winner_id
        ? [results.winner_id]
        : [],
  );

  const p1 = results.players[standings[0]];
  const p2 = results.players[standings[1]];

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Winner banner */}
      <section className="cinema-stage-bg animate-pop-in rounded-[28px] p-6 text-center text-white shadow-xl sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECEFF4]/10 text-amber-300 ring-1 ring-white/20">
          {results.is_draw ? (
            <Scale className="h-7 w-7" />
          ) : (
            <Trophy className="h-7 w-7" />
          )}
        </div>
        <p className="mt-4 font-mono text-xs font-semibold uppercase tracking-[0.18em] text-amber-300">
          {results.is_draw
            ? "Draw"
            : results.tie_break_reason === "remaining_budget"
              ? "Winner · Tie-break by Remaining Budget"
              : "Auction Winner"}
        </p>
        <h2 className="mt-1.5 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          {results.winner_name || "Evenly Matched!"}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-zinc-200/85">
          {results.summary_text}
        </p>

        {/* Score comparison bar for 2 players; leaderboard table for 3–20 */}
        {isTwoPlayer && p1 && p2 ? (
          <div className="mx-auto mt-6 grid max-w-xl grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl border border-white/15 bg-[#ECEFF4]/[0.08] px-4 py-4 backdrop-blur-sm">
            <div className="text-left">
              <p className="truncate text-xs font-semibold text-emerald-300">{p1.name}</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-white sm:text-3xl">
                {p1.total_score}
                <span className="ml-1 text-xs font-normal text-zinc-300">/{maxScore}</span>
              </p>
            </div>
            <span className="font-mono text-xs font-bold uppercase text-zinc-300">vs</span>
            <div className="text-right">
              <p className="truncate text-xs font-semibold text-amber-300">{p2.name}</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-white sm:text-3xl">
                {p2.total_score}
                <span className="ml-1 text-xs font-normal text-zinc-300">/{maxScore}</span>
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-6 overflow-x-auto rounded-2xl border border-white/15 bg-[#ECEFF4] text-left">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E1E5EC] text-[10px] font-semibold uppercase tracking-wider text-[#8E8A82]">
                <tr>
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Player</th>
                  <th className="px-3 py-2.5 text-right">Score</th>
                  <th className="px-3 py-2.5 text-right">Movies</th>
                  <th className="px-3 py-2.5 text-right">Spent</th>
                  <th className="px-3 py-2.5 text-right">Left</th>
                  <th className="px-3 py-2.5 text-right">Free</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0EA]">
                {standings.map((slot, idx) => {
                  const p = results.players[slot];
                  const isWin = winnerIds.has(slot);
                  return (
                    <tr
                      key={slot}
                      className={isWin ? "bg-amber-50/50 font-semibold" : "bg-[#ECEFF4]"}
                    >
                      <td className="px-3 py-2.5 font-mono text-[#5F5C56]">
                        #{p.rank ?? idx + 1}
                      </td>
                      <td className="px-3 py-2.5 text-[#141413]">
                        {p.name}
                        {myPlayerId === slot ? " (You)" : ""}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-[#141413] tabular-nums">
                        {p.total_score}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#5F5C56] tabular-nums">
                        {p.movies.length}/{maxMovies}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#5F5C56] tabular-nums">
                        {p.total_spent}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#5F5C56] tabular-nums">
                        {p.remaining_budget}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                        {p.free_movies_count}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Movie-by-movie reveal cards for every player */}
      <div className="mt-6 grid gap-5 md:grid-cols-2">
        {standings.map((slot, idx) => {
          const player = results.players[slot];
          const isWinner = winnerIds.has(slot);
          const isEven = idx % 2 === 0;
          const accentText = isEven ? "text-emerald-800" : "text-rose-800";

          return (
            <section
              key={slot}
              className={`rounded-2xl border bg-[#ECEFF4] p-5 shadow-xs ${
                isWinner
                  ? "border-amber-400 ring-1 ring-amber-200"
                  : "border-[#C4CAD4]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#8E8A82]">
                      #{player.rank ?? idx + 1}
                    </span>
                    <h3 className="truncate text-lg font-bold text-[#141413]">
                      {player.name}
                      {myPlayerId === slot ? " (You)" : ""}
                    </h3>
                    {isWinner && (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-900">
                        {results.is_draw ? "Tied #1" : "Winner"}
                      </span>
                    )}
                    {!isTwoPlayer && player.movies.length < maxMovies && (
                      <span className="shrink-0 rounded-full bg-zinc-200 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-700">
                        Frozen ({player.movies.length}/{maxMovies})
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#5F5C56]">{player.hero_name}</p>
                </div>
                <span className={`font-mono text-2xl font-bold tabular-nums ${accentText}`}>
                  {player.total_score}
                </span>
              </div>

              {/* KPI stats */}
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[#C4CAD4] bg-[#E1E5EC] p-3 text-center">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8E8A82]">
                    Spent
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[#141413] tabular-nums">
                    {player.total_spent}
                  </p>
                </div>
                <div className="border-x border-[#C4CAD4]">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8E8A82]">
                    Remaining
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[#141413] tabular-nums">
                    {player.remaining_budget}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8E8A82]">
                    Free
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[#141413] tabular-nums">
                    {player.free_movies_count}
                  </p>
                </div>
              </div>

              {/* Movie-by-movie reveal */}
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#C4CAD4] text-[10px] font-semibold uppercase tracking-wider text-[#8E8A82]">
                      <th className="pb-2 pr-2">Movie</th>
                      <th className="pb-2 px-1.5 text-center">Grade</th>
                      <th className="pb-2 px-1.5 text-right">Score</th>
                      <th className="pb-2 pl-2 text-right">Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F0EA]">
                    {player.movies.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-4 text-center text-xs text-[#8E8A82]"
                        >
                          No movies acquired (collection frozen at 0 pts).
                        </td>
                      </tr>
                    ) : (
                      player.movies.map((movie) => (
                        <tr key={movie.canonical_id}>
                          <td className="py-2.5 pr-2">
                            <p className="font-semibold text-[#141413]">{movie.title}</p>
                            {movie.release_year !== null && (
                              <p className="font-mono text-[10px] text-[#8E8A82]">
                                {movie.release_year}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-1.5 text-center">
                            <span
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-md border font-mono text-[11px] font-bold ${GRADE_BADGE_CLASSES[movie.grade]}`}
                            >
                              {movie.grade}
                            </span>
                          </td>
                          <td className="py-2.5 px-1.5 text-right font-mono font-bold text-[#141413] tabular-nums">
                            {movie.score}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono">
                            {movie.is_free ? (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                FREE
                              </span>
                            ) : (
                              <span className="text-[#5F5C56] tabular-nums">
                                {formatPts(movie.acquisition_price)}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>

      {/* Footer actions */}
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <button
          type="button"
          onClick={onReplay}
          className={`inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-7 text-sm font-bold transition ${
            rematchReady
              ? "border border-emerald-400/70 bg-emerald-100/60 text-emerald-900"
              : "bg-gradient-to-r from-rose-800 to-amber-800 text-white shadow-sm hover:from-rose-900 hover:to-amber-900"
          }`}
        >
          {rematchReady ? (
            <>
              <Check className="h-4 w-4" />
              <span>
                {opponentRematchReady ? "Starting rematch…" : "Waiting for others…"}
              </span>
            </>
          ) : (
            <>
              <RotateCcw className="h-4 w-4" />
              <span>{isOnline ? "Rematch" : "Play Again"}</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onHome}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#B4BBC7] bg-[#ECEFF4] px-6 text-sm font-semibold text-[#141413] transition hover:bg-[#D6DBE3]"
        >
          <Home className="h-4 w-4" />
          <span>Return to Home</span>
        </button>
      </div>
    </main>
  );
}
