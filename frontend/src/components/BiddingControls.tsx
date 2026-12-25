import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Hand, Minus, Plus } from "lucide-react";
import type { AuctionPublicState, PlayerSlot } from "../types/game";

interface BiddingControlsProps {
  state: AuctionPublicState;
  /** In local mode null (shared device); in online mode the local seat. */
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
  const isTwoPlayer = state.player_order ? state.player_order.length === 2 : true;
  const isSoloOffer = Boolean(state.solo_offer_active) && isTwoPlayer;
  const isOpen = Boolean(state.open_bidding) && !isSoloOffer;
  const order = state.player_order ?? Object.keys(state.players);
  const isBidding = state.phase === "bidding";
  const minNext = state.min_next_bid;

  const eligibleLocalPlayers = useMemo(() => {
    if (!isOpen || myPlayerId !== null) return [];
    return order.filter((slot) => {
      const p = state.players[slot];
      return (
        p &&
        !p.is_full &&
        !p.is_frozen &&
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

  const isMyTurn = (() => {
    if (!isBidding || !activePlayer) return false;
    if (isSoloOffer) {
      return myPlayerId === null || myPlayerId === state.current_turn_player_id;
    }
    if (isOpen) {
      if (isFull || isFrozen || isPassed || isLeading) return false;
      return true;
    }
    return myPlayerId === null || myPlayerId === state.current_turn_player_id;
  })();

  const mustPass = !isSoloOffer && !isFrozen && isMyTurn && maxBudget < minNext;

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

  const stepBid = (delta: number) => {
    if (!isMyTurn || busy || mustPass) return;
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

  // Dedicated TAKE (1 pt) or PASS (give FREE) controls when only 1 non-full player has >= 1 pt
  if (isSoloOffer) {
    const soloPlayer = state.current_turn_player_id
      ? state.players[state.current_turn_player_id]
      : null;
    const canAct =
      isBidding &&
      soloPlayer !== null &&
      (myPlayerId === null || myPlayerId === soloPlayer.player_id);

    return (
      <div className="card-elevated sticky bottom-0 z-20 rounded-t-3xl border-t border-zinc-400/50 bg-[#E8EBF0]/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:static lg:rounded-3xl lg:border lg:bg-[#ECEFF4] lg:p-5">
        <div className="pb-3">
          <p className="text-xs font-bold text-zinc-900 sm:text-sm">
            {canAct && soloPlayer
              ? `${soloPlayer.name}: Take for 1 pt or Pass (give FREE)`
              : soloPlayer
                ? `Waiting for ${soloPlayer.name} to choose TAKE or PASS…`
                : "Resolving offer…"}
          </p>
          <p className="mt-1 text-[11px] text-zinc-600">
            {canAct
              ? "Passing immediately gives this movie FREE to a zero-budget player (they cannot reject it)."
              : "If passed, a zero-budget player automatically receives this movie FREE and cannot reject it."}
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mb-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!canAct || busy}
            onClick={() => onTake?.(soloPlayer?.player_id)}
            className="inline-flex h-13 items-center justify-center rounded-2xl bg-emerald-700 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Take (1 pt)
          </button>
          <button
            type="button"
            disabled={!canAct || busy}
            onClick={() => onPass(soloPlayer?.player_id)}
            className="inline-flex h-13 items-center justify-center gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 text-sm font-bold text-rose-800 transition hover:bg-rose-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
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
      setLocalError(`Exceeds ${activePlayer?.name}'s budget (${maxBudget} pts).`);
      return;
    }
    setLocalError(null);
    onBid(parsed, activePlayerId);
  };

  const displayError = localError || errorMessage;
  const isP1Turn = activePlayerId === "player_1";
  const primaryBtnClass = isOpen
    ? "bg-gradient-to-r from-rose-800 to-amber-800 hover:from-rose-900 hover:to-amber-900 text-white"
    : isP1Turn
      ? "bg-emerald-700 hover:bg-emerald-800 text-white"
      : "bg-rose-800 hover:bg-rose-900 text-white";

  const statusText = (() => {
    if (!isBidding) {
      return state.phase === "round_transition" ? "Preparing next movie…" : "Auction paused";
    }
    if (isOpen) {
      if (myPlayerId === null) {
        return eligibleLocalPlayers.length > 0
          ? "Tap who is bidding, then place bid:"
          : "No eligible challengers left — waiting for countdown";
      }
      if (isLeading) return "You hold the highest bid!";
      if (isFull) return "You already have 5/5 movies";
      if (isFrozen) return "Collection frozen (0 pts left — eliminated)";
      if (isPassed) return "You passed on this movie";
      return `Open bid · ${activePlayer?.budget ?? 0} pts left`;
    }
    if (isMyTurn && activePlayer) {
      return myPlayerId === null
        ? `${activePlayer.name}’s bid (${activePlayer.budget} pts left)`
        : `Your bid (${activePlayer.budget} pts left)`;
    }
    return activePlayer ? `Waiting for ${activePlayer.name}…` : "Waiting…";
  })();

  return (
    <form
      onSubmit={handleSubmit}
      className="card-elevated sticky bottom-0 z-20 rounded-t-3xl border-t border-zinc-400/50 bg-[#E8EBF0]/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:static lg:rounded-3xl lg:border lg:bg-[#ECEFF4] lg:p-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 sm:text-sm">
          {isLeading && <CheckCircle2 className="h-4 w-4 text-emerald-700" />}
          <span>{statusText}</span>
        </div>
        <span className="hidden font-mono text-[10px] text-zinc-500 sm:inline">
          − / + · Enter · P pass
        </span>
      </div>

      {/* Shared-device Open Bidding player picker */}
      {isOpen && myPlayerId === null && eligibleLocalPlayers.length > 0 && (
        <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto pb-1">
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
                    ? "border-rose-800 bg-rose-800 text-white shadow-xs"
                    : "border-zinc-400/50 bg-[#E1E5EC] text-zinc-800 hover:border-rose-400/70 hover:bg-rose-100/45"
                }`}
              >
                <span className="max-w-[96px] truncate">{p.name}</span>
                <span
                  className={`font-mono text-[10px] ${
                    selected ? "text-rose-100" : "text-zinc-600"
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
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Remaining budget ({maxBudget} pts) cannot cover {minNext} pts — you must pass.
          </span>
        </div>
      )}

      {displayError && (
        <div
          role="alert"
          className="mb-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{displayError}</span>
        </div>
      )}

      {/* Minus / Current Bid Value / Plus stepper */}
      <div className="flex items-center justify-center gap-2.5 sm:gap-3">
        <button
          type="button"
          disabled={!canDecrement}
          onClick={() => stepBid(-1)}
          aria-label="Decrease bid"
          className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-zinc-400/50 bg-[#E1E5EC] text-zinc-900 transition hover:border-rose-400/70 hover:bg-rose-100/45 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 sm:h-14 sm:w-14"
        >
          <Minus className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 max-w-[180px] flex-1 flex-col items-center rounded-2xl border border-zinc-400/50 bg-[#E1E5EC] px-3 py-1">
          <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-zinc-600">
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
            className="w-full bg-transparent text-center font-mono text-2xl font-extrabold tabular-nums text-zinc-900 focus:outline-none disabled:opacity-45"
          />
        </div>

        <button
          type="button"
          disabled={!canIncrement}
          onClick={() => stepBid(1)}
          aria-label="Increase bid"
          className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-zinc-400/50 bg-[#E1E5EC] text-zinc-900 transition hover:border-rose-400/70 hover:bg-rose-100/45 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 sm:h-14 sm:w-14"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>

      {/* Bid & Pass buttons */}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button
          type="submit"
          disabled={!isMyTurn || busy || mustPass || !bidValue.trim()}
          className={`inline-flex h-12 items-center justify-center rounded-2xl px-4 text-sm font-bold shadow-xs transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:h-13 ${primaryBtnClass}`}
        >
          {isLeading
            ? "Leading"
            : mustPass
              ? "Bid Unavailable"
              : `Bid ${Number.isFinite(parsedCurrent) ? parsedCurrent : minNext} pts`}
        </button>

        <button
          type="button"
          disabled={!isMyTurn || busy}
          onClick={() => {
            setLocalError(null);
            onPass(activePlayerId ?? undefined);
          }}
          className={`inline-flex h-12 items-center justify-center gap-2 rounded-2xl border px-4 text-sm font-bold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:h-13 ${
            mustPass
              ? "border-rose-600 bg-rose-600 text-white hover:bg-rose-700"
              : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
          }`}
        >
          <Hand className="h-4 w-4" />
          <span>Pass</span>
        </button>
      </div>
    </form>
  );
}
