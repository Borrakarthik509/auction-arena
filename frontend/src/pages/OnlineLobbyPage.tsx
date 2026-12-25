import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Copy,
  Crown,
  Info,
  Loader2,
  LogIn,
  Play,
  Plus,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { HeroCard } from "../components/HeroCard";
import type {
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
  }) => void;
  onJoinRoom: (roomCode: string, payload: { player_name: string }) => void;
  onToggleReady: (ready: boolean) => void;
  onUpdateConfig: (payload: {
    hero_mode: HeroMode;
    selected_hero_ids: string[];
  }) => void;
  onStartGame: () => void;
  onLeaveRoom: () => void;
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
  onLeaveRoom,
}: OnlineLobbyPageProps) {
  const [tab, setTab] = useState<"create" | "join">("create");
  const [playerName, setPlayerName] = useState("");
  const [heroMode, setHeroMode] = useState<HeroMode>("multi");
  const [singleHero, setSingleHero] = useState<string>(heroes[0]?.id ?? "prabhas");
  const [multiHeroes, setMultiHeroes] = useState<string[]>(heroes.map((h) => h.id));
  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleMulti = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  // Waiting room view once player created or joined a room
  if (roomState && myPlayerId) {
    const order = roomState.player_order ?? Object.keys(roomState.players);
    const me = roomState.players[myPlayerId];
    const isHost = Boolean(me?.is_host || myPlayerId === "player_1");
    const maxPlayers = roomState.max_players ?? 20;
    const neededMovies = Math.max(2, order.length) * roomState.movies_per_player;
    const currentMode: HeroMode = roomState.hero_mode ?? "single";
    const currentSelectedIds = roomState.selected_hero_ids ?? [];
    const poolSufficient = roomState.pool_size > neededMovies;
    const canHostStart = isHost && order.length >= 2 && poolSufficient;

    const handleCopy = async () => {
      if (!roomState.room_code) return;
      try {
        await navigator.clipboard.writeText(roomState.room_code);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // Fallback no-op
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
      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        <button
          type="button"
          onClick={onLeaveRoom}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5F5C56] transition hover:text-[#141413]"
        >
          <ArrowLeft className="h-4 w-4" />
          Leave room
        </button>

        <div className="mt-4 animate-fade-up rounded-2xl border border-[#C4CAD4] bg-[#ECEFF4] p-5 shadow-xs sm:p-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-widest text-rose-800">
                Online Lobby · {currentMode === "multi" ? "Multi-Hero" : "Single Hero"}
              </p>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#141413]">
                Share this room code
              </h2>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-3 rounded-xl border border-[#B4BBC7] bg-[#E1E5EC] px-4 py-2.5 transition hover:border-[#141413]"
            >
              <span className="font-mono text-xl font-bold tracking-[0.2em] text-[#141413]">
                {roomState.room_code}
              </span>
              {copied ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4 text-[#5F5C56]" />
              )}
            </button>
          </div>

          {/* Pool stats strip */}
          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D6DBE3] px-3 py-1 font-mono font-semibold text-[#141413]">
              <Users className="h-3.5 w-3.5 text-rose-800" />
              {order.length} / {maxPlayers} players
            </span>
            <span
              className={`rounded-full px-3 py-1 font-mono font-semibold ${
                poolSufficient
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-rose-50 text-rose-700"
              }`}
            >
              Pool: {roomState.pool_size} unique films (need &gt; {neededMovies})
            </span>
            <span className="rounded-full bg-[#E1E5EC] px-3 py-1 font-mono text-[#5F5C56]">
              30s per turn
            </span>
          </div>

          {/* Joined players grid (scales cleanly up to 20!) */}
          <div className="mt-5 grid max-h-64 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {order.map((slot) => {
              const seat = roomState.players[slot];
              if (!seat) return null;
              const isMe = slot === myPlayerId;
              return (
                <div
                  key={slot}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                    seat.ready
                      ? "border-emerald-200 bg-emerald-50/50"
                      : "border-[#C4CAD4] bg-[#E1E5EC]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {seat.is_host && (
                        <Crown className="h-3.5 w-3.5 shrink-0 text-[#B45309]" />
                      )}
                      <p className="truncate text-sm font-bold text-[#141413]">
                        {seat.name}
                        {isMe ? " (You)" : ""}
                      </p>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px]">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          seat.connected ? "text-emerald-700" : "text-rose-600"
                        }`}
                      >
                        {seat.connected ? (
                          <>
                            <Wifi className="h-2.5 w-2.5" /> Online
                          </>
                        ) : (
                          <>
                            <WifiOff className="h-2.5 w-2.5" /> Away
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                  {seat.ready ? (
                    <span className="shrink-0 rounded-full bg-emerald-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                      Ready
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                      Waiting
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Match hero configuration (host-only controls) */}
          <div className="mt-6 rounded-xl border border-[#C4CAD4] bg-[#E1E5EC] p-4">
            {isHost ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#E6E3DC]/70 p-0.5">
                    <button
                      type="button"
                      onClick={() => handleModeSwitch("single")}
                      className={`h-8 rounded-md px-3 text-xs font-semibold transition ${
                        currentMode === "single"
                          ? "bg-[#ECEFF4] text-[#141413] shadow-2xs"
                          : "text-[#5F5C56] hover:text-[#141413]"
                      }`}
                    >
                      Single Hero
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModeSwitch("multi")}
                      className={`h-8 rounded-md px-3 text-xs font-semibold transition ${
                        currentMode === "multi"
                          ? "bg-[#ECEFF4] text-[#141413] shadow-2xs"
                          : "text-[#5F5C56] hover:text-[#141413]"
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
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#B4BBC7] bg-[#ECEFF4] px-2.5 text-[11px] font-semibold text-[#141413] hover:bg-[#D6DBE3]"
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                      All {heroes.length}
                    </button>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-[#8E8A82]">
                  Host controls: changing mode or heroes updates the room for everyone and resets readiness.
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {heroes.map((hero) => (
                    <HeroCard
                      key={hero.id}
                      hero={hero}
                      selected={currentSelectedIds.includes(hero.id)}
                      accent="ink"
                      onSelect={handleHeroToggle}
                    />
                  ))}
                </div>
              </>
            ) : (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#141413]">
                    Selected Heroes · {currentMode === "multi" ? "Multi-Hero" : "Single Hero"}
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#D6DBE3] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#5F5C56]">
                    <Crown className="h-3 w-3 text-[#B45309]" />
                    Host only
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#8E8A82]">
                  Only the room host can change the hero pool.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(roomState.selected_hero_names ?? []).map((name) => (
                    <span
                      key={name}
                      className="rounded-lg border border-[#C4CAD4] bg-[#ECEFF4] px-2.5 py-1 text-xs font-semibold text-[#141413]"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {!poolSufficient && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
              <Info className="h-4 w-4 shrink-0" />
              <span>
                Need strictly more than {neededMovies} unique films (at least {neededMovies + 1}) for {order.length} players. Switch to Multi-Hero mode or select more heroes.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#5F5C56]">
              {order.length >= 2
                ? "Auto-starts when everyone is ready, or the host can start immediately."
                : "Wait for at least 1 more player to join (up to 20 max)."}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              {isHost && (
                <button
                  type="button"
                  onClick={onStartGame}
                  disabled={!canHostStart}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-800 to-amber-800 px-5 text-sm font-bold text-white shadow-sm transition hover:from-rose-900 hover:to-amber-900 disabled:opacity-40"
                >
                  <Play className="h-4 w-4" />
                  <span>Start Now</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleReady(!me?.ready)}
                disabled={!poolSufficient}
                className={`h-12 shrink-0 rounded-xl px-6 text-sm font-semibold transition disabled:opacity-40 ${
                  me?.ready
                    ? "border border-[#B4BBC7] bg-[#ECEFF4] text-[#141413] hover:bg-[#D6DBE3]"
                    : "bg-[#141413] text-white hover:bg-[#2a2a28]"
                }`}
              >
                {me?.ready ? "Cancel Ready" : "I'm Ready"}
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
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5F5C56] transition hover:text-[#141413]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      <div className="mt-4 animate-fade-up rounded-2xl border border-[#C4CAD4] bg-[#ECEFF4] p-6 shadow-xs sm:p-8">
        <p className="font-mono text-xs font-semibold uppercase tracking-widest text-rose-800">
          Online Multiplayer · Up to 20 Players
        </p>
        <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#141413]">
          Create or join a room
        </h2>

        {/* Tabs */}
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-[#D6DBE3] p-1">
          <button
            type="button"
            onClick={() => {
              setTab("create");
              setFormError(null);
            }}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition ${
              tab === "create"
                ? "bg-[#ECEFF4] text-[#141413] shadow-2xs"
                : "text-[#5F5C56] hover:text-[#141413]"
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
                ? "bg-[#ECEFF4] text-[#141413] shadow-2xs"
                : "text-[#5F5C56] hover:text-[#141413]"
            }`}
          >
            <LogIn className="h-4 w-4" />
            Join Room
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {tab === "join" && (
            <label className="block">
              <span className="text-xs font-semibold text-[#5F5C56]">Room Code</span>
              <input
                type="text"
                maxLength={8}
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                placeholder="E.g. K7M2PX"
                className="mt-1.5 h-12 w-full rounded-xl border border-[#B4BBC7] bg-[#E1E5EC] px-4 font-mono text-base font-bold uppercase tracking-[0.18em] text-[#141413] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[#A8A49B] focus:border-rose-800 focus:bg-[#ECEFF4] focus:outline-none"
              />
            </label>
          )}

          <label className="block">
            <span className="text-xs font-semibold text-[#5F5C56]">Your Name</span>
            <input
              type="text"
              maxLength={32}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Enter your name"
              className="mt-1.5 h-11 w-full rounded-xl border border-[#B4BBC7] bg-[#E1E5EC] px-3.5 text-sm font-medium text-[#141413] focus:border-rose-800 focus:bg-[#ECEFF4] focus:outline-none"
            />
          </label>

          {tab === "create" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#D6DBE3] p-1">
                  <button
                    type="button"
                    onClick={() => setHeroMode("single")}
                    className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition ${
                      heroMode === "single"
                        ? "bg-[#ECEFF4] text-[#141413] shadow-2xs"
                        : "text-[#5F5C56] hover:text-[#141413]"
                    }`}
                  >
                    Single Hero
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroMode("multi")}
                    className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition ${
                      heroMode === "multi"
                        ? "bg-[#ECEFF4] text-[#141413] shadow-2xs"
                        : "text-[#5F5C56] hover:text-[#141413]"
                    }`}
                  >
                    Multi-Hero
                  </button>
                </div>

                {heroMode === "multi" && (
                  <button
                    type="button"
                    onClick={() => setMultiHeroes(heroes.map((h) => h.id))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#B4BBC7] bg-[#E1E5EC] px-2.5 text-[11px] font-semibold text-[#141413] hover:bg-[#D6DBE3]"
                  >
                    <CheckSquare className="h-3.5 w-3.5" />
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
                    accent="indigo"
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
            <div className="flex items-center gap-2 rounded-xl border border-[#C4CAD4] bg-[#E1E5EC] px-3.5 py-3 text-xs text-[#5F5C56]">
              <Info className="h-4 w-4 shrink-0 text-[#B45309]" />
              <span>
                Rooms hold up to 20 players. You automatically join the room’s selected Single-Hero or Multi-Hero pool.
              </span>
            </div>
          )}

          {(formError || error) && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-800"
            >
              {formError || error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || heroes.length === 0}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-800 to-amber-800 text-sm font-bold text-white shadow-sm transition hover:from-rose-900 hover:to-amber-900 disabled:opacity-50"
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
