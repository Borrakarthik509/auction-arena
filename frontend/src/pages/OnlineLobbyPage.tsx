import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Copy,
  Crown,
  Gavel,
  Info,
  Layers,
  Loader2,
  LogIn,
  Play,
  Plus,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { HeroCard } from "../components/HeroCard";
import type {
  AuctionMode,
  AuctionPublicState,
  HeroInfo,
  HeroMode,
  PlayerSlot,
} from "../types/game";

interface OnlineLobbyPageProps {
  heroes: HeroInfo[];
  loading: boolean;
  error: string | null;
  roomState: AuctionPublicState | null;
  myPlayerId: PlayerSlot | null;
  onBack: () => void;
  onCreateRoom: (payload: {
    player_name: string;
    hero_mode: HeroMode;
    selected_hero_ids: string[];
    auction_mode: AuctionMode;
  }) => void;
  onJoinRoom: (roomCode: string, payload: { player_name: string }) => void;
  onToggleReady: (ready: boolean) => void;
  onUpdateConfig: (payload: {
    hero_mode?: HeroMode;
    selected_hero_ids?: string[];
    auction_mode?: AuctionMode;
  }) => void;
  onStartGame: () => void;
  onKickPlayer?: (playerId: PlayerSlot) => void;
  onLeaveRoom: () => void;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export function OnlineLobbyPage({
  heroes,
  loading,
  error,
  roomState,
  myPlayerId,
  onBack,
  onCreateRoom,
  onJoinRoom,
  onToggleReady,
  onUpdateConfig,
  onStartGame,
  onKickPlayer,
  onLeaveRoom,
}: OnlineLobbyPageProps) {
  const [tab, setTab] = useState<"create" | "join">("create");
  const [playerName, setPlayerName] = useState("");
  const [auctionMode, setAuctionMode] = useState<AuctionMode>("classic");
  const [heroMode, setHeroMode] = useState<HeroMode>("multi");
  const [singleHero, setSingleHero] = useState<string>(heroes[0]?.id ?? "prabhas");
  const [multiHeroes, setMultiHeroes] = useState<string[]>(heroes.map((h) => h.id));
  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleMulti = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  // Waiting room lobby view
  if (roomState && myPlayerId) {
    const order = roomState.player_order ?? Object.keys(roomState.players);
    const me = roomState.players[myPlayerId];
    const isHost = Boolean(me?.is_host || myPlayerId === "player_1");
    const maxPlayers = roomState.max_players ?? 20;
    const neededMovies = Math.max(2, order.length) * roomState.movies_per_player;
    const currentMode: HeroMode = roomState.hero_mode ?? "single";
    const currentAuctionMode: AuctionMode = roomState.auction_mode ?? "classic";
    const currentSelectedIds = roomState.selected_hero_ids ?? [];
    const poolSufficient =
      currentAuctionMode === "open_auction"
        ? roomState.pool_size >= 1
        : roomState.pool_size > neededMovies;
    const canHostStart = isHost && order.length >= 2 && poolSufficient;
    const readyCount = order.filter((s) => roomState.players[s]?.ready).length;

    const handleCopy = async () => {
      if (!roomState.room_code) return;
      try {
        await navigator.clipboard.writeText(roomState.room_code);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // Ignore clipboard denial
      }
    };

    const handleModeSwitch = (nextMode: HeroMode) => {
      if (nextMode === currentMode) return;
      if (nextMode === "single") {
        onUpdateConfig({
          hero_mode: "single",
          selected_hero_ids: [currentSelectedIds[0] ?? heroes[0]?.id ?? "prabhas"],
        });
      } else {
        const seed =
          currentSelectedIds.length >= 2
            ? currentSelectedIds
            : heroes.map((h) => h.id);
        onUpdateConfig({ hero_mode: "multi", selected_hero_ids: seed });
      }
    };

    const handleHeroToggle = (id: string) => {
      if (currentMode === "single") {
        onUpdateConfig({ hero_mode: "single", selected_hero_ids: [id] });
      } else {
        const next = toggleMulti(currentSelectedIds, id);
        if (next.length < 2) return;
        onUpdateConfig({ hero_mode: "multi", selected_hero_ids: next });
      }
    };

    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        <button
          type="button"
          onClick={onLeaveRoom}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#9C9A94] transition hover:text-[#F4F3EF]"
        >
          <ArrowLeft className="h-4 w-4" />
          Leave room
        </button>

        <div className="card-elevated mt-4 animate-fade-up rounded-2xl p-5 sm:p-8">
          {/* Top room header & prominent room code */}
          <div className="flex flex-col items-start justify-between gap-4 border-b border-[#24242E] pb-5 sm:flex-row sm:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#C9A24B]">
                  Multiplayer Lobby
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    currentAuctionMode === "open_auction"
                      ? "border-[#C9A24B]/40 bg-[#C9A24B]/12 text-[#DFC072]"
                      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  }`}
                >
                  {currentAuctionMode === "open_auction" ? "Open Auction" : "Classic Auction"}
                </span>
              </div>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-[#F4F3EF]">
                Invite players with this code
              </h2>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy room code"
              className="group inline-flex w-full items-center justify-between gap-4 rounded-xl border border-[#C9A24B]/35 bg-[#111115] px-4 py-3 transition hover:border-[#C9A24B]/70 sm:w-auto"
            >
              <span className="font-mono text-2xl font-bold tracking-[0.22em] text-[#DFC072]">
                {roomState.room_code}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#1D1D25] px-2 py-1 text-[11px] font-medium text-[#B4B2AC] group-hover:text-[#F4F3EF]">
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </span>
            </button>
          </div>

          {/* Room stats */}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#26262F] bg-[#111115] px-3 py-1 font-mono font-medium text-[#E5E3DD]">
              <Users className="h-3.5 w-3.5 text-[#C9A24B]" />
              {order.length} / {maxPlayers} players
            </span>
            <span
              className={`rounded-full border px-3 py-1 font-mono font-medium ${
                poolSufficient
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-300"
              }`}
            >
              {currentAuctionMode === "open_auction"
                ? `Pool: ${roomState.pool_size} unique films (all auctioned)`
                : `Pool: ${roomState.pool_size} unique films (need > ${neededMovies})`}
            </span>
            <span className="rounded-full border border-[#26262F] bg-[#111115] px-3 py-1 font-mono text-[#9C9A94]">
              {currentAuctionMode === "open_auction" || order.length > 2
                ? "20s open clock"
                : "30s per turn"}
            </span>
            <span className="rounded-full border border-[#26262F] bg-[#111115] px-3 py-1 font-mono text-[#9C9A94]">
              {readyCount} / {order.length} ready
            </span>
          </div>

          {/* Player cards grid (single scroll on mobile, compact scroll on desktop) */}
          <div className="mt-5 grid gap-2.5 sm:max-h-64 sm:grid-cols-2 sm:overflow-y-auto sm:pr-1 lg:grid-cols-3">
            {order.map((slot) => {
              const seat = roomState.players[slot];
              if (!seat) return null;
              const isMe = slot === myPlayerId;
              return (
                <div
                  key={slot}
                  className={`flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 transition ${
                    seat.ready
                      ? "border-emerald-500/30 bg-emerald-500/[0.06]"
                      : "border-[#26262F] bg-[#111115]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                        seat.is_host
                          ? "border border-[#C9A24B]/45 bg-[#C9A24B]/15 text-[#DFC072]"
                          : "border border-[#2C2C36] bg-[#1C1C24] text-[#B4B2AC]"
                      }`}
                    >
                      {initialsOf(seat.name)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {seat.is_host && (
                          <Crown className="h-3.5 w-3.5 shrink-0 text-[#C9A24B]" />
                        )}
                        <p className="truncate text-sm font-semibold text-[#F4F3EF]">
                          {seat.name}
                          {isMe ? " (You)" : ""}
                        </p>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px]">
                        {seat.connected ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <Wifi className="h-2.5 w-2.5" /> Online
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-400">
                            <WifiOff className="h-2.5 w-2.5" /> Away
                          </span>
                        )}
                        {seat.is_host && (
                          <span className="text-[#C9A24B]">· Host</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        seat.ready
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-[#22222B] text-[#9C9A94]"
                      }`}
                    >
                      {seat.ready ? "Ready" : "Waiting"}
                    </span>
                    {isHost && !seat.is_host && onKickPlayer && (
                      <button
                        type="button"
                        onClick={() => onKickPlayer(slot)}
                        aria-label={`Remove ${seat.name}`}
                        title={`Remove ${seat.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-400 transition hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Auction Mode & Hero configuration (host-only edits) */}
          <div className="mt-6 rounded-xl border border-[#26262F] bg-[#111115] p-4">
            {isHost ? (
              <>
                <div className="mb-4 grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onUpdateConfig({ auction_mode: "classic" })}
                    className={`rounded-xl border px-3.5 py-3 text-left transition ${
                      currentAuctionMode === "classic"
                        ? "border-emerald-500/50 bg-emerald-500/10"
                        : "border-[#26262F] bg-[#17171D] hover:border-[#3A3A47]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F4F3EF]">
                        <Layers className="h-3.5 w-3.5 text-emerald-400" />
                        Classic Auction
                      </span>
                      {currentAuctionMode === "classic" && (
                        <span className="font-mono text-[10px] font-semibold uppercase text-emerald-300">
                          Selected
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[#9C9A94]">
                      2p turn-based (TAKE/PASS) or 3–20p open bidding with zero-budget freeze.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateConfig({ auction_mode: "open_auction" })}
                    className={`rounded-xl border px-3.5 py-3 text-left transition ${
                      currentAuctionMode === "open_auction"
                        ? "border-[#C9A24B]/65 bg-[#C9A24B]/10"
                        : "border-[#26262F] bg-[#17171D] hover:border-[#3A3A47]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F4F3EF]">
                        <Gavel className="h-3.5 w-3.5 text-[#C9A24B]" />
                        Open Auction
                      </span>
                      {currentAuctionMode === "open_auction" && (
                        <span className="font-mono text-[10px] font-semibold uppercase text-[#DFC072]">
                          Selected
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[#9C9A94]">
                      Bid freely. No assigned starter. Unsold movies are allowed.
                    </p>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#22222A] pt-3.5">
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#26262F] bg-[#17171D] p-0.5">
                    <button
                      type="button"
                      onClick={() => handleModeSwitch("single")}
                      className={`h-8 rounded-md px-3 text-xs font-semibold transition ${
                        currentMode === "single"
                          ? "bg-[#252530] text-[#F4F3EF]"
                          : "text-[#7F7E79] hover:text-[#D6D4CE]"
                      }`}
                    >
                      Single Hero
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModeSwitch("multi")}
                      className={`h-8 rounded-md px-3 text-xs font-semibold transition ${
                        currentMode === "multi"
                          ? "bg-[#252530] text-[#F4F3EF]"
                          : "text-[#7F7E79] hover:text-[#D6D4CE]"
                      }`}
                    >
                      Multi-Hero
                    </button>
                  </div>
                  {currentMode === "multi" && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          hero_mode: "multi",
                          selected_hero_ids: heroes.map((h) => h.id),
                        })
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#2C2C36] bg-[#17171D] px-2.5 text-[11px] font-semibold text-[#D6D4CE] hover:border-[#C9A24B]/45"
                    >
                      <CheckSquare className="h-3.5 w-3.5 text-[#C9A24B]" />
                      All {heroes.length}
                    </button>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-[#7F7E79]">
                  Host controls: changing mode or heroes updates the room for everyone and resets readiness.
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {heroes.map((hero) => (
                    <HeroCard
                      key={hero.id}
                      hero={hero}
                      selected={currentSelectedIds.includes(hero.id)}
                      accent="gold"
                      onSelect={handleHeroToggle}
                    />
                  ))}
                </div>
              </>
            ) : (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#F4F3EF]">
                    Selected Heroes · {currentMode === "multi" ? "Multi-Hero" : "Single Hero"}
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#2C2C36] bg-[#1A1A22] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#B4B2AC]">
                    <Crown className="h-3 w-3 text-[#C9A24B]" />
                    Host only
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#7F7E79]">
                  Only the room host can change the hero pool or auction mode.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(roomState.selected_hero_names ?? []).map((name) => (
                    <span
                      key={name}
                      className="rounded-lg border border-[#2A2A34] bg-[#18181E] px-2.5 py-1 text-xs font-medium text-[#E5E3DD]"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {!poolSufficient && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-300">
              <Info className="h-4 w-4 shrink-0" />
              <span>
                Need strictly more than {neededMovies} unique films (at least {neededMovies + 1}) for {order.length} players. Switch to Multi-Hero mode or select more heroes.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-sm font-medium text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#9C9A94]">
              {order.length >= 2
                ? isHost
                  ? "Starts when everyone is ready, or click Start Game now."
                  : "Waiting for host or all players to mark ready."
                : "Waiting for at least 1 more player to join (up to 20 max)."}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              {isHost && (
                <button
                  type="button"
                  onClick={onStartGame}
                  disabled={!canHostStart}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#C9A24B] px-5 text-sm font-bold text-[#11100B] transition hover:bg-[#D8B767] active:scale-[0.98] disabled:opacity-40"
                >
                  <Play className="h-4 w-4" />
                  <span>Start Game</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleReady(!me?.ready)}
                disabled={!poolSufficient}
                className={`h-12 shrink-0 rounded-xl px-6 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-40 ${
                  me?.ready
                    ? "border border-emerald-500/40 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/18"
                    : "border border-[#2E2E39] bg-[#1C1C24] text-[#F4F3EF] hover:border-[#C9A24B]/45"
                }`}
              >
                {me?.ready ? "Ready ✓ (Cancel)" : "I'm Ready"}
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // Create / Join room entry form
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = playerName.trim();
    if (!cleanName) {
      setFormError("Please enter your name.");
      return;
    }
    if (tab === "create") {
      if (heroMode === "single" && !singleHero) {
        setFormError("Please select a hero.");
        return;
      }
      if (heroMode === "multi" && multiHeroes.length < 2) {
        setFormError("Select at least 2 heroes in Multi-Hero mode.");
        return;
      }
      setFormError(null);
      onCreateRoom({
        player_name: cleanName,
        hero_mode: heroMode,
        selected_hero_ids: heroMode === "single" ? [singleHero] : multiHeroes,
        auction_mode: auctionMode,
      });
    } else {
      if (roomCodeInput.trim().length < 4) {
        setFormError("Enter the 6-character room code.");
        return;
      }
      setFormError(null);
      onJoinRoom(roomCodeInput.trim().toUpperCase(), {
        player_name: cleanName,
      });
    }
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#9C9A94] transition hover:text-[#F4F3EF]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      <div className="card-elevated mt-4 animate-fade-up rounded-2xl p-6 sm:p-8">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#C9A24B]">
          Multiplayer · 2–20 Players
        </p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#F4F3EF]">
          Create or join a room
        </h2>

        {/* Create / Join tabs */}
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-[#26262F] bg-[#111115] p-1">
          <button
            type="button"
            onClick={() => {
              setTab("create");
              setFormError(null);
            }}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition ${
              tab === "create"
                ? "bg-[#202029] text-[#F4F3EF]"
                : "text-[#7F7E79] hover:text-[#D6D4CE]"
            }`}
          >
            <Plus className="h-4 w-4" />
            Create Room
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("join");
              setFormError(null);
            }}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition ${
              tab === "join"
                ? "bg-[#202029] text-[#F4F3EF]"
                : "text-[#7F7E79] hover:text-[#D6D4CE]"
            }`}
          >
            <LogIn className="h-4 w-4" />
            Join Room
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {tab === "join" && (
            <label className="block">
              <span className="text-xs font-semibold text-[#B4B2AC]">Room Code</span>
              <input
                type="text"
                maxLength={8}
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                placeholder="E.g. K7M2PX"
                className="mt-1.5 h-12 w-full rounded-xl border border-[#2C2C36] bg-[#111115] px-4 font-mono text-base font-bold uppercase tracking-[0.2em] text-[#DFC072] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[#5F5E5B] focus:border-[#C9A24B]/60 focus:outline-none"
              />
            </label>
          )}

          <label className="block">
            <span className="text-xs font-semibold text-[#B4B2AC]">Your Name</span>
            <input
              type="text"
              maxLength={32}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Enter your name"
              className="mt-1.5 h-11 w-full rounded-xl border border-[#2C2C36] bg-[#111115] px-3.5 text-sm font-medium text-[#F4F3EF] placeholder:text-[#5F5E5B] focus:border-[#C9A24B]/60 focus:outline-none"
            />
          </label>

          {tab === "create" ? (
            <div className="space-y-4">
              {/* Two distinct Multiplayer sub-mode cards */}
              <div>
                <p className="mb-2 text-xs font-semibold text-[#B4B2AC]">
                  Auction Mode
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setAuctionMode("classic")}
                    aria-pressed={auctionMode === "classic"}
                    className={`rounded-xl border p-4 text-left transition ${
                      auctionMode === "classic"
                        ? "border-emerald-500/55 bg-emerald-500/10"
                        : "border-[#26262F] bg-[#111115] hover:border-[#3A3A47]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-[#F4F3EF]">
                        <Layers className="h-4 w-4 text-emerald-400" />
                        Classic Auction
                      </span>
                      {auctionMode === "classic" && (
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase text-emerald-300">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#9C9A94]">
                      2p turn-based with TAKE/PASS, or 3–20p open bidding with zero-budget freeze.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAuctionMode("open_auction")}
                    aria-pressed={auctionMode === "open_auction"}
                    className={`rounded-xl border p-4 text-left transition ${
                      auctionMode === "open_auction"
                        ? "border-[#C9A24B]/65 bg-[#C9A24B]/10"
                        : "border-[#26262F] bg-[#111115] hover:border-[#3A3A47]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-[#F4F3EF]">
                        <Gavel className="h-4 w-4 text-[#C9A24B]" />
                        Open Auction
                      </span>
                      {auctionMode === "open_auction" && (
                        <span className="rounded-full bg-[#C9A24B]/20 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase text-[#DFC072]">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#9C9A94]">
                      Bid freely. No assigned starter. Unsold movies are allowed.
                    </p>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#26262F] bg-[#111115] p-1">
                  <button
                    type="button"
                    onClick={() => setHeroMode("single")}
                    className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition ${
                      heroMode === "single"
                        ? "bg-[#22222B] text-[#F4F3EF]"
                        : "text-[#7F7E79] hover:text-[#D6D4CE]"
                    }`}
                  >
                    Single Hero
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroMode("multi")}
                    className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition ${
                      heroMode === "multi"
                        ? "bg-[#22222B] text-[#F4F3EF]"
                        : "text-[#7F7E79] hover:text-[#D6D4CE]"
                    }`}
                  >
                    Multi-Hero
                  </button>
                </div>

                {heroMode === "multi" && (
                  <button
                    type="button"
                    onClick={() => setMultiHeroes(heroes.map((h) => h.id))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#2C2C36] bg-[#1A1A22] px-2.5 text-[11px] font-semibold text-[#D6D4CE] hover:border-[#C9A24B]/45"
                  >
                    <CheckSquare className="h-3.5 w-3.5 text-[#C9A24B]" />
                    All {heroes.length} ({multiHeroes.length} picked)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {heroes.map((hero) => (
                  <HeroCard
                    key={hero.id}
                    hero={hero}
                    selected={
                      heroMode === "single"
                        ? singleHero === hero.id
                        : multiHeroes.includes(hero.id)
                    }
                    accent="gold"
                    onSelect={(id) =>
                      heroMode === "single"
                        ? setSingleHero(id)
                        : setMultiHeroes((prev) => toggleMulti(prev, id))
                    }
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl border border-[#26262F] bg-[#111115] px-4 py-3 text-xs text-[#9C9A94]">
              <Info className="h-4 w-4 shrink-0 text-[#C9A24B]" />
              <span>
                You automatically inherit the host’s selected auction mode and hero pool. Rooms support up to 20 players.
              </span>
            </div>
          )}

          {(formError || error) && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-sm font-medium text-rose-300"
            >
              {formError || error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || heroes.length === 0}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#C9A24B] text-sm font-bold text-[#11100B] transition hover:bg-[#D8B767] active:scale-[0.98] disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{tab === "create" ? "Creating room…" : "Joining room…"}</span>
              </>
            ) : (
              <span>{tab === "create" ? "Create Room" : "Join Room"}</span>
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
