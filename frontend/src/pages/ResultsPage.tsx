import { Check, Home, Medal, Play, RotateCcw, Scale, Trophy, Users } from "lucide-react";
import { formatPts, GRADE_BADGE_CLASSES } from "../lib/format";
import type { GameResults, Grade, PlayerSlot } from "../types/game";

interface ResultsPageProps {
  results: GameResults;
  myPlayerId?: PlayerSlot | null;
  isHost?: boolean;
  rematchReady?: boolean;
  rematchReadyCount?: number;
  rematchTotalCount?: number;
  opponentRematchReady?: boolean;
  onReplay: () => void;
  onStartRematchNow?: () => void;
  onReturnToLobby?: () => void;
  onHome: () => void;
}

const GRADE_ORDER: Grade[] = ["S", "A", "B", "C", "D", "E"];

function rankBadgeStyle(rank: number): string {
  if (rank === 1) return "border-[#C9A24B]/60 bg-[#C9A24B]/18 text-[#DFC072]";
  if (rank === 2) return "border-[#B8C0CC]/50 bg-[#B8C0CC]/14 text-[#DCE1E8]";
  if (rank === 3) return "border-[#C08B5C]/50 bg-[#C08B5C]/15 text-[#DDA97A]";
  return "border-[#2A2A34] bg-[#1D1D25] text-[#9C9A94]";
}

