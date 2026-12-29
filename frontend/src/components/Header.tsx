import { BookOpen, Film, Home } from "lucide-react";
import type { AuctionMode, ConnectionStatus, GameMode } from "../types/game";
import { ConnectionBadge } from "./ConnectionBadge";

interface HeaderProps {
  roundNumber?: number;
  totalRounds?: number;
  mode?: GameMode;
  auctionMode?: AuctionMode;
  connectionStatus?: ConnectionStatus;
  roomCode?: string | null;
  onOpenRules: () => void;
  onGoHome?: () => void;
}

export function Header({
  roundNumber,
  totalRounds = 10,
  mode,
  auctionMode,
  connectionStatus = "idle",
  roomCode,
  onOpenRules,
  onGoHome,
}: HeaderProps) {
  const isOpenAuction = mode === "online" && auctionMode === "open_auction";

  return (
    <header className="sticky top-0 z-30 border-b border-[#22222A] bg-[#0D0D10]/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:h-15 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          {onGoHome ? (
            <button
              type="button"
              onClick={onGoHome}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#2A2A34] bg-[#16161C] text-[#B4B2AC] transition hover:border-[#C9A24B]/50 hover:text-[#DFC072] active:scale-95"
              aria-label="Return to home"
              title="Home"
            >
              <Home className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#C9A24B]/35 bg-[#C9A24B]/12 text-[#D8B767]">
              <Film className="h-4 w-4" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-[13px] font-bold tracking-tight text-[#F4F3EF] sm:text-[15px]">
              Telugu Movie Auction
            </h1>
            {typeof roundNumber === "number" && roundNumber > 0 && (
              <p className="font-mono text-[10px] font-medium text-[#C9A24B] sm:hidden">
                {isOpenAuction
                  ? `Round ${roundNumber}`
                  : `Round ${roundNumber} / ${totalRounds}`}
              </p>
            )}
          </div>
        </div>

        {typeof roundNumber === "number" && roundNumber > 0 && (
          <div className="hidden items-center gap-2 rounded-full border border-[#2C2C36] bg-[#15151B] px-3.5 py-1 sm:flex">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#7F7E79]">
              Round
            </span>
            <span className="font-mono text-xs font-semibold text-[#DFC072] tabular-nums">
              {roundNumber}
              {!isOpenAuction && <span className="text-[#6F6E6A]"> / {totalRounds}</span>}
            </span>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {isOpenAuction && (
            <span className="hidden rounded-full border border-[#C9A24B]/35 bg-[#C9A24B]/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#DFC072] sm:inline-flex">
              Open Auction
            </span>
          )}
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
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#2A2A34] bg-[#16161C] px-2.5 text-xs font-medium text-[#B4B2AC] transition hover:border-[#C9A24B]/45 hover:text-[#F4F3EF] active:scale-95 sm:px-3"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#C9A24B]" />
            <span className="hidden sm:inline">Rules</span>
          </button>
        </div>
      </div>
    </header>
  );
}
