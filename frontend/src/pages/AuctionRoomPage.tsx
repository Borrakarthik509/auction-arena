import { useEffect, useRef, useState } from "react";
import { ChevronDown, Film, WifiOff } from "lucide-react";
import { BiddingControls } from "../components/BiddingControls";
import { MovieSpotlight } from "../components/MovieSpotlight";
import { PlayerPanel } from "../components/PlayerPanel";
import type { AuctionPublicState, PlayerSlot } from "../types/game";

interface AuctionRoomPageProps {
  state: AuctionPublicState;
  myPlayerId: PlayerSlot | null;
  serverClockOffsetMs: number;
  busy: boolean;
  errorMessage: string | null;
  onBid: (amount: number, actingPlayerId?: PlayerSlot) => void;
  onTake?: (actingPlayerId?: PlayerSlot) => void;
  onPass: (actingPlayerId?: PlayerSlot) => void;
  onLocalTimeout?: (roundNumber: number, turnSeq: number) => void;
}

export function AuctionRoomPage({
  state,
  myPlayerId,
  serverClockOffsetMs,
  busy,
  errorMessage,
  onBid,
  onTake,
  onPass,
  onLocalTimeout,
}: AuctionRoomPageProps) {
  const [remainingSeconds, setRemainingSeconds] = useState(state.turn_duration_seconds);
  const [expandedPlayers, setExpandedPlayers] = useState<Record<PlayerSlot, boolean>>({});
  const [mobileSelectedPlayer, setMobileSelectedPlayer] = useState<PlayerSlot | null>(null);
  const timeoutFiredKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (state.phase !== "bidding" || !state.turn_deadline_epoch_ms) {
      setRemainingSeconds(0);
      return;
    }

    const turnKey = `${state.game_id}-${state.round_number}-${state.turn_seq}`;
    const tick = () => {
      const estimatedServerNow = Date.now() + serverClockOffsetMs;
      const diffSec = Math.max(
        0,
        (state.turn_deadline_epoch_ms! - estimatedServerNow) / 1000,
      );
      setRemainingSeconds(diffSec);

      if (
        diffSec <= 0 &&
        onLocalTimeout &&
        state.mode === "local" &&
        timeoutFiredKeyRef.current !== turnKey
      ) {
        timeoutFiredKeyRef.current = turnKey;
        onLocalTimeout(state.round_number, state.turn_seq);
      }
    };

    tick();
    const id = window.setInterval(tick, 60);
    return () => window.clearInterval(id);
  }, [
    state.game_id,
    state.phase,
    state.round_number,
    state.turn_seq,
    state.turn_deadline_epoch_ms,
    state.mode,
    serverClockOffsetMs,
    onLocalTimeout,
  ]);

  const togglePlayerDropdown = (slot: PlayerSlot) => {
    setExpandedPlayers((prev) => ({ ...prev, [slot]: !prev[slot] }));
    setMobileSelectedPlayer((prev) => (prev === slot ? null : slot));
  };

  const order = state.player_order ?? Object.keys(state.players);
  const isTwoPlayer = order.length === 2;
  const isOpen = Boolean(state.open_bidding);

  if (isTwoPlayer) {
    const p1 = state.players[order[0]];
    const p2 = state.players[order[1]];

    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-6xl flex-col px-3 pt-3 sm:px-6 sm:py-6">
        {/* Mobile compact player strip */}
        <div className="mb-3 grid grid-cols-2 gap-2 lg:hidden">
          <PlayerPanel
            player={p1}
            isTurn={state.phase === "bidding" && state.current_turn_player_id === p1.player_id}
            isLeading={state.phase === "bidding" && state.leading_player_id === p1.player_id}
            isMe={myPlayerId === p1.player_id}
            maxMovies={state.movies_per_player}
            compact
          />
          <PlayerPanel
            player={p2}
            isTurn={state.phase === "bidding" && state.current_turn_player_id === p2.player_id}
            isLeading={state.phase === "bidding" && state.leading_player_id === p2.player_id}
            isMe={myPlayerId === p2.player_id}
            maxMovies={state.movies_per_player}
            compact
          />
        </div>

        {/* Classic 3-column desktop layout for 2 players */}
        <div className="grid flex-1 gap-4 lg:grid-cols-[270px_minmax(0,1fr)_270px] lg:items-start">
          <div className="hidden lg:block">
            <PlayerPanel
              player={p1}
              isTurn={state.phase === "bidding" && state.current_turn_player_id === p1.player_id}
              isLeading={state.phase === "bidding" && state.leading_player_id === p1.player_id}
              isMe={myPlayerId === p1.player_id}
              maxMovies={state.movies_per_player}
            />
          </div>

          <div className="flex flex-1 flex-col justify-between gap-4">
            <MovieSpotlight state={state} remainingSeconds={remainingSeconds} />
            <div className="grid gap-2.5 sm:grid-cols-2 lg:hidden">
              {[p1, p2].map((player) => (
                <div key={player.player_id} className="card-elevated rounded-2xl p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="truncate text-xs font-bold text-zinc-900">
                      {player.name}’s Lineup
                    </p>
                    <span className="font-mono text-[10px] text-zinc-600">
                      {player.movies_count}/{state.movies_per_player}
                    </span>
                  </div>
                  {player.movies.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-zinc-500">No movies yet.</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1">
                      {player.movies.map((m) => (
                        <li
                          key={m.canonical_id}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="truncate font-medium text-zinc-800">{m.title}</span>
                          <span className="shrink-0 font-mono font-semibold text-rose-800">
                            {m.is_free ? "FREE" : `${m.acquisition_price} pt`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
            <div className="-mx-3 mt-auto sm:mx-0 lg:mt-0">
              <BiddingControls
                state={state}
                myPlayerId={myPlayerId}
                busy={busy}
                errorMessage={errorMessage}
                onBid={onBid}
                onTake={onTake}
                onPass={onPass}
              />
            </div>
          </div>

          <div className="hidden lg:block">
            <PlayerPanel
              player={p2}
              isTurn={state.phase === "bidding" && state.current_turn_player_id === p2.player_id}
              isLeading={state.phase === "bidding" && state.leading_player_id === p2.player_id}
              isMe={myPlayerId === p2.player_id}
              maxMovies={state.movies_per_player}
            />
          </div>
        </div>
      </main>
    );
  }

  const mobilePlayerObj = mobileSelectedPlayer ? state.players[mobileSelectedPlayer] : null;

  // 3–20 player Open Bidding layout with expandable movie dropdowns on left sidebar
  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-6xl flex-col px-3 pt-3 sm:px-6 sm:py-6">
      <div className="grid flex-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
        <aside className="card-elevated rounded-2xl p-3.5 sm:rounded-3xl sm:p-4">
          <div className="flex items-center justify-between pb-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-600">
              Players ({order.length})
            </h3>
            <span className="font-mono text-[10px] font-semibold text-rose-800">
              Tap name for movies
            </span>
          </div>

          {/* Mobile: horizontal scrollable player chips + dropdown below */}
          <div className="lg:hidden">
            <ul className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {order.map((slot) => {
                const p = state.players[slot];
                if (!p) return null;
                const isLeading = state.phase === "bidding" && state.leading_player_id === slot;
                const isSelected = mobileSelectedPlayer === slot;
                return (
                  <li key={slot} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => togglePlayerDropdown(slot)}
                      aria-expanded={isSelected}
                      className={`min-w-[140px] rounded-2xl border px-3 py-2 text-left transition active:scale-[0.98] ${
                        isSelected
                          ? "border-rose-800 bg-rose-100/50 ring-1 ring-rose-700/20"
                          : isLeading
                            ? "border-amber-300 bg-amber-50/70"
                            : "border-zinc-400/50 bg-[#ECEFF4]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-bold text-zinc-900">
                          {p.name}
                          {myPlayerId === slot ? " ★" : ""}
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform ${
                            isSelected ? "rotate-180 text-rose-800" : ""
                          }`}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[10px]">
                        <span className="font-bold text-rose-800">{p.budget} pts</span>
                        <span className="text-zinc-600">
                          {p.movies_count}/{state.movies_per_player}
                          {p.is_frozen ? " · Frozen" : ""}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            {mobilePlayerObj && (
              <div className="animate-fade-up mt-2.5 rounded-2xl border border-rose-300/70 bg-rose-100/50 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-zinc-900">
                    {mobilePlayerObj.name}’s Movies ({mobilePlayerObj.movies_count}/{state.movies_per_player})
                  </p>
                  <button
                    type="button"
                    onClick={() => setMobileSelectedPlayer(null)}
                    className="font-mono text-[10px] font-semibold text-rose-800"
                  >
                    Close
                  </button>
                </div>
                {mobilePlayerObj.movies.length === 0 ? (
                  <p className="mt-1.5 text-[11px] text-zinc-600">No movies acquired yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {mobilePlayerObj.movies.map((m) => (
                      <li
                        key={m.canonical_id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#ECEFF4] px-2.5 py-1.5 text-xs shadow-2xs"
                      >
                        <span className="truncate font-semibold text-zinc-800">{m.title}</span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            m.is_free
                              ? "bg-emerald-100/60 text-emerald-800"
                              : "bg-rose-100/50 text-rose-800"
                          }`}
                        >
                          {m.is_free ? "FREE" : `${m.acquisition_price} pt`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Desktop: vertical accordion sidebar — click player name to reveal their movies */}
          <ul className="hidden max-h-[580px] space-y-2 overflow-y-auto pr-1 lg:block">
            {order.map((slot) => {
              const p = state.players[slot];
              if (!p) return null;
              const isTurn =
                !isOpen && state.phase === "bidding" && state.current_turn_player_id === slot;
              const isLeading = state.phase === "bidding" && state.leading_player_id === slot;
              const isMe = myPlayerId === slot;
              const isExpanded = Boolean(expandedPlayers[slot]);

              return (
                <li
                  key={slot}
                  className={`overflow-hidden rounded-2xl border transition ${
                    isLeading
                      ? "border-amber-300 bg-amber-50/50 ring-1 ring-amber-200/70"
                      : isTurn
                        ? "border-rose-600 bg-rose-100/45 ring-1 ring-rose-300/70"
                        : isExpanded
                          ? "border-rose-400/70 bg-[#ECEFF4] shadow-2xs"
                          : p.is_frozen || p.passed_this_round || p.is_full
                            ? "border-zinc-400/50 bg-[#DDE1E8]/80 opacity-80"
                            : "border-zinc-400/50 bg-[#ECEFF4] hover:border-rose-300/70"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => togglePlayerDropdown(slot)}
                    aria-expanded={isExpanded}
                    className="w-full px-3 py-2.5 text-left transition hover:bg-[#DDE1E8]/70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {!p.connected && (
                          <WifiOff className="h-3 w-3 shrink-0 text-rose-600" />
                        )}
                        <span className="truncate text-sm font-bold text-zinc-900">
                          {p.name}
                          {isMe ? " ★" : ""}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono text-sm font-extrabold tabular-nums text-rose-800">
                          {p.budget}
                          <span className="ml-0.5 text-[10px] font-medium text-zinc-500">
                            pts
                          </span>
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-zinc-500 transition-transform duration-200 ${
                            isExpanded ? "rotate-180 text-rose-800" : ""
                          }`}
                        />
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        {Array.from({ length: state.movies_per_player }).map((_, idx) => (
                          <span
                            key={idx}
                            className={`h-1.5 w-3.5 rounded-full ${
                              idx < p.movies_count ? "bg-emerald-700" : "bg-[#C8CFD9]"
                            }`}
                          />
                        ))}
                        <span className="ml-1 font-mono text-[10px] text-zinc-600">
                          {p.movies_count}/{state.movies_per_player}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        {isLeading && (
                          <span className="rounded bg-amber-200/80 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-950">
                            Lead
                          </span>
                        )}
                        {isTurn && (
                          <span className="rounded bg-rose-800 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-white">
                            Turn
                          </span>
                        )}
                        {!isTurn && !isLeading && p.is_full && (
                          <span className="rounded bg-[#C8CFD9] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-700">
                            Full
                          </span>
                        )}
                        {!isTurn && !isLeading && !p.is_full && p.is_frozen && (
                          <span className="rounded bg-zinc-300 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-700">
                            Frozen
                          </span>
                        )}
                        {!isTurn && !isLeading && !p.is_full && !p.is_frozen && p.passed_this_round && (
                          <span className="rounded bg-rose-50 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-rose-700">
                            Out
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-zinc-300/60 bg-[#DDE1E8]/70 px-3 py-2.5">
                      {p.movies.length === 0 ? (
                        <p className="flex items-center gap-1.5 text-xs text-zinc-500">
                          <Film className="h-3.5 w-3.5" />
                          No movies acquired yet.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {p.movies.map((m) => (
                            <li
                              key={m.canonical_id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-zinc-400/40 bg-[#ECEFF4] px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-zinc-900">
                                  {m.title}
                                </p>
                                <p className="font-mono text-[10px] text-zinc-500">
                                  Round {m.round_number} · Sealed
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                  m.is_free
                                    ? "bg-emerald-100/60 text-emerald-800"
                                    : "bg-rose-100/50 text-rose-800"
                                }`}
                              >
                                {m.is_free ? "FREE" : `${m.acquisition_price} pt`}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Stage + sticky mobile controls */}
        <div className="flex flex-1 flex-col justify-between gap-4">
          <MovieSpotlight state={state} remainingSeconds={remainingSeconds} />
          <div className="-mx-3 mt-auto sm:mx-0 lg:mt-0">
            <BiddingControls
              state={state}
              myPlayerId={myPlayerId}
              busy={busy}
              errorMessage={errorMessage}
              onBid={onBid}
              onTake={onTake}
              onPass={onPass}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
