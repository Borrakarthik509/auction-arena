import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Hand, Minus, Plus } from "lucide-react";
import type { AuctionPublicState, PlayerSlot } from "../types/game";

interface BiddingControlsProps {
  state: AuctionPublicState;
  myPlayerId: PlayerSlot | null;
  busy: boolean;
  errorMessage: string | null;
  onBid: (amount: number, actingPlayerId?: PlayerSlot) => void;
  onTake?: (actingPlayerId?: PlayerSlot) => void;
  onPass: (actingPlayerId?: PlayerSlot) => void;
}

export function BiddingControls({
  state,
  myPlayerId,
  busy,
  errorMessage,
  onBid,
  onTake,
  onPass,
}: BiddingControlsProps) {
  const isOpenAuction = state.auction_mode === "open_auction";
  const isTwoPlayer = state.player_order ? state.player_order.length === 2 : true;
  const isSoloOffer = !isOpenAuction && Boolean(state.solo_offer_active) && isTwoPlayer;
  const isOpen = isOpenAuction || (Boolean(state.open_bidding) && !isSoloOffer);
  const order = state.player_order ?? Object.keys(state.players);
  const isBidding = state.phase === "bidding";
  const isPaused = Boolean(state.is_paused);
  const minNext = state.min_next_bid;

  const eligibleLocalPlayers = useMemo(() => {
    if (!isOpen || myPlayerId !== null) return [];
    return order.filter((slot) => {
      const p = state.players[slot];
      return (
        p &&
        !p.is_full &&
        !p.is_frozen &&
        !p.is_eliminated &&
        !p.passed_this_round &&
        slot !== state.leading_player_id &&
        p.budget >= minNext
      );
    });
  }, [isOpen, myPlayerId, order, state.players, state.leading_player_id, minNext]);

  const [selectedLocalBidder, setSelectedLocalBidder] = useState<PlayerSlot | null>(null);

  useEffect(() => {
    if (!isOpen || myPlayerId !== null) return;
    if (!selectedLocalBidder || !eligibleLocalPlayers.includes(selectedLocalBidder)) {
      setSelectedLocalBidder(eligibleLocalPlayers[0] ?? null);
    }
  }, [isOpen, myPlayerId, eligibleLocalPlayers, selectedLocalBidder]);

  const activePlayerId: PlayerSlot | null = isOpen
    ? myPlayerId !== null
      ? myPlayerId
      : selectedLocalBidder
    : state.current_turn_player_id;

  const activePlayer = activePlayerId ? state.players[activePlayerId] : null;
  const maxBudget = activePlayer?.budget ?? 0;
  const isLeading = isOpen && activePlayerId !== null && state.leading_player_id === activePlayerId;
  const isPassed = isOpen && Boolean(activePlayer?.passed_this_round);
  const isFull = Boolean(activePlayer?.is_full);
  const isFrozen = isOpen && Boolean(activePlayer?.is_frozen);
  const isEliminated = isOpenAuction && Boolean(activePlayer?.is_eliminated);

  const isMyTurn = (() => {
    if (!isBidding || isPaused || !activePlayer) return false;
    if (isSoloOffer) {
      return myPlayerId === null || myPlayerId === state.current_turn_player_id;
    }
    if (isOpen) {
      if (isFull || isFrozen || isEliminated || isPassed || isLeading) return false;
      return true;
    }
    return myPlayerId === null || myPlayerId === state.current_turn_player_id;
  })();

  const mustPass = !isSoloOffer && !isFrozen && !isEliminated && isMyTurn && maxBudget < minNext;

  const [bidValue, setBidValue] = useState<string>(String(minNext));
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setBidValue(String(minNext));
    setLocalError(null);
  }, [state.round_number, state.turn_seq, minNext]);

  const parsedCurrent = Number.parseInt(bidValue, 10);
  const effectiveBid = Number.isFinite(parsedCurrent) ? parsedCurrent : minNext;
  const canDecrement = isMyTurn && !busy && !mustPass && effectiveBid > minNext;
  const canIncrement = isMyTurn && !busy && !mustPass && effectiveBid < maxBudget;

  const tapFeedback = () => {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(8);
      } catch {
        // Ignore unsupported haptic API
      }
    }
  };

  const stepBid = (delta: number) => {
    if (!isMyTurn || busy || mustPass) return;
    tapFeedback();
    const base = Number.isFinite(parsedCurrent) ? parsedCurrent : minNext;
    const next = Math.max(minNext, Math.min(maxBudget, base + delta));
    setBidValue(String(next));
    setLocalError(null);
  };

  useEffect(() => {
    if (!isMyTurn || busy || isSoloOffer) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "p" || e.key === "P") {
        e.preventDefault();
        onPass(activePlayerId ?? undefined);
      } else if (e.key === "+" || e.key === "=" || e.key === "ArrowUp" || e.key === "ArrowRight") {
        e.preventDefault();
        stepBid(1);
      } else if (e.key === "-" || e.key === "ArrowDown" || e.key === "ArrowLeft") {
        e.preventDefault();
        stepBid(-1);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });

  // Classic 2-player-only solo TAKE / PASS offer
  if (isSoloOffer) {
    const soloPlayer = state.current_turn_player_id
      ? state.players[state.current_turn_player_id]
      : null;
    const canAct =
      isBidding &&
      !isPaused &&
      soloPlayer !== null &&
      (myPlayerId === null || myPlayerId === soloPlayer.player_id);

    return (
      <div className="animate-sheet-up mobile-sheet-shadow rounded-t-3xl border-t border-[#2A2A34] bg-[#14141A]/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:rounded-2xl lg:border lg:bg-[#15151B] lg:p-5 lg:shadow-none">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#353542] lg:hidden" />
        <div className="pb-3">
          <p className="text-xs font-bold text-[#F4F3EF] sm:text-sm">
            {canAct && soloPlayer
              ? `${soloPlayer.name}: Take for 1 pt or Pass (give FREE)`
              : soloPlayer
                ? `Waiting for ${soloPlayer.name} to choose TAKE or PASS…`
                : "Resolving offer…"}
          </p>
          <p className="mt-1 text-[11px] text-[#7F7E79]">
            {canAct
              ? "Passing immediately gives this movie FREE to a zero-budget player (they cannot reject it)."
              : "If passed, a zero-budget player automatically receives this movie FREE and cannot reject it."}
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mb-3 flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!canAct || busy}
            onClick={() => {
              tapFeedback();
              onTake?.(soloPlayer?.player_id);
            }}
            className="inline-flex h-13 items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-500 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Take (1 pt)
          </button>
          <button
            type="button"
            disabled={!canAct || busy}
            onClick={() => {
              tapFeedback();
              onPass(soloPlayer?.player_id);
            }}
            className="inline-flex h-13 items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/20 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Hand className="h-4 w-4" />
            <span>Pass (Give Free)</span>
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isMyTurn || busy || mustPass || !activePlayerId) return;
    const trimmed = bidValue.trim();
    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(parsed) || String(parsed) !== trimmed) {
      setLocalError("Enter a whole number bid.");
      return;
    }
    if (parsed < minNext) {
      setLocalError(`Bid must be at least ${minNext} pts.`);
      return;
    }
    if (parsed > maxBudget) {
      setLocalError(`Exceeds ${activePlayer?.name}'s purse (${maxBudget} pts).`);
      return;
    }
    setLocalError(null);
    onBid(parsed, activePlayerId);
  };

  const displayError = localError || errorMessage;

  const statusText = (() => {
    if (!isBidding) {
      return state.phase === "round_transition" ? "Preparing next movie…" : "Auction paused";
    }
    if (isPaused) {
      return `Auction paused${state.paused_by_name ? ` by ${state.paused_by_name}` : ""} — waiting to resume`;
    }
    if (isOpen) {
      if (myPlayerId === null) {
        return eligibleLocalPlayers.length > 0
          ? isOpenAuction && state.leading_player_id === null
            ? "Select any eligible player to open bidding:"
            : "Select bidder:"
          : "No eligible challengers left — waiting for timer";
      }
      if (isLeading) return "You hold the highest bid";
      if (isFull) return "Collection complete (5/5 movies)";
      if (isEliminated) return "Eliminated (0 pts remaining)";
      if (isFrozen) return "Collection frozen (Classic Multiplayer)";
      if (isPassed) return "You passed on this movie";
      if (isOpenAuction && state.leading_player_id === null) {
        return `Waiting for first bid · ${activePlayer?.budget ?? 0} pts left`;
      }
      return `Eligible · ${activePlayer?.budget ?? 0} pts left`;
    }
    if (isMyTurn && activePlayer) {
      return myPlayerId === null
        ? `${activePlayer.name}’s turn (${activePlayer.budget} pts left)`
        : `Your turn (${activePlayer.budget} pts left)`;
    }
    return activePlayer ? `Waiting for ${activePlayer.name}…` : "Waiting…";
  })();

  return (
    <form
      onSubmit={handleSubmit}
      className="animate-sheet-up mobile-sheet-shadow rounded-t-3xl border-t border-[#2A2A34] bg-[#14141A]/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:rounded-2xl lg:border lg:bg-[#15151B] lg:p-5 lg:shadow-none"
    >
      <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#353542] lg:hidden" />

      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#E5E3DD] sm:text-sm">
          {isLeading && <CheckCircle2 className="h-4 w-4 text-[#C9A24B]" />}
          <span>{statusText}</span>
        </div>
        <span className="hidden font-mono text-[10px] text-[#6F6E6A] sm:inline">
          − / + · Enter · P pass
        </span>
      </div>

      {/* Shared-device open bidding selector */}
      {isOpen && myPlayerId === null && eligibleLocalPlayers.length > 0 && (
        <div className="no-scrollbar mb-3 flex touch-pan-x gap-1.5 overflow-x-auto pb-1">
          {eligibleLocalPlayers.map((slot) => {
            const p = state.players[slot];
            const selected = slot === selectedLocalBidder;
            return (
              <button
                key={slot}
                type="button"
                onClick={() => setSelectedLocalBidder(slot)}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition active:scale-95 ${
                  selected
                    ? "border-[#C9A24B] bg-[#C9A24B] text-[#11100B]"
                    : "border-[#2C2C36] bg-[#1B1B22] text-[#D6D4CE] hover:border-[#C9A24B]/45"
                }`}
              >
                <span className="max-w-[96px] truncate">{p.name}</span>
                <span
                  className={`font-mono text-[10px] ${
                    selected ? "text-[#11100B]/75" : "text-[#9C9A94]"
                  }`}
                >
                  {p.budget}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {mustPass && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-[#C9A24B]/35 bg-[#C9A24B]/10 px-3 py-2 text-xs font-medium text-[#DFC072]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            Remaining purse ({maxBudget} pts) cannot cover {minNext} pts — you must pass.
          </span>
        </div>
      )}

      {displayError && (
        <div
          role="alert"
          className="mb-3 flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{displayError}</span>
        </div>
      )}

      {/* Bid stepper */}
      <div className="flex items-center justify-center gap-2.5 sm:gap-3">
        <button
          type="button"
          disabled={!canDecrement}
          onClick={() => stepBid(-1)}
          aria-label="Decrease bid"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#2C2C36] bg-[#1A1A22] text-[#F4F3EF] transition hover:border-[#C9A24B]/50 active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-30"
        >
          <Minus className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 max-w-[180px] flex-1 flex-col items-center rounded-xl border border-[#2C2C36] bg-[#101014] px-3 py-1.5">
          <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#7F7E79]">
            Your Bid
          </span>
          <input
            type="number"
            inputMode="numeric"
            min={minNext}
            max={maxBudget}
            step={1}
            value={mustPass ? "" : bidValue}
            disabled={!isMyTurn || busy || mustPass}
            onChange={(e) => {
              setBidValue(e.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder="—"
            aria-label="Bid amount"
            className="w-full bg-transparent text-center font-mono text-2xl font-bold tabular-nums text-[#F4F3EF] focus:outline-none disabled:opacity-40"
          />
        </div>

        <button
          type="button"
          disabled={!canIncrement}
          onClick={() => stepBid(1)}
          aria-label="Increase bid"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#2C2C36] bg-[#1A1A22] text-[#F4F3EF] transition hover:border-[#C9A24B]/50 active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-30"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>

      {/* Primary actions */}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button
          type="submit"
          disabled={!isMyTurn || busy || mustPass || !bidValue.trim()}
          onClick={() => tapFeedback()}
          className="inline-flex h-13 items-center justify-center rounded-xl bg-[#C9A24B] px-4 text-sm font-bold text-[#11100B] transition hover:bg-[#D8B767] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35"
        >
          {isLeading
            ? "Leading"
            : mustPass
              ? "Bid Unavailable"
              : `Bid ${effectiveBid} ${effectiveBid === 1 ? "pt" : "pts"}`}
        </button>

        <button
          type="button"
          disabled={!isMyTurn || busy}
          onClick={() => {
            tapFeedback();
            setLocalError(null);
            onPass(activePlayerId ?? undefined);
          }}
          className={`inline-flex h-13 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35 ${
            mustPass
              ? "border-rose-500/60 bg-rose-600 text-white hover:bg-rose-500"
              : "border-[#2E2E3A] bg-[#1A1A22] text-[#D6D4CE] hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
          }`}
        >
          <Hand className="h-4 w-4" />
          <span>Pass</span>
        </button>
      </div>
    </form>
  );
}
