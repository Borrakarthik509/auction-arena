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
  const accentText = isP1 ? "text-emerald-400" : "text-[#DFC072]";
  const slotFill = isP1 ? "bg-emerald-500" : "bg-[#C9A24B]";
  const activeBorder = isLeading
    ? "border-[#C9A24B]/65"
    : isTurn
      ? isP1
        ? "border-emerald-500/60"
        : "border-[#C9A24B]/60"
      : "border-[#26262F]";
  const initials = HERO_INITIALS[player.hero_id] ?? player.name.slice(0, 2).toUpperCase();

  if (compact) {
    return (
      <div
        className={`flex flex-col gap-2 rounded-xl border bg-[#15151B] p-3 transition ${activeBorder}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  player.connected ? slotFill : "bg-rose-400"
                }`}
              />
              <p className="truncate text-sm font-semibold text-[#F4F3EF]">
                {player.name}
                {isMe ? " (You)" : ""}
              </p>
            </div>
            <p className="truncate text-[11px] text-[#7F7E79]">{player.hero_name}</p>
          </div>
          <span className={`shrink-0 font-mono text-base font-bold tabular-nums ${accentText}`}>
            {player.budget}
            <span className="ml-0.5 text-[10px] font-medium text-[#7F7E79]">pts</span>
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {Array.from({ length: maxMovies }).map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 w-4 rounded-full transition ${
                  idx < player.movies_count ? slotFill : "bg-[#26262F]"
                }`}
              />
            ))}
          </div>
          <span className="font-mono text-[11px] text-[#9C9A94] tabular-nums">
            {player.movies_count}/{maxMovies}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {isLeading && (
            <span className="rounded bg-[#C9A24B]/18 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#DFC072]">
              Leading
            </span>
          )}
          {isTurn && !isLeading && (
            <span className="rounded bg-emerald-500/18 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
              Turn
            </span>
          )}
          {!isTurn && !isLeading && player.is_full && (
            <span className="rounded bg-emerald-500/14 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
              Complete
            </span>
          )}
          {!player.is_full && !isLeading && !isTurn && (
            <span className="rounded bg-[#202028] px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-400">
              Eligible
            </span>
          )}
          {!player.connected && (
            <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
              <WifiOff className="h-2.5 w-2.5" /> Away
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <aside className={`card-elevated flex flex-col rounded-2xl border p-5 ${activeBorder}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-bold ${
              isP1
                ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-300"
                : "border-[#C9A24B]/40 bg-[#C9A24B]/12 text-[#DFC072]"
            }`}
          >
            {initials}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate text-base font-bold text-[#F4F3EF]">
                {player.name}
              </h3>
              {isMe && (
                <span className="shrink-0 rounded bg-[#23232C] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#B4B2AC]">
                  YOU
                </span>
              )}
            </div>
            <p className="truncate text-xs text-[#7F7E79]">{player.hero_name}</p>
          </div>
        </div>

        {!player.connected && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
            <WifiOff className="h-3 w-3" /> Away
          </span>
        )}
      </div>

      {/* Status chips */}
      <div className="mt-3 flex min-h-[24px] flex-wrap items-center gap-1.5">
        {isTurn && (
          <span className="rounded-full border border-emerald-500/35 bg-emerald-500/14 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            Your Turn
          </span>
        )}
        {isLeading && (
          <span className="rounded-full border border-[#C9A24B]/45 bg-[#C9A24B]/14 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#DFC072]">
            Leading
          </span>
        )}
        {player.is_full ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            <CheckCircle2 className="h-3 w-3" /> Collection Complete
          </span>
        ) : (
          !isTurn &&
          !isLeading && (
            <span className="rounded-full border border-[#2A2A34] bg-[#1B1B22] px-2.5 py-0.5 font-mono text-[10px] font-medium text-emerald-400">
              Eligible
            </span>
          )
        )}
      </div>

      {/* Remaining Purse */}
      <div className="mt-4 rounded-xl border border-[#26262F] bg-[#111115] px-4 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7F7E79]">
          Remaining Purse
        </p>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className={`font-mono text-3xl font-bold tabular-nums leading-none ${accentText}`}>
            {player.budget}
          </span>
          <span className="text-xs font-medium text-[#7F7E79]">pts</span>
        </div>
      </div>

      {/* Collection tracker */}
      <div className="mt-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#E5E3DD]">
            Collection ({player.movies_count}/{maxMovies})
          </span>
          <span className="font-mono text-[11px] text-[#7F7E79]">
            {player.empty_slots} left
          </span>
        </div>

        <ul className="mt-2.5 space-y-2">
          {Array.from({ length: maxMovies }).map((_, idx) => {
            const movie = player.movies[idx];
            if (!movie) {
              return (
                <li
                  key={`empty-${idx}`}
                  className="flex h-11 items-center gap-2 rounded-xl border border-dashed border-[#2A2A34] bg-[#121216] px-3 text-xs text-[#5E5D59]"
                >
                  <Film className="h-3.5 w-3.5 shrink-0" />
                  <span>Empty slot {idx + 1}</span>
                </li>
              );
            }
            return (
              <li
                key={movie.canonical_id}
                className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[#26262F] bg-[#191920] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#F4F3EF]">
                    {movie.title}
                  </p>
                  <p className="font-mono text-[10px] text-[#7F7E79]">
                    {movie.release_year !== null ? `${movie.release_year} · ` : ""}Sealed
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                    movie.is_free
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-[#C9A24B]/15 text-[#DFC072]"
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
