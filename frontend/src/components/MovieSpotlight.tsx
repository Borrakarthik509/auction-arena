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
  const isOpen = Boolean(state.open_bidding);
  const isTwoPlayer = state.player_order ? state.player_order.length === 2 : true;
  const isSoloOffer = Boolean(state.solo_offer_active) && isTwoPlayer;

  const isTransition = state.phase === "round_transition" && state.last_round_result;
  const lastResult = state.last_round_result;

  return (
    <section className="card-elevated overflow-hidden rounded-3xl">
      {/* Smoked charcoal & burgundy cinema marquee header */}
      <div className="cinema-stage-bg px-4 py-5 text-white sm:px-7 sm:py-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#ECEFF4]/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-200 backdrop-blur-sm sm:text-[11px]">
            <Gavel className="h-3 w-3 text-amber-300" />
            Movie {state.round_number} of {state.total_rounds}
          </span>

          <div className="flex items-center gap-2">
            {isSoloOffer && state.phase === "bidding" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-200 ring-1 ring-emerald-300/35">
                Take or Pass
              </span>
            )}
            {isOpen && !isSoloOffer && state.phase === "bidding" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200 ring-1 ring-amber-300/40">
                <Zap className="h-3 w-3" />
                Open Bid
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/25 px-2.5 py-1 font-mono text-[10px] font-medium text-white/75">
              <Lock className="h-3 w-3" />
              Sealed
            </span>
          </div>
        </div>

        <div className="mt-5 text-center sm:mt-6">
          {movie ? (
            <>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300 sm:text-xs">
                {movie.hero_names.join(" · ")}
              </p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
                {movie.title}
              </h2>
              {movie.release_year !== null && (
                <p className="mt-1 font-mono text-xs font-medium text-white/60 sm:text-sm">
                  {movie.release_year}
                </p>
              )}
            </>
          ) : (
            <h2 className="text-xl font-bold text-white/70">Preparing next movie…</h2>
          )}
        </div>
      </div>

      {/* Crisp white bid & timer body */}
      <div className="bg-[#ECEFF4] p-4 sm:p-6">
        {isTransition && lastResult ? (
          <div className="animate-pop-in flex flex-col items-center justify-center rounded-2xl border border-emerald-300/70 bg-emerald-100/60 px-5 py-6 text-center">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-emerald-800">
              {allocationReasonLabel(lastResult.allocation_reason)}
            </p>
            <p className="mt-1.5 text-xl font-extrabold text-zinc-900">
              Sold to {lastResult.winner_name}
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-emerald-900">
              {lastResult.is_free ? "FREE" : formatPts(lastResult.final_price)}
            </p>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-4 sm:px-2">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-600 sm:text-[11px]">
                {isSoloOffer ? "Solo Offer Price" : "Highest Bid"}
              </p>
              <div
                key={`${state.round_number}-${state.current_bid}`}
                className="animate-pulse-bid mt-0.5 flex items-baseline gap-1.5"
              >
                <span className="font-mono text-4xl font-extrabold tracking-tight text-zinc-900 tabular-nums sm:text-5xl">
                  {state.current_bid}
                </span>
                <span className="text-xs font-semibold text-zinc-500 sm:text-sm">
                  {state.current_bid === 1 ? "pt" : "pts"}
                </span>
              </div>
              <p className="mt-1.5 truncate text-xs text-zinc-600 sm:text-sm">
                {isSoloOffer ? (
                  <>
                    Offer for:{" "}
                    <span className="font-bold text-emerald-800">
                      {turnPlayer ? turnPlayer.name : "—"}
                    </span>
                  </>
                ) : (
                  <>
                    Leading:{" "}
                    <span className="font-bold text-rose-800">
                      {leadingPlayer ? leadingPlayer.name : "—"}
                    </span>
                  </>
                )}
              </p>
            </div>

            <CountdownRing
              remainingSeconds={remainingSeconds}
              totalSeconds={state.turn_duration_seconds}
              active={state.phase === "bidding"}
            />
          </div>
        )}

        {/* Turn / Open Bidding status strip */}
        {state.phase === "bidding" && (
          <div
            className={`mt-4 flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-center text-xs font-semibold sm:text-sm ${
              isOpen
                ? "border-rose-300/70 bg-rose-100/50 text-rose-950"
                : turnPlayer?.player_id === "player_1"
                  ? "border-emerald-300/70 bg-emerald-100/60 text-emerald-900"
                  : "border-rose-300/70 bg-rose-100/50 text-rose-900"
            }`}
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                isOpen
                  ? "bg-rose-800"
                  : turnPlayer?.player_id === "player_1"
                    ? "bg-emerald-700"
                    : "bg-rose-800"
              }`}
            />
            <span className="truncate">
              {isSoloOffer && turnPlayer
                ? `Only ${turnPlayer.name} has points — TAKE (1 pt) or PASS (give FREE)`
                : isOpen
                  ? `Anyone can bid ≥ ${state.min_next_bid} pts — final in ${Math.ceil(Math.max(0, remainingSeconds))}s`
                  : turnPlayer
                    ? `${turnPlayer.name}’s turn (min ${state.min_next_bid} pts)`
                    : "Waiting for next bid…"}
            </span>
          </div>
        )}

        {state.phase === "bidding" && state.last_round_result && (
          <p className="mt-2.5 truncate text-center font-mono text-[11px] text-zinc-500">
            Prev: {state.last_round_result.movie.title} →{" "}
            <span className="font-semibold text-zinc-600">
              {state.last_round_result.winner_name}
            </span>{" "}
            ({state.last_round_result.is_free ? "FREE" : formatPts(state.last_round_result.final_price)})
          </p>
        )}
      </div>
    </section>
  );
}
