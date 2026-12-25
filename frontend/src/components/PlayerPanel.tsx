import { CheckCircle2, Film, WifiOff } from "lucide-react";
import { formatPts, HERO_INITIALS } from "../lib/format";
import type { PlayerPublicState } from "../types/game";

interface PlayerPanelProps {
  player: PlayerPublicState;
  isTurn: boolean;
  isLeading: boolean;
  isMe?: boolean;
  maxMovies: number;
  compact?: boolean;
}

export function PlayerPanel({
  player,
  isTurn,
  isLeading,
  isMe = false,
  maxMovies,
  compact = false,
}: PlayerPanelProps) {
  const isP1 = player.player_id === "player_1";
  const accentText = isP1 ? "text-emerald-800" : "text-rose-800";
  const accentBg = isP1 ? "bg-emerald-700" : "bg-rose-800";
  const activeRing = isP1
    ? "border-emerald-700 ring-2 ring-emerald-700/20"
    : "border-rose-700 ring-2 ring-rose-700/20";
  const initials = HERO_INITIALS[player.hero_id] ?? "TM";

  if (compact) {
    return (
      <div
        className={`flex flex-col gap-2 rounded-xl border bg-[#ECEFF4] p-3 transition ${
          isTurn ? activeRing : "border-[#C4CAD4]"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  player.connected ? accentBg : "bg-rose-400"
                }`}
              />
              <p className="truncate text-sm font-bold text-[#141413]">
                {player.name}
                {isMe ? " (You)" : ""}
              </p>
            </div>
            <p className="truncate text-[11px] text-[#8E8A82]">{player.hero_name}</p>
          </div>
          <span
            className={`shrink-0 font-mono text-base font-bold tabular-nums ${accentText}`}
          >
            {player.budget}
            <span className="ml-0.5 text-[10px] font-medium text-[#8E8A82]">pts</span>
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {Array.from({ length: maxMovies }).map((_, idx) => (
              <span
                key={idx}
                className={`h-2 w-4 rounded-full transition ${
                  idx < player.movies_count ? accentBg : "bg-[#CFD5DF]"
                }`}
              />
            ))}
          </div>
          <span className="font-mono text-[11px] text-[#5F5C56] tabular-nums">
            {player.movies_count}/{maxMovies}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {isLeading && (
            <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
              Leading
            </span>
          )}
          {isTurn && (
            <span className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white ${accentBg}`}>
              Turn
            </span>
          )}
          {player.is_full && (
            <span className="rounded-md bg-[#D6DBE3] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5F5C56]">
              Full
            </span>
          )}
          {!player.connected && (
            <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700">
              <WifiOff className="h-2.5 w-2.5" /> Offline
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <aside
      className={`card-elevated flex flex-col rounded-3xl border p-5 transition ${
        isTurn ? activeRing : "border-zinc-400/50"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold text-white ${accentBg}`}
          >
            {initials}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate text-base font-bold text-[#141413]">
                {player.name}
              </h3>
              {isMe && (
                <span className="shrink-0 rounded-md bg-[#D6DBE3] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5F5C56]">
                  YOU
                </span>
              )}
            </div>
            <p className="truncate text-xs text-[#5F5C56]">{player.hero_name}</p>
          </div>
        </div>

        {!player.connected && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-700">
            <WifiOff className="h-3 w-3" /> Away
          </span>
        )}
      </div>

      {/* Status chips */}
      <div className="mt-3 flex min-h-[24px] flex-wrap items-center gap-1.5">
        {isTurn && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white ${accentBg}`}
          >
            Your turn to bid
          </span>
        )}
        {isLeading && (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-800">
            Highest bidder
          </span>
        )}
        {player.is_full && (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#C4CAD4] bg-[#D6DBE3] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#5F5C56]">
            <CheckCircle2 className="h-3 w-3" /> 5/5 Complete
          </span>
        )}
      </div>

      {/* Budget KPI */}
      <div className="mt-4 rounded-xl border border-[#C4CAD4] bg-[#E1E5EC] px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8A82]">
          Remaining Budget
        </p>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span
            className={`font-mono text-3xl font-bold tabular-nums leading-none ${accentText}`}
          >
            {player.budget}
          </span>
          <span className="text-xs font-medium text-[#8E8A82]">pts</span>
        </div>
      </div>

      {/* Slots tracker */}
      <div className="mt-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#141413]">
            Movies ({player.movies_count}/{maxMovies})
          </span>
          <span className="font-mono text-[11px] text-[#8E8A82]">
            {player.empty_slots} {player.empty_slots === 1 ? "slot" : "slots"} left
          </span>
        </div>

        <ul className="mt-2.5 space-y-2">
          {Array.from({ length: maxMovies }).map((_, idx) => {
            const movie = player.movies[idx];
            if (!movie) {
              return (
                <li
                  key={`empty-${idx}`}
                  className="flex h-11 items-center gap-2 rounded-xl border border-dashed border-[#DDD9CE] bg-[#E1E5EC]/60 px-3 text-xs text-[#A8A49B]"
                >
                  <Film className="h-3.5 w-3.5 shrink-0" />
                  <span>Empty slot {idx + 1}</span>
                </li>
              );
            }
            return (
              <li
                key={movie.canonical_id}
                className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[#C4CAD4] bg-[#ECEFF4] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#141413]">
                    {movie.title}
                  </p>
                  <p className="font-mono text-[10px] text-[#8E8A82]">
                    {movie.release_year !== null ? `${movie.release_year} · ` : ""}Grade hidden
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                    movie.is_free
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-[#D6DBE3] text-[#141413]"
                  }`}
                >
                  {movie.is_free ? "FREE" : formatPts(movie.acquisition_price)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
