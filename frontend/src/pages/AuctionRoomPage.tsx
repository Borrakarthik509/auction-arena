import { useEffect, useRef, useState } from "react";
import { ChevronDown, Film, Pause, Play, WifiOff } from "lucide-react";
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
  canPause?: boolean;
  onTogglePause?: () => void;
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
  canPause = false,
  onTogglePause,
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
    if (state.phase === "bidding" && state.is_paused) {
      setRemainingSeconds(Math.max(0, (state.paused_remaining_ms ?? 0) / 1000));
      return;
    }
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
    state.is_paused,
    state.paused_remaining_ms,
    state.mode,
    serverClockOffsetMs,
    onLocalTimeout,
  ]);

  const pauseBar =
    state.phase === "bidding" && (state.is_paused || (canPause && onTogglePause)) ? (
      <div
        className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2 text-xs ${
          state.is_paused
            ? "border-[#C9A24B]/45 bg-[#C9A24B]/12 text-[#DFC072]"
            : "border-[#26262F] bg-[#15151B] text-[#9C9A94]"
        }`}
      >
        <div className="flex items-center gap-2 font-medium">
          {state.is_paused ? (
            <>
              <Pause className="h-3.5 w-3.5 text-[#C9A24B]" />
              <span>
                Auction Paused{state.paused_by_name ? ` by ${state.paused_by_name}` : ""} ·{" "}
                {Math.ceil(Math.max(0, remainingSeconds))}s left
              </span>
            </>
          ) : (
            <span>Host Controls</span>
          )}
        </div>
        {canPause && onTogglePause && (
          <button
            type="button"
            disabled={busy}
            onClick={onTogglePause}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition active:scale-95 disabled:opacity-40 ${
              state.is_paused
                ? "bg-emerald-600 text-white hover:bg-emerald-500"
                : "border border-[#2E2E3A] bg-[#1D1D25] text-[#F4F3EF] hover:border-[#C9A24B]/50"
            }`}
          >
            {state.is_paused ? (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </>
            )}
          </button>
        )}
      </div>
    ) : null;

  const togglePlayerDropdown = (slot: PlayerSlot) => {
    setExpandedPlayers((prev) => ({ ...prev, [slot]: !prev[slot] }));
    setMobileSelectedPlayer((prev) => (prev === slot ? null : slot));
  };

  const order = state.player_order ?? Object.keys(state.players);
  const isOpenAuction = state.auction_mode === "open_auction";
  const isTwoPlayerClassic = !isOpenAuction && order.length === 2;
  const isOpen = isOpenAuction || Boolean(state.open_bidding);
  const unsoldMovies = state.unsold_movies ?? [];

  if (isTwoPlayerClassic) {
    const p1 = state.players[order[0]];
    const p2 = state.players[order[1]];

    return (
      <main className="mx-auto flex w-full min-h-[calc(100dvh-3.5rem)] max-w-6xl flex-col px-3 pt-3 sm:px-6 sm:py-6">
        {pauseBar}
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
                <div key={player.player_id} className="card-elevated rounded-xl p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="truncate text-xs font-semibold text-[#F4F3EF]">
                      {player.name}’s Collection
                    </p>
                    <span className="font-mono text-[10px] text-[#7F7E79]">
                      {player.movies_count}/{state.movies_per_player}
                    </span>
                  </div>
                  {player.movies.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-[#7F7E79]">No movies yet.</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1">
                      {player.movies.map((m) => (
                        <li
                          key={m.canonical_id}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="truncate font-medium text-[#D6D4CE]">{m.title}</span>
                          <span
                            className={`shrink-0 font-mono font-semibold ${
                              m.is_free ? "text-emerald-400" : "text-[#DFC072]"
                            }`}
                          >
                            {m.is_free ? "FREE" : `${m.acquisition_price} pt`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
            <div className="sticky bottom-0 z-20 -mx-3 mt-auto sm:mx-0 lg:static lg:mt-0">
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

  // 3–20 player Classic Multiplayer & all Open Auction matches
  return (
    <main className="mx-auto flex w-full min-h-[calc(100dvh-3.5rem)] max-w-6xl flex-col px-3 pt-3 sm:px-6 sm:py-6">
      {pauseBar}
      <div className="grid flex-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
        <aside className="card-elevated rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center justify-between pb-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7F7E79]">
              Players ({order.length})
            </h3>
            <span className="font-mono text-[10px] font-medium text-[#C9A24B]">
              Tap for collection
            </span>
          </div>

          {/* Mobile horizontal chip strip */}
          <div className="lg:hidden">
            <ul className="no-scrollbar flex snap-x snap-mandatory touch-pan-x gap-2 overflow-x-auto pb-1">
              {order.map((slot) => {
                const p = state.players[slot];
                if (!p) return null;
                const isLeading = state.phase === "bidding" && state.leading_player_id === slot;
                const isSelected = mobileSelectedPlayer === slot;
                return (
                  <li key={slot} className="shrink-0 snap-start">
                    <button
                      type="button"
                      onClick={() => togglePlayerDropdown(slot)}
                      aria-expanded={isSelected}
                      className={`min-w-[148px] rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.97] ${
                        isSelected
                          ? "border-[#C9A24B]/70 bg-[#C9A24B]/12"
                          : isLeading
                            ? "border-[#C9A24B]/55 bg-[#1B1810]"
                            : "border-[#26262F] bg-[#111115]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-semibold text-[#F4F3EF]">
                          {p.name}
                          {myPlayerId === slot ? " ★" : ""}
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 text-[#7F7E79] transition-transform ${
                            isSelected ? "rotate-180 text-[#C9A24B]" : ""
                          }`}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[10px]">
                        <span className="font-semibold text-[#DFC072]">{p.budget} pts</span>
                        <span className="text-[#9C9A94]">
                          {p.movies_count}/{state.movies_per_player}
                          {p.is_full
                            ? " · Full"
                            : p.is_eliminated
                              ? " · Out"
                              : p.is_frozen
                                ? " · Frozen"
                                : ""}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            {mobilePlayerObj && (
              <div className="animate-slide-down mt-2.5 rounded-xl border border-[#C9A24B]/30 bg-[#111115] p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#F4F3EF]">
                    {mobilePlayerObj.name} ({mobilePlayerObj.movies_count}/{state.movies_per_player})
                  </p>
                  <button
                    type="button"
                    onClick={() => setMobileSelectedPlayer(null)}
                    className="font-mono text-[10px] font-medium text-[#C9A24B]"
                  >
                    Close
                  </button>
                </div>
                {mobilePlayerObj.movies.length === 0 ? (
                  <p className="mt-1.5 text-[11px] text-[#7F7E79]">No movies acquired yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {mobilePlayerObj.movies.map((m) => (
                      <li
                        key={m.canonical_id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#26262F] bg-[#18181E] px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate font-medium text-[#E5E3DD]">{m.title}</span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            m.is_free
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-[#C9A24B]/15 text-[#DFC072]"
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

          {/* Desktop vertical accordion */}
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
                  className={`overflow-hidden rounded-xl border transition ${
                    isLeading
                      ? "border-[#C9A24B]/60 bg-[#1B1810]"
                      : isTurn
                        ? "border-emerald-500/50 bg-emerald-500/[0.06]"
                        : isExpanded
                          ? "border-[#383847] bg-[#191920]"
                          : p.is_eliminated || p.is_frozen || p.passed_this_round || p.is_full
                            ? "border-[#22222A] bg-[#111115] opacity-75"
                            : "border-[#26262F] bg-[#111115] hover:border-[#353542]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => togglePlayerDropdown(slot)}
                    aria-expanded={isExpanded}
                    className="w-full px-3 py-2.5 text-left transition hover:bg-white/[0.02]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {!p.connected && (
                          <WifiOff className="h-3 w-3 shrink-0 text-rose-400" />
                        )}
                        <span className="truncate text-sm font-semibold text-[#F4F3EF]">
                          {p.name}
                          {isMe ? " ★" : ""}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono text-sm font-bold tabular-nums text-[#DFC072]">
                          {p.budget}
                          <span className="ml-0.5 text-[10px] font-medium text-[#7F7E79]">
                            pts
                          </span>
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-[#7F7E79] transition-transform duration-200 ${
                            isExpanded ? "rotate-180 text-[#C9A24B]" : ""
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
                              idx < p.movies_count ? "bg-emerald-500" : "bg-[#26262F]"
                            }`}
                          />
                        ))}
                        <span className="ml-1 font-mono text-[10px] text-[#9C9A94]">
                          {p.movies_count}/{state.movies_per_player}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        {isLeading && (
                          <span className="rounded bg-[#C9A24B]/20 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#DFC072]">
                            Leading
                          </span>
                        )}
                        {!isLeading && p.is_full && (
                          <span className="rounded bg-emerald-500/18 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-300">
                            Complete
                          </span>
                        )}
                        {!isLeading && !p.is_full && p.is_eliminated && (
                          <span className="rounded bg-rose-500/18 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-rose-300">
                            Eliminated
                          </span>
                        )}
                        {!isLeading && !p.is_full && !p.is_eliminated && p.is_frozen && (
                          <span className="rounded bg-slate-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-slate-300">
                            Frozen
                          </span>
                        )}
                        {!isLeading && !p.is_full && !p.is_eliminated && !p.is_frozen && p.passed_this_round && (
                          <span className="rounded bg-[#252530] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-[#9C9A94]">
                            Passed
                          </span>
                        )}
                        {!isLeading && !p.is_full && !p.is_eliminated && !p.is_frozen && !p.passed_this_round && (
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase text-emerald-400">
                            Eligible
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="animate-slide-down border-t border-[#22222A] bg-[#14141A] px-3 py-2.5">
                      {p.movies.length === 0 ? (
                        <p className="flex items-center gap-1.5 text-xs text-[#7F7E79]">
                          <Film className="h-3.5 w-3.5" />
                          No movies acquired yet.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {p.movies.map((m) => (
                            <li
                              key={m.canonical_id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-[#26262F] bg-[#1A1A22] px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-[#F4F3EF]">
                                  {m.title}
                                </p>
                                <p className="font-mono text-[10px] text-[#7F7E79]">
                                  R{m.round_number} · Sealed
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                  m.is_free
                                    ? "bg-emerald-500/15 text-emerald-300"
                                    : "bg-[#C9A24B]/15 text-[#DFC072]"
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
          {isOpenAuction && unsoldMovies.length > 0 && (
            <div className="card-elevated rounded-xl p-3.5">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9C9A94]">
                  Unsold Movies ({unsoldMovies.length})
                </p>
                <span className="font-mono text-[10px] text-[#7F7E79]">
                  0 pts deducted
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {unsoldMovies.map((item) => (
                  <span
                    key={`${item.round_number}-${item.movie.canonical_id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C2C36] bg-[#111115] px-2.5 py-1 text-[11px] font-medium text-[#D6D4CE]"
                  >
                    <span>{item.movie.title}</span>
                    <span className="font-mono text-[9px] font-semibold uppercase text-[#7F7E79]">
                      R{item.round_number} · Unsold
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="sticky bottom-0 z-20 -mx-3 mt-auto sm:mx-0 lg:static lg:mt-0">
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
