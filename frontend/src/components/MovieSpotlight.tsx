import { Gavel, Lock, Zap } from "lucide-react";
import { allocationReasonLabel, formatPts } from "../lib/format";
import type { AuctionPublicState } from "../types/game";
import { CountdownRing } from "./CountdownRing";

interface MovieSpotlightProps {
  state: AuctionPublicState;
  remainingSeconds: number;
}

export function MovieSpotlight({ state, remainingSeconds }: MovieSpotlightProps) {
  const movie = state.current_movie;
  const leadingPlayer = state.leading_player_id
    ? state.players[state.leading_player_id]
    : null;
  const turnPlayer = state.current_turn_player_id
    ? state.players[state.current_turn_player_id]
    : null;
  const isOpenAuction = state.auction_mode === "open_auction";
  const isOpen = Boolean(state.open_bidding) || isOpenAuction;
  const isTwoPlayer = state.player_order ? state.player_order.length === 2 : true;
  const isSoloOffer = !isOpenAuction && Boolean(state.solo_offer_active) && isTwoPlayer;
  const hasBidYet = !isOpenAuction || state.leading_player_id !== null;

  const isTransition = state.phase === "round_transition" && state.last_round_result;
  const lastResult = state.last_round_result;

  const statusBadge = isSoloOffer
    ? "Take or Pass"
    : isOpenAuction
      ? "Open Auction"
      : isOpen
        ? "Open Bidding"
        : "Sequential";

  return (
    <section className="cinema-stage-bg overflow-hidden rounded-2xl sm:rounded-3xl">
      {/* Movie spotlight focal header */}
      <div className="px-4 py-5 sm:px-7 sm:py-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C9A24B]/30 bg-[#C9A24B]/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#DFC072] sm:text-[11px]">
            <Gavel className="h-3 w-3" />
            {isOpenAuction
              ? `Round ${state.round_number}`
              : `Movie ${state.round_number} of ${state.total_rounds}`}
          </span>

          <div className="flex items-center gap-2">
            {state.phase === "bidding" && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                  isSoloOffer
                    ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-300"
                    : "border-[#2F2F3B] bg-[#1C1C24] text-[#B4B2AC]"
                }`}
              >
                {isOpen && !isSoloOffer && <Zap className="h-3 w-3 text-[#C9A24B]" />}
                {statusBadge}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full border border-[#2A2A34] bg-[#111115]/80 px-2.5 py-1 font-mono text-[10px] font-medium text-[#7F7E79]">
              <Lock className="h-3 w-3" />
              Sealed
            </span>
          </div>
        </div>

        <div
          key={movie?.canonical_id ?? "preparing"}
          className="animate-stage-enter mt-6 text-center sm:mt-8"
        >
          {movie ? (
            <>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C9A24B] sm:text-xs">
                {movie.hero_names.join(" · ")}
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#F4F3EF] sm:text-4xl">
                {movie.title}
              </h2>
              {movie.release_year !== null && (
                <p className="mt-1.5 font-mono text-xs font-medium text-[#7F7E79] sm:text-sm">
                  {movie.release_year}
                </p>
              )}
            </>
          ) : (
            <h2 className="text-xl font-semibold text-[#7F7E79]">Preparing next movie…</h2>
          )}
        </div>
      </div>

      {/* Bid & countdown strip */}
      <div className="border-t border-[#24242E] bg-[#15151B] p-4 sm:p-6">
        {isTransition && lastResult ? (
          lastResult.is_unsold ? (
            <div className="animate-pop-in flex flex-col items-center justify-center rounded-xl border border-[#353542] bg-[#1B1B22] px-5 py-6 text-center">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9C9A94]">
                {allocationReasonLabel(lastResult.allocation_reason)}
              </p>
              <p className="mt-1.5 text-xl font-bold tracking-wide text-[#F4F3EF]">
                UNSOLD
              </p>
              <p className="mt-1 font-mono text-xs text-[#7F7E79]">
                0 pts deducted · advancing to next round
              </p>
            </div>
          ) : (
            <div className="animate-pop-in flex flex-col items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-5 py-6 text-center">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-300">
                {allocationReasonLabel(lastResult.allocation_reason)}
              </p>
              <p className="mt-1.5 text-xl font-bold text-[#F4F3EF]">
                Sold to {lastResult.winner_name}
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-emerald-300">
                {lastResult.is_free ? "FREE" : formatPts(lastResult.final_price)}
              </p>
            </div>
          )
        ) : (
          <div className="flex items-center justify-between gap-4 sm:px-1">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#7F7E79] sm:text-[11px]">
                {isSoloOffer
                  ? "Solo Offer Price"
                  : hasBidYet
                    ? "Current Highest Bid"
                    : "Current Bid"}
              </p>
              <div
                key={`${state.round_number}-${state.current_bid}`}
                className="animate-pulse-bid mt-1 flex items-baseline gap-1.5"
              >
                {hasBidYet ? (
                  <>
                    <span className="font-mono text-4xl font-bold tracking-tight text-[#DFC072] tabular-nums sm:text-5xl">
                      {state.current_bid}
                    </span>
                    <span className="text-xs font-medium text-[#9C9A94] sm:text-sm">
                      {state.current_bid === 1 ? "pt" : "pts"}
                    </span>
                  </>
                ) : (
                  <span className="font-mono text-2xl font-bold tracking-tight text-[#9C9A94] sm:text-3xl">
                    No bids yet
                  </span>
                )}
              </div>
              <p className="mt-1.5 truncate text-xs text-[#9C9A94] sm:text-sm">
                {isSoloOffer ? (
                  <>
                    Offer for{" "}
                    <span className="font-semibold text-emerald-400">
                      {turnPlayer ? turnPlayer.name : "—"}
                    </span>
                  </>
                ) : hasBidYet ? (
                  <>
                    Leading:{" "}
                    <span className="font-semibold text-[#F4F3EF]">
                      {leadingPlayer ? leadingPlayer.name : "—"}
                    </span>
                  </>
                ) : (
                  <>
                    Minimum opening bid:{" "}
                    <span className="font-semibold text-[#DFC072]">
                      {state.min_next_bid} pt
                    </span>
                  </>
                )}
              </p>
            </div>

            <CountdownRing
              remainingSeconds={remainingSeconds}
              totalSeconds={state.turn_duration_seconds}
              active={state.phase === "bidding" && !state.is_paused}
            />
          </div>
        )}

        {/* Auction status strip */}
        {state.phase === "bidding" && (
          <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-[#26262F] bg-[#111115] px-3.5 py-2.5 text-center text-xs font-medium text-[#B4B2AC] sm:text-sm">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                !state.is_paused ? "animate-status-pulse " : ""
              }${
                isOpenAuction && !hasBidYet
                  ? "bg-[#C9A24B]"
                  : state.is_paused
                    ? "bg-[#7F7E79]"
                    : "bg-emerald-400"
              }`}
            />
            <span className="truncate">
              {state.is_paused
                ? `Paused${state.paused_by_name ? ` by ${state.paused_by_name}` : ""} · ${Math.ceil(Math.max(0, remainingSeconds))}s remaining`
                : isSoloOffer && turnPlayer
                  ? `Only ${turnPlayer.name} has points — TAKE (1 pt) or PASS (give FREE)`
                  : isOpenAuction && !hasBidYet
                    ? `Waiting for first bid — any eligible player can bid ≥ ${state.min_next_bid} pt`
                    : isOpen
                      ? `Open bidding · min ${state.min_next_bid} pts · ${Math.ceil(Math.max(0, remainingSeconds))}s left`
                      : turnPlayer
                        ? `${turnPlayer.name}’s turn · min ${state.min_next_bid} pts`
                        : "Waiting for next bid…"}
            </span>
          </div>
        )}

        {state.phase === "bidding" && state.last_round_result && (
          <p className="mt-2.5 truncate text-center font-mono text-[11px] text-[#7F7E79]">
            Prev: {state.last_round_result.movie.title} →{" "}
            {state.last_round_result.is_unsold ? (
              <span className="font-semibold text-[#B4B2AC]">UNSOLD</span>
            ) : (
              <>
                <span className="font-semibold text-[#D6D4CE]">
                  {state.last_round_result.winner_name}
                </span>{" "}
                ({state.last_round_result.is_free ? "FREE" : formatPts(state.last_round_result.final_price)})
              </>
            )}
          </p>
        )}
      </div>
    </section>
  );
}