export function ResultsPage({
  results,
  myPlayerId = null,
  isHost = false,
  rematchReady = false,
  rematchReadyCount = 0,
  rematchTotalCount = 0,
  opponentRematchReady = false,
  onReplay,
  onStartRematchNow,
  onReturnToLobby,
  onHome,
}: ResultsPageProps) {
  const standings =
    results.standings && results.standings.length > 0
      ? results.standings
      : Object.keys(results.players);
  const maxScore = results.max_possible_score || 500;
  const maxMovies = Math.max(1, Math.round(maxScore / 100));
  const isOnline = results.mode === "online";
  const isOpenAuction = results.auction_mode === "open_auction";
  const isTwoPlayer = standings.length === 2;
  const unsoldMovies = results.unsold_movies ?? [];
  const winnerIds = new Set(
    results.winner_ids && results.winner_ids.length > 0
      ? results.winner_ids
      : results.winner_id
        ? [results.winner_id]
        : [],
  );

  // Actual grade distribution across all revealed movies in this match
  const gradeDistribution: Record<Grade, number> = { S: 0, A: 0, B: 0, C: 0, D: 0, E: 0 };
  let totalAcquired = 0;
  for (const slot of standings) {
    const p = results.players[slot];
    if (!p) continue;
    for (const m of p.movies) {
      gradeDistribution[m.grade] += 1;
      totalAcquired += 1;
    }
  }

  const p1 = results.players[standings[0]];
  const p2 = results.players[standings[1]];

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Winner header */}
      <section className="cinema-stage-bg animate-pop-in rounded-3xl p-6 text-center sm:p-8">
        <div className="mx-auto flex h-13 w-13 items-center justify-center rounded-2xl border border-[#C9A24B]/35 bg-[#C9A24B]/12 text-[#DFC072]">
          {results.is_draw ? <Scale className="h-6 w-6" /> : <Trophy className="h-6 w-6" />}
        </div>
        <p className="mt-4 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C9A24B]">
          {isOpenAuction ? "Multiplayer · Open Auction · " : isOnline ? "Multiplayer · Classic Auction · " : "Local Play · "}
          {results.is_draw
            ? "Draw"
            : results.tie_break_reason === "remaining_budget"
              ? "Winner · Tie-break by Remaining Budget"
              : "Auction Winner"}
        </p>
        <h2 className="mt-1.5 text-3xl font-bold tracking-tight text-[#F4F3EF] sm:text-4xl">
          {results.winner_name || "Evenly Matched"}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-[#B4B2AC]">
          {results.summary_text}
        </p>

        {/* 2-player head-to-head vs multi-player standings table */}
        {isTwoPlayer && !isOpenAuction && p1 && p2 ? (
          <div className="mx-auto mt-6 grid max-w-lg grid-cols-[1fr_auto_1fr] items-center gap-4 rounded-2xl border border-[#26262F] bg-[#111115] px-5 py-4">
            <div className="text-left">
              <p className="truncate text-xs font-semibold text-[#DFC072]">{p1.name}</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#F4F3EF] sm:text-3xl">
                {p1.total_score}
                <span className="ml-1 text-xs font-normal text-[#7F7E79]">/{maxScore}</span>
              </p>
            </div>
            <span className="font-mono text-[11px] font-semibold uppercase text-[#6F6E6A]">
              vs
            </span>
            <div className="text-right">
              <p className="truncate text-xs font-semibold text-[#B8C0CC]">{p2.name}</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#F4F3EF] sm:text-3xl">
                {p2.total_score}
                <span className="ml-1 text-xs font-normal text-[#7F7E79]">/{maxScore}</span>
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-6 touch-pan-x overflow-x-auto rounded-xl border border-[#26262F] bg-[#111115] text-left">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#22222A] bg-[#15151B] text-[10px] font-semibold uppercase tracking-wider text-[#7F7E79]">
                <tr>
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Player</th>
                  <th className="px-3 py-2.5 text-right">Score</th>
                  <th className="px-3 py-2.5 text-right">Movies</th>
                  <th className="px-3 py-2.5 text-right">Spent</th>
                  <th className="px-3 py-2.5 text-right">Purse Left</th>
                  <th className="px-3 py-2.5 text-right">Free</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E1E26]">
                {standings.map((slot, idx) => {
                  const p = results.players[slot];
                  const rank = p.rank ?? idx + 1;
                  return (
                    <tr
                      key={slot}
                      className={rank === 1 ? "bg-[#C9A24B]/[0.06]" : "bg-transparent"}
                    >
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex h-6 min-w-[28px] items-center justify-center rounded-md border px-1.5 font-mono text-[11px] font-bold ${rankBadgeStyle(rank)}`}
                        >
                          #{rank}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-[#F4F3EF]">
                        {p.name}
                        {myPlayerId === slot ? " (You)" : ""}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-[#F4F3EF] tabular-nums">
                        {p.total_score}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#B4B2AC] tabular-nums">
                        {p.movies.length}/{maxMovies}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#9C9A94] tabular-nums">
                        {p.total_spent}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#B4B2AC] tabular-nums">
                        {p.remaining_budget}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-emerald-400 tabular-nums">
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

      {/* Actual grade distribution across acquired movies */}
      {totalAcquired > 0 && (
        <section className="card-elevated mt-5 rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9C9A94]">
              Grade Distribution ({totalAcquired} Sold)
            </h3>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {GRADE_ORDER.map((g) => (
              <div
                key={g}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 ${GRADE_BADGE_CLASSES[g]}`}
              >
                <span className="font-mono text-xs font-bold">{g}</span>
                <span className="font-mono text-sm font-bold tabular-nums">
                  {gradeDistribution[g]}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Player breakdown cards */}
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {standings.map((slot, idx) => {
          const player = results.players[slot];
          const rank = player.rank ?? idx + 1;
          const isWinner = winnerIds.has(slot);
          const borderClass =
            rank === 1
              ? "border-[#C9A24B]/55"
              : rank === 2
                ? "border-[#B8C0CC]/35"
                : rank === 3
                  ? "border-[#C08B5C]/35"
                  : "border-[#26262F]";

          return (
            <section
              key={slot}
              style={{ animationDelay: `${Math.min(idx, 6) * 50}ms` }}
              className={`card-elevated animate-fade-up rounded-2xl border p-5 ${borderClass}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 font-mono text-[11px] font-bold ${rankBadgeStyle(rank)}`}
                    >
                      {rank <= 3 && <Medal className="h-3 w-3" />}#{rank}
                    </span>
                    <h3 className="truncate text-lg font-bold text-[#F4F3EF]">
                      {player.name}
                      {myPlayerId === slot ? " (You)" : ""}
                    </h3>
                    {isWinner && (
                      <span className="shrink-0 rounded-full border border-[#C9A24B]/40 bg-[#C9A24B]/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#DFC072]">
                        {results.is_draw ? "Tied #1" : "Winner"}
                      </span>
                    )}
                    {(!isTwoPlayer || isOpenAuction) && player.movies.length < maxMovies && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                          isOpenAuction && player.remaining_budget === 0
                            ? "bg-rose-500/15 text-rose-300"
                            : "bg-slate-500/20 text-slate-300"
                        }`}
                      >
                        {isOpenAuction
                          ? player.remaining_budget === 0
                            ? `Eliminated (${player.movies.length}/${maxMovies})`
                            : `${player.movies.length}/${maxMovies}`
                          : `Frozen (${player.movies.length}/${maxMovies})`}
                      </span>
                    )}
                    {isOpenAuction && player.movies.length === maxMovies && (
                      <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-300">
                        Complete ({maxMovies}/{maxMovies})
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#7F7E79]">{player.hero_name}</p>
                </div>
                <span
                  className={`font-mono text-2xl font-bold tabular-nums ${
                    rank === 1 ? "text-[#DFC072]" : "text-[#F4F3EF]"
                  }`}
                >
                  {player.total_score}
                </span>
              </div>

              {/* KPI strip */}
              <div className="mt-4 grid grid-cols-4 gap-2 rounded-xl border border-[#24242E] bg-[#111115] p-3 text-center">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-wider text-[#7F7E79]">
                    Movies
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[#F4F3EF] tabular-nums">
                    {player.movies.length}/{maxMovies}
                  </p>
                </div>
                <div className="border-l border-[#24242E]">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-[#7F7E79]">
                    Spent
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[#F4F3EF] tabular-nums">
                    {player.total_spent}
                  </p>
                </div>
                <div className="border-l border-[#24242E]">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-[#7F7E79]">
                    Purse
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[#DFC072] tabular-nums">
                    {player.remaining_budget}
                  </p>
                </div>
                <div className="border-l border-[#24242E]">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-[#7F7E79]">
                    Free
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-emerald-400 tabular-nums">
                    {player.free_movies_count}
                  </p>
                </div>
              </div>

              {/* Movie collection table */}
              <div className="mt-4 touch-pan-x overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#24242E] text-[10px] font-semibold uppercase tracking-wider text-[#7F7E79]">
                      <th className="pb-2 pr-2">Movie</th>
                      <th className="pb-2 px-1.5 text-center">Grade</th>
                      <th className="pb-2 px-1.5 text-right">Score</th>
                      <th className="pb-2 pl-2 text-right">Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E1E26]">
                    {player.movies.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-4 text-center text-xs text-[#7F7E79]"
                        >
                          {isOpenAuction
                            ? "No movies acquired."
                            : "No movies acquired (collection frozen at 0 pts)."}
                        </td>
                      </tr>
                    ) : (
                      player.movies.map((movie) => (
                        <tr key={movie.canonical_id}>
                          <td className="py-2.5 pr-2">
                            <p className="font-semibold text-[#F4F3EF]">{movie.title}</p>
                            {movie.release_year !== null && (
                              <p className="font-mono text-[10px] text-[#7F7E79]">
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
                          <td className="py-2.5 px-1.5 text-right font-mono font-bold text-[#F4F3EF] tabular-nums">
                            {movie.score}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono">
                            {movie.is_free ? (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                FREE
                              </span>
                            ) : (
                              <span className="text-[#B4B2AC] tabular-nums">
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

      {/* Unsold movies panel (Open Auction) */}
      {(isOpenAuction || unsoldMovies.length > 0) && (
        <section className="card-elevated mt-5 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#F4F3EF]">
              Unsold Movies ({unsoldMovies.length})
            </h3>
            <span className="font-mono text-[11px] text-[#7F7E79]">
              No points deducted
            </span>
          </div>
          {unsoldMovies.length === 0 ? (
            <p className="mt-2 text-xs text-[#7F7E79]">Every movie was sold.</p>
          ) : (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {unsoldMovies.map((item) => (
                <li
                  key={`${item.round_number}-${item.movie.canonical_id}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#26262F] bg-[#111115] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#E5E3DD]">
                      {item.movie.title}
                    </p>
                    <p className="font-mono text-[10px] text-[#7F7E79]">
                      R{item.round_number}
                      {item.movie.release_year !== null ? ` · ${item.movie.release_year}` : ""}
                      {" · "}
                      {item.movie.hero_names.join(" · ")}
                    </p>
                  </div>
                  <span className="shrink-0 rounded bg-[#23232C] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#B4B2AC]">
                    UNSOLD
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Footer actions */}
      {isOnline && rematchTotalCount > 0 && (
        <p className="mt-6 text-center font-mono text-xs font-medium text-[#9C9A94]">
          {rematchReadyCount} / {rematchTotalCount} ready for rematch
        </p>
      )}
      <div className="mt-4 flex flex-col justify-center gap-3 sm:flex-row">
        <button
          type="button"
          onClick={onReplay}
          className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl px-7 text-sm font-bold transition active:scale-[0.98] ${
            rematchReady
              ? "border border-emerald-500/40 bg-emerald-500/12 text-emerald-300"
              : "bg-[#C9A24B] text-[#11100B] hover:bg-[#D8B767]"
          }`}
        >
          {rematchReady ? (
            <>
              <Check className="h-4 w-4" />
              <span>
                {opponentRematchReady && rematchTotalCount <= 2
                  ? "Starting rematch…"
                  : "Waiting for others…"}
              </span>
            </>
          ) : (
            <>
              <RotateCcw className="h-4 w-4" />
              <span>{isOnline ? "Rematch" : "Play Again"}</span>
            </>
          )}
        </button>

        {isOnline && isHost && onStartRematchNow && (
          <button
            type="button"
            disabled={rematchTotalCount < 2}
            onClick={onStartRematchNow}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#C9A24B]/40 bg-[#C9A24B]/12 px-5 text-sm font-semibold text-[#DFC072] transition hover:bg-[#C9A24B]/20 active:scale-[0.98] disabled:opacity-40"
          >
            <Play className="h-4 w-4" />
            <span>Start Rematch Now</span>
          </button>
        )}

        {isOnline && isHost && onReturnToLobby && (
          <button
            type="button"
            onClick={onReturnToLobby}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#2C2C36] bg-[#1A1A22] px-5 text-sm font-semibold text-[#F4F3EF] transition hover:border-[#3E3E4D] active:scale-[0.98]"
          >
            <Users className="h-4 w-4" />
            <span>Back to Lobby</span>
          </button>
        )}

        <button
          type="button"
          onClick={onHome}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#2C2C36] bg-[#15151B] px-6 text-sm font-semibold text-[#B4B2AC] transition hover:border-[#3E3E4D] hover:text-[#F4F3EF] active:scale-[0.98]"
        >
          <Home className="h-4 w-4" />
          <span>Return to Home</span>
        </button>
      </div>
    </main>
  );
}
