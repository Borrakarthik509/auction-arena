import { BookOpen, Film, Home } from "lucide-react";
import type { ConnectionStatus, GameMode } from "../types/game";
import { ConnectionBadge } from "./ConnectionBadge";

interface HeaderProps {
  roundNumber?: number;
  totalRounds?: number;
  mode?: GameMode;
  connectionStatus?: ConnectionStatus;
  roomCode?: string | null;
  onOpenRules: () => void;
  onGoHome?: () => void;
}

export function Header({
  roundNumber,
  totalRounds = 10,
  mode,
  connectionStatus = "idle",
  roomCode,
  onOpenRules,
  onGoHome,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-400/45 bg-[#D5D9E0]/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex h-13 max-w-6xl items-center justify-between gap-2 px-3 sm:h-15 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          {onGoHome ? (
            <button
              type="button"
              onClick={onGoHome}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-400/50 bg-[#ECEFF4] text-zinc-900 shadow-2xs transition hover:bg-rose-100/50 hover:text-rose-800 active:scale-95"
              aria-label="Return to home"
              title="Home"
            >
              <Home className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-800 to-rose-950 text-white shadow-sm">
              <Film className="h-4 w-4" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-[13px] font-extrabold tracking-tight text-zinc-900 sm:text-[15px]">
              Telugu Movie Auction
            </h1>
            {typeof roundNumber === "number" && roundNumber > 0 && (
              <p className="font-mono text-[10px] font-semibold text-rose-800 sm:hidden">
                Round {roundNumber} / {totalRounds}
              </p>
            )}
          </div>
        </div>

        {typeof roundNumber === "number" && roundNumber > 0 && (
          <div className="hidden items-center gap-2 rounded-full border border-rose-300/70 bg-[#ECEFF4] px-3.5 py-1 shadow-2xs sm:flex">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
              Round
            </span>
            <span className="font-mono text-xs font-bold text-rose-800 tabular-nums">
              {roundNumber}
              <span className="text-zinc-500"> / {totalRounds}</span>
            </span>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {mode && (
            <ConnectionBadge
              mode={mode}
              status={connectionStatus}
              roomCode={roomCode}
            />
          )}
          <button
            type="button"
            onClick={onOpenRules}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-400/50 bg-[#ECEFF4] px-2.5 text-xs font-semibold text-zinc-600 shadow-2xs transition hover:border-rose-400/70 hover:text-rose-800 active:scale-95 sm:px-3"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Rules</span>
          </button>
        </div>
      </div>
    </header>
  );
}
